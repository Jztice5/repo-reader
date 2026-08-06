# Repo Reader Marketplace

[中文](#中文) · [English](#english)

## 中文

Repo Reader 是一个本地优先的 Codex 小说阅读插件。它能在 Codex 对话中以类似源代码的界面分页阅读 TXT、Markdown、无 DRM 的 EPUB，以及用户有权访问的公开网页小说。

### 功能

- 从公开目录页默认导入发现的整本小说。
- 默认每页约 2000 字，并尽量保持段落完整。
- 自动保存书架、阅读进度和书签。
- 支持跳转章节、前后翻页和同步新章节。
- Agent 仅基于已经读过的范围搜索和回答，减少剧透。
- 本地保存阅读数据，不把书籍内容提交到本仓库。

### 安装

在 PowerShell 或终端中运行：

```powershell
codex plugin marketplace add Jztice5/repo-reader --ref main
codex plugin add repo-reader@repo-reader-marketplace
```

安装完成后，请新建一个 Codex 对话，使插件工具和 Skill 正确加载。

### 开始阅读

在新对话中直接使用自然语言，例如：

```text
打开我的书架
导入这个本地 EPUB：C:\Books\example.epub
导入这部公开网页小说：https://example.com/book
继续阅读
下一页
上一页
跳到第 100 章
设置每页 2000 字
搜索已经读过的“司天监”
给当前页面添加书签：重要伏笔
```

本地文件必须使用绝对路径。网页导入是否成功取决于网站结构、robots 规则和访问状态。

### 更新

```powershell
codex plugin marketplace upgrade repo-reader-marketplace
codex plugin add repo-reader@repo-reader-marketplace
```

更新后请新建 Codex 对话。

### 开发

```powershell
cd plugins/repo-reader
pnpm install
pnpm test
```

仓库已提交 `server/dist/index.cjs`，因此用户安装插件时不需要自行构建 MCP Server。

### 使用边界

请仅导入你有权访问的内容。Repo Reader 不会绕过登录、付费墙、验证码、DRM、robots 限制或其他技术访问控制。

## English

Repo Reader is a local-first Codex plugin for reading novels inside a conversation with a source-code styled interface. It supports TXT, Markdown, DRM-free EPUB files, and permitted public web novels.

### Features

- Imports every chapter discovered from a public table-of-contents page by default.
- Displays approximately 2,000 characters per page while preserving paragraph boundaries when possible.
- Saves the bookshelf, reading progress, and bookmarks automatically.
- Supports chapter jumps, page navigation, and synchronization of new chapters.
- Limits Agent search and answers to content already read to reduce spoilers.
- Stores reading data locally and never commits book content to this repository.

### Install

Run the following commands in PowerShell or a terminal:

```powershell
codex plugin marketplace add Jztice5/repo-reader --ref main
codex plugin add repo-reader@repo-reader-marketplace
```

After installation, start a new Codex task so the plugin tools and Skill are loaded.

### Start reading

Use natural-language requests in the new task:

```text
Open my bookshelf
Import this local EPUB: C:\Books\example.epub
Import this permitted public novel: https://example.com/book
Continue reading
Next page
Previous page
Jump to chapter 100
Set the page size to 2000 characters
Search the content I have read for “observatory”
Bookmark this page: important clue
```

Local files require absolute paths. Web imports depend on the website structure, robots policy, and current access conditions.

### Update

```powershell
codex plugin marketplace upgrade repo-reader-marketplace
codex plugin add repo-reader@repo-reader-marketplace
```

Start a new Codex task after updating.

### Development

```powershell
cd plugins/repo-reader
pnpm install
pnpm test
```

The bundled `server/dist/index.cjs` is committed so users do not need to build the MCP server during installation.

### Access boundaries

Only import content you are authorized to access. Repo Reader does not bypass authentication, paywalls, CAPTCHA, DRM, robots restrictions, or other technical access controls.
