# Notes for coding agents

Egress-mcp is an MCP server that lets an AI agent make payouts inside a policy that a person writes. It needs Node.js 22.12
or later and the built SDK in `../Egress-sdk`.

## Commands

```sh
npm ci
npm run typecheck && npm run lint && npm test
npm run demo                              # a whole session with stand-ins
(cd guide && npm ci && npm run build)     # the docs, with a link check
```

## Layout

- `src/server.ts`: the five tools. `src/service.ts`: what they do. `src/policy.ts`: yes or no.
- `src/audit.ts`: the log, which is also the only record of what was spent.
- `test/anchor.ts`, `test/horizon.ts`: the stand-ins every test uses.
- `guide/src/content/docs/`: the documentation site.
- `docs/wave-issues.md`: issues for contributors, read by `scripts/create-issues.sh`.

## Rules

- A tool argument never loosens a limit, adds a receiver or approves a payout.
- Write `payout_submitted` before paying, so a crash can't leave money uncounted.
- Refuse when a file is missing, damaged or not understood.
- Keep keys, tokens and receivers' details out of answers, errors and the log.
- Standard output belongs to the protocol while the server runs. Print on standard error.
- Imports end in `.js`. Match the style around your change, as there is no formatter.
- Update the docs, `policy.example.yaml` and `CHANGELOG.md` with the code.
- Test network and local stand-ins only. Never commit a secret.
