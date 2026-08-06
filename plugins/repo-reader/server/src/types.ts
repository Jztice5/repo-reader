export type SourceType = "file" | "web";

export type ReadingMode = "silent" | "assistant" | "companion";

export type BookLoadState = "ready" | "syncing";

export interface BookSource {
  type: SourceType;
  uri: string;
}

export interface ChapterRecord {
  ordinal: number;
  title: string;
  file: string;
  characterCount: number;
  contentHash: string;
  sourceUrl?: string;
}

export interface BookRecord {
  id: string;
  title: string;
  author?: string;
  source: BookSource;
  contentHash: string;
  createdAt: string;
  updatedAt: string;
  lastSyncAt?: string;
  load?: BookLoadStatus;
  chapters: ChapterRecord[];
}

export interface BookLoadStatus {
  state: BookLoadState;
  discoveredChapterCount: number;
  loadedChapterCount: number;
}

export interface LibraryIndex {
  version: 1;
  books: BookRecord[];
}

export interface ReadingProgress {
  chapterIndex: number;
  pageIndex: number;
  pageSize: number;
  mode: ReadingMode;
  updatedAt: string;
}

export interface ImportedChapter {
  title: string;
  text: string;
  sourceUrl?: string;
}

export interface ImportedBook {
  title: string;
  author?: string;
  source: BookSource;
  chapters: ImportedChapter[];
  discoveredChapterCount?: number;
  originalName?: string;
  originalBytes?: Buffer;
}

export function bookLoadStatus(book: BookRecord): BookLoadStatus {
  return (
    book.load ?? {
      state: "ready",
      discoveredChapterCount: book.chapters.length,
      loadedChapterCount: book.chapters.length,
    }
  );
}

export interface ReadingPage {
  book: BookRecord;
  chapter: ChapterRecord;
  chapterIndex: number;
  pageIndex: number;
  pageCount: number;
  pageSize: number;
  mode: ReadingMode;
  text: string;
  display: string;
  overallPercent: number;
}

export interface Bookmark {
  createdAt: string;
  chapterIndex: number;
  pageIndex: number;
  note?: string;
}
