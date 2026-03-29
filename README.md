# joplin-embeddings-poc

A proof-of-concept Joplin plugin that implements local-first semantic search (RAG) over your notes using on-device embeddings — no external API, no cloud, everything runs on your machine.

Built as part of a GSoC proposal for adding RAG-based search to Joplin.

---

## What it does

1. **Build Index** — fetches all your notes, splits them into chunks, embeds each chunk using a local transformer model, and stores the vectors in a SQLite database inside the plugin data directory.
2. **Ask a question** — embeds your query with the same model, scores all stored chunks by cosine similarity, and returns the top 3 most relevant chunks along with their source note titles.

---

## Architecture

```
Joplin Plugin (Electron)
│
├── src/index.ts          — plugin entry point, panel message handler, cosine search
├── src/services/
│   ├── noteFetcher.ts    — fetches all notes via Joplin data API
│   ├── chunker.ts        — splits markdown into overlapping chunks (~400 chars)
│   └── embedder.ts       — IPC client that talks to the worker process
│
└── src/embedder-worker.js  — plain Node.js child process (not Electron)
    ├── @huggingface/transformers  — runs Xenova/bge-small-en-v1.5 via ONNX
    └── better-sqlite3             — stores embeddings as BLOBs in vectors.db
```

### Why a child process?

Joplin runs plugins inside Electron. Native Node.js binaries like `better-sqlite3` and `@huggingface/transformers` (ONNX runtime) are compiled against a specific Node.js ABI and cannot be loaded directly inside Electron without recompilation.

The solution: spawn a **plain Node.js child process** that runs outside Electron's ABI. The plugin communicates with it over stdin/stdout using newline-delimited JSON. This is the key architectural insight this PoC validates.

### Embedding model

- Model: `Xenova/bge-small-en-v1.5` (~30 MB, downloads on first run)
- Runtime: `@huggingface/transformers` (ONNX, CPU, fp32)
- Dimensions: 384
- Cached at: `plugin-data/io.github.rag-poc/hf-cache/`

### Vector storage

- Database: SQLite via `better-sqlite3`
- Embeddings stored as raw float32 BLOBs
- Similarity: cosine similarity computed in JavaScript at query time
- No sqlite-vec extension used (see open questions below)

---

## What this PoC proves

| Claim | Status |
|---|---|
| `better-sqlite3` loads inside a Joplin plugin | ✅ Confirmed — 45 chunks stored across 8 notes |
| `@huggingface/transformers` runs on plain Node.js child process | ✅ Confirmed |
| Child process IPC (stdin/stdout JSON) works reliably from a Joplin plugin | ✅ Confirmed |
| Semantic search returns relevant chunks | ✅ Working end-to-end |
| `sqlite-vec` via `db.loadExtension()` works inside a Joplin plugin | ❓ Not tested — open question |

---

## Open questions

- **sqlite-vec**: The proposal mentions sqlite-vec for efficient ANN vector search. Whether `db.loadExtension()` is permitted inside a Joplin plugin sandbox has not been tested. The current implementation uses JavaScript cosine similarity over all chunks, which works for small note collections but does not scale. This will be tested explicitly in the next iteration.

---

## Prerequisites

- [Node.js](https://nodejs.org/) (v18+) installed at the system level
- [Joplin desktop](https://joplinapp.org/) (v2.13+)

## Build & Deploy

```bash
# Install dependencies
npm install

# Build
npm run build

# Deploy to Joplin plugin cache (Windows path hardcoded in deploy.js)
node deploy.js
```

Then restart Joplin. The plugin appears under **Tools → RAG**.

## Usage

1. Open the RAG panel via **Tools → RAG → Toggle RAG Panel**
2. Click **Build Index** — on first run the model downloads (~30 MB), then all notes are embedded. Status updates every 1.5 seconds.
3. Type a question and click **Ask** — returns the top 3 relevant chunks with source note titles.

---

## Project structure

```
src/
  index.ts                 — plugin entry, search logic
  embedder-worker.js       — child process: embedding + SQLite
  services/
    chunker.ts             — markdown-aware chunker with overlap
    embedder.ts            — IPC client (spawn + msgId protocol)
    noteFetcher.ts         — Joplin data API pagination
    vectorStore.ts         — (unused in current build, kept for reference)
  types.ts
  ui/
    panel.html / panel.js / panel.css
api/                       — local Joplin API type stubs
```

---

## Known limitations

- Cosine search loads all chunks into memory — fine for hundreds of notes, not for thousands
- No LLM integration yet — returns raw chunk text, not a generated answer
- `sqlite-vec` not yet tested inside the plugin environment
- Node.js binary path in `embedder.ts` falls back to common Windows locations; may need adjustment on other setups
