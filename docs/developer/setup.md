# Developer setup

For contributors and maintainers of Egress-mcp. Contribution rules are in [Contributing](../project/contributing.md).

## Prerequisites

- Node.js 22.12 or later is the verified baseline (the package declares `>=20`; see [Compatibility](../project/compatibility.md)).
- npm (the repository uses `package-lock.json`; CI uses `npm ci`) and Git. No other tools are required.

## The SDK sibling

`package.json` declares `"@egress90/sdk": "file:../Egress-sdk"`. npm installs it as a symbolic link to the sibling directory, and
the SDK's `package.json` points `main` and `types` at its `dist/` folder, so the SDK must be built before anything here compiles.

```
workspace/
  Egress-sdk/     built with npm run build
  Egress-mcp/     this repository
```

## First build

```sh
git clone https://github.com/Egress90/Egress-sdk
git clone https://github.com/Egress90/Egress-mcp
(cd Egress-sdk && npm ci && npm run build)
cd Egress-mcp
npm ci
npm run typecheck && npm run lint && npm test && npm run build
```

Expected on a healthy tree: `Test Files 2 passed (2)`, `Tests 19 passed (19)`, and `tsc --noEmit` printing nothing. After
changing the SDK, rebuild it before running these commands here.

## Scripts

| Script | Command | Purpose |
|---|---|---|
| `npm run build` | `tsc -p tsconfig.build.json` | Compile `src/` to `dist/` (ES2022, NodeNext, declarations). `dist/bin.js` is the executable |
| `npm run typecheck` | `tsc --noEmit` | Typecheck `src`, `test`, `vitest.config.ts`, `eslint.config.js` |
| `npm run lint` | `eslint .` | `@eslint/js` and `typescript-eslint` recommended rules; ignores `dist` and `node_modules` |
| `npm test` | `vitest run` | `test/**/*.test.ts`, 20-second per-test timeout |
| `npm start` | `node dist/bin.js` | Run the server (needs the environment variables below) |

## Environment

| Variable | Needed for |
|---|---|
| `EGRESS_POLICY` | `npm start`: path to a policy file. Start from `policy.example.yaml` |
| `EGRESS_SENDER_SECRET` | `npm start`: a throwaway **testnet** secret key |
| `EGRESS_STATE_DIR` | `npm start` and the approval commands; default `.egress` |

The tests need none of these. No `.env` file is loaded by the code; `.env.example` documents the names. `policy.yaml`, `.env` and
`.egress/` are in `.gitignore`: never commit them.

## Useful commands

```sh
npx vitest run test/policy.test.ts                     # one file, no network, fast
npx vitest run -t "daily cap"                          # one test by name
EGRESS_POLICY=./policy.yaml EGRESS_SENDER_SECRET=S... EGRESS_STATE_DIR=./.egress node dist/bin.js
node dist/bin.js approvals                             # list approval requests
```

On a loaded machine the first Vitest run can take minutes, almost all of it module import time.

## Code conventions

- TypeScript strict with `noUncheckedIndexedAccess`; module `NodeNext`, so relative imports end in `.js`.
- No formatter is configured; follow the surrounding style (two-space indentation, double quotes, semicolons, trailing commas).
- Policy semantics live in `src/policy.ts` and must stay pure; I/O lives in `src/service.ts`.
- A change that lets a tool argument loosen a limit will not be accepted.

## Documentation

`docs/` is a standalone GitBook source (`.gitbook.yaml` sets `root: ./docs/`). Keep `SUMMARY.md` and the relative links valid.
Links to the SDK documentation use full GitHub URLs because the two sites are independent.
