import test from "node:test";
import assert from "node:assert/strict";
import { jsonForScript, structuredData } from "../src/_includes/structured-data.js";

const site = { title: "S4A", url: "https://example.org/", description: "About", author: "S4A", language: "en" };
const types = (ld) => ld["@graph"].map((n) => n["@type"]);
const find = (ld, type) => ld["@graph"].find((n) => n["@type"] === type);

test("each kind of page gets its own schema.org types", () => {
  assert.deepEqual(types(structuredData({ site, url: "/" })), ["WebSite"]);
  assert.equal(structuredData({ site, url: "/about/", title: "About" }), null);
  const tech = { techId: "rf", techName: "RF" };
  assert.deepEqual(types(structuredData({ site, url: "/technologies/rf/", title: "RF", ...tech })), ["BreadcrumbList"]);
  const device = structuredData({ site, url: "/devices/x/", title: "X", deviceId: "x", specs: ["a"], ...tech });
  assert.deepEqual(types(device), ["WebSite", "LearningResource", "BreadcrumbList"]);
  assert.deepEqual(find(device, "BreadcrumbList").itemListElement.map((i) => i.item),
    ["https://example.org/technologies/", "https://example.org/technologies/rf/", "https://example.org/devices/x/"]);
});

test("an article carries its dates, and a modified date only when it has one", () => {
  const post = { site, url: "/blog/p/", title: "P", isPost: true, date: new Date("2026-10-22"), tags: ["posts", "cmos"] };
  const entry = find(structuredData(post), "BlogPosting");
  assert.equal(entry.datePublished, "2026-10-22");
  assert.equal(entry.dateModified, undefined);
  assert.deepEqual(entry.keywords, ["cmos"]);
  assert.equal(find(structuredData({ ...post, updated: "2026-11-01" }), "BlogPosting").dateModified, "2026-11-01");
});

test("text cannot break out of the script element", () => {
  const value = { t: "</script><!-- & \u2028 \"q\"" };
  const out = jsonForScript(value);
  assert.doesNotMatch(out, /[<>&\u2028]/);
  assert.deepEqual(JSON.parse(out), value);
});
