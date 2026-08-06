import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import iconv from "iconv-lite";
import { RepoReaderError } from "../errors.js";
import type { ImportedBook, ImportedChapter } from "../types.js";
import {
  extractChapterLinks,
  extractHtmlTitle,
  extractReadableText,
} from "./html.js";

const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
const robotsCache = new Map<string, string[]>();

function isPrivateIp(address: string): boolean {
  if (isIP(address) === 4) {
    const [a, b] = address.split(".").map(Number);
    return (
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a === 0
    );
  }
  const normalized = address.toLowerCase();
  if (normalized.startsWith("::ffff:")) {
    return isPrivateIp(normalized.slice("::ffff:".length));
  }
  return (
    normalized === "::1" ||
    normalized === "::" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("fe80:")
  );
}

async function assertPublicUrl(value: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new RepoReaderError("FETCH E100", `Invalid URL: ${value}`);
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new RepoReaderError(
      "FETCH E101",
      `Unsupported URL protocol: ${url.protocol}`,
      "use an HTTP or HTTPS public page",
    );
  }
  if (url.username || url.password) {
    throw new RepoReaderError(
      "FETCH E102",
      "URLs containing credentials are not allowed",
    );
  }
  const addresses = await lookup(url.hostname, { all: true });
  if (
    addresses.length === 0 ||
    addresses.some((item) => isPrivateIp(item.address))
  ) {
    throw new RepoReaderError(
      "FETCH E103",
      "Private or local network addresses are not allowed",
    );
  }
  return url;
}

async function fetchRaw(value: string): Promise<{ html: string; url: string }> {
  let url = await assertPublicUrl(value);
  for (let redirects = 0; redirects <= 5; redirects += 1) {
    const response = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
      headers: {
        "user-agent": "RepoReader/0.1 (+local Codex plugin)",
        accept: "text/html,application/xhtml+xml",
      },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) {
        throw new RepoReaderError("FETCH E104", "Redirect has no location");
      }
      url = await assertPublicUrl(new URL(location, url).href);
      continue;
    }
    if (!response.ok) {
      throw new RepoReaderError(
        "FETCH E105",
        `Remote server returned HTTP ${response.status}`,
      );
    }
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("text/html") && !contentType.includes("xhtml")) {
      throw new RepoReaderError(
        "FETCH E106",
        `Expected HTML but received ${contentType || "an unknown content type"}`,
      );
    }
    const declaredLength = Number(response.headers.get("content-length") ?? 0);
    if (declaredLength > MAX_RESPONSE_BYTES) {
      throw new RepoReaderError("FETCH E107", "HTML response is too large");
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > MAX_RESPONSE_BYTES) {
      throw new RepoReaderError("FETCH E107", "HTML response is too large");
    }
    const declaredCharset = contentType.match(
      /charset\s*=\s*["']?([^;"'\s]+)/iu,
    )?.[1];
    const metadataCharset = bytes
      .subarray(0, 4096)
      .toString("latin1")
      .match(/charset\s*=\s*["']?([^;"'\s/>]+)/iu)?.[1];
    const encoding = declaredCharset ?? metadataCharset ?? "utf8";
    const html = iconv.encodingExists(encoding)
      ? iconv.decode(bytes, encoding)
      : bytes.toString("utf8");
    return { html, url: url.href };
  }
  throw new RepoReaderError("FETCH E108", "Too many redirects");
}

function parseRobots(value: string): string[] {
  const disallowed: string[] = [];
  let applies = false;
  for (const rawLine of value.split(/\r?\n/u)) {
    const line = rawLine.replace(/#.*/u, "").trim();
    const [rawKey, ...rest] = line.split(":");
    const key = rawKey?.trim().toLowerCase();
    const setting = rest.join(":").trim();
    if (key === "user-agent") {
      applies = setting === "*";
    } else if (applies && key === "disallow" && setting) {
      disallowed.push(setting);
    }
  }
  return disallowed;
}

async function assertRobotsAllowed(value: string): Promise<void> {
  const url = await assertPublicUrl(value);
  let rules = robotsCache.get(url.origin);
  if (!rules) {
    try {
      const robotsUrl = new URL("/robots.txt", url).href;
      const response = await fetch(robotsUrl, {
        redirect: "error",
        signal: AbortSignal.timeout(5_000),
        headers: { "user-agent": "RepoReader/0.1 (+local Codex plugin)" },
      });
      rules = response.ok ? parseRobots(await response.text()) : [];
    } catch {
      rules = [];
    }
    robotsCache.set(url.origin, rules);
  }
  if (rules.some((prefix) => url.pathname.startsWith(prefix))) {
    throw new RepoReaderError(
      "FETCH E109",
      "The website robots policy disallows this page",
    );
  }
}

export interface PublicBookDiscovery {
  title: string;
  canonicalUrl: string;
  links: Array<{ title: string; url: string }>;
  landingHtml: string;
}

export function assertCompleteChapterLoad(
  discoveredChapterCount: number,
  loadedChapterCount: number,
  failedChapterUrl?: string,
): void {
  if (loadedChapterCount === discoveredChapterCount) {
    return;
  }
  throw new RepoReaderError(
    "FETCH E111",
    failedChapterUrl
      ? `Chapter could not be loaded: ${failedChapterUrl}`
      : `Only ${loadedChapterCount} of ${discoveredChapterCount} discovered chapters were loaded`,
    "retry the import or choose a static table-of-contents page",
  );
}

export async function discoverPublicBook(
  value: string,
): Promise<PublicBookDiscovery> {
  const landing = await fetchHtml(value);
  return {
    title: extractHtmlTitle(landing.html, new URL(landing.url).hostname),
    canonicalUrl: landing.url,
    links: extractChapterLinks(landing.html, landing.url),
    landingHtml: landing.html,
  };
}

export async function fetchPublicChapter(
  title: string,
  url: string,
): Promise<ImportedChapter | undefined> {
  const page = await fetchHtml(url);
  const text = extractReadableText(page.html);
  return text.length >= 20 ? { title, text, sourceUrl: page.url } : undefined;
}

async function fetchHtml(
  value: string,
): Promise<{ html: string; url: string }> {
  await assertRobotsAllowed(value);
  return fetchRaw(value);
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export async function importPublicUrl(
  value: string,
  maximumChapters?: number,
): Promise<ImportedBook> {
  const discovery = await discoverPublicBook(value);
  const links =
    maximumChapters === undefined
      ? discovery.links
      : discovery.links.slice(
          0,
          Math.max(1, Math.min(10_000, maximumChapters)),
        );
  const chapters: ImportedChapter[] = [];

  if (links.length >= 3) {
    const waitMilliseconds = Number(
      process.env.REPO_READER_FETCH_DELAY_MS ?? 600,
    );
    for (let index = 0; index < links.length; index += 1) {
      const link = links[index];
      if (index > 0 && waitMilliseconds > 0) {
        await delay(waitMilliseconds);
      }
      const chapter = await fetchPublicChapter(link.title, link.url);
      if (!chapter) {
        assertCompleteChapterLoad(links.length, chapters.length, link.url);
        continue;
      }
      chapters.push(chapter);
    }
  } else {
    const text = extractReadableText(discovery.landingHtml);
    if (text.length >= 20) {
      chapters.push({
        title: discovery.title,
        text,
        sourceUrl: discovery.canonicalUrl,
      });
    }
  }

  if (chapters.length === 0) {
    throw new RepoReaderError(
      "FETCH E110",
      "No readable chapter text was detected",
      "try a static chapter or table-of-contents page",
    );
  }
  assertCompleteChapterLoad(
    links.length >= 3 ? links.length : 1,
    chapters.length,
  );
  return {
    title: discovery.title,
    source: { type: "web", uri: discovery.canonicalUrl },
    chapters,
    discoveredChapterCount: links.length >= 3 ? links.length : 1,
  };
}
