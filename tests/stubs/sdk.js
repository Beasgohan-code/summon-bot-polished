// Minimal stand-in for the tgcloud `sdk` module, used only by unit tests.
// It records every Bot API call so tests can assert on what the bot sent and
// it serves canned HTTP responses for the outbound `fetch` calls.
export const calls = [];
export const responses = new Map();

export function resetCalls() {
  calls.length = 0;
  responses.clear();
}

export function lastCall(method) {
  for (let i = calls.length - 1; i >= 0; i -= 1) if (calls[i].method === method) return calls[i].payload;
  return null;
}

function record(method, payload) {
  calls.push({ method, payload });
  const canned = responses.get(method);
  if (canned) return typeof canned === 'function' ? canned(payload) : canned;
  if (method === 'getFileContent') return new Uint8Array([1, 2, 3, 4]);
  if (method === 'getChat') return { id: payload.chat_id, type: 'private', first_name: 'Stub', username: 'stub_user' };
  if (method === 'getUser') return { id: payload.user_id, first_name: 'Stub', username: 'stub_user' };
  if (method === 'getChatMember') return { status: 'member', user: { id: payload.user_id } };
  return { message_id: 1, id: 1 };
}

export const api = new Proxy({}, {
  get(_target, method) {
    if (typeof method !== 'string') return undefined;
    return async (payload = {}) => record(method, payload);
  },
});

export async function fetch(url, options = {}) {
  const key = String(url);
  calls.push({ method: 'fetch', payload: { url: key, options } });
  const canned = responses.get(key);
  if (canned) return canned;
  if (key.includes('api.waifu.pics')) {
    return {
      ok: true,
      status: 200,
      json: async () => ({ url: 'https://i.waifu.pics/waifu/stub-image.jpg' }),
    };
  }
  return {
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content: 'Stubbed answer.' } }] }),
    text: async () => '',
  };
}

export class InputFile {
  constructor(bytes, name, options = {}) {
    this.bytes = bytes;
    this.name = name;
    this.options = options;
  }
}

export class EndpointError extends Error {}
export class BotApiError extends Error {
  constructor(message, code, parameters) {
    super(message);
    this.code = code;
    this.parameters = parameters;
  }
}
export class TaskError extends Error {}
export const cache = {
  async get() { return null; },
  async set() {},
  async del() {},
};
export const kv = {
  async get() { return null; },
  async set() {},
  async del() {},
};
export const tasks = {
  async enqueue() {},
};
