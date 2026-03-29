// Runs as a child process in plain Node.js (not Electron)

const nodeModulesPath = process.argv[2] || require('path').join(__dirname, 'node_modules');
const dataDir = process.argv[3] || __dirname;

process.on('uncaughtException', (err) => {
  process.stderr.write('[worker] uncaughtException: ' + err.message + '\n' + err.stack + '\n');
  process.exit(1);
});
process.on('unhandledRejection', (reason) => {
  process.stderr.write('[worker] unhandledRejection: ' + String(reason) + '\n');
  process.exit(1);
});

const path = require('path');
const fs   = require('fs');

// ── stdin: start buffering IMMEDIATELY so no messages are lost ──────────────
process.stdin.setEncoding('utf8');
process.stdin.resume();
let stdinBuf = '';
const msgQueue = [];
let modelReady = false;

process.stdin.on('data', (chunk) => {
  stdinBuf += chunk;
  const lines = stdinBuf.split('\n');
  stdinBuf = lines.pop() || '';
  for (const line of lines) {
    if (!line.trim()) continue;
    let msg;
    try { msg = JSON.parse(line); } catch (e) {
      process.stderr.write('[worker] JSON parse error: ' + e.message + '\n');
      continue;
    }
    process.stderr.write('[worker] queued cmd=' + msg.cmd + ' id=' + msg.id + '\n');
    msgQueue.push(msg);
    if (modelReady) drainQueue();
  }
});
process.stdin.on('end', () => process.exit(0));

// ── Load better-sqlite3 ──────────────────────────────────────────────────────
let Database;
try {
  Database = require(path.join(nodeModulesPath, 'better-sqlite3'));
} catch (e) {
  process.stderr.write('[worker] better-sqlite3 load failed: ' + e.message + '\n');
  process.exit(1);
}

const dbPath = path.join(dataDir, 'vectors.db');
process.stderr.write('[worker] Opening DB: ' + dbPath + '\n');
let db;
try {
  db = new Database(dbPath);
} catch (e) {
  process.stderr.write('[worker] DB open failed: ' + e.message + '\n');
  process.exit(1);
}
db.exec(`
  CREATE TABLE IF NOT EXISTS chunks (
    id TEXT PRIMARY KEY,
    note_id TEXT NOT NULL,
    note_title TEXT NOT NULL,
    text TEXT NOT NULL,
    embedding BLOB NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_note_id ON chunks(note_id);
`);
const insertStmt = db.prepare(`INSERT OR REPLACE INTO chunks (id,note_id,note_title,text,embedding) VALUES (@id,@noteId,@noteTitle,@text,@embedding)`);
const clearStmt  = db.prepare('DELETE FROM chunks');
const countStmt  = db.prepare('SELECT COUNT(*) as n FROM chunks');
const allStmt    = db.prepare('SELECT id,note_id,note_title,text,embedding FROM chunks');

function encodeVec(vec) {
  const buf = Buffer.allocUnsafe(vec.length * 4);
  for (let i = 0; i < vec.length; i++) buf.writeFloatLE(vec[i], i * 4);
  return buf;
}
function decodeVec(buf) {
  const vec = [];
  for (let i = 0; i < buf.length; i += 4) vec.push(buf.readFloatLE(i));
  return vec;
}

// ── Load @huggingface/transformers ───────────────────────────────────────────
let pipeline, env;
try {
  ({ pipeline, env } = require(path.join(nodeModulesPath, '@huggingface/transformers')));
} catch (e) {
  process.stderr.write('[worker] transformers load failed: ' + e.message + '\n');
  process.exit(1);
}
env.cacheDir = path.join(dataDir, 'hf-cache');
env.allowLocalModels = true;
env.allowRemoteModels = true;

let embedder = null;
process.stderr.write('[worker] Loading model...\n');

pipeline('feature-extraction', 'Xenova/bge-small-en-v1.5', { dtype: 'fp32' })
  .then((pipe) => {
    embedder = pipe;
    modelReady = true;
    process.stderr.write('[worker] Model ready\n');
    process.stdout.write(JSON.stringify({ id: 0, type: 'ready' }) + '\n');
    drainQueue();
  })
  .catch((err) => {
    process.stderr.write('[worker] Model load failed: ' + err.message + '\n');
    process.exit(1);
  });

// ── Message handlers ─────────────────────────────────────────────────────────
const handlers = {
  async embedAndInsert({ id, noteId, noteTitle, text }) {
    process.stderr.write('[worker] embedAndInsert start id=' + id + '\n');
    const out = await embedder(text, { pooling: 'mean', normalize: true });
    const vec = Array.from(out.data);
    insertStmt.run({ id, noteId, noteTitle, text, embedding: encodeVec(vec) });
    process.stderr.write('[worker] embedAndInsert done id=' + id + '\n');
    return { ok: true };
  },
  async embed({ text }) {
    const out = await embedder(text, { pooling: 'mean', normalize: true });
    return { vec: Array.from(out.data) };
  },
  async dbClear() {
    clearStmt.run();
    return { ok: true };
  },
  async dbInsert({ id, noteId, noteTitle, text, embedding }) {
    insertStmt.run({ id, noteId, noteTitle, text, embedding: encodeVec(embedding) });
    return { ok: true };
  },
  async dbCount() {
    return { count: countStmt.get().n };
  },
  async dbAll() {
    const rows = allStmt.all().map(r => ({
      id: r.id, noteId: r.note_id, noteTitle: r.note_title,
      text: r.text, embedding: decodeVec(r.embedding),
    }));
    return { rows };
  },
};

function drainQueue() {
  while (msgQueue.length > 0) {
    const msg = msgQueue.shift();
    const handler = handlers[msg.cmd];
    if (!handler) {
      process.stdout.write(JSON.stringify({ id: msg.id, error: 'unknown cmd: ' + msg.cmd }) + '\n');
      continue;
    }
    handler(msg)
      .then(result => {
        process.stderr.write('[worker] cmd=' + msg.cmd + ' msgId=' + msg.msgId + ' ok\n');
        process.stdout.write(JSON.stringify({ id: msg.msgId, ...result }) + '\n');
      })
      .catch(err => {
        process.stderr.write('[worker] cmd=' + msg.cmd + ' msgId=' + msg.msgId + ' err=' + err.message + '\n');
        process.stdout.write(JSON.stringify({ id: msg.msgId, error: err.message }) + '\n');
      });
  }
}
