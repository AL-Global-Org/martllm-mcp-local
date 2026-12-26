import { models, quote, generate } from './api.mjs';

// Media output modalities only. Chat models are reachable, but every tool here
// is about priced media work.
const MEDIA = ['image', 'video', 'music', 'audio'];

const modalityArg = {
  type: 'string',
  enum: MEDIA,
  description: 'Output modality to list.',
};

export const TOOLS = [
  {
    name: 'list_models',
    description: 'List MartLLM models that output a chosen media modality (image, video, music or audio), with the cheapest offer price for each. Needs no API key.',
    inputSchema: {
      type: 'object',
      properties: {
        modality: modalityArg,
        limit: { type: 'integer', minimum: 1, maximum: 100, default: 20, description: 'How many models to return.' },
      },
    },
    async run({ modality, limit = 20 }) {
      const all = await models();
      const rows = all.filter((m) => (m.output_modalities || []).some((x) => (modality ? x === modality : MEDIA.includes(x))));
      const out = rows.slice(0, limit).map((m) => ({
        id: m.id,
        name: m.name,
        output_modalities: m.output_modalities,
        price_text: m.price_text ?? null,
        page_url: m.page_url ?? null,
      }));
      return { count: rows.length, returned: out.length, models: out };
    },
  },
  {
    name: 'get_model',
    description: 'Show one model by id: modalities, offers and prices. Needs no API key.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Model id, as returned by list_models.' } },
      required: ['id'],
    },
    async run({ id }) {
      const all = await models();
      const m = all.find((x) => x.id === id);
      if (!m) throw new Error(`No model with id "${id}".`);
      return m;
    },
  },
  {
    name: 'quote',
    description: 'Price one generation before running it. Returns cost_usd and max_cost_usd, the amount held for the call. Media models only; a chat model is refused. Needs MARTLLM_API_KEY, which is why the key should be set even for catalogue work.',
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'Model id.' },
        prompt: { type: 'string', description: 'The prompt the call will send. Audio models call it input; send prompt and it is mapped.' },
        duration_seconds: { type: 'integer', description: 'Video only.' },
        size: { type: 'string', description: 'Image only, such as 1024x1024.' },
      },
      required: ['model', 'prompt'],
    },
    async run({ prompt, input, ...rest }) {
      return quote({ ...rest, input: input ?? prompt });
    },
  },
  {
    name: 'generate',
    description: 'Run one media generation and return the result URL. Needs MARTLLM_API_KEY. Pass max_cost_usd from quote to hold the price, and a larger reason it is set explicitly.',
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string' },
        prompt: { type: 'string' },
        modality: { ...modalityArg, description: 'Which endpoint to call.' },
        max_cost_usd: { type: 'number', description: 'The price you will not go above, from quote. Sent as the API `max_cost`, which refuses a request that could cost more.' },
        duration_seconds: { type: 'integer', description: 'Video only.' },
        size: { type: 'string', description: 'Image only.' },
      },
      required: ['model', 'prompt', 'modality'],
    },
    async run({ modality, prompt, ...args }) {
      const path = { image: '/v1/images/generations', video: '/v1/videos', music: '/v1/music/generations', audio: '/v1/audio/speech' }[modality];
      if (!path) throw new Error(`Unknown modality "${modality}". Use one of ${MEDIA.join(', ')}.`);
      // Speech takes "input", everything else "prompt".
      // The API's enforcer is `max_cost`; `max_cost_usd` is the hold that comes back
      // from quote and that a caller naturally pastes in, so accept that name too.
      const { max_cost_usd: ceiling, max_cost: cost, ...rest } = args;
      const cap = cost ?? ceiling;
      const shaped = modality === 'audio' ? { ...rest, input: prompt } : { ...rest, prompt };
      const body = cap == null ? shaped : { ...shaped, max_cost: cap };
      const out = await generate(path, body);
      // Speech returns the file. Hand the caller a path, not 40,000 numbers.
      if (out?.bytes) {
        const { writeFile, mkdir } = await import('node:fs/promises');
        const { homedir } = await import('node:os');
        const { join } = await import('node:path');
        const dir = join(homedir(), '.martllm', 'output');
        await mkdir(dir, { recursive: true });
        const ext = (out.contentType.split('/')[1] || 'bin').replace(/[^a-z0-9]/gi, '');
        const file = join(dir, `speech-${Date.now()}.${ext}`);
        await writeFile(file, out.bytes);
        return { saved: file, bytes: out.length, contentType: out.contentType };
      }
      return out;
    },
  },
];

export const byName = new Map(TOOLS.map((t) => [t.name, t]));
