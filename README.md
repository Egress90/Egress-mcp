# Egress MCP

[![CI](https://github.com/Egress90/Egress-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/Egress90/Egress-mcp/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

An MCP server that lets AI agents pay out fiat through Stellar anchors (SEP-31), inside spending policies that
humans control.

## Why it matters for Stellar

Agent payment tooling on Stellar (x402, MPP) moves USDC between on-chain parties. A business's agent also has to pay
suppliers and invoices in local currency. Stellar anchors do this with SEP-31, and the flow (SEP-1, SEP-10, SEP-12,
SEP-38, SEP-31) is what the [Egress SDK](https://github.com/Egress90/Egress-sdk) implements. This server puts that SDK
behind five MCP tools and enforces limits **before anything is signed**, so the agent cannot override them.

The business is the sending customer: it completes KYB with the anchor through the anchor's normal process. Egress
does not verify identities or invent customer data; receiver records are written by humans in the policy file.

## Install

The SDK is not on npm yet, so build both repositories side by side:

```sh
git clone https://github.com/Egress90/Egress-sdk
git clone https://github.com/Egress90/Egress-mcp
(cd Egress-sdk && npm ci && npm run build)
cd Egress-mcp && npm ci && npm run build
```

Requires Node.js 20 or later as declared in `package.json`; the dependencies (`@stellar/stellar-sdk` 17.5, `vitest` 5.1) declare Node.js 22.12 or later, which is the version the documentation was verified on (see [compatibility](docs/project/compatibility.md)).

## Quick start

1. Copy `policy.example.yaml` to `policy.yaml` and edit anchors, receivers and caps.
2. Set the environment (names are in `.env.example`):

   ```sh
   export EGRESS_POLICY=./policy.yaml
   export EGRESS_SENDER_SECRET=S...   # a testnet secret key
   ```

3. Add the server to your MCP client (stdio):

   ```json
   {
     "mcpServers": {
       "egress": {
         "command": "node",
         "args": ["/path/to/Egress-mcp/dist/bin.js"],
         "env": { "EGRESS_POLICY": "/path/to/policy.yaml", "EGRESS_SENDER_SECRET": "S..." }
       }
     }
   }
   ```

4. Approve large payouts as a human:

   ```sh
   node dist/bin.js approvals          # list requests
   node dist/bin.js approve <planId>   # or: reject <planId>
   ```

## Tools

| Tool | Purpose |
|---|---|
| `egress_list_corridors` | Allowlisted anchors with limits, fees and funding methods, the receivers, and the caps in force |
| `egress_get_quote` | SEP-38 indicative price (or a firm quote) for a receiver's destination currency |
| `egress_prepare_payout` | Validates receiver, anchor limits and policy; returns a plan; never pays |
| `egress_execute_payout` | Executes a prepared plan: policy re-checked, approval required above the threshold |
| `egress_payout_status` | Anchor status, including what a human must supply when the anchor needs more information |

## Policy and safety

Enforced in the server, in this order, before signing: allowlisted anchor, asset and receiver; per-payout cap; daily and
monthly caps per asset (counted from the audit log, UTC); human approval above a threshold. Every action is appended to
`<state dir>/audit.jsonl` with keys and tokens redacted. Approvals are files bound to a hash of the reviewed plan.
Submitted payouts count against the caps immediately, and a refund does not give the budget back.
The policy fails closed: an anchor asset without a `perPayout` cap does not load, and mainnet passphrases are refused.

## Configuration

| Name | Purpose |
|---|---|
| `EGRESS_POLICY` | Path to the policy YAML (required to serve) |
| `EGRESS_SENDER_SECRET` | Testnet secret key of the business account (development signer) |
| `EGRESS_STATE_DIR` | Audit log, plans and approvals. Default `./.egress` |

Signing goes through the `Signer` interface of the SDK; the environment-key signer is for development.

## Compatibility

Node.js 20 and 22 in the CI matrix; verified locally on Node.js 24.15 (see [compatibility](docs/project/compatibility.md)). `@modelcontextprotocol/sdk` 1.32, `@stellar/stellar-sdk` 17.5 (through the Egress SDK).
Testnet and local networks.

## Testing

```sh
npm run typecheck && npm run lint && npm test && npm run build
```

Tests drive the real MCP server through an in-memory MCP client against a local mock anchor (stellar.toml, SEP-10 with
real challenge transactions, SEP-12, SEP-31, SEP-38) and a local Horizon stand-in. They cover caps, allowlists,
approval, quotes, anchor information requests, one-time execution and audit redaction.

## Current limitations

- stdio transport only; the Streamable HTTP transport is a [Wave issue](docs/wave-issues.md).
- Approval is a CLI step (files); webhook approval with timeout is not implemented.
- The audit log is append-only by convention; hash chaining is not implemented.
- Only classic payments to `G...` / `M...` destinations (limits of the SDK); SEP-45 contract accounts are not supported.
- The signer reads a key from the environment; KMS and wallet signers are not included.
- A full payout against SDF's testnet reference anchor has not been verified. Verified: the full flow against local mock servers.
- Not audited. Testnet and local networks only.

## Related projects

- [x402 on Stellar](https://stellar.org/blog/foundation-news/x402-on-stellar): pay-per-request USDC payments for agents.
- [stellar-mcp](https://github.com/ggoldani/stellar-mcp): general Stellar MCP server (accounts, payments, Soroban).

Egress MCP covers fiat payouts through anchors under spending policy.

## Documentation

The GitBook documentation is in [docs/README.md](docs/README.md) (`.gitbook.yaml` sets the root): [quick start](docs/getting-started/quick-start.md), [client setup](docs/getting-started/client-setup.md), [how it works](docs/concepts/how-it-works.md), guides for [business owners](docs/guides/business-owners.md), [agent builders](docs/guides/agent-builders.md), [embedders](docs/guides/embedding.md) and [reviewers](docs/guides/reviewers.md), the [tool](docs/reference/mcp-tools.md), [policy](docs/reference/policy.md), [CLI](docs/reference/mcp-cli.md) and [state file](docs/reference/state-files.md) references, [threat model](docs/security/threat-model.md), [limitations](docs/project/limitations.md), [troubleshooting](docs/project/troubleshooting.md) and the [developer guide](docs/developer/setup.md). The SDK documentation is in [Egress-sdk/docs](https://github.com/Egress90/Egress-sdk/tree/main/docs).
Open tasks: [docs/wave-issues.md](docs/wave-issues.md). Contributing: [CONTRIBUTING.md](CONTRIBUTING.md).

## Maintainer

[Egress90](https://github.com/Egress90)

[![Contributors](https://contrib.rocks/image?repo=Egress90/Egress-mcp)](https://github.com/Egress90/Egress-mcp/graphs/contributors)

## License

Apache-2.0
