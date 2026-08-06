# Repo Reader

[中文](#中文) · [English](#english)

## 中文

Repo Reader 是一个本地优先的 Codex 小说阅读插件，以类似源代码的界面在对话中分页显示小说。

### 主要能力

- 导入 TXT、Markdown 和无 DRM 的 EPUB 文件。
- 识别 UTF-8、GB18030 等常见文本编码。
- 从用户有权访问的公开目录页发现章节，默认导入整本小说；只有全部已发现章节保存成功后才允许阅读。
- 默认每页约 2000 字，并尽量保持段落完整。
- 自动保存阅读进度和书签，并同步网页小说的新章节。
- 仅在已经阅读的范围内执行搜索和 Agent 问答，减少剧透。
- 拦截私有网络地址、超大响应、URL 凭据和被 robots 规则禁止的页面。

### 常用对话指令

```text
打开我的书架
导入这个文件：C:\Books\example.txt
导入这部公开网页小说：https://example.com/book
继续阅读
下一页
跳到第 10 章
设置每页 2000 字
搜索已经读过的“角色名”
```

### 开发

需要 Node.js 20 或更高版本，以及 pnpm 11.9.0。

```powershell
pnpm install
pnpm test
```

`pnpm build` 会在 `server/dist/index.cjs` 生成独立 MCP 构建产物。安装后的插件通过 `.mcp.json` 启动它，并将运行数据保存在 Codex 提供的插件数据目录中；独立开发时则回退到 `~/.repo-reader`。

Repo Reader 不会绕过登录、付费墙、验证码、DRM、robots 限制或其他技术访问控制。

## English

Repo Reader is a local-first Codex plugin that displays novels as source-like pages inside a conversation.

### Main capabilities

- Imports TXT, Markdown, and DRM-free EPUB files.
- Detects common text encodings including UTF-8 and GB18030.
- Discovers chapters from permitted public table-of-contents pages and imports the complete discovered book by default; reading starts only after every discovered chapter is stored successfully.
- Displays approximately 2,000 characters per page with paragraph-aware breaks.
- Saves progress and bookmarks automatically and synchronizes new web chapters.
- Restricts search and Agent answers to content already read to reduce spoilers.
- Blocks private-network URLs, oversized responses, URL credentials, and pages disallowed by robots rules.

### Common prompts

```text
Open my bookshelf
Import this file: C:\Books\example.txt
Import this permitted public novel: https://example.com/book
Continue reading
Next page
Jump to chapter 10
Set the page size to 2000 characters
Search the content I have read for “character name”
```

### Development

Requires Node.js 20 or newer and pnpm 11.9.0.

```powershell
pnpm install
pnpm test
```

`pnpm build` creates a self-contained MCP bundle at `server/dist/index.cjs`. The installed plugin starts it through `.mcp.json` and stores runtime data in the plugin data directory provided by Codex; standalone development falls back to `~/.repo-reader`.

Repo Reader does not bypass authentication, paywalls, CAPTCHA, DRM, robots restrictions, or other technical access controls.

## MCP tools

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
