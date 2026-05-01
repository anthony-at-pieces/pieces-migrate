# pieces-migrate

**Export and replay Pieces memories between MCP endpoints.**

v1 is a **structured memory replay / import** tool. It is **not** a lossless database migration: target-side IDs differ, and content is normalized through `create_pieces_memory`. See [Non-goals](#non-goals).

---

## Requirements

- **Node.js 18+** ([nodejs.org](https://nodejs.org/) — LTS recommended)
- Reachable **Pieces MCP** URLs (see [Networking](#networking))
- Source and target must expose the tools listed under [Endpoint requirements](#endpoint-requirements)

Works on **Windows, macOS, and Linux**.

---

## Install (one command)

Pick **one** of the following.

### From GitHub (recommended until published to npm)

```bash
npm install -g github:anthony-at-pieces/pieces-migrate
```

This clones the repo, runs the build (`prepare` script), and installs the `pieces-migrate` CLI globally.

### From npm (after the package is published)

```bash
npm install -g pieces-migrate
```

Run without a global install:

```bash
npx pieces-migrate --help
```

### From a clone (contributors)

```bash
git clone https://github.com/anthony-at-pieces/pieces-migrate.git
cd pieces-migrate
npm install
npm run build
npm link   # optional: puts `pieces-migrate` on your PATH
```

---

## Quick start

Probe an endpoint (reads capabilities and missing tools):

```bash
pieces-migrate probe --url http://localhost:39300/model_context_protocol/2025-03-26/mcp
```

Dry-run migration for the last week (no writes to target):

```bash
pieces-migrate plan \
  --source-url http://SOURCE:39300/model_context_protocol/2025-03-26/mcp \
  --target-url http://TARGET:39300/model_context_protocol/2025-03-26/mcp \
  --mode summaries \
  --last week \
  --out-manifest ./pieces-migrate-plan.json
```

Run a real migration:

```bash
pieces-migrate run \
  --source-url http://SOURCE:39300/model_context_protocol/2025-03-26/mcp \
  --target-url http://TARGET:39300/model_context_protocol/2025-03-26/mcp \
  --mode summaries \
  --from 2026-04-01T00:00:00Z \
  --to 2026-04-30T23:59:59Z \
  --out-manifest ./pieces-migrate-run.json
```

Resume after a partial run:

```bash
pieces-migrate resume --manifest ./pieces-migrate-run.json
```

---

## Commands

| Command | Purpose |
|--------|---------|
| `pieces-migrate run` | Full migration (extract → transform → `create_pieces_memory`) |
| `pieces-migrate plan` | Same flags as `run`, forces `--dry-run` (no target writes) |
| `pieces-migrate probe` | Connect, list tools, classify read/write capability |
| `pieces-migrate list-tools` | Print tool names from an endpoint |
| `pieces-migrate resume` | Continue from a manifest file |

---

## CLI reference (`run` / `plan`)

### Required

| Flag | Description |
|------|-------------|
| `--source-url <url>` | Full MCP URL (scheme, host, port, path) |
| `--target-url <url>` | Full MCP URL for the destination |

### Time window (choose one style)

**Absolute (ISO-8601):**

| Flag | Description |
|------|-------------|
| `--from <iso>` | Window start |
| `--to <iso>` | Window end |

**Relative:**

| Flag | Description |
|------|-------------|
| `--last <period>` | `week`, `month`, `7d`, or `30d` |
| `--timezone <iana>` | Time zone for relative math (default: `UTC`) |

### Mode & scope

| Flag | Description |
|------|-------------|
| `--mode summaries\|events\|annotations` | Migration mode (default: `summaries`) |
| `--annotation-type <type>` | Filter in `annotations` mode |
| `--limit <n>` | Max items to process |
| `--batch-size <n>` | Batch size for snapshot tools (default: `25`) |

### Safety & idempotency

| Flag | Description |
|------|-------------|
| `--dry-run` | Transform only; no `create_pieces_memory` calls |
| `--resume <manifest.json>` | Resume using URLs / mode / window stored in the manifest |
| `--dedupe off\|source-id\|content-hash` | Duplicate detection (default: `source-id`) |
| `--skip-existing` | Skip rows already completed in the manifest |
| `--overwrite-policy skip\|append-note\|rewrite` | How to handle duplicates (default: `skip`) |

### Output

| Flag | Description |
|------|-------------|
| `--out-manifest <path>` | Deterministic JSON manifest (also used for resume) |
| `--out-report <path>` | JSON report (manifest + stats) |
| `--format text\|json` | Console output style |

### Transport & auth

| Flag | Description |
|------|-------------|
| `--source-header 'Name: Value'` | Extra header for source (repeatable) |
| `--target-header 'Name: Value'` | Extra header for target (repeatable) |
| `--timeout <seconds>` | HTTP timeout (default: `120`) |
| `--allow-http` | Allow plain HTTP to **non-localhost / non-private** hosts (required for those URLs) |

### Other

| Flag | Description |
|------|-------------|
| `--project-path <path>` | Optional absolute project path passed to `create_pieces_memory` |
| `--verbose` | More logging |
| `--debug` | Avoid redacting content in logs (verbose / sensitive) |

### `probe`

| Flag | Description |
|------|-------------|
| `--url <url>` | MCP endpoint to inspect |
| `--header 'Name: Value'` | Repeatable |
| `--timeout`, `--allow-http`, `--format` | Same ideas as above |

### `resume`

| Flag | Description |
|------|-------------|
| `--manifest <path>` | Manifest from a previous run |
| `--out-manifest <path>` | Override output manifest path (defaults to same file as `--manifest`) |
| `--dry-run` | Replay transforms without writes |

---

## Supported MCP transports

| Transport | Status |
|-----------|--------|
| **Streamable HTTP** (`…/2025-03-26/mcp`) | **Required / default** — tried first |
| **Legacy SSE** (`…/2024-11-05/sse`) | **Optional** — used when the URL path suggests SSE, or when streamable HTTP fails |

---

## Endpoint requirements

### Source

Must support enough of (depending on `--mode`):

| Mode | Typical tools |
|------|----------------|
| `summaries` | `material_identifiers`, `workstream_summaries_batch_snapshot`, `annotations_batch_snapshot` |
| `events` | `material_identifiers`, `workstream_events_batch_snapshot` |
| `annotations` | `material_identifiers`, `annotations_batch_snapshot` |

Optional tools (richer behavior upstream): `workstream_events_batch_snapshot`, `annotation_snapshot`, `extract_temporal_range` — not required by this CLI.

### Target

Must support:

- `create_pieces_memory`

Use `pieces-migrate probe` to see exact gaps.

---

## Migration modes

| Mode | Behavior |
|------|----------|
| **`summaries`** (default) | Workstream summaries + hydrated annotations (`SUMMARY`, `DESCRIPTION`, etc.). Best default signal-to-noise. |
| **`events`** | Workstream events as memories — high volume, forensic-style. |
| **`annotations`** | Annotations in the time window; optional `--annotation-type`. |

---

## Manifest & deduplication

Runs produce a JSON manifest (`--out-manifest`) with stable fields such as:

- `runId`, `sourceUrl`, `targetUrl`, `mode`, `window`, `dedupe`
- `items[]` with `sourceId`, `contentHash`, `status`, optional `targetWriteFingerprint`, `error`

**Statuses** include: `planned`, `read`, `transformed`, `written`, `skipped_duplicate`, `failed_read`, `failed_transform`, `failed_write`.

**Dedupe:**

- **`source-id`** (default): stable identity from source material id + manifest context.
- **`content-hash`**: hash of normalized markdown + timestamps + source ids.
- **`off`**: no duplicate skipping.

Resume skips items already **`written`** or **`skipped_duplicate`**, then re-extracts from the source for the manifest time window.

---

## Security & privacy

- Memory bodies are **not** logged in full unless you use **`--debug`**.
- **HTTPS** is preferred. Plain **`http:`** to the public internet is **blocked** unless you pass **`--allow-http`** (localhost and RFC1918 private addresses are allowed without it).
- Use **`--source-header` / `--target-header`** for bearer tokens or gateway headers.

---

## Networking

- **WSL / Docker / VM localhost bridging** is out of scope — use host-accessible URLs from where Node runs.
- Ensure firewalls allow outbound HTTP(S) to both MCP endpoints.

---

## Observability

Console summary (text mode): scanned, transformed, written, skipped duplicates, failures, elapsed time.

**`--out-report`** writes JSON suitable for CI or ticketing.

---

## Non-goals

- Lossless DB-level migration
- Preserving every original internal UUID on the target
- Perfect reconstruction of every low-level relationship
- Automatic fixing of Windows/WSL localhost routing

---

## Troubleshooting

| Issue | What to try |
|-------|----------------|
| `Refusing plain HTTP…` | Use HTTPS, use localhost/private URL, or add `--allow-http`. |
| `missing tools for … mode` | Run `pieces-migrate probe --url <source>` and install/configure Pieces MCP so tools exist. |
| Empty extraction | Confirm time window (`--from`/`--to` or `--last`) and that the source has data in range. |
| Batch / schema errors | Upstream MCP may use different JSON shapes; batch calls try several parameter names but may need alignment with your server version. |

---

## Development

```bash
npm install
npm run build
npm run dev -- --help    # tsx src/cli/main.ts
```

---

## License

MIT — see [LICENSE](./LICENSE).

---

## Disclaimer

This tool performs **structured memory replay** between MCP endpoints. Behavior depends on the Pieces MCP server version and the data it returns; always validate with **`plan`** / **`dry-run`** before large migrations.
