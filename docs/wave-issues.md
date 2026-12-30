# Wave issues

Open tasks, each sized for one contributor in a one-week Wave sprint.
Points: Trivial 100, Medium 150, High 200.

Every task starts from the same setup and must keep CI green. The SDK is a
sibling checkout until it is published to npm:

```sh
git clone https://github.com/Egress90/Egress-sdk ../Egress-sdk
(cd ../Egress-sdk && npm ci && npm run build)
npm ci
npm run typecheck && npm run lint && npm test && npm run build
```

`scripts/create-issues.sh` turns each `## ` section of this page into a GitHub
issue, so keep the layout: a commit-style title, the `Complexity` and `Type`
lines, then `### Summary`, `### Acceptance Criteria` and `### Tech Stack`.

---

## feat(approval): webhook approval with timeout

- Complexity: High
- Type: feature

### Summary

Payouts above `limits.approvalAbove` wait for a human to run
`egress-mcp approve <id>`. Add a second approval channel: the server POSTs the
approval request (plan summary, amount, receiver label, plan hash) to a
configured `approval.webhook` URL, and an approver answers with a signed
response (HMAC with a shared secret from `EGRESS_APPROVAL_SECRET`) to a local
callback endpoint or by polling a URL. Requests expire after
`approval.timeoutMinutes` and an expired request counts as rejected.

Affected files: `src/approval.ts`, `src/policy.ts`, `src/service.ts`, `src/bin.ts`, `test/`.

Test command: `npm test`

### Acceptance Criteria

- [ ] The webhook payload and response signature scheme are documented in the README.
- [ ] A response whose plan hash does not match the stored plan is rejected.
- [ ] Expired requests never execute; covered by a test with a fake clock.
- [ ] The file-based CLI approval keeps working.

### Tech Stack

TypeScript, Node `http`/`fetch`, HMAC-SHA256 (`node:crypto`).

## feat(transport): Streamable HTTP transport with bearer authentication

- Complexity: High
- Type: feature

### Summary

The server speaks MCP over stdio only. Add `egress-mcp serve --http --port N` using
the MCP SDK's Streamable HTTP transport. It must bind to `127.0.0.1` by default,
require a bearer token from `EGRESS_HTTP_TOKEN` (constant-time comparison),
validate the `Origin` and `Host` headers, and refuse to start without a token.

Affected files: `src/bin.ts`, `src/http-server.ts` (new), `README.md`, `test/`.

Test command: `npm test`

### Acceptance Criteria

- [ ] Requests without the token get 401 and never reach a tool.
- [ ] A test starts the server on an ephemeral port and calls `egress_list_corridors` through the MCP client.
- [ ] README documents the threat model for exposing the port.

### Tech Stack

TypeScript, `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport`), Node `http`.

## feat(audit): hash-chained audit log with a verify command

- Complexity: Medium
- Type: feature

### Summary

`audit.jsonl` is append-only by convention. Make tampering detectable: each entry
stores `prev` (the SHA-256 of the previous line) and `hash`. Add
`egress-mcp audit verify` that re-computes the chain and prints the first broken
line. Existing logs without hashes must keep loading; the chain starts at the first
hashed entry.

Affected files: `src/audit.ts`, `src/bin.ts`, `test/audit.test.ts` (new).

Test command: `npm test`

### Acceptance Criteria

- [ ] Editing, deleting or reordering a line makes `audit verify` exit non-zero and name the line.
- [ ] Spend totals for the caps are unchanged.
- [ ] Concurrent appends from one process never interleave lines.

### Tech Stack

TypeScript, `node:crypto`, JSON Lines.

## feat(policy): per-receiver caps and a rolling 24-hour window

- Complexity: Medium
- Type: feature

### Summary

Caps are per asset and use calendar UTC day and month. Add optional per-receiver
`limits` (per payout and daily) and an option `window: rolling` that measures the
daily cap over the last 24 hours. Prepare and execute must both explain which cap
blocked a payout.

Affected files: `src/policy.ts`, `src/audit.ts`, `src/service.ts`, `policy.example.yaml`, `test/policy.test.ts`.

Test command: `npm test`

### Acceptance Criteria

- [ ] Policy schema, example file and README describe the new fields.
- [ ] Boundary tests: exactly at the cap, one stroop over, window edge.
- [ ] Policies without the new fields behave exactly as before.

### Tech Stack

TypeScript, `zod`, `yaml`.

## feat(policy): return refunded payouts to the caps

- Complexity: Medium
- Type: feature

### Summary

Every submitted payout counts against the caps even if the anchor later refunds it.
When `egress_payout_status` sees `refunded` (or `expired`/`error` for a payout that
never left Stellar), write a `payout_refunded` audit entry and subtract the refunded
amount from the daily and monthly totals of the window in which it was spent.

Affected files: `src/audit.ts`, `src/service.ts`, `test/service.test.ts`.

Test command: `npm test`

### Acceptance Criteria

- [ ] A refunded payout frees its budget exactly once, however often status is polled.
- [ ] Partial refunds (`refunds.amount_refunded`) are handled.
- [ ] Documented in the README policy section.

### Tech Stack

TypeScript, SEP-31 `refunds` object.

## feat(cli): update a receiver's SEP-12 record after pending_customer_info_update

- Complexity: Medium
- Type: feature

### Summary

When the anchor reports `pending_customer_info_update`, the server shows what is
missing but a human has to edit the policy file and there is no way to resend it.
Add `egress-mcp customer update <receiverId> <transactionId>` that reads the
fields the anchor listed from `GET /customer`, takes the values from the receiver's
`fields` in the policy file (never from the agent), and sends SEP-12 `PUT /customer`
with the `transaction_id`.

Affected files: `src/bin.ts`, `src/service.ts`, `test/service.test.ts`.

Test command: `npm test`

### Acceptance Criteria

- [ ] Missing values are listed and nothing is sent when any required field is absent.
- [ ] The action is written to the audit log without the field values.
- [ ] Tested against the mock anchor.

### Tech Stack

TypeScript, SEP-12, `@egress90/sdk`.

## feat(signer): load a signer from a module

- Complexity: Medium
- Type: feature

### Summary

Only a local key from `EGRESS_SENDER_SECRET` is supported. Add `EGRESS_SIGNER_MODULE`:
a path or package name whose default export is a function returning a `Signer`
(`publicKey()`, `signTransaction()`), so KMS and wallet backends can be added
without changing this repository. Ship `examples/signer-module.mjs` that wraps a
local key, and refuse to start when both variables are set.

Affected files: `src/signer.ts`, `src/bin.ts`, `examples/`, `README.md`, `test/`.

Test command: `npm test`

### Acceptance Criteria

- [ ] The module is validated (has both methods, public key is a valid `G...`) before the server starts.
- [ ] Errors never print the secret or module contents.
- [ ] Documented with the security caveats of loading code from a path.

### Tech Stack

TypeScript, dynamic `import()`.

## test(policy): table-driven tests for invalid policy files

- Complexity: Trivial
- Type: test

### Summary

`parsePolicy()` validates the policy with zod, but only a few invalid files are tested.
Add a table of invalid policies (unknown anchor in a receiver, missing `perPayout`,
non-decimal amounts, more than 7 decimals, duplicate receiver ids, empty anchors)
and assert the error message names the offending field. Fix gaps the table exposes
(duplicate receiver ids are currently accepted).

Affected files: `src/policy.ts`, `test/policy.test.ts`.

Test command: `npm test`

### Acceptance Criteria

- [ ] At least ten invalid cases with the expected message fragment.
- [ ] Duplicate receiver ids and duplicate anchor domains are rejected.

### Tech Stack

TypeScript, `zod`, `vitest`.

## docs(policy): reference page for every policy field

- Complexity: Trivial
- Type: docs

### Summary

`policy.example.yaml` shows a policy but the meaning of each field, how amounts are
counted, and which checks run at prepare versus execute time are only in code.
Write `docs/policy-reference.md` with a table of fields (type, required, default,
effect), the evaluation order, and three worked examples with numbers (a payout inside
the caps, one that needs approval, one that is denied by the daily cap).

Affected files: `docs/policy-reference.md` (new), `README.md`.

Test command: `npm run lint`

### Acceptance Criteria

- [ ] Every field in `src/policy.ts` is listed.
- [ ] The worked examples match the behaviour of `evaluate()`; add a test that runs them.

### Tech Stack

Markdown, TypeScript, `vitest`.
