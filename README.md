# martllm-mcp-local

A local [Model Context Protocol](https://modelcontextprotocol.io) server for [MartLLM](https://martllm.com).
It runs on your machine and calls the MartLLM REST API directly, so nothing is forwarded to the
hosted MCP endpoint: `list_models`, `get_model` and `quote` are plain HTTP requests, and `generate`
is a priced generation call.

The point of the pair is the price. `quote` returns `cost_usd` and `max_cost_usd` for the call
before it runs. `cost_usd` is the price at the offer quoted now and `max_cost_usd` is the amount
that would be held for it. Send that number back and the call is refused rather than billed above
it, so a media job is not a guess.

## Run it

```bash
npx -y github:AL-Global-Org/martllm-mcp-local
```

Node 18 or newer. npx fetches this repository from GitHub and runs it: no install step, no build. The package is not on npm, so the bare name `martllm-mcp-local` does not resolve there.

| Variable | Meaning |
|---|---|
| `MARTLLM_API_KEY` | Your key from [martllm.com/dashboard/keys](https://martllm.com/dashboard/keys). Needed by `quote` and `generate`. |
| `MARTLLM_API_BASE` | Override the API host. Defaults to `https://api.martllm.com`. |

## Client config

```json
{
  "mcpServers": {
    "martllm": {
      "command": "npx",
      "args": ["-y", "github:AL-Global-Org/martllm-mcp-local"],
      "env": { "MARTLLM_API_KEY": "<your key>" }
    }
  }
}
```

## Tools

| Tool | Key | What it does |
|---|---|---|
| `list_models` | no | Lists models for one output modality (image, video, music, audio) with the cheapest offer price on each. |
| `get_model` | no | One model by id: modalities, offers, prices. |
| `quote` | yes | Prices a call and returns `cost_usd` plus the hold, `max_cost_usd`. Media only. |
| `generate` | yes | Runs the generation, refusing above `max_cost_usd`. For speech the audio file is saved under `~/.martllm/output/` and its path returned. |

`list_models` and `get_model` work before any key exists, so a catalogue can be browsed first.

## What it is not

- **Not a proxy.** The hosted server at `https://api.martllm.com/mcp` is the other, remote option
  and needs no local process; this one exists for clients that can only start a command.
- **Not free.** MartLLM is prepaid, with a $5 minimum top-up and no free credit. Reading the
  catalogue and asking for a quote are free; a `generate` call spends balance.
- **Media only.** Chat models are listed in the catalogue but the tool schemas cover image, video,
  music and audio.

## Test

```bash
npm test
```

Eleven tests, no network: `fetch` is stubbed.

## Licence

MIT.
