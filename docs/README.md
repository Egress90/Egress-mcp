# Egress MCP

Egress MCP is a [Model Context Protocol](https://modelcontextprotocol.io) server that lets an AI agent pay out fiat currency
through Stellar anchors using [SEP-31](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0031.md), inside
spending limits that humans control. It is the agent-facing half of the Egress project; the other half is the
[Egress SDK](https://github.com/Egress90/Egress-sdk), a TypeScript client for the SEP-31 sending flow that this server uses.
The SDK's documentation site source is in [Egress-sdk/docs](https://github.com/Egress90/Egress-sdk/tree/main/docs).

## The problem

A business that runs an agent for accounts payable or payroll needs it to pay suppliers and contractors in local currency.
Stellar anchors can deliver that currency to a bank or mobile money account, but sending to one means following a fixed
sequence of specifications (SEP-1, SEP-10, SEP-12, SEP-38, SEP-31) and then making a Stellar payment with the right memo and
amount. Handing that to an agent directly would also hand it the key and the decision about how much to spend and to whom.

## What the server does

- Exposes **five tools** over MCP stdio: `egress_list_corridors`, `egress_get_quote`, `egress_prepare_payout`,
  `egress_execute_payout`, `egress_payout_status`.
- Enforces a **policy file** that humans write: allowlisted anchors, assets and receivers; per-payout, daily and monthly caps
  per asset; an approval threshold. Checks run in the server before anything is signed, once when a plan is prepared and again
  when it is executed. The agent supplies only an anchor domain, a receiver id and an amount.
- Requires **human approval** above the threshold: a file-based request that an operator decides with
  `egress-mcp approve <planId>` or `reject <planId>`, bound to a SHA-256 of the plan that was reviewed.
- Writes an **append-only audit log** (JSON Lines, secrets redacted) that also supplies the daily and monthly totals.
- Signs through the SDK's `Signer` interface. The packaged executable uses a testnet key from `EGRESS_SENDER_SECRET`.

## What it does not do

- It does not verify identities, screen receivers or judge whether a payment is permitted. The business is the sending
  customer and completes KYB with the anchor itself; receiver data comes from the business's own records in the policy file.
- It does not hold funds, run as a hosted service or choose between anchors.
- It does not run on mainnet in this release (the public network passphrase is refused).
- It has no HTTP transport, webhook approval, hash-chained audit log, per-receiver caps, KMS signer or SEP-45 support yet. See
  [Limitations](project/limitations.md).

## Status

Version 0.1.0, not published to npm, not audited, testnet and local networks only. 19 tests pass against a local mock anchor
and Horizon stand-in, driving the real server through an in-memory MCP client. A complete payout against a live anchor has not
been run: SDF's testnet reference anchor listed no SEP-31 asset when checked on 2026-12-31.

## How it fits together

```
 operator (human)                          agent host (MCP client)
 ----------------                          -----------------------
 policy.yaml ------------+                 AI agent
 egress-mcp approve ---+ |                    | tool calls (stdio)
                       v v                    v
                  +--------------------------------+
                  |  egress-mcp                    |   state directory
                  |  policy -> plan -> approval    |-> audit.jsonl, plans/, approvals/
                  |  -> SDK (@egress90/sdk)        |
                  +--------------------------------+
                      |                    |
          SEP-1/10/12/38/31 (HTTPS)   Stellar payment (Horizon)
                      v                    v
               receiving anchor  <---- business's Stellar account
```

## Who should read what

| You are | Start here |
|---|---|
| New to the project | [How it works](concepts/how-it-works.md), then [Limitations](project/limitations.md) |
| Setting up the server | [Quick start](getting-started/quick-start.md), [Client setup](getting-started/client-setup.md) |
| A business or finance owner | [Guide for business and finance owners](guides/business-owners.md) |
| Building or operating an agent | [Guide for agent builders](guides/agent-builders.md) |
| Embedding the service in your own code | [Guide for embedders](guides/embedding.md) |
| A security, compliance or finance reviewer | [Guide for reviewers](guides/reviewers.md), [Threat model](security/threat-model.md) |
| A contributor or maintainer | [Developer setup](developer/setup.md), [Contributing](project/contributing.md), [Wave issues](wave-issues.md) |
| Looking something up | [MCP tools](reference/mcp-tools.md), [Policy file](reference/policy.md), [Command line](reference/mcp-cli.md), [State files](reference/state-files.md), [Errors](reference/errors.md), [Glossary](concepts/glossary.md), [FAQ](project/faq.md), [Troubleshooting](project/troubleshooting.md) |

## Links

- Source: [Egress-mcp](https://github.com/Egress90/Egress-mcp). SDK: [Egress-sdk](https://github.com/Egress90/Egress-sdk).
- SDK reference (client, functions, types): [Egress-sdk/docs/reference](https://github.com/Egress90/Egress-sdk/tree/main/docs/reference).
- Maintainer: [Egress90](https://github.com/Egress90) on GitHub. License: Apache-2.0.
