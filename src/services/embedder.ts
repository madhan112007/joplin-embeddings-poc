import { spawn, ChildProcess } from 'child_process';
import * as path from 'path';
import * as fs from 'fs';

let worker: ChildProcess | null = null;
let workerReadyPromise: Promise<void> | null = null;
let resolveWorkerReady: (() => void) | null = null;

let msgId = 0;
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
let lineBuffer = '';

let pluginDir = '';
let dataDir = '';

export function init(cacheDir: string, pluginDataDir: string) {
  pluginDir = cacheDir;
  dataDir = pluginDataDir;
}

function findNodeBin(): string {
  // If running inside Electron/Joplin, process.execPath is the Electron binary.
  // We need a plain Node.js binary instead.
  const ep = process.execPath.toLowerCase();
  if (!ep.includes('electron') && !ep.includes('joplin')) {
    return process.execPath; // already plain node
  }
  // Common locations — try each until one exists
  const candidates = [
    'C:\\Program Files\\nodejs\\node.exe',
    'C:\\Program Files (x86)\\nodejs\\node.exe',
    process.env['NODE_PATH'] || '',
    // nvm on Windows
    (process.env['NVM_HOME'] || '') + '\\node.exe',
    // node installed alongside npm in AppData
    (process.env['APPDATA'] || '') + '\\npm\\node.exe',
  ].filter(Boolean);

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  // Last resort: hope 'node' is on PATH
  return 'node';
}

function spawnWorker(): void {
  workerReadyPromise = new Promise<void>((resolve) => {
    resolveWorkerReady = resolve;
  });

  const workerPath = path.join(pluginDir, 'embedder-worker.js');
  const nodeModulesPath = path.join(pluginDir, 'node_modules');
  const nodeBin = findNodeBin();

  fs.appendFileSync(path.join(dataDir, 'rag-debug.txt'),
    `[parent] Spawning: nodeBin=${nodeBin} workerPath=${workerPath}\n`);

  worker = spawn(nodeBin, [workerPath, nodeModulesPath, dataDir], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  worker.stdout!.setEncoding('utf8');
  worker.stdout!.on('data', (chunk: string) => {
    lineBuffer += chunk;
    const lines = lineBuffer.split('\n');
    lineBuffer = lines.pop()!;
    for (const line of lines) {
      if (!line.trim()) continue;
      let msg: any;
      try { msg = JSON.parse(line); } catch { continue; }

      // Ready signal from worker
      if (msg.type === 'ready') {
        fs.appendFileSync(path.join(dataDir, 'rag-debug.txt'), '[parent] Worker ready\n');
        resolveWorkerReady?.();
        continue;
      }

      const p = pending.get(msg.id);  // msg.id is the numeric msgId echoed back
      if (!p) continue;
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error));
      else p.resolve(msg);
    }
  });

  worker.stderr!.setEncoding('utf8');
  worker.stderr!.on('data', (d: string) => {
    fs.appendFileSync(path.join(dataDir, 'rag-debug.txt'), `[worker stderr] ${d}`);
  });

  worker.on('error', (err) => {
    fs.appendFileSync(path.join(dataDir, 'rag-debug.txt'), `[parent] spawn error: ${err.message}\n`);
    pending.forEach(p => p.reject(err));
    pending.clear();
    worker = null;
    workerReadyPromise = null;
  });

  worker.on('exit', (code) => {
    fs.appendFileSync(path.join(dataDir, 'rag-debug.txt'), `[parent] Worker exited code=${code}\n`);
    worker = null;
    workerReadyPromise = null;
    if (pending.size > 0) {
      const err = new Error(`embedder-worker exited with code ${code}`);
      pending.forEach(p => p.reject(err));
      pending.clear();
    }
  });
}

async function getWorker(): Promise<ChildProcess> {
  if (!worker) spawnWorker();
  await workerReadyPromise;
  return worker!;
}

async function send(cmd: string, args: object = {}): Promise<any> {
  if (!pluginDir) throw new Error('embedder not initialized');
  const w = await getWorker();
  return new Promise((resolve, reject) => {
    const id = ++msgId;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`worker cmd "${cmd}" timed out after 120s`));
    }, 300_000); // 5 min — first ONNX inference can be slow on CPU
    pending.set(id, {
      resolve: (v) => { clearTimeout(timer); resolve(v); },
      reject:  (e) => { clearTimeout(timer); reject(e); },
    });
    // Send msgId as a separate field so it never collides with payload fields like chunk id
    w.stdin!.write(JSON.stringify({ msgId: id, cmd, ...args }) + '\n');
  });
}

export async function embed(text: string): Promise<number[]> {
  const res = await send('embed', { text });
  return res.vec;
}

export async function embedAndInsert(chunk: {
  id: string; noteId: string; noteTitle: string; text: string;
}): Promise<void> {
  await send('embedAndInsert', chunk);
}

export async function dbClear(): Promise<void> {
  await send('dbClear');
}

export async function dbInsert(chunk: {
  id: string; noteId: string; noteTitle: string; text: string; embedding: number[];
}): Promise<void> {
  await send('dbInsert', chunk);
}

export async function dbCount(): Promise<number> {
  const res = await send('dbCount');
  return res.count;
}

export async function dbAll(): Promise<{
  id: string; noteId: string; noteTitle: string; text: string; embedding: number[];
}[]> {
  const res = await send('dbAll');
  return res.rows;
}
