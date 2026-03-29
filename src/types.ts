export interface Note {
  id: string;
  title: string;
  body: string;
  updated_time: number;
}

export interface Chunk {
  id: string;        // noteId + chunk index
  noteId: string;
  noteTitle: string;
  text: string;
  index: number;
}

export interface SearchHit {
  chunk: Chunk;
  score: number;
  rank?: number;
}
