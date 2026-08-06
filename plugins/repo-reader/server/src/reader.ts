import path from "node:path";
import { access } from "node:fs/promises";
import { RepoReaderError } from "./errors.js";
import { importEpubFile } from "./importers/epub.js";
import { importTextFile } from "./importers/text.js";
import {
  discoverPublicBook,
  fetchPublicChapter,
  importPublicUrl,
} from "./importers/web.js";
import { paginate } from "./pagination.js";
import { LibraryStorage } from "./storage.js";
import type {
  BookRecord,
  ImportedChapter,
  ReadingPage,
  ReadingProgress,
} from "./types.js";
import { bookLoadStatus } from "./types.js";
import { slugify } from "./utils.js";

const AUTO_SYNC_INTERVAL_MS = 6 * 60 * 60 * 1000;

function renderPage(page: Omit<ReadingPage, "display">): string {
  const pathLine = `repo://books/${slugify(page.book.title)}/chapters/chapter_${String(
    page.chapter.ordinal,
  ).padStart(4, "0")}/page_${String(page.pageIndex + 1).padStart(3, "0")}.md`;
  const paragraphs = page.text.split(/\n{2,}|\n/u).filter(Boolean);
  const width = Math.max(3, String(paragraphs.length).length);
  const body = paragraphs
    .map(
      (paragraph, index) =>
        `\`${String(index + 1).padStart(width, " ")} │\` ${paragraph}`,
    )
    .join("\n\n");
  const status = [
    `READ ${page.chapter.ordinal}/${page.book.chapters.length}`,
    `Page ${page.pageIndex + 1}/${page.pageCount}`,
    `${page.overallPercent}%`,
    page.mode,
  ].join("  |  ");
  return `\`${pathLine}\`\n\n${body}\n\n\`${status}\``;
}

function progressPercent(
  chapterIndex: number,
  chapterCount: number,
  pageIndex: number,
  pageCount: number,
): number {
  const completed = chapterIndex + (pageIndex + 1) / Math.max(1, pageCount);
  return Math.max(
    0,
    Math.min(100, Math.round((completed / chapterCount) * 100)),
  );
}

export class RepoReaderService {
  private readonly syncJobs = new Map<string, Promise<number>>();

  constructor(readonly storage: LibraryStorage) {}

  async initialize(): Promise<void> {
    await this.storage.initialize();
  }

  async listBooks(): Promise<
    Array<BookRecord & { progress: ReadingProgress }>
  > {
    const books = await this.storage.listBooks();
    return Promise.all(
      books.map(async (book) => ({
        ...book,
        progress: await this.storage.readProgress(book.id),
      })),
    );
  }

  async importFile(filePath: string): Promise<BookRecord> {
    const absolutePath = path.resolve(filePath);
    try {
      await access(absolutePath);
    } catch {
      throw new RepoReaderError(
        "IMPORT E100",
        `File not found: ${absolutePath}`,
        "provide an absolute path to a readable TXT, Markdown, or EPUB file",
      );
    }
    const imported =
      path.extname(absolutePath).toLowerCase() === ".epub"
        ? await importEpubFile(absolutePath)
        : await importTextFile(absolutePath);
    return this.storage.saveImportedBook(imported);
  }

  async importUrl(url: string, maximumChapters?: number): Promise<BookRecord> {
    return this.storage.saveImportedBook(
      await importPublicUrl(url, maximumChapters),
    );
  }

  async getBook(idOrTitle: string): Promise<BookRecord> {
    return this.storage.resolveBook(idOrTitle);
  }

  async open(
    idOrTitle?: string,
    chapterNumber?: number,
    pageNumber?: number,
  ): Promise<ReadingPage> {
    const books = await this.storage.listBooks();
    if (books.length === 0) {
      throw new RepoReaderError(
        "LIBRARY E_EMPTY",
        "The bookshelf is empty",
        "import a TXT, Markdown, EPUB, or permitted public URL first",
      );
    }
    const book = idOrTitle
      ? await this.storage.resolveBook(idOrTitle)
      : books[0];
    this.assertReady(book);
    const progress = await this.storage.readProgress(book.id);
    if (chapterNumber !== undefined) {
      progress.chapterIndex = Math.max(0, Math.round(chapterNumber) - 1);
      progress.pageIndex = 0;
    }
    if (pageNumber !== undefined) {
      progress.pageIndex = Math.max(0, Math.round(pageNumber) - 1);
    }
    this.scheduleSyncIfDue(book);
    return this.readAndSavePage(book, progress);
  }

  async next(idOrTitle?: string): Promise<ReadingPage> {
    let book = idOrTitle
      ? await this.storage.resolveBook(idOrTitle)
      : await this.mostRecentBook();
    this.assertReady(book);
    const progress = await this.storage.readProgress(book.id);
    const text = await this.storage.readChapter(book, progress.chapterIndex);
    const pages = paginate(text, progress.pageSize);

    if (progress.pageIndex + 1 < pages.length) {
      progress.pageIndex += 1;
      return this.readAndSavePage(book, progress);
    }
    if (progress.chapterIndex + 1 < book.chapters.length) {
      progress.chapterIndex += 1;
      progress.pageIndex = 0;
      return this.readAndSavePage(book, progress);
    }
    if (book.source.type === "web") {
      await this.sync(book.id, true);
      book = await this.storage.resolveBook(book.id);
      if (progress.chapterIndex + 1 < book.chapters.length) {
        progress.chapterIndex += 1;
        progress.pageIndex = 0;
        return this.readAndSavePage(book, progress);
      }
    }
    throw new RepoReaderError(
      "READER EOF",
      `You have reached the latest chapter of ${book.title}`,
      book.source.type === "web" ? "try book_sync later" : undefined,
    );
  }

  async previous(idOrTitle?: string): Promise<ReadingPage> {
    const book = idOrTitle
      ? await this.storage.resolveBook(idOrTitle)
      : await this.mostRecentBook();
    this.assertReady(book);
    const progress = await this.storage.readProgress(book.id);
    if (progress.pageIndex > 0) {
      progress.pageIndex -= 1;
      return this.readAndSavePage(book, progress);
    }
    if (progress.chapterIndex > 0) {
      progress.chapterIndex -= 1;
      const text = await this.storage.readChapter(book, progress.chapterIndex);
      progress.pageIndex = paginate(text, progress.pageSize).length - 1;
      return this.readAndSavePage(book, progress);
    }
    throw new RepoReaderError(
      "READER BOF",
      "Already at the beginning of the book",
    );
  }

  async goto(
    idOrTitle: string | undefined,
    chapterNumber: number,
    pageNumber = 1,
  ): Promise<ReadingPage> {
    return this.open(idOrTitle, chapterNumber, pageNumber);
  }

  async setPageSize(
    idOrTitle: string | undefined,
    pageSize: number,
  ): Promise<ReadingPage> {
    const book = idOrTitle
      ? await this.storage.resolveBook(idOrTitle)
      : await this.mostRecentBook();
    this.assertReady(book);
    const progress = await this.storage.readProgress(book.id);
    const safeSize = Math.max(300, Math.min(4000, Math.round(pageSize)));
    const approximateOffset = progress.pageIndex * progress.pageSize;
    progress.pageSize = safeSize;
    progress.pageIndex = Math.floor(approximateOffset / safeSize);
    return this.readAndSavePage(book, progress);
  }

  async addBookmark(
    idOrTitle: string | undefined,
    note?: string,
  ): Promise<void> {
    const book = idOrTitle
      ? await this.storage.resolveBook(idOrTitle)
      : await this.mostRecentBook();
    this.assertReady(book);
    const progress = await this.storage.readProgress(book.id);
    await this.storage.addBookmark(book.id, {
      createdAt: new Date().toISOString(),
      chapterIndex: progress.chapterIndex,
      pageIndex: progress.pageIndex,
      note: note?.trim() || undefined,
    });
  }

  async searchReadContent(
    idOrTitle: string | undefined,
    query: string,
    maximumResults = 6,
  ): Promise<Array<{ chapter: number; title: string; excerpt: string }>> {
    const book = idOrTitle
      ? await this.storage.resolveBook(idOrTitle)
      : await this.mostRecentBook();
    this.assertReady(book);
    const progress = await this.storage.readProgress(book.id);
    const normalizedQuery = query.trim().toLocaleLowerCase();
    if (!normalizedQuery) {
      throw new RepoReaderError("SEARCH E100", "Search query cannot be empty");
    }
    const results: Array<{ chapter: number; title: string; excerpt: string }> =
      [];
    for (
      let chapterIndex = 0;
      chapterIndex <= progress.chapterIndex && results.length < maximumResults;
      chapterIndex += 1
    ) {
      const readable = await this.readTextWithinProgress(
        book,
        progress,
        chapterIndex,
      );
      const lower = readable.toLocaleLowerCase();
      let offset = 0;
      while (results.length < maximumResults) {
        const match = lower.indexOf(normalizedQuery, offset);
        if (match < 0) {
          break;
        }
        results.push({
          chapter: chapterIndex + 1,
          title: book.chapters[chapterIndex].title,
          excerpt: readable
            .slice(Math.max(0, match - 100), match + query.length + 180)
            .replace(/\n+/gu, " ")
            .trim(),
        });
        offset = match + normalizedQuery.length;
      }
    }
    return results;
  }

  async agentContext(
    idOrTitle: string | undefined,
    query?: string,
  ): Promise<{ progressBoundary: string; excerpts: string[] }> {
    const book = idOrTitle
      ? await this.storage.resolveBook(idOrTitle)
      : await this.mostRecentBook();
    this.assertReady(book);
    const progress = await this.storage.readProgress(book.id);
    const progressBoundary = `Only chapters 1-${progress.chapterIndex + 1}, through page ${progress.pageIndex + 1} of the current chapter, are readable.`;
    if (query?.trim()) {
      const matches = await this.searchReadContent(book.id, query, 8);
      return {
        progressBoundary,
        excerpts: matches.map(
          (match) =>
            `[Chapter ${match.chapter}: ${match.title}] ${match.excerpt}`,
        ),
      };
    }
    const excerpts: string[] = [];
    const firstChapter = Math.max(0, progress.chapterIndex - 1);
    for (let index = firstChapter; index <= progress.chapterIndex; index += 1) {
      const readable = await this.readTextWithinProgress(book, progress, index);
      excerpts.push(
        `[Chapter ${index + 1}: ${book.chapters[index].title}] ${readable.slice(-2500)}`,
      );
    }
    return { progressBoundary, excerpts };
  }

  async sync(idOrTitle: string, force = false): Promise<number> {
    const book = await this.storage.resolveBook(idOrTitle);
    if (book.source.type !== "web") {
      throw new RepoReaderError(
        "SYNC E100",
        "Only web-imported books can be synchronized",
      );
    }
    if (!force && !this.isSyncDue(book)) {
      return 0;
    }
    const existingJob = this.syncJobs.get(book.id);
    if (existingJob) {
      return existingJob;
    }
    const job = this.performSync(book).finally(() =>
      this.syncJobs.delete(book.id),
    );
    this.syncJobs.set(book.id, job);
    return job;
  }

  private async performSync(book: BookRecord): Promise<number> {
    const discovery = await discoverPublicBook(book.source.uri);
    const known = new Set(
      book.chapters.map((chapter) => chapter.sourceUrl).filter(Boolean),
    );
    const missing = discovery.links.filter((link) => !known.has(link.url));
    const chapters: ImportedChapter[] = [];
    const waitMilliseconds = Number(
      process.env.REPO_READER_FETCH_DELAY_MS ?? 600,
    );
    for (let index = 0; index < missing.length; index += 1) {
      if (index > 0 && waitMilliseconds > 0) {
        await new Promise((resolve) => setTimeout(resolve, waitMilliseconds));
      }
      const chapter = await fetchPublicChapter(
        missing[index].title,
        missing[index].url,
      );
      if (chapter) {
        chapters.push(chapter);
      }
    }
    if (chapters.length > 0) {
      await this.storage.appendChapters(book, chapters);
    } else {
      await this.storage.updateBook({
        ...book,
        lastSyncAt: new Date().toISOString(),
      });
    }
    return chapters.length;
  }

  private scheduleSyncIfDue(book: BookRecord): void {
    if (book.source.type === "web" && this.isSyncDue(book)) {
      void this.sync(book.id).catch(() => undefined);
    }
  }

  private isSyncDue(book: BookRecord): boolean {
    if (!book.lastSyncAt) {
      return true;
    }
    return Date.now() - Date.parse(book.lastSyncAt) >= AUTO_SYNC_INTERVAL_MS;
  }

  private async mostRecentBook(): Promise<BookRecord> {
    const books = await this.storage.listBooks();
    if (books.length === 0) {
      throw new RepoReaderError("LIBRARY E_EMPTY", "The bookshelf is empty");
    }
    const withProgress = await Promise.all(
      books.map(async (book) => ({
        book,
        updatedAt: (await this.storage.readProgress(book.id)).updatedAt,
      })),
    );
    withProgress.sort((left, right) =>
      right.updatedAt.localeCompare(left.updatedAt),
    );
    return withProgress[0].book;
  }

  private assertReady(book: BookRecord): void {
    const load = bookLoadStatus(book);
    if (load.loadedChapterCount !== load.discoveredChapterCount) {
      throw new RepoReaderError(
        "IMPORT E201",
        "The full book load is incomplete",
        `loaded ${load.loadedChapterCount} of ${load.discoveredChapterCount} discovered chapters`,
      );
    }
  }

  private async readAndSavePage(
    book: BookRecord,
    progress: ReadingProgress,
  ): Promise<ReadingPage> {
    if (
      progress.chapterIndex < 0 ||
      progress.chapterIndex >= book.chapters.length
    ) {
      throw new RepoReaderError(
        "READER E404",
        `Chapter ${progress.chapterIndex + 1} does not exist`,
        `choose a chapter between 1 and ${book.chapters.length}`,
      );
    }
    const text = await this.storage.readChapter(book, progress.chapterIndex);
    const pages = paginate(text, progress.pageSize);
    progress.pageIndex = Math.max(
      0,
      Math.min(progress.pageIndex, pages.length - 1),
    );
    progress.updatedAt = new Date().toISOString();
    await this.storage.writeProgress(book.id, progress);
    const chapter = book.chapters[progress.chapterIndex];
    const base = {
      book,
      chapter,
      chapterIndex: progress.chapterIndex,
      pageIndex: progress.pageIndex,
      pageCount: pages.length,
      pageSize: progress.pageSize,
      mode: progress.mode,
      text: pages[progress.pageIndex],
      overallPercent: progressPercent(
        progress.chapterIndex,
        book.chapters.length,
        progress.pageIndex,
        pages.length,
      ),
    };
    return { ...base, display: renderPage(base) };
  }

  private async readTextWithinProgress(
    book: BookRecord,
    progress: ReadingProgress,
    chapterIndex: number,
  ): Promise<string> {
    const text = await this.storage.readChapter(book, chapterIndex);
    if (chapterIndex < progress.chapterIndex) {
      return text;
    }
    return paginate(text, progress.pageSize)
      .slice(0, progress.pageIndex + 1)
      .join("\n\n");
  }
}
