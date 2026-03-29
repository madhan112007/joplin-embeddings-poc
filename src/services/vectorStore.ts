import * as path from 'path';

let db: any = null;
let cacheDir = '';

export function initStore(pluginCacheDir: string) {
  cacheDir = pluginCacheDir;
}

function getDb(dataDir: string) {
  if (db) return db;
  const Database = require(path.join(cacheDir, 'node_modules', 'better-sqlite3'));
  const dbPath = path.join(dataDir, 'vectors.db');
  db = new Database(dbPath);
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
  return db;
}

function encodeVec(vec: number[]): Buffer {
  const buf = Buffer.allocUnsafe(vec.length * 4);
  for (let i = 0; i < vec.length; i++) buf.writeFloatLE(vec[i], i * 4);
  return buf;
}

function decodeVec(buf: Buffer): number[] {
  const vec: number[] = [];
  for (let i = 0; i < buf.length; i += 4) vec.push(buf.readFloatLE(i));
  return vec;
}

export function saveChunks(dataDir: string, chunks: { id: string; noteId: string; noteTitle: string; text: string; embedding: number[] }[]) {
  const db = getDb(dataDir);
  const insert = db.prepare(`
    INSERT OR REPLACE INTO chunks (id, note_id, note_title, text, embedding)
    VALUES (@id, @noteId, @noteTitle, @text, @embedding)
  `);
  const insertMany = db.transaction((items: typeof chunks) => {
    for (const c of items) {
      insert.run({ ...c, embedding: encodeVec(c.embedding) });
    }
  });
  insertMany(chunks);
}

export function getAllChunks(dataDir: string): { id: string; noteId: string; noteTitle: string; text: string; embedding: number[] }[] {
  const db = getDb(dataDir);
  const rows = db.prepare('SELECT id, note_id, note_title, text, embedding FROM chunks').all();
  return rows.map((r: any) => ({
    id: r.id,
    noteId: r.note_id,
    noteTitle: r.note_title,
    text: r.text,
    embedding: decodeVec(r.embedding),
  }));
}

export function clearChunks(dataDir: string) {
  getDb(dataDir).exec('DELETE FROM chunks');
}

export function chunkCount(dataDir: string): number {
  return getDb(dataDir).prepare('SELECT COUNT(*) as n FROM chunks').get().n;
}
