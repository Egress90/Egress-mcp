---
title: Set up
description: Get a working copy, and learn the commands.
---

You need Git, npm and Node.js 22.12 or later.

```sh
git clone https://github.com/Egress90/Egress-sdk
git clone https://github.com/Egress90/Egress-mcp
(cd Egress-sdk && npm ci && npm run build)
cd Egress-mcp
npm ci
npm test
```

Keep the folders side by side: `package.json` points to `../Egress-sdk`. After you change the SDK, build it again.

## Commands

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Checks the types in the source, tests and examples |
| `npm run lint` | Runs ESLint |
| `npm test` | Builds, then runs every test. The command-line tests start the built server |
| `npm run build` | Writes `dist/` |
| `npm run demo` | A whole session with stand-ins |
| `npm start` | Starts the built server. It needs [settings](../reference/mcp-cli.md#settings) |

One file, or one test:

```sh
npx vitest run test/policy.test.ts
npx vitest run -t "rolling window"
```

`npx vitest` doesn't build. Run `npm run build` first if you changed something the command-line tests use.

## Style

- TypeScript in strict mode. Imports end in `.js`, because the output is ESM.
- Two spaces, double quotes, semicolons. There is no formatter, so match the code around yours.
- A comment says why, not what.

## These docs

```sh
cd guide
npm ci
npm run dev      # a live preview
npm run build    # the real site, and a check of every internal link
```

Pages are Markdown in `guide/src/content/docs/`. Link to another page by its file, such as `../reference/policy.md`. A new page also
needs a line in `guide/astro.config.mjs`.
