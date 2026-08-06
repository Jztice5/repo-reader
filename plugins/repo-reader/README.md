# Repo Reader

Repo Reader is a local-first Codex plugin that displays novels as source-like pages inside a conversation. It imports TXT, Markdown, DRM-free EPUB, and permitted public web pages while keeping books, progress, and bookmarks on the user's machine.

## MVP capabilities

- Import UTF-8, GB18030, and other commonly detected text encodings.
- Follow an EPUB package spine and extract readable chapter text.
- Discover chapters from a public table-of-contents page and synchronize unseen chapter URLs.
- Import every chapter discovered from a public table-of-contents page by default.
- Read approximately 2000 characters per page with paragraph-aware breaks.
- Resume the latest reading position after the MCP server restarts.
- Search and provide Agent context only up to the saved reading boundary.
- Block private-network URLs, oversized responses, disallowed robots paths, credentials in URLs, and non-HTTP protocols.

Repo Reader does not bypass authentication, paywalls, CAPTCHA, DRM, or technical access controls.

## Develop

Requirements: Node.js 20 or newer and pnpm.

```powershell
pnpm install
pnpm test
```

`pnpm build` creates a self-contained MCP bundle at `server/dist/index.cjs`. The installed plugin starts it through `.mcp.json` and stores runtime data under the plugin data directory exposed by Codex. If that variable is unavailable during standalone development, the server falls back to `~/.repo-reader`.

## Main tools

- `library_list`
- `book_import_file`
- `book_import_url`
- `book_sync`
- `reader_open`
- `reader_next`
- `reader_previous`
- `reader_goto`
- `reader_set_page_size`
- `reader_bookmark`
- `reader_search`
- `agent_context`

The bundled `repo-reader` Skill maps natural-language requests such as “继续”, “跳到第十章”, and “这个人物之前出现过吗” to these tools.
