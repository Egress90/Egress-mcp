import { fileURLToPath } from "node:url";
import { unified } from "@astrojs/markdown-remark";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import { mermaid, remarkMermaid } from "./plugins/mermaid.mjs";
import { relativeLinks } from "./plugins/relative-links.mjs";

const REPO = "https://github.com/Egress90/Egress-mcp";
const base = "/Egress-mcp";
const docs = fileURLToPath(new URL("./src/content/docs", import.meta.url));

export default defineConfig({
  site: "https://egress90.github.io",
  base,
  markdown: { processor: unified({ remarkPlugins: [remarkMermaid, [relativeLinks, { docs, base }]] }) },
  integrations: [
    mermaid(),
    starlight({
      title: "Egress MCP",
      description: "Let an AI agent pay suppliers and staff, inside limits that a person sets.",
      logo: { src: "./public/logo.svg" },
      favicon: "/logo.svg",
      customCss: ["./src/styles/egress.css"],
      social: [{ icon: "github", label: "GitHub", href: REPO }],
      editLink: { baseUrl: `${REPO}/edit/main/guide/` },
      sidebar: [
        { label: "Start here", items: ["index", "getting-started/quick-start", "getting-started/client-setup"] },
        { label: "Understand it", items: ["concepts/how-it-works", "concepts/worked-numbers", "concepts/glossary"] },
        {
          label: "Use it",
          items: ["guides/business-owners", "guides/agent-builders", "guides/approvals", "guides/embedding"],
        },
        {
          label: "Look it up",
          items: ["reference/policy", "reference/mcp-tools", "reference/mcp-cli", "reference/state-files", "reference/errors", "project/troubleshooting"],
        },
        { label: "Security", items: ["security/threat-model", "project/security"] },
        {
          label: "Work on it",
          items: ["project/contributing", "developer/setup", "developer/architecture", "developer/testing", "developer/ci", "developer/adding-features", "developer/release-checklist"],
        },
        { label: "Releases", items: ["project/limitations", "project/compatibility", "project/changelog"] },
        { label: "Egress SDK and project", link: "https://egress90.github.io/Egress-sdk/", attrs: { rel: "external" } },
      ],
    }),
  ],
});
