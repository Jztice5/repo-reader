import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

test("bundled MCP server imports and opens a local novel", async () => {
  const temporaryRoot = await mkdtemp(
    path.join(os.tmpdir(), "repo-reader-mcp-"),
  );
  const bookPath = path.join(temporaryRoot, "演示小说.txt");
  await writeFile(
    bookPath,
    "第一章 开始\n这是第一章正文。\n\n第二章 继续\n这是第二章正文。",
    "utf8",
  );

  const environment = Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] =>
      Boolean(entry[1]),
    ),
  );
  environment.REPO_READER_DATA = path.join(temporaryRoot, "data");
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.resolve("server/dist/index.cjs")],
    env: environment,
    stderr: "pipe",
  });
  const client = new Client({ name: "repo-reader-test", version: "0.1.0" });

  try {
    await client.connect(transport);
    const tools = await client.listTools();
    assert.ok(tools.tools.some((tool) => tool.name === "reader_open"));
    const webImport = tools.tools.find(
      (tool) => tool.name === "book_import_url",
    );
    assert.ok(webImport);
    assert.equal(
      webImport.inputSchema.properties?.maximumChapters?.default,
      undefined,
    );

    const imported = await client.callTool({
      name: "book_import_file",
      arguments: { path: bookPath },
    });
    assert.equal(imported.isError, undefined);
    const importResult = imported.content.find((item) => item.type === "text");
    assert.ok(importResult && importResult.type === "text");
    assert.match(importResult.text, /"loadState": "ready"/u);
    assert.match(importResult.text, /"discoveredChapters": 2/u);

    const opened = await client.callTool({
      name: "reader_open",
      arguments: { book: "演示小说" },
    });
    assert.equal(opened.isError, undefined);
    const display = opened.content.find((item) => item.type === "text");
    assert.ok(display && display.type === "text");
    assert.match(display.text, /repo:\/\/books\/演示小说/u);
    assert.match(display.text, /READ 1\/2/u);
  } finally {
    await client.close();
    await rm(temporaryRoot, { recursive: true, force: true });
  }
});
