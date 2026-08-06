# Repo Reader Marketplace

This repository distributes the `repo-reader` Codex plugin. It reads local TXT, Markdown, and EPUB novels, or permitted public web novels, in a source-code styled interface.

## Install

```powershell
codex plugin marketplace add Jztice5/repo-reader --ref main
codex plugin add repo-reader@repo-reader-marketplace
```

Start a new Codex task after installation so the plugin tools and skill are loaded.

## Update

```powershell
codex plugin marketplace upgrade repo-reader-marketplace
codex plugin add repo-reader@repo-reader-marketplace
```

## Development

```powershell
cd plugins/repo-reader
pnpm install
pnpm test
```

The bundled `server/dist/index.cjs` is committed so users do not need to build the MCP server when installing the plugin.

Only import content you are authorized to access. The plugin does not bypass authentication, paywalls, CAPTCHA, DRM, robots restrictions, or other access controls.
