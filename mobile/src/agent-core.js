const moduleCache = new Map();
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const MAX_COMMAND_BYTES = 24 * 1024;

async function compile(source) {
  if (source instanceof WebAssembly.Module) return source;
  if (source instanceof Uint8Array || source instanceof ArrayBuffer) {
    return WebAssembly.compile(source instanceof Uint8Array ? source : new Uint8Array(source));
  }
  const url = String(source);
  if (!moduleCache.has(url)) {
    moduleCache.set(url, (async () => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Could not load on-device agent core (${response.status}).`);
      return WebAssembly.compile(await response.arrayBuffer());
    })());
  }
  return moduleCache.get(url);
}

/** Create a fresh, isolated Rust state machine for one task run. */
export async function createAgentCore(source) {
  const module = await compile(source);
  const instance = await WebAssembly.instantiate(module, {});
  const api = instance.exports;
  const required = ['memory', 'agent_alloc', 'agent_dealloc', 'agent_process', 'agent_output_len'];
  if (required.some((name) => !(name in api))) throw new Error('The on-device agent core has an incompatible WebAssembly interface.');

  let session = 0;
  let terminal = false;
  const send = (command) => {
    const bytes = encoder.encode(JSON.stringify(command));
    if (bytes.length > MAX_COMMAND_BYTES) throw new Error('The agent command is too large.');
    const pointer = api.agent_alloc(bytes.length);
    if (!pointer) throw new Error('The on-device agent core could not allocate memory.');
    try {
      new Uint8Array(api.memory.buffer, pointer, bytes.length).set(bytes);
      const outputPointer = api.agent_process(pointer, bytes.length);
      const outputLength = api.agent_output_len();
      if (!outputPointer || outputLength > MAX_COMMAND_BYTES) throw new Error('The on-device agent core returned an invalid response.');
      const response = JSON.parse(decoder.decode(new Uint8Array(api.memory.buffer, outputPointer, outputLength)));
      if (!response?.ok) {
        const error = new Error(response?.error || 'The on-device agent core rejected the command.');
        error.phase = response?.phase;
        throw error;
      }
      return response;
    } finally {
      api.agent_dealloc(pointer, bytes.length);
    }
  };

  return Object.freeze({
    start(task, maxSteps = 20) {
      const response = send({ cmd: 'start', task, max_steps: maxSteps });
      session = response.session;
      terminal = false;
      return response;
    },
    submit(name, args, observedUrl) {
      if (!session || terminal) throw new Error('Agent session is not active.');
      const response = send({ cmd: 'submit', session, observed_url: observedUrl, action: { name, args } });
      if (response.completed || response.cancelled) terminal = true;
      return response;
    },
    approve(requestId, approved) {
      if (!session || terminal) throw new Error('Agent session is not active.');
      const response = send({ cmd: 'approve', session, request_id: requestId, approved: Boolean(approved) });
      if (response.completed || response.cancelled) terminal = true;
      return response;
    },
    reply(requestId, value) {
      if (!session || terminal) throw new Error('Agent session is not active.');
      const response = send({ cmd: 'reply', session, request_id: requestId, value: String(value) });
      if (response.completed || response.cancelled) terminal = true;
      return response;
    },
    complete(requestId, success, result) {
      if (!session || terminal) throw new Error('Agent session is not active.');
      const response = send({ cmd: 'complete', session, request_id: requestId, success: Boolean(success), result: String(result) });
      if (response.completed || response.cancelled) terminal = true;
      return response;
    },
    cancel() {
      if (!session || terminal) return null;
      try {
        const response = send({ cmd: 'cancel', session });
        terminal = true;
        return response;
      } catch {
        terminal = true;
        return null;
      }
    },
  });
}
