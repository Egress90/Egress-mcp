# Errors and statuses

This page lists every error the Egress MCP server raises or returns, what causes it and how to fix it. Messages are quoted exactly as
the code writes them (`<...>` marks a value filled in at runtime). Errors that originate in the SDK (for example
`AnchorHttpError`, `AuthError`, `DiscoveryError`, `AddressError`, `CustomerInfoNeededError`) reach the agent as the text of a tool
error; their classes, messages, causes and fixes are documented in the
[SDK error reference](https://github.com/Egress90/Egress-sdk/blob/main/docs/reference/errors.md).

Common SDK messages seen through the tools:

| Message | Meaning |
|---|---|
| `stellar.toml of <domain> has no <property>` | The anchor does not publish an endpoint the flow needs |
| `Invalid SEP-10 challenge: <reason>` | The anchor's challenge failed verification; nothing was signed |
| `Anchor request failed with HTTP <status>: <url>` | The anchor answered an error |
| `Refusing to send a token over plain HTTP to <host>` | An anchor endpoint is not HTTPS and not a loopback host |
| `Muxed contract (W...) destinations are not supported yet; refusing to pay without the mux id` | The anchor returned a `W...` address |
| `Contract (C...) destinations need a SAC transfer, not supported yet` | The anchor returned a `C...` address |
| `Anchor did not return a memo; refusing to pay` | The transaction had no memo |

## Errors raised by the server

The MCP server returns tool failures as a tool result with `isError: true` and a text message (secrets redacted). Invalid
input is rejected by the tool's schema before any code runs. In the table, "tool" is where it appears.

### Input validation (all tools)

| Message | Cause | Fix |
|---|---|---|
| `MCP error -32602: Input validation error: Invalid arguments for tool egress_prepare_payout: Invalid string: must match pattern /^\d+(\.\d{1,7})?$/ at amount` | `amount` is not a positive decimal string with up to seven places | Send a string such as `"50"` or `"10.25"`; no sign, exponent or thousands separators |

### Errors from tools

| Message | Tool | Cause | Fix |
|---|---|---|---|
| `receiver <id> is not allowlisted for <anchor>` | `egress_get_quote` | No receiver with that id registered with that anchor | Use an id from `egress_list_corridors` |
| `receiver <id> has no destinationAsset configured` | `egress_get_quote` | The receiver is paid in the sent asset, so there is nothing to quote | A human adds `destinationAsset` to the receiver |
| `anchor <domain> is not allowlisted` | `egress_get_quote`, execute | Anchor not in the policy | Use a listed anchor |
| `invalid plan id` | `egress_execute_payout` | The id contains characters outside `A-Za-z0-9-` | Pass the `planId` exactly as returned |
| `unknown plan <id>` | `egress_execute_payout` | No plan file with that id in `<stateDir>/plans` | Prepare again. Check that the server and the plan share the same `EGRESS_STATE_DIR` |
| `plan <id> was already executed` | `egress_execute_payout` | The audit log has a `payout_submitted` entry for this plan | A plan is single use. Prepare a new plan if you really want another payout |
| `plan <id> expired; prepare a new one` | `egress_execute_payout` | More than 30 minutes (default) passed since the plan was created | Prepare again |
| `approval record does not match this plan` | `egress_execute_payout` | The approval file for this plan holds a different plan hash than the plan file | Someone edited the plan or approval file. Investigate; do not approve |
| `unknown transaction <id>` | `egress_payout_status` | No `payout_created` entry for this anchor transaction id in the audit log | Only payouts created by this server (same state directory) can be queried |
| Any other text | any | Network failure, anchor error or SDK error. The message is the SDK or runtime message (redacted), see the SDK table | See the SDK table |

### Results that are not errors

`egress_prepare_payout` returns `allowed: false` with `reasons` instead of failing. The reasons the code can produce:

| Reason | Meaning |
|---|---|
| `Invalid amount "<x>": use a positive decimal with at most 7 decimal places` | Amount could not be parsed (returned alone) |
| `amount must be greater than zero` | Amount is `0` |
| `anchor <domain> is not allowlisted` | Anchor not in the policy |
| `asset <code> is not allowlisted for <domain>` | The requested asset differs from the one configured for the anchor |
| `receiver <id> is not allowlisted` | Unknown receiver id |
| `receiver <id> is not registered with anchor <domain>` | The receiver belongs to a different anchor |
| `no per-payout cap configured for <code>` | No `limits.perPayout` for the asset (with an unknown anchor the code is empty) |
| `amount exceeds the per-payout cap of <cap> <code>` | Above `limits.perPayout` |
| `daily cap of <cap> <code> would be exceeded (already <n>)` | Today's submitted total plus this amount is above `limits.daily` |
| `monthly cap of <cap> <code> would be exceeded (already <n>)` | Same for the month |
| `<anchor> does not accept <code> in SEP-31 /info` | The anchor's `/info` has no enabled entry for the asset |
| `amount is below the anchor minimum of <n>` / `amount is above the anchor maximum of <n>` | Outside `min_amount` / `max_amount` |
| `funding method <m> is not offered by the anchor` | The receiver's `fundingMethod` is not in `funding_methods` |
| `no issuer known for <code>; set anchors[].asset.issuer` | No issuer in the policy or the anchor's `stellar.toml`, and the code is not `XLM` or `native` |

`egress_execute_payout` returns a result object whose `status` is one of:

| `status` | Meaning | Next step |
|---|---|---|
| `submitted` | Anchor transaction created and the Stellar payment submitted. Fields: `transactionId`, `stellarTransactionHash`, `amount`, `assetCode` | Track with `egress_payout_status` |
| `approval_required` | Above the approval threshold and still `pending`. Fields: `approvalId` (equals the plan id), `how` | A human runs `egress-mcp approve <planId>`, then the agent executes again |
| `denied` | The policy no longer allows it (`reasons`), or a human rejected it (`a human rejected this payout`) | Do not retry the same plan |
| `customer_info_needed` | The anchor wants more SEP-12 data. Fields: `customerType`, `message` | A human extends the receiver's `fields` in the policy and restarts the server |
| `transaction_info_needed` | The anchor wants extra transaction fields. Field: `fields` | No tool or CLI command sends these fields in this release; see [Limitations](../project/limitations.md) |

### CLI and startup errors

| Output | Cause | Fix |
|---|---|---|
| `Usage: egress-mcp [serve] \| approvals \| approve <id> \| reject <id>` (exit 2) | Unknown command, or `approve`/`reject` without an id | Use one of the listed commands |
| `Set EGRESS_POLICY to the path of your policy file (see policy.example.yaml)` (exit 2) | `EGRESS_POLICY` is unset | Export the path |
| `Error: Set EGRESS_SENDER_SECRET to a testnet secret key (S...)` (stack trace, exit 1) | `EGRESS_SENDER_SECRET` is unset | Export a testnet secret key |
| `Error: invalid encoded string length: expected 56, got 7` | The value is not a Stellar secret key | Use a valid `S...` seed |
| `Error: no approval request <id>` | The id has no approval file in the state directory the CLI reads | Same `EGRESS_STATE_DIR` as the server; the request is created only when an above-threshold plan is executed |
| `Error: approval <id> is already approved` (or `rejected`) | A decision was already recorded | Decisions are final |
| `Error: Mainnet is not enabled in this release: use the testnet or a local network` | `network.passphrase` is the public network's | Use the testnet passphrase or omit the field |
| A `ZodError` with a path and message, for example `limits.perPayout.USDC: Invalid input: expected string, received number` | The policy file is invalid | See the [policy reference](policy.md) |
| `ENOENT: no such file or directory, open '<path>'` | `EGRESS_POLICY` points to a missing file | Fix the path (relative paths are resolved from the server's working directory) |

## SEP-31 statuses

The ten statuses and what the server does with each are in [How it works](../concepts/how-it-works.md#sep-31-statuses).

## Audit event types

The audit log entry types are listed in [State files](state-files.md#audit-events).
