#!/usr/bin/env node
// Local MCP server for MartLLM over stdio. Each tool is a real REST call; the
// hosted Streamable HTTP endpoint is never proxied.
import { createInterface } from 'node:readline';
import { TOOLS, byName } from './tools.mjs';
import { readKey, ApiError } from './api.mjs';

const PROTOCOL = '2025-06-18';
const NAME = 'martllm-mcp-local';
const VERSION = '1.0.0';

const asText = (v) => ({ content: [{ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v, null, 2) }] });

function handle(msg) {
  const { id, method, params } = msg;
  const ok = (result) => ({ jsonrpc: '2.0', id, result });

  if (method === 'initialize') {
    return ok({
      protocolVersion: params?.protocolVersion && params.protocolVersion < PROTOCOL ? params.protocolVersion : PROTOCOL,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: NAME, version: VERSION },
    });
  }
  if (method === 'tools/list') return ok({ tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
  if (method === 'ping') return ok({});
  if (method === 'tools/call') {
    const tool = byName.get(params?.name);
    if (!tool) throw { code: -32602, message: `Unknown tool "${params?.name}".` };
    return { tool, args: params.arguments || {} };
  }
  if (method && method.startsWith('notifications/')) return null;
  throw { code: -32601, message: `Method not found: ${method}` };
}

const write = (m) => m && process.stdout.write(JSON.stringify(m) + '\n');

async function main() {
  if (!readKey()) {
    process.stderr.write(`${NAME}: no MARTLLM_API_KEY. list_models and get_model work without one; quote and generate need it (https://martllm.com/dashboard/keys).\n`);
  }
  const pending = new Set();
  for await (const line of createInterface({ input: process.stdin })) {
    if (!line.trim()) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: not JSON.' } }); continue; }
    let picked;
    try { picked = handle(msg); } catch (err) {
      write({ jsonrpc: '2.0', id: msg.id ?? null, error: { code: err.code ?? -32603, message: err.message } });
      continue;
    }
    if (!picked || picked.jsonrpc) { write(picked); continue; }
    // A slow generation must not block a ping, so the call is not awaited here.
    const p = (async () => {
      try {
        write({ jsonrpc: '2.0', id: msg.id, result: asText(await picked.tool.run(picked.args)) });
      } catch (err) {
        const message = err instanceof ApiError ? `HTTP ${err.status}: ${err.message}` : err.message;
        write({ jsonrpc: '2.0', id: msg.id, result: { ...asText(`Error: ${message}`), isError: true } });
      }
    })();
    pending.add(p);
    p.finally(() => pending.delete(p));
  }
  await Promise.all(pending); // stdin closed: let calls in flight answer
}

main().catch((err) => {
  process.stderr.write(`${NAME}: ${err.stack || err.message}\n`);
  process.exit(1);
});
