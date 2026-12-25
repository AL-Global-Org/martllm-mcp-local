// The MartLLM REST API. Nothing here proxies MCP: each tool maps onto a plain
// HTTP call, so this server holds real logic and works against the documented
// public endpoints.
const BASE = (process.env.MARTLLM_API_BASE || 'https://api.martllm.com').replace(/\/$/, '');

export function readKey(env = process.env) {
  return (env.MARTLLM_API_KEY || env.UBERLLM_API_KEY || '').trim();
}

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function call(path, { method = 'GET', body, key, auth = false } = {}) {
  const headers = { accept: 'application/json' };
  if (body) headers['content-type'] = 'application/json';
  const k = key ?? readKey();
  if (auth && k) headers.authorization = `Bearer ${k}`;
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(120_000),
  });
  const type = res.headers.get('content-type') || '';
  // Speech answers with the audio file itself, not JSON, so it is kept as bytes.
  if (res.ok && !/json/i.test(type)) {
    const buf = Buffer.from(await res.arrayBuffer());
    return { bytes: buf, contentType: type, length: buf.length };
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!res.ok) {
    const detail = data?.error?.message || data?.message || text.slice(0, 200) || `HTTP ${res.status}`;
    throw new ApiError(res.status, detail);
  }
  return data;
}

// GET /api/v1/public/models — the whole catalogue, keyless.
export async function models(opts = {}) {
  const data = await call('/api/v1/public/models', opts);
  return Array.isArray(data?.models) ? data.models : [];
}

// POST /v1/quote — price ceiling for one call. Keyless.
// Needs a key despite living beside the keyless catalogue: the ceiling is
// priced against the caller's account.
export async function quote(args, opts = {}) {
  return call('/v1/quote', { ...opts, method: 'POST', body: args, auth: true });
}

// POST /v1/images/generations, /v1/videos, /v1/audio/speech or /v1/chat/completions.
export async function generate(path, args, opts = {}) {
  const data = await call(path, { ...opts, method: 'POST', body: args, auth: true });
  return data;
}
