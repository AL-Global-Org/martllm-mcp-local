import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS, byName } from '../src/tools.mjs';
import { ApiError } from '../src/api.mjs';

// No network: fetch is replaced for every test.
function stub(handler) {
  globalThis.fetch = async (url, init) => handler(String(url), init);
}
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('every tool declares a schema and a description', () => {
  for (const t of TOOLS) {
    assert.ok(t.name && t.description && t.inputSchema.type === 'object');
  }
});

test('tools/list shape carries no run function', () => {
  const listed = TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));
  assert.ok(listed.every((t) => !('run' in t)));
});

test('list_models filters to the modality asked for', async () => {
  stub(() => json({ models: [
    { id: 'a/1', name: 'A', output_modalities: ['video'] },
    { id: 'b/2', name: 'B', output_modalities: ['image'] },
  ] }));
  const out = await byName.get('list_models').run({ modality: 'video' });
  assert.deepEqual(out.models.map((m) => m.id), ['a/1']);
});

test('get_model fails clearly on an unknown id', async () => {
  stub(() => json({ models: [] }));
  await assert.rejects(() => byName.get('get_model').run({ id: 'nope' }), /No model with id/);
});

test('quote sends the key and maps prompt to input', async () => {
  let sent;
  stub((url, init) => { sent = { url, auth: init.headers.authorization, body: JSON.parse(init.body) }; return json({ cost_usd: 1, max_cost_usd: 2 }); });
  process.env.MARTLLM_API_KEY = 'k';
  await byName.get('quote').run({ model: 'm', prompt: 'hi' });
  assert.equal(sent.body.input, 'hi');
  assert.equal(sent.auth, 'Bearer k');
});

test('generate sends the hold back as the API max_cost, which is the enforcer', async () => {
  let sent;
  stub((url, init) => { sent = JSON.parse(init.body); return json({ ok: true }); });
  await byName.get('generate').run({ model: 'm', prompt: 'x', modality: 'image', max_cost_usd: 0.02 });
  assert.equal(sent.max_cost, 0.02);
  assert.equal('max_cost_usd' in sent, false, 'max_cost_usd is the hold, not the field the API caps on');
});

test('generate omits max_cost when no ceiling is given', async () => {
  let sent;
  stub((url, init) => { sent = JSON.parse(init.body); return json({ ok: true }); });
  await byName.get('generate').run({ model: 'm', prompt: 'x', modality: 'image' });
  assert.equal('max_cost' in sent, false);
});

test('generate uses the audio path and the input field', async () => {
  let sent;
  stub((url, init) => { sent = { url, body: JSON.parse(init.body) }; return json({ ok: true }); });
  await byName.get('generate').run({ model: 'm', prompt: 'hi', modality: 'audio' });
  assert.match(sent.url, /\/v1\/audio\/speech$/);
  assert.equal(sent.body.input, 'hi');
});

test('generate rejects an unknown modality', async () => {
  await assert.rejects(() => byName.get('generate').run({ model: 'm', prompt: 'x', modality: 'nope' }), /Unknown modality/);
});

test('an HTTP error becomes an ApiError carrying the status', async () => {
  stub(() => json({ error: { message: 'Missing API key.' } }, 401));
  await assert.rejects(() => byName.get('generate').run({ model: 'm', prompt: 'x', modality: 'image' }), (err) => {
    assert.ok(err instanceof ApiError);
    assert.equal(err.status, 401);
    return true;
  });
});

test('speech bytes are written to a file and summarized', async () => {
  stub(() => new Response(new Uint8Array([73, 68, 51]), { headers: { 'content-type': 'audio/mpeg' } }));
  const out = await byName.get('generate').run({ model: 'm', prompt: 'x', modality: 'audio' });
  assert.match(out.saved, /speech-\d+\.mpeg$/);
  assert.equal(out.bytes, 3);
});
