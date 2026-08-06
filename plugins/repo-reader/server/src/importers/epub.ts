import path from "node:path";
import { readFile } from "node:fs/promises";
import { load } from "cheerio";
import JSZip from "jszip";
import { RepoReaderError } from "../errors.js";
import type { ImportedBook, ImportedChapter } from "../types.js";
import { decodeXmlEntities, normalizeText } from "../utils.js";
import { extractReadableText } from "./html.js";

function xmlText(xml: string, selector: string): string | undefined {
  const $ = load(xml, { xmlMode: true });
  const value = normalizeText($(selector).first().text());
  return value || undefined;
}

export async function importEpubFile(filePath: string): Promise<ImportedBook> {
  const originalBytes = await readFile(filePath);
  const zip = await JSZip.loadAsync(originalBytes);
  const container = await zip.file("META-INF/container.xml")?.async("string");
  if (!container) {
    throw new RepoReaderError(
      "IMPORT E201",
      "EPUB container metadata is missing",
      "verify that the file is a valid, DRM-free EPUB",
    );
  }

  const containerXml = load(container, { xmlMode: true });
  const packagePath = containerXml("rootfile").attr("full-path");
  const packageFile = packagePath ? zip.file(packagePath) : undefined;
  const packageXml = await packageFile?.async("string");
  if (!packagePath || !packageXml) {
    throw new RepoReaderError(
      "IMPORT E202",
      "EPUB package document could not be located",
    );
  }

  const $ = load(packageXml, { xmlMode: true });
  const title =
    xmlText(packageXml, "dc\\:title, title") ??
    path.basename(filePath, path.extname(filePath));
  const author = xmlText(packageXml, "dc\\:creator, creator");
  const manifest = new Map<string, string>();
  $("manifest > item").each((_, item) => {
    const id = $(item).attr("id");
    const href = $(item).attr("href");
    if (id && href) {
      manifest.set(id, href);
    }
  });

  const packageRoot = path.posix.dirname(packagePath);
  const chapters: ImportedChapter[] = [];
  const spineIds = $("spine > itemref")
    .toArray()
    .map((item) => $(item).attr("idref"))
    .filter((id): id is string => Boolean(id));

  for (let index = 0; index < spineIds.length; index += 1) {
    const href = manifest.get(spineIds[index]);
    if (!href) {
      continue;
    }
    const decodedHref = decodeURIComponent(href.split("#")[0]);
    const entryPath = path.posix.normalize(
      path.posix.join(packageRoot, decodedHref),
    );
    const html = await zip.file(entryPath)?.async("string");
    if (!html) {
      continue;
    }
    const text = extractReadableText(html);
    if (text.length < 10) {
      continue;
    }
    const document = load(html);
    const heading = normalizeText(document("h1, h2, h3, title").first().text());
    chapters.push({
      title: heading || `Chapter ${index + 1}`,
      text,
    });
  }

  if (chapters.length === 0) {
    throw new RepoReaderError(
      "IMPORT E203",
      "No readable text was found in the EPUB spine",
      "DRM-protected and image-only EPUB files are not supported",
    );
  }

  return {
    title,
    author,
    source: { type: "file", uri: path.resolve(filePath) },
    chapters,
    originalName: path.basename(filePath),
    originalBytes,
  };
}
