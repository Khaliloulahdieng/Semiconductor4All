// The HTML of the equations and the style sheet that lays them out must come from the same KaTeX version.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import MarkdownIt from "markdown-it";
import katex from "katex";
import config from "../eleventy.config.js";

test("equations are rendered by the KaTeX whose style sheet is published", () => {
  const md = new MarkdownIt(), noop = () => {};
  config(new Proxy({ amendLibrary: (_, f) => f(md) }, { get: (o, k) => o[k] ?? noop }));
  assert.ok(md.render("$C_{ox}$").includes(katex.renderToString("C_{ox}")));
  const css = new URL("../node_modules/katex/dist/katex.min.css", import.meta.url);
  assert.ok(readFileSync(css, "utf8").includes(katex.version));
});
