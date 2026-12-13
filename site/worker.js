// The playground's only door to the interpreter.
//
// The module is fetched, instantiated, and kept here so a long run cannot
// freeze the page the reader is reading. Everything the page knows about a
// program arrives as JSON from this worker, including the numbers, which
// come from the interpreter and not from anything in this file.

const ACTION_INFO = 0;
const ACTION_RUN = 1;
const ACTION_INIT = 2;
const ACTION_STEP = 3;
const ACTION_HIGHLIGHT = 4;
const ACTION_RESUME = 5;

let module = null;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Copies the program text into linear memory and hands it to the module. */
function setSource(source) {
  const bytes = encoder.encode(source);
  const pointer = module.alloc(bytes.length);
  new Uint8Array(module.memory.buffer, pointer, bytes.length).set(bytes);
  module.set_source(pointer, bytes.length);
  module.dealloc(pointer, bytes.length);
}

/** Runs one action and parses what the module wrote back. */
function act(action, source) {
  if (source !== undefined) setSource(source);
  const pointer = module.call(action);
  const length = module.result_len();
  const bytes = new Uint8Array(module.memory.buffer, pointer, length).slice();
  return JSON.parse(decoder.decode(bytes));
}

async function ensureLoaded() {
  if (module) return;
  const response = await fetch("./muninn.wasm");
  if (!response.ok) {
    throw new Error(
      `muninn.wasm is missing (HTTP ${response.status}). Build it first; see site/README.md.`,
    );
  }
  const bytes = await response.arrayBuffer();
  // No imports: the module is Muninn plus the standard library, and neither
  // asks the host for anything.
  const instantiated = await WebAssembly.instantiate(bytes, {});
  module = instantiated.instance.exports;
}

function runSweep(cases) {
  const results = [];
  for (const item of cases) {
    const res = act(ACTION_RUN, item.source);
    const errMsg = res && res.error && typeof res.error.message === "string" ? res.error.message : null;
    results.push({
      n: item.n,
      ok: Boolean(res && res.ok !== false && !res.diagnostics && !res.error),
      steps: typeof res.steps === "number" ? res.steps : null,
      value: res.value ?? null,
      fuelTrapped: Boolean(errMsg && errMsg.includes("fuel exhausted")),
      error: res.error || null,
      diagnostics: res.diagnostics || null,
    });
  }
  return results;
}

function runTrace(source, maxSteps = 2500) {
  const limit = Math.max(1, Math.min(Number(maxSteps) || 2500, 4000));
  const init = act(ACTION_INIT, source);
  if (!init || init.diagnostics || (init.ok === false && !Array.isArray(init.functions))) {
    return { init, snapshots: [], truncated: false };
  }
  const snapshots = [
    {
      steps: init.steps || 0,
      done: Boolean(init.done),
      value: init.value ?? null,
      error: init.error || null,
      frames: init.frames || [],
      operands: init.operands || [],
      next: init.next || null,
      output: init.output || "",
      outputTensorLines: init.outputTensorLines || [],
    },
  ];
  let truncated = false;
  if (!init.done) {
    for (let i = 0; i < limit; i += 1) {
      const step = act(ACTION_STEP, undefined);
      snapshots.push({
        steps: step.steps || 0,
        done: Boolean(step.done),
        value: step.value ?? null,
        error: step.error || null,
        frames: step.frames || [],
        operands: step.operands || [],
        next: step.next || null,
        output: step.output || "",
        outputTensorLines: step.outputTensorLines || [],
      });
      if (step.done) break;
      if (i === limit - 1) truncated = true;
    }
  }
  return { init, snapshots, truncated };
}

onmessage = async (event) => {
  const { id, action, source, batch, cases, maxSteps } = event.data;
  try {
    await ensureLoaded();
    if (batch === "sweep") {
      postMessage({ id, result: { results: runSweep(cases || []) } });
      return;
    }
    if (batch === "trace") {
      postMessage({ id, result: runTrace(source, maxSteps) });
      return;
    }
    postMessage({ id, result: act(action, source) });
  } catch (error) {
    postMessage({ id, error: error.message });
  }
};
