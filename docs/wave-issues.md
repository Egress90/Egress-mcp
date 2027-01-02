# Wave issues

Open tasks, each sized for one contributor in a one-week Wave sprint.
Points: Trivial 100, Medium 150, High 200.

Every task starts from the same setup and must keep CI green. The SDK is a
sibling checkout until it is published to npm:

```sh
git clone https://github.com/Egress90/Egress-sdk ../Egress-sdk
(cd ../Egress-sdk && npm ci && npm run build)
npm ci
npm run typecheck && npm run lint && npm test
```

`scripts/create-issues.sh` turns each `## ` section of this page into a GitHub
issue, so keep the layout: a commit-style title, the `Complexity` and `Type`
lines, then `### Summary`, `### Acceptance Criteria` and `### Tech Stack`.

---

## feat(transport): Streamable HTTP transport with bearer authentication

- Complexity: High
- Type: feature

### Summary

The server speaks MCP over standard input and output only, so it has to run on the same machine as the agent app. Add
`egress-mcp serve --http --port N` with the MCP SDK's Streamable HTTP transport. Running the server on another machine is also
the best way to keep an agent away from the policy and the approvals.

It must bind to `127.0.0.1` unless told otherwise, require a token from `EGRESS_HTTP_TOKEN` with a constant-time comparison,
check the `Origin` and `Host` headers, and refuse to start without a token.

Affected files: `src/bin.ts`, `src/http-server.ts` (new), `test/`, `guide/src/content/docs/getting-started/client-setup.md`,
`guide/src/content/docs/security/threat-model.md`.

Test command: `npm test`

### Acceptance Criteria

- [ ] A request without the token gets 401 and never reaches a tool.
- [ ] A test starts the server on a free port and calls `egress_list_corridors` through the MCP client.
- [ ] Two sessions at once can't both use the last of a limit, and a test shows it.
- [ ] The threat model covers the open port.

### Tech Stack

TypeScript, `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport`), Node.js `http`.

---

## feat(cli): send payout details the anchor asks for later

- Complexity: Medium
- Type: feature

### Summary

When an anchor reports `pending_transaction_info_update`, `egress_payout_status` shows the fields, but the server has no way to
send them. A person has to contact the anchor. `customer update` already does this for details about a receiver. Add
`egress-mcp transaction update <transactionId> --field name=value` on top of the SDK's `updateTransaction`.

It stays a command and not a tool, because an agent shouldn't supply facts to an anchor in the business's name.

Affected files: `src/bin.ts`, `src/service.ts`, `test/service.test.ts`, `test/cli.test.ts`, `test/anchor.ts`,
`guide/src/content/docs/reference/mcp-cli.md`.

Test command: `npm test`

### Acceptance Criteria

- [ ] The command sends only fields that the anchor asked for, and refuses others by name.
- [ ] If a required field is missing, it lists the names, sends nothing and exits with 1.
- [ ] The log gets an event with the names of the fields, never the values.
- [ ] `needs.action` in `egress_payout_status` names the command.

### Tech Stack

TypeScript, SEP-31, Vitest.

---

## feat(webhook): tell a person when a payout fails

- Complexity: Medium
- Type: feature

### Summary

A payment with an unclear result is written to the log as `payout_pay_failed`, and someone has to look. Nobody is told. Add an
optional `notify.url` to the policy. The server sends a signed message there for the events a person has to act on:
`payout_pay_failed`, `payout_customer_info_needed`, `payout_transaction_info_needed` and `payout_refunded`.

Reuse the signing in `src/webhook.ts`, with its own word in the signed text, so a notification can't be used as an approval
request or a decision.

Affected files: `src/policy.ts`, `src/webhook.ts`, `src/service.ts`, `test/webhook.test.ts`, `policy.example.yaml`,
`guide/src/content/docs/reference/policy.md`.

Test command: `npm test`

### Acceptance Criteria

- [ ] A notification that can't be delivered never stops or repeats a payout. It is logged.
- [ ] The message holds ids, amounts, the outcome and the Stellar hash, and no receiver details or secrets.
- [ ] `verifyWebhook` accepts it only as a notification.
- [ ] Tests cover a good delivery, an error answer and a service that doesn't answer.

### Tech Stack

TypeScript, HMAC-SHA256 (`node:crypto`), Zod, Vitest.

---

## feat(audit): export the log for bookkeeping

- Complexity: Medium
- Type: feature

### Summary

The log has one line for each event, so a payout is spread over several lines. A bookkeeper wants one row for each payout.
Add `egress-mcp audit export --format csv|json [--from DATE] [--to DATE]`, which joins the events of a payout.

Check the chain first, and refuse to export a broken log unless `--force` is given.

Affected files: `src/export.ts` (new), `src/bin.ts`, `test/audit.test.ts`, `test/cli.test.ts`,
`guide/src/content/docs/reference/mcp-cli.md`.

Test command: `npm test`

### Acceptance Criteria

- [ ] One row for each payout: date, receiver id, anchor, asset, amount, refunded amount, last known status, approver,
      transaction id and Stellar hash.
- [ ] The CSV is safe to open in a spreadsheet: quotes and commas are escaped, and a value that starts with `=`, `+`, `-` or
      `@` can't run as a formula.
- [ ] Payouts with an unclear result are marked, not left out.
- [ ] The sum of the exported amounts, less refunds, equals what the limits counted for the same month.

### Tech Stack

TypeScript, Node.js, CSV (RFC 4180), Vitest.

---

## feat(server): tool annotations and structured results

- Complexity: Trivial
- Type: feature

### Summary

MCP lets a tool say whether it only reads and whether it changes something outside, so that an agent app can ask for
permission at the right moment. It also lets a tool return typed data next to the text. The five tools do neither.

Add annotations to each tool, an `outputSchema`, and `structuredContent` that matches it. Keep the JSON text for apps that read
only that.

Affected files: `src/server.ts`, `test/service.test.ts`, `guide/src/content/docs/reference/mcp-tools.md`.

Test command: `npm test`

### Acceptance Criteria

- [ ] `egress_execute_payout` is marked as changing things and not repeatable. The reading tools are marked as read-only.
- [ ] Every answer in `service.test.ts` passes its schema, including all five results of `egress_execute_payout`.
- [ ] The names of the annotations are checked against the current MCP specification.
- [ ] The tools page lists the annotations.

### Tech Stack

TypeScript, `@modelcontextprotocol/sdk`, Zod, Vitest.

---

## docs(setup): a tested guide for one agent app

- Complexity: Trivial
- Type: docs

### Summary

The setup page shows a general configuration block, because no particular agent app was tried. Pick one app that can start a
local MCP server, connect Egress to it with a test key, and write down exactly what worked.

Affected files: `guide/src/content/docs/getting-started/` (a new page), `guide/astro.config.mjs`,
`guide/src/content/docs/project/compatibility.md`.

Test command: `cd guide && npm run build`

### Acceptance Criteria

- [ ] The page names the app's version, the operating system and the date.
- [ ] It says where the configuration goes, and how to see the server's error output in that app.
- [ ] It says how to keep that app's agent away from the policy and the state folder, or that the app can't do it.
- [ ] A short transcript shows the corridor list and a refused payout, with no real key or address.

### Tech Stack

Markdown, Starlight, MCP.
