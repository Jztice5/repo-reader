export type SourceType = "file" | "web";

export type ReadingMode = "silent" | "assistant" | "companion";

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
  chapters: ChapterRecord[];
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
  originalName?: string;
  originalBytes?: Buffer;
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
