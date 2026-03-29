import { Chunk } from '../types';

const CHUNK_SIZE = 400;   // target chars per chunk
const OVERLAP = 80;       // overlap chars between chunks

// Split markdown into logical blocks: headings, code fences, paragraphs
function splitIntoBlocks(text: string): string[] {
  const lines = text.split('\n');
  const blocks: string[] = [];
  let current: string[] = [];
  let inCodeFence = false;

  for (const line of lines) {
    const isFenceMarker = /^```/.test(line);

    if (isFenceMarker) {
      inCodeFence = !inCodeFence;
      current.push(line);
      // Close the fence as its own block
      if (!inCodeFence) {
        blocks.push(current.join('\n'));
        current = [];
      }
      continue;
    }

    if (inCodeFence) {
      current.push(line);
      continue;
    }

    // Heading starts a new block
    if (/^#{1,6}\s/.test(line)) {
      if (current.length > 0) {
        blocks.push(current.join('\n'));
      }
      current = [line];
      continue;
    }

    // Blank line flushes current block
    if (line.trim() === '') {
      if (current.length > 0) {
        blocks.push(current.join('\n'));
        current = [];
      }
      continue;
    }

    current.push(line);
  }

  if (current.length > 0) {
    blocks.push(current.join('\n'));
  }

  return blocks.filter(b => b.trim().length > 0);
}

// Pack blocks into chunks of ~CHUNK_SIZE chars with overlap
function packChunks(blocks: string[]): string[] {
  const chunks: string[] = [];
  let current = '';

  for (const block of blocks) {
    const candidate = current ? current + '\n\n' + block : block;

    if (candidate.length <= CHUNK_SIZE) {
      current = candidate;
    } else {
      if (current) {
        chunks.push(current);
        // Carry overlap from end of current into next chunk
        const overlap = current.slice(-OVERLAP);
        current = overlap + '\n\n' + block;
      } else {
        // Single block exceeds CHUNK_SIZE — split it hard
        let remaining = block;
        while (remaining.length > CHUNK_SIZE) {
          chunks.push(remaining.slice(0, CHUNK_SIZE));
          remaining = remaining.slice(CHUNK_SIZE - OVERLAP);
        }
        current = remaining;
      }
    }
  }

  if (current.trim()) {
    chunks.push(current);
  }

  return chunks;
}

export function chunkNote(noteId: string, noteTitle: string, body: string): Chunk[] {
  const blocks = splitIntoBlocks(body);
  const texts = packChunks(blocks);

  return texts.map((text, index) => ({
    id: `${noteId}__${index}`,
    noteId,
    noteTitle,
    text: text.trim(),
    index,
  }));
}
