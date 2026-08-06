import os from "node:os";
import path from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { RepoReaderError } from "./errors.js";
import type {
  BookRecord,
  Bookmark,
  ImportedBook,
  LibraryIndex,
  ReadingProgress,
} from "./types.js";
import { atomicWriteFile, makeBookId, sha256, slugify } from "./utils.js";

const DEFAULT_PROGRESS: Omit<ReadingProgress, "updatedAt"> = {
  chapterIndex: 0,
  pageIndex: 0,
  pageSize: 2000,
  mode: "silent",
};

function now(): string {
  return new Date().toISOString();
}

export function defaultDataRoot(): string {
  const configured = process.env.REPO_READER_DATA?.trim();
  if (configured && !configured.includes("${")) {
    return path.resolve(configured);
  }
  return path.join(os.homedir(), ".repo-reader");
}

export class LibraryStorage {
  readonly root: string;
  private readonly libraryPath: string;

  constructor(root = defaultDataRoot()) {
    this.root = path.resolve(root);
    this.libraryPath = path.join(this.root, "library.json");
  }

  async initialize(): Promise<void> {
    await mkdir(path.join(this.root, "books"), { recursive: true });
    try {
      await readFile(this.libraryPath, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
      await this.writeLibrary({ version: 1, books: [] });
    }
  }

  async listBooks(): Promise<BookRecord[]> {
    const library = await this.readLibrary();
    return [...library.books].sort((left, right) =>
      right.updatedAt.localeCompare(left.updatedAt),
    );
  }

  async resolveBook(idOrTitle: string): Promise<BookRecord> {
    const query = idOrTitle.trim().toLowerCase();
    const books = await this.listBooks();
    const exact = books.find(
      (book) =>
        book.id.toLowerCase() === query || book.title.toLowerCase() === query,
    );
    const partial = books.find((book) =>
      book.title.toLowerCase().includes(query),
    );
    const book = exact ?? partial;
    if (!book) {
      throw new RepoReaderError(
        "LIBRARY E404",
        `Book not found: ${idOrTitle}`,
        "call library_list to inspect imported books",
      );
    }
    return book;
  }

  async saveImportedBook(imported: ImportedBook): Promise<BookRecord> {
    if (imported.chapters.length === 0) {
      throw new RepoReaderError(
        "IMPORT E102",
        "No readable chapters were detected",
        "verify that the source contains selectable text",
      );
    }

    await this.initialize();
    const library = await this.readLibrary();
    const id = makeBookId(imported.title, imported.source.uri);
    const bookRoot = this.bookRoot(id);
    const chaptersRoot = path.join(bookRoot, "chapters");
    await mkdir(chaptersRoot, { recursive: true });

    const chapterRecords = [];
    for (let index = 0; index < imported.chapters.length; index += 1) {
      const chapter = imported.chapters[index];
      const ordinal = index + 1;
      const file = `${String(ordinal).padStart(5, "0")}-${slugify(chapter.title)}.txt`;
      await atomicWriteFile(path.join(chaptersRoot, file), chapter.text);
      chapterRecords.push({
        ordinal,
        title: chapter.title,
        file,
        characterCount: chapter.text.length,
        contentHash: sha256(chapter.text),
        sourceUrl: chapter.sourceUrl,
      });
    }

    if (imported.originalBytes && imported.originalName) {
      const sourceRoot = path.join(bookRoot, "source");
      await mkdir(sourceRoot, { recursive: true });
      await writeFile(
        path.join(sourceRoot, path.basename(imported.originalName)),
        imported.originalBytes,
      );
    }

    const timestamp = now();
    const existing = library.books.find((book) => book.id === id);
    const contentHash = sha256(
      chapterRecords.map((chapter) => chapter.contentHash).join(":"),
    );
    const record: BookRecord = {
      id,
      title: imported.title,
      author: imported.author,
      source: imported.source,
      contentHash,
      createdAt: existing?.createdAt ?? timestamp,
      updatedAt: timestamp,
      lastSyncAt: imported.source.type === "web" ? timestamp : undefined,
      load: {
        state: "ready",
        discoveredChapterCount:
          imported.discoveredChapterCount ?? imported.chapters.length,
        loadedChapterCount: imported.chapters.length,
      },
      chapters: chapterRecords,
    };

    library.books = [record, ...library.books.filter((book) => book.id !== id)];
    await atomicWriteFile(
      path.join(bookRoot, "metadata.json"),
      `${JSON.stringify(record, null, 2)}\n`,
    );
    await this.writeLibrary(library);

    if (!existing) {
      await this.writeProgress(id, {
        ...DEFAULT_PROGRESS,
        updatedAt: timestamp,
      });
    }
    return record;
  }

  async updateBook(record: BookRecord): Promise<void> {
    const library = await this.readLibrary();
    library.books = [
      record,
      ...library.books.filter((book) => book.id !== record.id),
    ];
    await atomicWriteFile(
      path.join(this.bookRoot(record.id), "metadata.json"),
      `${JSON.stringify(record, null, 2)}\n`,
    );
    await this.writeLibrary(library);
  }

  async appendChapters(
    book: BookRecord,
    chapters: ImportedBook["chapters"],
  ): Promise<BookRecord> {
    if (chapters.length === 0) {
      return book;
    }
    const chaptersRoot = path.join(this.bookRoot(book.id), "chapters");
    await mkdir(chaptersRoot, { recursive: true });
    const records = [...book.chapters];
    for (const chapter of chapters) {
      const ordinal = records.length + 1;
      const file = `${String(ordinal).padStart(5, "0")}-${slugify(chapter.title)}.txt`;
      await atomicWriteFile(path.join(chaptersRoot, file), chapter.text);
      records.push({
        ordinal,
        title: chapter.title,
        file,
        characterCount: chapter.text.length,
        contentHash: sha256(chapter.text),
        sourceUrl: chapter.sourceUrl,
      });
    }
    const updated: BookRecord = {
      ...book,
      chapters: records,
      contentHash: sha256(
        records.map((chapter) => chapter.contentHash).join(":"),
      ),
      updatedAt: now(),
      lastSyncAt: now(),
      load: {
        state: "ready",
        discoveredChapterCount:
          (book.load?.discoveredChapterCount ?? book.chapters.length) +
          chapters.length,
        loadedChapterCount: records.length,
      },
    };
    await this.updateBook(updated);
    return updated;
  }

  async readChapter(book: BookRecord, chapterIndex: number): Promise<string> {
    const chapter = book.chapters[chapterIndex];
    if (!chapter) {
      throw new RepoReaderError(
        "READER E404",
        `Chapter ${chapterIndex + 1} does not exist in ${book.title}`,
        `choose a chapter between 1 and ${book.chapters.length}`,
      );
    }
    return readFile(
      path.join(this.bookRoot(book.id), "chapters", chapter.file),
      "utf8",
    );
  }

  async readProgress(bookId: string): Promise<ReadingProgress> {
    const progressPath = path.join(this.bookRoot(bookId), "progress.json");
    try {
      return JSON.parse(
        await readFile(progressPath, "utf8"),
      ) as ReadingProgress;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
      const progress = { ...DEFAULT_PROGRESS, updatedAt: now() };
      await this.writeProgress(bookId, progress);
      return progress;
    }
  }

  async writeProgress(
    bookId: string,
    progress: ReadingProgress,
  ): Promise<void> {
    await atomicWriteFile(
      path.join(this.bookRoot(bookId), "progress.json"),
      `${JSON.stringify(progress, null, 2)}\n`,
    );
  }

  async addBookmark(bookId: string, bookmark: Bookmark): Promise<void> {
    const target = path.join(this.bookRoot(bookId), "bookmarks.jsonl");
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, `${JSON.stringify(bookmark)}\n`, { flag: "a" });
  }

  private bookRoot(bookId: string): string {
    return path.join(this.root, "books", bookId);
  }

  private async readLibrary(): Promise<LibraryIndex> {
    await this.initializeWithoutRecursion();
    return JSON.parse(await readFile(this.libraryPath, "utf8")) as LibraryIndex;
  }

  private async initializeWithoutRecursion(): Promise<void> {
    await mkdir(path.join(this.root, "books"), { recursive: true });
    try {
      await readFile(this.libraryPath, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
      await this.writeLibrary({ version: 1, books: [] });
    }
  }

  private async writeLibrary(library: LibraryIndex): Promise<void> {
    await atomicWriteFile(
      this.libraryPath,
      `${JSON.stringify(library, null, 2)}\n`,
    );
  }
}
