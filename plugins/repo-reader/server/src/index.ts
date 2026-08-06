#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { diagnosticFrom } from "./errors.js";
import { RepoReaderService } from "./reader.js";
import { LibraryStorage } from "./storage.js";
import { bookLoadStatus } from "./types.js";

type ToolPayload = Record<string, unknown>;

function success(payload: ToolPayload, text?: string) {
  return {
    content: [
      { type: "text" as const, text: text ?? JSON.stringify(payload, null, 2) },
    ],
    structuredContent: payload,
  };
}

function failure(error: unknown) {
  return {
    content: [{ type: "text" as const, text: diagnosticFrom(error) }],
    isError: true,
  };
}

async function safely<T extends ToolPayload>(
  operation: () => Promise<T>,
  text?: (value: T) => string,
) {
  try {
    const value = await operation();
    return success(value, text?.(value));
  } catch (error) {
    return failure(error);
  }
}

async function main(): Promise<void> {
  const storage = new LibraryStorage();
  const reader = new RepoReaderService(storage);
  await reader.initialize();

  const server = new McpServer({ name: "repo-reader", version: "0.1.0" });

  server.registerTool(
    "library_list",
    {
      title: "List Repo Reader bookshelf",
      description: "List imported books and their local reading progress.",
      inputSchema: {},
      annotations: { readOnlyHint: true, destructiveHint: false },
    },
    async () =>
      safely(async () => {
        const books = await reader.listBooks();
        return {
          books: books.map((book) => ({
            id: book.id,
            title: book.title,
            author: book.author,
            sourceType: book.source.type,
            chapters: book.chapters.length,
            discoveredChapters: bookLoadStatus(book).discoveredChapterCount,
            loadedChapters: bookLoadStatus(book).loadedChapterCount,
            loadState: bookLoadStatus(book).state,
            currentChapter: book.progress.chapterIndex + 1,
            currentPage: book.progress.pageIndex + 1,
            pageSize: book.progress.pageSize,
            mode: book.progress.mode,
            updatedAt: book.updatedAt,
          })),
        };
      }),
  );

  server.registerTool(
    "book_import_file",
    {
      title: "Import a local novel",
      description:
        "Import an absolute TXT, Markdown, or DRM-free EPUB file into the local bookshelf.",
      inputSchema: {
        path: z.string().min(1).describe("Absolute local file path"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async ({ path }) =>
      safely(async () => {
        const book = await reader.importFile(path);
        return {
          bookId: book.id,
          title: book.title,
          chapters: book.chapters.length,
          discoveredChapters: bookLoadStatus(book).discoveredChapterCount,
          loadedChapters: bookLoadStatus(book).loadedChapterCount,
          loadState: bookLoadStatus(book).state,
        };
      }),
  );

  server.registerTool(
    "book_import_url",
    {
      title: "Import a public web novel",
      description:
        "Import every discovered chapter from a permitted public HTTP(S) chapter or table-of-contents page without bypassing access controls. Set maximumChapters only to limit the import.",
      inputSchema: {
        url: z.string().url(),
        maximumChapters: z.number().int().min(1).max(10_000).optional(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: true,
      },
    },
    async ({ url, maximumChapters }) =>
      safely(async () => {
        const book = await reader.importUrl(url, maximumChapters);
        return {
          bookId: book.id,
          title: book.title,
          chapters: book.chapters.length,
          discoveredChapters: bookLoadStatus(book).discoveredChapterCount,
          loadedChapters: bookLoadStatus(book).loadedChapterCount,
          loadState: bookLoadStatus(book).state,
        };
      }),
  );

  server.registerTool(
    "book_sync",
    {
      title: "Synchronize a web novel",
      description:
        "Check a web-imported book for new chapters and fetch only unseen chapter URLs.",
      inputSchema: { book: z.string().min(1) },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: true,
      },
    },
    async ({ book }) =>
      safely(async () => {
        const addedChapters = await reader.sync(book, true);
        const updated = await reader.getBook(book);
        return { addedChapters, loadState: bookLoadStatus(updated).state };
      }),
  );

  const optionalBook = z.string().min(1).optional();

  server.registerTool(
    "reader_open",
    {
      title: "Open or resume a book",
      description:
        "Open the latest book or a named book at its saved position, optionally jumping to a chapter and page.",
      inputSchema: {
        book: optionalBook,
        chapter: z.number().int().min(1).optional(),
        page: z.number().int().min(1).optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async ({ book, chapter, page }) =>
      safely(
        async () => {
          const result = await reader.open(book, chapter, page);
          return {
            display: result.display,
            bookId: result.book.id,
            chapter: result.chapter.ordinal,
            page: result.pageIndex + 1,
            pageCount: result.pageCount,
            mode: result.mode,
          };
        },
        (value) => value.display as string,
      ),
  );

  server.registerTool(
    "reader_next",
    {
      title: "Read the next page",
      description:
        "Advance one page, crossing chapter boundaries automatically.",
      inputSchema: { book: optionalBook },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async ({ book }) =>
      safely(
        async () => {
          const result = await reader.next(book);
          return { display: result.display, bookId: result.book.id };
        },
        (value) => value.display as string,
      ),
  );

  server.registerTool(
    "reader_previous",
    {
      title: "Read the previous page",
      description:
        "Move one page backward, crossing chapter boundaries automatically.",
      inputSchema: { book: optionalBook },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async ({ book }) =>
      safely(
        async () => {
          const result = await reader.previous(book);
          return { display: result.display, bookId: result.book.id };
        },
        (value) => value.display as string,
      ),
  );

  server.registerTool(
    "reader_goto",
    {
      title: "Jump to a chapter",
      description: "Jump to a one-based chapter and optional page.",
      inputSchema: {
        book: optionalBook,
        chapter: z.number().int().min(1),
        page: z.number().int().min(1).default(1),
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async ({ book, chapter, page }) =>
      safely(
        async () => {
          const result = await reader.goto(book, chapter, page);
          return { display: result.display, bookId: result.book.id };
        },
        (value) => value.display as string,
      ),
  );

  server.registerTool(
    "reader_set_page_size",
    {
      title: "Set reading page length",
      description:
        "Set the approximate page length between 300 and 4000 characters.",
      inputSchema: {
        book: optionalBook,
        pageSize: z.number().int().min(300).max(4000),
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async ({ book, pageSize }) =>
      safely(
        async () => {
          const result = await reader.setPageSize(book, pageSize);
          return { display: result.display, pageSize: result.pageSize };
        },
        (value) => value.display as string,
      ),
  );

  server.registerTool(
    "reader_bookmark",
    {
      title: "Bookmark the current page",
      description: "Append a local bookmark at the current reading position.",
      inputSchema: { book: optionalBook, note: z.string().max(500).optional() },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async ({ book, note }) =>
      safely(async () => {
        await reader.addBookmark(book, note);
        return { saved: true };
      }),
  );

  server.registerTool(
    "reader_search",
    {
      title: "Search already-read content",
      description:
        "Search only text at or before the saved reading boundary to avoid spoilers.",
      inputSchema: {
        book: optionalBook,
        query: z.string().min(1),
        maximumResults: z.number().int().min(1).max(20).default(6),
      },
      annotations: { readOnlyHint: true, destructiveHint: false },
    },
    async ({ book, query, maximumResults }) =>
      safely(async () => ({
        results: await reader.searchReadContent(book, query, maximumResults),
      })),
  );

  server.registerTool(
    "agent_context",
    {
      title: "Get spoiler-safe reading context",
      description:
        "Retrieve excerpts only from already-read pages for recaps, character questions, timelines, and explanations.",
      inputSchema: {
        book: optionalBook,
        query: z.string().max(300).optional(),
      },
      annotations: { readOnlyHint: true, destructiveHint: false },
    },
    async ({ book, query }) =>
      safely(async () => reader.agentContext(book, query)),
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`Repo Reader MCP server running; data=${storage.root}`);
}

void main().catch((error: unknown) => {
  console.error(diagnosticFrom(error));
  process.exitCode = 1;
});
