# Contributing

## Setup

You need Node.js 20 or later. The SDK is a sibling checkout until it is published to npm
(`package.json` uses `file:../Egress-sdk`):

```sh
git clone https://github.com/Egress90/Egress-sdk ../Egress-sdk
(cd ../Egress-sdk && npm ci && npm run build)
npm ci
```

## Before opening a pull request

Run what CI runs (`.github/workflows/ci.yml`):

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

## Guidelines

- One focused change per pull request, with [Conventional Commit](https://www.conventionalcommits.org) messages.
- Say `Closes #<issue>` in the pull request.
- Policy checks must stay in the server and run before signing. A change that lets a tool argument loosen a limit will not be accepted.
- Tests drive the server through the MCP client against the mock anchor in `test/anchor.ts`. Do not call public networks from the default test run.
- Never commit keys, tokens, `policy.yaml` or `.egress/`. Testnet and local networks only.
- Update `README.md`, `policy.example.yaml` and `CHANGELOG.md` when behaviour changes.

Open work is listed in [docs/wave-issues.md](docs/wave-issues.md).
