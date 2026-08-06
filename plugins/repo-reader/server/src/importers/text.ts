import path from "node:path";
import { readFile } from "node:fs/promises";
import chardet from "chardet";
import iconv from "iconv-lite";
import { RepoReaderError } from "../errors.js";
import type { ImportedBook, ImportedChapter } from "../types.js";
import { normalizeText } from "../utils.js";

const CHAPTER_HEADING =
  /^(?:第[0-9０-９零一二三四五六七八九十百千万两〇○]+[章节回卷集部篇]|(?:chapter|chap\.)\s*\d+).*$/iu;

export function decodeTextBuffer(buffer: Buffer): string {
  if (buffer.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))) {
    return buffer.subarray(3).toString("utf8");
  }
  if (buffer.subarray(0, 2).equals(Buffer.from([0xff, 0xfe]))) {
    return buffer.subarray(2).toString("utf16le");
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    // Continue with legacy encodings when the byte stream is not valid UTF-8.
  }

  const detected = chardet.detect(buffer) ?? "UTF-8";
  const aliases: Record<string, string> = {
    GB18030: "gb18030",
    GB2312: "gb18030",
    Big5: "big5",
    UTF_8: "utf8",
    UTF_16LE: "utf16le",
    UTF_16BE: "utf16be",
  };
  const candidates = [aliases[detected] ?? detected, "gb18030", "big5"]
    .filter((encoding, index, values) => values.indexOf(encoding) === index)
    .filter((encoding) => iconv.encodingExists(encoding));
  const score = (value: string): number => {
    const cjk = value.match(/[\u3400-\u9fff]/gu)?.length ?? 0;
    const replacement = value.match(/\uFFFD/gu)?.length ?? 0;
    const controls =
      value.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/gu)?.length ?? 0;
    return cjk * 4 - replacement * 50 - controls * 20;
  };
  return candidates
    .map((encoding) => iconv.decode(buffer, encoding))
    .sort((left, right) => score(right) - score(left))[0];
}

export function splitChapters(text: string): ImportedChapter[] {
  const normalized = normalizeText(text);
  const lines = normalized.split("\n");
  const chapters: ImportedChapter[] = [];
  let title = "正文";
  let body: string[] = [];

  const flush = (): void => {
    const chapterText = normalizeText(body.join("\n"));
    if (chapterText) {
      chapters.push({ title, text: chapterText });
    }
  };

  for (const line of lines) {
    const candidate = line.trim();
    if (candidate.length <= 80 && CHAPTER_HEADING.test(candidate)) {
      flush();
      title = candidate;
      body = [];
      continue;
    }
    body.push(line);
  }
  flush();

  return chapters.length > 0 ? chapters : [{ title: "正文", text: normalized }];
}

export async function importTextFile(filePath: string): Promise<ImportedBook> {
  const extension = path.extname(filePath).toLowerCase();
  if (![".txt", ".md", ".markdown"].includes(extension)) {
    throw new RepoReaderError(
      "IMPORT E101",
      `Unsupported text file type: ${extension || "unknown"}`,
      "use a TXT, Markdown, or EPUB file",
    );
  }
  const originalBytes = await readFile(filePath);
  const text = decodeTextBuffer(originalBytes);
  const title = path.basename(filePath, extension).trim() || "Untitled";
  return {
    title,
    source: { type: "file", uri: path.resolve(filePath) },
    chapters: splitChapters(text),
    originalName: path.basename(filePath),
    originalBytes,
  };
}
