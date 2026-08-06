import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { RepoReaderService } from "../server/src/reader.js";
import { LibraryStorage } from "../server/src/storage.js";

test("reader persists progress and prevents searching unread chapters", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "repo-reader-test-"));
  try {
    const storage = new LibraryStorage(root);
    const service = new RepoReaderService(storage);
    await service.initialize();
    const book = await storage.saveImportedBook({
      title: "边界测试",
      source: { type: "file", uri: "memory://boundary-test" },
      chapters: [
        { title: "第一章", text: `已读线索。\n\n${"普通内容。".repeat(800)}` },
        { title: "第二章", text: "未读秘密：凶手尚未公开。" },
      ],
    });

    const first = await service.open(book.id);
    assert.match(first.display, /repo:\/\/books/u);
    assert.equal(first.pageSize, 2000);
    assert.equal(
      (await service.searchReadContent(book.id, "未读秘密")).length,
      0,
    );

    const next = await service.next(book.id);
    assert.equal(next.chapterIndex, 0);
    const restored = await service.open(book.id);
    assert.equal(restored.pageIndex, next.pageIndex);

    const context = await service.agentContext(book.id, "凶手");
    assert.equal(context.excerpts.length, 0);
    assert.match(context.progressBoundary, /Only chapters 1-1/u);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("reader crosses a chapter boundary and bookmarks the new position", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "repo-reader-test-"));
  try {
    const storage = new LibraryStorage(root);
    const service = new RepoReaderService(storage);
    await service.initialize();
    const book = await storage.saveImportedBook({
      title: "翻页测试",
      source: { type: "file", uri: "memory://navigation-test" },
      chapters: [
        { title: "第一章", text: "短章节。" },
        { title: "第二章", text: "下一章内容。" },
      ],
    });

    await service.open(book.id);
    const next = await service.next(book.id);
    assert.equal(next.chapterIndex, 1);
    assert.match(next.display, /READ 2\/2/u);
    await service.addBookmark(book.id, "进入第二章");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("reader rejects a web book whose full import is incomplete", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "repo-reader-test-"));
  try {
    const storage = new LibraryStorage(root);
    const service = new RepoReaderService(storage);
    await service.initialize();
    const book = await storage.saveImportedBook({
      title: "Incomplete web novel",
      source: { type: "web", uri: "https://example.com/book" },
      chapters: [{ title: "Chapter 1", text: "Readable chapter content." }],
      discoveredChapterCount: 2,
    });

    await assert.rejects(service.open(book.id), /full book load is incomplete/u);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
