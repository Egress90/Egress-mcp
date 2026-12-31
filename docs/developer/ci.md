# Continuous integration

The repository has one workflow, `.github/workflows/ci.yml`, named `CI`. This page is derived from reading the file; it does not
contain run results from GitHub.

## Triggers

`pull_request` and `push` to `main`.

## Job `test` ("typecheck, lint, test, build")

Runs on `ubuntu-latest` as a matrix over Node.js `20` and `22`. Because `@egress90/sdk` is a `file:../Egress-sdk` dependency, the
job checks out and builds the SDK first. A comment in the workflow notes this arrangement lasts "until @egress90/sdk is published
to npm".

| Step | Detail |
|---|---|
| Checkout MCP | `actions/checkout@v4` with `path: Egress-mcp` |
| Checkout SDK | `actions/checkout@v4` with `repository: Egress90/Egress-sdk` and `path: Egress-sdk` (its default branch at the time of the run) |
| Node | `actions/setup-node@v4` with the matrix version (no npm cache configured) |
| Build the SDK | `working-directory: Egress-sdk`: `npm ci`, `npm run build` |
| Install | `working-directory: Egress-mcp`: `npm ci` |
| Typecheck | `npm run typecheck` (`tsc --noEmit`) |
| Lint | `npm run lint` (`eslint .`) |
| Test | `npm test` (`vitest run`) |
| Build | `npm run build` (`tsc -p tsconfig.build.json`) |

What fails each step:

- `npm ci`: `package.json` and `package-lock.json` out of step, or the SDK checkout missing.
- Typecheck: a type error in `src`, `test` or the config files; also an incompatible change in the SDK's declarations.
- Lint: `@eslint/js` and `typescript-eslint` recommended rules (for example `@typescript-eslint/no-explicit-any`).
- Test: any failing test (19 today).
- Build: a compile error in `src/`.

## Consequences

- The workflow tests against the SDK's current default branch, not a pinned version. An SDK change that breaks the server appears
  here on the next run.
- There is no testnet or network job: all tests use local servers.
- The Node 20 leg is where the dependencies' engine ranges matter (see [Compatibility](../project/compatibility.md)).

## Reproducing locally

```sh
(cd ../Egress-sdk && npm ci && npm run build)
npm ci && npm run typecheck && npm run lint && npm test && npm run build
```

## Pull request names and branch protection

Check names shown on a pull request are the job name with the matrix value: `typecheck, lint, test, build (20)` and
`typecheck, lint, test, build (22)`. If branch protection requires them, keep the names in step with the workflow.

## Other automation

| File | Purpose |
|---|---|
| `scripts/create-issues.sh` | Creates GitHub issues from `docs/wave-issues.md` using the GitHub CLI |
| `.github/pull_request_template.md` | `Closes #`, what changed, how it was tested, the four npm scripts, changelog |
| `.github/ISSUE_TEMPLATE/bug_report.md`, `feature.md` | Issue templates (labels `bug` and `enhancement`) |

`scripts/create-issues.sh [--repo owner/name] [--dry-run]` splits `docs/wave-issues.md` at every `## ` heading outside a code
fence. The heading is the issue title; the `- Complexity:` line (`trivial`, `medium`, `high`) and `- Type:` line become the labels
`complexity:<x>` and `type:<y>`; the body must contain `### Summary`, `### Acceptance Criteria` and `### Tech Stack`. Existing
titles are skipped; `--dry-run` prints what it would do without calling `gh`. Keep that format when editing the page.
