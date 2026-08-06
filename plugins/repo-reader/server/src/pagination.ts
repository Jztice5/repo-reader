import { normalizeText } from "./utils.js";

const SENTENCE_END = /[。！？!?；;…](?:[”’」』】》）)])?/u;

function splitLongParagraph(paragraph: string, maximum: number): string[] {
  const chunks: string[] = [];
  let remaining = paragraph;

  while (remaining.length > maximum) {
    let splitAt = -1;
    const minimum = Math.floor(maximum * 0.65);
    for (let index = maximum; index >= minimum; index -= 1) {
      if (SENTENCE_END.test(remaining[index - 1] ?? "")) {
        splitAt = index;
        break;
      }
    }
    if (splitAt < 0) {
      splitAt = maximum;
    }
    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }

  if (remaining) {
    chunks.push(remaining);
  }
  return chunks;
}

export function paginate(text: string, targetSize = 2000): string[] {
  const safeTarget = Math.max(300, Math.min(4000, Math.round(targetSize)));
  const maximum = Math.round(safeTarget * 1.2);
  const minimum = Math.round(safeTarget * 0.72);
  const paragraphs = normalizeText(text)
    .split(/\n{2,}|\n/u)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .flatMap((paragraph) => splitLongParagraph(paragraph, maximum));

  if (paragraphs.length === 0) {
    return [""];
  }

  const pages: string[] = [];
  let current: string[] = [];
  let currentLength = 0;

  for (const paragraph of paragraphs) {
    const separatorLength = current.length > 0 ? 2 : 0;
    const nextLength = currentLength + separatorLength + paragraph.length;
    if (
      current.length > 0 &&
      currentLength >= minimum &&
      nextLength > maximum
    ) {
      pages.push(current.join("\n\n"));
      current = [paragraph];
      currentLength = paragraph.length;
      continue;
    }
    current.push(paragraph);
    currentLength = nextLength;
  }

  if (current.length > 0) {
    pages.push(current.join("\n\n"));
  }
  return pages;
}
