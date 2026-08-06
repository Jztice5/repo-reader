---
name: repo-reader
description: Read novels page by page inside Codex with a source-code styled interface. Use when the user wants to open a bookshelf, import TXT, Markdown, or EPUB files, import a permitted public novel URL, continue reading, navigate chapters, search read content, manage bookmarks, or ask spoiler-safe questions about already-read chapters.
---

# Repo Reader

Use the `repo-reader` MCP tools for all library and reading state. Do not read or modify plugin data files directly.

## Choose an action

- List or resume books: call `library_list`, then `reader_open` when needed.
- Import a local book: call `book_import_file` with an absolute TXT, Markdown, or EPUB path.
- Import a website: call `book_import_url` only for public pages the user is allowed to access. Omit `maximumChapters` to import the complete currently discovered book; set it only when the user asks for a limit. Do not say the book is fully loaded until the result reports `loadState: "ready"` and matching discovered/loaded chapter counts.
- Check an imported book: call `library_list` and inspect `discoveredChapters`, `loadedChapters`, and `loadState`. A book that is not fully loaded must not be opened or read.
- Continue or navigate: call `reader_next`, `reader_previous`, or `reader_goto`.
- Change page length: call `reader_set_page_size`; default to 2000 Chinese characters.
- Search or answer questions: call `reader_search` or `agent_context`. Treat `agent_context` as the only source for plot answers.
- Save a note: call `reader_bookmark`.

## Render reading pages

Return the tool's `display` field verbatim. Do not summarize, annotate, or introduce the page in `silent` mode. When the user says “继续”, “下一页”, `next()`, or equivalent, call `reader_next` immediately.

Keep the source-style structure:

```text
repo://books/<book>/chapters/chapter_001/page_001.md

  1 │ Paragraph text...

READ  1/120  |  Page 1/6  |  1%  |  silent
```

## Protect reading boundaries

- Never retrieve unread chapters for a plot question.
- Call `agent_context` before answering questions about characters, timelines, relationships, foreshadowing, or previous events.
- State that the answer is limited to the current reading progress when evidence is incomplete.
- Do not infer later plot facts from model memory.

## Respect source access

- Import only local files supplied by the user or public pages they are allowed to access.
- Do not bypass authentication, paywalls, CAPTCHA, DRM, robots restrictions, or technical access controls.
- Explain actionable `FETCH` diagnostics returned by the MCP server without inventing selectors or claiming a successful import. A failed chapter makes the complete web import fail rather than producing a partial readable book.
