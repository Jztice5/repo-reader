# Repo Reader MVP design

## Product behavior

Repo Reader reads novels inside a Codex conversation. Its default `silent` mode renders only the requested page in a source-file style. It does not proactively summarize, comment, or rewrite the author's prose. The default page target is 2000 characters and may be changed per book. Public table-of-contents imports fetch every discovered chapter unless the caller explicitly supplies a chapter limit.

Supported sources are local TXT, Markdown, DRM-free EPUB, and public HTTP(S) pages the user is permitted to access. The web importer does not bypass authentication, paywalls, CAPTCHA, robots restrictions, DRM, or other access controls.

## Architecture

The plugin contains one Skill and one bundled stdio MCP server.

- The Skill interprets natural-language reading actions, calls MCP tools, returns the tool's `display` field, and requires `agent_context` before answering plot questions.
- Importers normalize local text, follow EPUB spine order, or discover public chapter links.
- `LibraryStorage` owns book files, metadata, progress, and append-only bookmarks under the plugin data directory.
- `RepoReaderService` owns navigation, pagination, automatic six-hour web synchronization, search, and spoiler boundaries.
- The MCP layer exposes small tools without duplicating domain logic.

The server is bundled into one CommonJS file so an installed plugin does not need to run package lifecycle scripts or resolve `node_modules` at runtime.

## Storage

```text
PLUGIN_DATA/
├── library.json
└── books/<book-id>/
    ├── metadata.json
    ├── progress.json
    ├── bookmarks.jsonl
    ├── source/<original-file>
    └── chapters/<ordinal>-<slug>.txt
```

JSON state changes use temporary-file replacement. Original local files are copied into the library. Content hashes identify chapter and book contents, while book IDs combine a normalized title with a hash of the source URI.

## Spoiler boundary

The saved progress contains a zero-based chapter and page. Searches can read complete earlier chapters and only pages up to the current page in the current chapter. `agent_context` uses the same boundary and returns an explicit boundary statement with every result. The Skill must not answer from model memory when the protected context is incomplete.

## Web safety and synchronization

The fetcher accepts only HTTP(S), rejects URL credentials and private or loopback DNS results, limits redirects, applies time and response-size limits, reads the wildcard robots policy, and rate-limits chapter requests. Opening a web book schedules a non-blocking synchronization when the last successful check is at least six hours old. Reaching the local end forces a synchronous check. Synchronization compares canonical chapter URLs and downloads only unseen links.

## Verification

Automated tests cover Chinese and English chapter headings, GB18030 decoding, HTML cleanup, EPUB spine parsing, paragraph-aware pagination, progress restoration, chapter-boundary navigation, spoiler-safe search, and an actual stdio MCP client/server exchange against the bundled artifact.
