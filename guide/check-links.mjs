// Fails the build when a page links to a page, file or heading of this site that does not exist.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const { default: config } = await import("./astro.config.mjs");
const base = config.base;
const dist = new URL("./dist/", import.meta.url).pathname;
const pages = readdirSync(dist, { recursive: true }).filter((f) => f.endsWith(".html"));
const html = new Map(pages.map((p) => [p, readFileSync(path.join(dist, p), "utf8")]));
const problems = [];
let checked = 0;

for (const [page, text] of html) {
  if (page === "404.html") continue;
  for (const [, href] of text.matchAll(/<a\b[^>]*?\shref="([^"]+)"/g)) {
    if (/^(https?:|mailto:)/.test(href)) continue;
    checked++;
    const [target, hash] = href.replaceAll("&amp;", "&").split("#");
    let file = page;
    if (target) {
      if (!target.startsWith(`${base}/`) && target !== base) {
        problems.push(`${page}: ${href} leaves the site`);
        continue;
      }
      file = target.slice(base.length + 1);
      if (file === "" || file.endsWith("/")) file += "index.html";
      if (!existsSync(path.join(dist, file))) {
        problems.push(`${page}: ${href} does not exist`);
        continue;
      }
    }
    if (hash && html.has(file) && !html.get(file).includes(`id="${decodeURIComponent(hash)}"`)) {
      problems.push(`${page}: ${href} has no such heading`);
    }
  }
}
if (problems.length) {
  console.error([...new Set(problems)].join("\n"));
  process.exit(1);
}
console.log(`${pages.length} pages, ${checked} internal links, none broken`);
