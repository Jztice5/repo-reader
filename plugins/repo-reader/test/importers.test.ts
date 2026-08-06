import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import iconv from "iconv-lite";
import JSZip from "jszip";
import { RepoReaderError } from "../server/src/errors.js";
import { importEpubFile } from "../server/src/importers/epub.js";
import {
  extractChapterLinks,
  extractReadableText,
} from "../server/src/importers/html.js";
import {
  decodeTextBuffer,
  splitChapters,
} from "../server/src/importers/text.js";
import {
  assertCompleteChapterLoad,
  importPublicUrl,
} from "../server/src/importers/web.js";

test("splitChapters recognizes Chinese and English headings", () => {
  const chapters = splitChapters(
    "第一章 初见\n正文一。\n\nChapter 2 Return\n正文二。",
  );

  assert.deepEqual(
    chapters.map((chapter) => chapter.title),
    ["第一章 初见", "Chapter 2 Return"],
  );
});

test("decodeTextBuffer supports common GB18030 text files", () => {
  const encoded = iconv.encode("第一章 中文内容", "gb18030");
  assert.equal(decodeTextBuffer(encoded), "第一章 中文内容");
});

test("HTML helpers remove navigation noise and discover chapter links", () => {
  const html = `
    <html><body>
      <nav>广告导航</nav>
      <main><p>第一段正文。</p><p>第二段正文。</p></main>
      <a href="/book/1/chapter-1">第一章 开始</a>
      <a href="/book/1/chapter-2">第二章 继续</a>
    </body></html>`;

  assert.equal(extractReadableText(html), "第一段正文。\n\n第二段正文。");
  assert.equal(
    extractChapterLinks(html, "https://example.com/book/1").length,
    2,
  );
});

test("web importer blocks loopback targets before fetching", async () => {
  await assert.rejects(
    importPublicUrl("http://127.0.0.1/private-book"),
    /Private or local network addresses are not allowed/u,
  );
});

test("web importer rejects a partial discovered chapter set", () => {
  assert.throws(
    () => assertCompleteChapterLoad(2, 1, "https://example.com/chapter-2"),
    (error: unknown) =>
      error instanceof RepoReaderError &&
      error.code === "FETCH E111" &&
      /Chapter could not be loaded: https:\/\/example\.com\/chapter-2/u.test(
        error.message,
      ),
  );
});

test("EPUB importer follows the package spine", async () => {
  const temporaryRoot = await mkdtemp(
    path.join(os.tmpdir(), "repo-reader-epub-"),
  );
  try {
    const epubPath = path.join(temporaryRoot, "sample.epub");
    const zip = new JSZip();
    zip.file(
      "META-INF/container.xml",
      `<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>`,
    );
    zip.file(
      "OEBPS/content.opf",
      `<?xml version="1.0"?><package xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>测试书</dc:title><dc:creator>测试作者</dc:creator></metadata><manifest><item id="c1" href="chapter1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/></spine></package>`,
    );
    zip.file(
      "OEBPS/chapter1.xhtml",
      `<html><head><title>第一章</title></head><body><article><p>第一段正文内容。</p><p>第二段正文内容。</p></article></body></html>`,
    );
    await writeFile(epubPath, await zip.generateAsync({ type: "nodebuffer" }));

    const book = await importEpubFile(epubPath);
    assert.equal(book.title, "测试书");
    assert.equal(book.author, "测试作者");
    assert.equal(book.chapters.length, 1);
    assert.match(book.chapters[0].text, /第二段正文内容/u);
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true });
  }
});
