import path from "node:path";

/**
 * Pages link to each other as `../guides/quotes.md`, which also works when the files are read on GitHub.
 * This rewrites those links to the published address.
 */
export function relativeLinks({ docs, base }) {
  return (tree, file) => {
    const dir = path.dirname(file.path);
    const visit = (node) => {
      if ((node.type === "link" || node.type === "definition") && /^[^:/#][^:]*\.md(#.*)?$/.test(node.url)) {
        const [target, hash] = node.url.split("#");
        const slug = path
          .relative(docs, path.resolve(dir, target))
          .split(path.sep)
          .join("/")
          .replace(/(^|\/)index\.md$/, "$1")
          .replace(/\.md$/, "/");
        node.url = `${base}/${slug}${hash ? `#${hash}` : ""}`;
      }
      node.children?.forEach(visit);
    };
    visit(tree);
  };
}
