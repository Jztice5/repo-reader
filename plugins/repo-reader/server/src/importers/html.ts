import { load } from "cheerio";
import { normalizeText } from "../utils.js";

const NOISE_SELECTOR = [
  "script",
  "style",
  "noscript",
  "nav",
  "footer",
  "header",
  "aside",
  "form",
  "iframe",
  ".advertisement",
  ".ads",
  ".ad",
  ".recommend",
  ".toolbar",
  ".breadcrumb",
].join(",");

const CONTENT_SELECTORS = [
  "article",
  ".chapter-content",
  ".read-content",
  ".reading-content",
  "#chapter-content",
  "#content",
  ".content",
  "main",
  "body",
];

export function extractHtmlTitle(html: string, fallback = "Untitled"): string {
  const $ = load(html);
  const selectors = ["h1", ".book-title", ".chapter-title", "title"];
  for (const selector of selectors) {
    const title = normalizeText($(selector).first().text());
    if (title) {
      return title.replace(/\s*[-_|].*$/u, "").slice(0, 160);
    }
  }
  return fallback;
}

export function extractReadableText(html: string): string {
  const $ = load(html);
  $(NOISE_SELECTOR).remove();
  $("br").replaceWith("\n");

  let bestText = "";
  for (const selector of CONTENT_SELECTORS) {
    $(selector).each((_, element) => {
      const candidate = $(element);
      const paragraphs = candidate
        .find("p")
        .toArray()
        .map((paragraph) => normalizeText($(paragraph).text()))
        .filter((paragraph) => paragraph.length > 0);
      const text = normalizeText(
        paragraphs.length >= 2 ? paragraphs.join("\n\n") : candidate.text(),
      );
      if (text.length > bestText.length) {
        bestText = text;
      }
    });
    if (bestText.length >= 500) {
      break;
    }
  }
  return bestText;
}

export interface ChapterLink {
  title: string;
  url: string;
}

export function extractChapterLinks(
  html: string,
  baseUrl: string,
): ChapterLink[] {
  const $ = load(html);
  const links: ChapterLink[] = [];
  const seen = new Set<string>();
  const base = new URL(baseUrl);
  const chapterText =
    /(?:第.{1,20}[章节回卷集部篇]|(?:chapter|chap\.)\s*\d+)/iu;
  const chapterPath =
    /(?:chapter|chap|read|book)[-_/.]?\d+|\/\d{2,}(?:\.html?)?$/iu;

  $("a[href]").each((_, anchor) => {
    const title = normalizeText($(anchor).text());
    if (!title || title.length > 120) {
      return;
    }
    try {
      const url = new URL($(anchor).attr("href") ?? "", base);
      url.hash = "";
      if (url.origin !== base.origin) {
        return;
      }
      if (!chapterText.test(title) && !chapterPath.test(url.pathname)) {
        return;
      }
      if (!seen.has(url.href)) {
        seen.add(url.href);
        links.push({ title, url: url.href });
      }
    } catch {
      // Ignore malformed links from the source page.
    }
  });
  return links;
}
