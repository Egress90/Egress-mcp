---
title: Checks on GitHub
description: The automatic checks, when they run, and how to read a failure.
---

| Workflow | Job | Runs on | Does |
| --- | --- | --- | --- |
| `ci.yml` | `typecheck, lint, test, build (22)` and `(24)` | Every pull request and every push to `main` | Builds the SDK, then checks the server on both Node.js versions |
| `ci.yml` | `docs` | The same | Builds these pages and checks every internal link |
| `pages.yml` | `publish` | A push to `main` that changes `guide/` | Publishes these pages |

The first two must pass before a merge.

The checks use the newest `main` of Egress-sdk. A change that needs a new SDK function passes only after that function is
merged there. A maintainer can start `CI` by hand with another SDK branch.

## When one fails

```sh
npm run typecheck && npm run lint && npm test
(cd guide && npm ci && npm run build)
```

| Step | Usual cause |
| --- | --- |
| `Build the SDK` | The problem is in Egress-sdk |
| `npm ci` | `package.json` changed without the lock file. Run `npm install` and commit both |
| `npm run typecheck` | The SDK's types changed, or an import has no `.js` at the end |
| `docs` | A link to a page or heading that was renamed. The output names both |

## Permissions

The checks can only read the repository. `pages.yml` can also publish the site. No workflow has a secret, and pull requests
from forks get the same checks.
