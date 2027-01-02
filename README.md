<p align="center"><img src="assets/banner.svg" alt="Egress MCP: let an AI agent pay, inside limits a person sets" width="100%"></p>

[![CI](https://github.com/Egress90/Egress-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/Egress90/Egress-mcp/actions/workflows/ci.yml)
[![Docs](https://img.shields.io/badge/docs-egress90.github.io-0b7a66)](https://egress90.github.io/Egress-mcp/)
[![Licence](https://img.shields.io/badge/licence-Apache--2.0-blue)](LICENSE)
![Node.js 22.12+](https://img.shields.io/badge/node-%3E%3D22.12-339933)
![Stellar test network only](https://img.shields.io/badge/stellar-test%20network%20only-orange)

An [MCP](https://modelcontextprotocol.io) server that lets an AI agent pay suppliers and staff in their own currency, through
Stellar anchors. A person writes down who may be paid and how much. The agent can't change that list, go over the limits or
approve its own large payouts.

It is one half of Egress. [Egress-sdk](https://github.com/Egress90/Egress-sdk) does the payment underneath.

> **Early software.** Nobody independent has reviewed it, and it has not completed a payout through a live anchor. It works on
> the Stellar test network only. See [limits and what's next](https://egress90.github.io/Egress-mcp/project/limitations/).

## Try it

You need Node.js 22.12 or later. No account and no network are needed after the install.

```sh
git clone https://github.com/Egress90/Egress-sdk
git clone https://github.com/Egress90/Egress-mcp
(cd Egress-sdk && npm ci && npm run build)
cd Egress-mcp
npm ci
npm test
npm run demo
```

```text
agent   pay acme 50 USDC
server  submitted, transaction tx-1
anchor  pending_receiver
agent   pay acme 600 USDC
server  refused: amount exceeds the per-payout cap of 500 USDC
agent   pay someone-else 50 USDC
server  refused: receiver someone-else is not allowlisted
agent   pay acme 300 USDC
server  approval_required
person  approves it on the command line
server  submitted
log     13 lines, chain intact
```

Next: [connect it to your agent app, safely](https://egress90.github.io/Egress-mcp/getting-started/client-setup/).

## How it works

```mermaid
flowchart LR
  Person -->|writes| Policy[Policy file]
  Person -->|approves| Server
  Agent[AI agent] -->|five tools| Server[Egress MCP]
  Policy --> Server
  Server --> Log[Audit log]
  Server --> SDK[Egress SDK]
  SDK --> Anchor
  SDK --> Stellar
  Anchor -->|local currency| Receiver
```

| Tool | Does |
| --- | --- |
| `egress_list_corridors` | Shows who can be paid, and the limits |
| `egress_get_quote` | Asks for a price |
| `egress_prepare_payout` | Checks a payout and saves a plan |
| `egress_execute_payout` | Checks again, waits for a person if needed, and pays |
| `egress_payout_status` | Says how far it is |

| A person controls | How |
| --- | --- |
| Who | A list of receivers and anchors |
| How much | Limits per payout, day and month, for everyone and for one receiver |
| When to be asked | Above an amount, by command line or through [a service of your own](https://egress90.github.io/Egress-mcp/guides/approvals/) |
| What happened | A log in which a changed line shows |

The limits are only as strong as the files behind them: an agent with a terminal on the same machine could approve its own
payouts. The [threat model](https://egress90.github.io/Egress-mcp/security/threat-model/) says what is protected and what isn't.

## Documentation

Everything is at **[egress90.github.io/Egress-mcp](https://egress90.github.io/Egress-mcp/)**:
[for the person in charge](https://egress90.github.io/Egress-mcp/guides/business-owners/) ·
[for agent builders](https://egress90.github.io/Egress-mcp/guides/agent-builders/) ·
[the policy file](https://egress90.github.io/Egress-mcp/reference/policy/) ·
[limits with real numbers](https://egress90.github.io/Egress-mcp/concepts/worked-numbers/) ·
[commands](https://egress90.github.io/Egress-mcp/reference/mcp-cli/)

## Contribute

Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the [open issues](https://github.com/Egress90/Egress-mcp/issues). Report a
security problem [in private](SECURITY.md).

<a href="https://github.com/Egress90/Egress-mcp/graphs/contributors"><img src="https://contrib.rocks/image?repo=Egress90/Egress-mcp" alt="Contributors"></a>

## Maintainer

| Name | GitHub | Telegram |
| --- | --- | --- |
| cjay | [@Cjay-Cyber-2](https://github.com/Cjay-Cyber-2) | [@cjstixx12](https://t.me/cjstixx12) |

Questions are welcome in an [issue](https://github.com/Egress90/Egress-mcp/issues) or on Telegram.

## Licence

[Apache-2.0](LICENSE)
