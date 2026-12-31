# Adding a feature

Every change follows the same loop: failing test, implementation, documentation, the four CI commands.

1. Read the matching task in [Wave issues](../wave-issues.md) for context, files and acceptance criteria (or open an issue).
2. Write a failing test in `test/` using the mock anchor and the in-memory MCP client.
3. Implement. Keep policy semantics in `src/policy.ts` (pure) and I/O in `src/service.ts`.
4. Export public additions from `src/index.ts`.
5. Update the documentation and `CHANGELOG.md` (table at the end).
6. Run `npm run typecheck && npm run lint && npm test && npm run build`. If SDK code changed, rebuild the SDK first.
7. Open a pull request with `Closes #<issue>`.

## Add or change a policy field

1. Extend `PolicySchema` in `src/policy.ts`; choose the default and whether it is required (prefer failing closed). Zod ignores
   unknown keys, so a new optional control is silently disabled when misspelled: add a test and a documentation warning.
2. If it affects a decision, implement it in `evaluate` and add cases to `test/policy.test.ts`.
3. If it affects tool behaviour, change `src/service.ts` and test it in `test/service.test.ts`.
4. Update `policy.example.yaml`, the [policy reference](../reference/policy.md) (type, default, constraints, example) and its list of
   validation messages.

## Add an MCP tool

1. Register it in `src/server.ts` with `server.registerTool(name, { title, description, inputSchema }, handler)`; wrap the handler
   in `run(...)` so errors are redacted; reuse the `amount` schema for amounts.
2. Put the logic in `EgressService`. Anything that can move money must pass `evaluate` first.
3. Update the expected tool list in the `exposes the five tools` test and add tests.
4. Document the tool in [MCP tools](../reference/mcp-tools.md): arguments, result, errors, side effects; update the README table.

## Add an audit event

1. Call `this.audit.append("<type>", { ... })` in `service.ts`. Write it before the action when the action can fail ambiguously.
2. Assert it through `service.audit.entries()` in a test.
3. Add it to [State files](../reference/state-files.md#audit-events). If it changes how caps or the single-execution guard are
   computed (they read `payout_submitted`), say so there and in the [threat model](../security/threat-model.md).

## Add a CLI command

`src/bin.ts` is the whole CLI. Add the command to `usage()` and to the dispatch, document it in
[Command line](../reference/mcp-cli.md). `bin.ts` has no automated test: run `node dist/bin.js <command>` after
`npm run build` and note the output in the docs.

## Documentation to update

| You changed | Update |
|---|---|
| Policy fields | `policy.example.yaml`, `docs/reference/policy.md`, README |
| Tools | `docs/reference/mcp-tools.md`, README table, `docs/guides/agent-builders.md` if the call sequence changes |
| Errors or result statuses | `docs/reference/errors.md` |
| Audit events or state files | `docs/reference/state-files.md`, the threat model if guarantees change |
| CLI or environment | `docs/reference/mcp-cli.md`, `.env.example` |
| A limitation closed or opened | `docs/project/limitations.md`, README "Current limitations" |
| Dependencies or Node versions | `docs/project/compatibility.md` |

Check figures by running the code. `docs/concepts/worked-numbers.md` describes how its numbers were produced.

## Keeping `docs/wave-issues.md` valid

`scripts/create-issues.sh` parses it. Each issue is a `## <commit-style title>` section with `- Complexity: Trivial|Medium|High`,
`- Type: <kind>`, and the headings `### Summary`, `### Acceptance Criteria`, `### Tech Stack`. Verify with
`scripts/create-issues.sh --dry-run`, which does not contact GitHub.
