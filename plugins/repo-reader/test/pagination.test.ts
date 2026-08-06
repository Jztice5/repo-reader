import assert from "node:assert/strict";
import test from "node:test";
import { paginate } from "../server/src/pagination.js";

test("paginate keeps paragraphs intact near the 1200-character target", () => {
  const paragraphs = Array.from(
    { length: 14 },
    (_, index) =>
      `段落${index + 1}：${"这是用于分页测试的中文内容。".repeat(18)}`,
  );
  const pages = paginate(paragraphs.join("\n\n"), 1200);

  assert.ok(pages.length >= 2);
  assert.ok(pages.every((page) => page.length <= 1440));
  assert.equal(pages.join("\n\n"), paragraphs.join("\n\n"));
});

test("paginate splits a single oversized paragraph without data loss", () => {
  const text = "很长的一句话。".repeat(500);
  const pages = paginate(text, 600);

  assert.ok(pages.length > 1);
  assert.equal(pages.join(""), text);
});
