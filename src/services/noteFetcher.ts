import joplin from 'api';
import { Note } from '../types';

const PAGE_SIZE = 50;

export async function fetchAllNotes(): Promise<Note[]> {
  const notes: Note[] = [];
  let page = 1;
  let hasMore = true;

  while (hasMore) {
    const response = await joplin.data.get(['notes'], {
      fields: ['id', 'title', 'body', 'updated_time'],
      limit: PAGE_SIZE,
      page,
    });

    if (response.items && response.items.length > 0) {
      notes.push(...response.items as Note[]);
    }

    // Joplin returns has_more: true when there are more pages
    hasMore = response.has_more === true;
    page++;
  }

  return notes;
}
