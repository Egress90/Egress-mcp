/** Draws ```mermaid blocks in the reader's browser, in the site's light or dark colours. */
export function remarkMermaid() {
  return (tree) => {
    const visit = (node) => {
      node.children?.forEach((child, i) => {
        if (child.type === "code" && child.lang === "mermaid") {
          const text = child.value.replace(/&/g, "&amp;").replace(/</g, "&lt;");
          node.children[i] = { type: "html", value: `<pre class="mermaid not-content">${text}</pre>` };
        } else visit(child);
      });
    };
    visit(tree);
  };
}

const SCRIPT = `
const blocks = [...document.querySelectorAll("pre.mermaid")];
if (blocks.length) {
  const { default: mermaid } = await import("mermaid");
  const sources = blocks.map((b) => b.textContent);
  const draw = async () => {
    blocks.forEach((b, i) => { b.textContent = sources[i]; b.removeAttribute("data-processed"); });
    mermaid.initialize({ startOnLoad: false, theme: document.documentElement.dataset.theme === "light" ? "neutral" : "dark" });
    await mermaid.run({ nodes: blocks });
  };
  await draw();
  new MutationObserver(draw).observe(document.documentElement, { attributeFilter: ["data-theme"] });
}`;

export function mermaid() {
  return {
    name: "mermaid-blocks",
    hooks: {
      "astro:config:setup": ({ injectScript }) => injectScript("page", SCRIPT),
    },
  };
}
