import joplin from 'api';
import { MenuItemLocation } from 'api/types';
import { fetchAllNotes } from './services/noteFetcher';
import { chunkNote } from './services/chunker';
import { embed, embedAndInsert, init as initEmbedder, dbClear, dbCount, dbAll } from './services/embedder';

let lastWorkerLog = '';
let indexing = false;

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot   += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB) + 1e-8);
}

joplin.plugins.register({
  onStart: async function () {
    const dataDir   = await joplin.plugins.dataDir();
    // plugin-data is at: .config/joplin-desktop/plugin-data/<id>
    // cache (where deploy.js puts node_modules + worker) is at: .config/joplin-desktop/cache/<id>
    // Derive cache dir by replacing 'plugin-data' with 'cache' in the dataDir path
    const pluginDir = dataDir.replace(/[/\\]plugin-data[/\\]/, '/cache/');

    require('fs').appendFileSync(dataDir + '/rag-debug.txt',
      `dataDir=${dataDir}\npluginDir=${pluginDir}\n`);

    initEmbedder(pluginDir, dataDir);

    const panel = await joplin.views.panels.create('rag_panel');

    await joplin.views.panels.setHtml(panel, `
      <div id="app">
        <h2>RAG PoC</h2>
        <button id="buildIndexBtn">Build Index</button>
        <hr>
        <input id="questionInput" type="text" placeholder="Ask a question..." />
        <button id="askBtn">Ask</button>
        <div id="answer"></div>
        <div id="sources"></div>
      </div>
    `);

    await joplin.views.panels.addScript(panel, './ui/panel.css');
    await joplin.views.panels.addScript(panel, './ui/panel.js');

    await joplin.views.panels.onMessage(panel, async (message: { type: string; payload?: any }) => {

      if (message.type === 'ping') {
        return { type: 'pong', payload: 'Plugin is alive!' };
      }

      if (message.type === 'buildIndex') {
        if (indexing) return { type: 'buildIndexResult', payload: 'Already indexing…' };
        indexing = true;
        lastWorkerLog = 'Loading model… (downloading ~30 MB on first run)';

        (async () => {
          try {
            const notes  = await fetchAllNotes();
            const chunks = notes.flatMap(n => chunkNote(n.id, n.title, n.body));
            await dbClear();
            for (let i = 0; i < chunks.length; i++) {
              lastWorkerLog = `Embedding chunk ${i + 1}/${chunks.length}…`;
              await embedAndInsert(chunks[i]);
            }
            const count = await dbCount();
            lastWorkerLog = `Done: ${notes.length} notes → ${count} chunks stored.`;
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            lastWorkerLog = `Error: ${msg}`;
          } finally {
            indexing = false;
          }
        })();

        return { type: 'buildIndexResult', payload: 'started' };
      }

      if (message.type === 'getStatus') {
        return { type: 'statusResult', payload: lastWorkerLog };
      }

      if (message.type === 'askQuestion') {
        const question: string = message.payload || '';
        if (!question.trim()) {
          return { type: 'askResult', payload: { answer: 'Please enter a question.', sources: [] } };
        }
        try {
          const queryVec = await embed(question);
          const allChunks = await dbAll();

          if (allChunks.length === 0) {
            return { type: 'askResult', payload: { answer: 'Index is empty. Build the index first.', sources: [] } };
          }

          // Score all chunks by cosine similarity and take top 3
          const scored = allChunks
            .map(c => ({ ...c, score: cosineSimilarity(queryVec, c.embedding) }))
            .sort((a, b) => b.score - a.score)
            .slice(0, 3);

          const context = scored.map((c, i) =>
            `[${i + 1}] (${c.noteTitle})\n${c.text}`
          ).join('\n\n---\n\n');

          const answer =
            `Top ${scored.length} relevant chunks for: "${question}"\n\n` + context;

          const sources = [...new Set(scored.map(c => c.noteTitle))];

          return { type: 'askResult', payload: { answer, sources } };
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          return { type: 'askResult', payload: { answer: `Error: ${msg}`, sources: [] } };
        }
      }

      return { type: 'error', payload: `Unknown message type: ${message.type}` };
    });

    await joplin.commands.register({
      name: 'toggleRagPanel',
      label: 'Toggle RAG Panel',
      execute: async () => {
        const visible = await joplin.views.panels.visible(panel);
        await joplin.views.panels.show(panel, !visible);
      },
    });

    await joplin.views.menus.create('ragMenu', 'RAG', [
      { commandName: 'toggleRagPanel' },
    ], MenuItemLocation.Tools);
  },
});
