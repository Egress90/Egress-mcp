# Release checklist

Releases are made by maintainers. Nothing here has been run as a release yet: the package is at 0.1.0, unpublished, and the
changelog lists 0.1.0 as "unreleased". Contributors do not tag or publish.

## Before the release

1. All issues planned for the version are closed or moved. `docs/project/limitations.md` and the README "Current limitations"
   match reality.
2. The SDK version this release depends on is released first. CI builds the SDK's default branch, so make sure it is the version you
   mean to ship against.
3. CI is green on Node 20 and 22 for the default branch. Confirm the Node 20 result explicitly: `@stellar/stellar-sdk` 17.5 and
   `vitest` 5.1 declare a Node 22.12 minimum (see [Compatibility](../project/compatibility.md)). If 20 is not supported, change
   `engines` and the CI matrix.
4. Run the full local sequence from a clean clone: SDK `npm ci && npm run build`, then here `npm ci`, typecheck, lint, test, build.
5. Run a stdio smoke test: start `node dist/bin.js` with a policy and a testnet key, list the tools, call `egress_list_corridors`.
   If SDF's reference anchor (or another anchor) now enables a SEP-31 asset, attempt a small testnet payout and update every
   "not verified end to end" statement.
6. `git ls-files` shows no secret, `.env`, `policy.yaml` or `.egress/`.
7. Docs: every page in `docs/SUMMARY.md` exists, every relative link resolves, command blocks match `package.json` scripts, and
   every figure was produced by running the code on the release commit.

## Versioning

Semantic versioning; below 1.0 a minor bump may contain breaking changes and must say so.

1. Set `version` in `package.json` and refresh the lockfile (`npm install --package-lock-only`).
2. Update the default in `createServer(service, version = "0.1.0")` in `src/server.ts`; it is a constant reported to MCP clients and
   is not read from `package.json`.
3. Update `CHANGELOG.md` and `docs/project/changelog.md`: move "unreleased" to the version and date; list changes, fixes and
   breaking changes. Update version numbers quoted in the README and docs.

## Publishing to npm (when the maintainers decide to)

- `"@egress90/sdk": "file:../Egress-sdk"` cannot be published. Change it to the released SDK version range, regenerate the lockfile
  and remove the sibling checkout from the CI workflow.
- `files` is `["dist", "policy.example.yaml"]` and there is no `prepublishOnly` script: run `npm run build` first and check
  `npm pack --dry-run`.
- The `bin` entry `egress-mcp` points to `dist/bin.js`, which begins with `#!/usr/bin/env node` (verified in the current build).
  Confirm the executable runs after installing the packed tarball into a clean directory.
- Use the maintainers' own npm credentials; never place tokens in the repository.
- Publish the SDK first, then this package.

## Tagging

1. Tag the commit `vX.Y.Z` (annotated) after CI passes on it.
2. Create the release notes from the changelog and state plainly what is verified and what is not (testnet only, not audited).
3. Update `docs/wave-issues.md`: remove or mark finished tasks and keep the section format intact.

## After the release

- Smoke test from a clean directory with the published package: `npx egress-mcp` usage text, then a stdio session.
- Open a new "unreleased" changelog section.

## Security fixes

Prepare privately (see [Security policy](../project/security.md)), release as a patch version, and list the affected versions in the
changelog. Disclose details only after a fix is available.
