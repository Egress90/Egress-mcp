---
title: Limits and what's next
description: What the server can't do yet, what is planned, and what will stay out.
---

## Not proven yet

- **No payout through a live anchor.** Tests use a stand-in anchor and a stand-in Horizon. The SDK underneath has made a real
  payment on the Stellar test network.
- **Not tried with every agent app.** The tests use the official MCP client, both in memory and with the real server.
- **Not reviewed** by anyone independent.
- **Not on npm.** You build it from source, next to the SDK.

## Open work

These are issues on GitHub, sized for contributors:
[the whole list](https://github.com/Egress90/Egress-mcp/issues).

| Missing | Today |
| --- | --- |
| Agents that reach the server over HTTP | The server runs on the same machine as the agent app |
| Sending payout details the anchor asks for later | The tool shows them, and a person has to contact the anchor |
| Telling a person about a failed payout | Someone has to read the log or ask the agent |
| One row per payout, for bookkeeping | The log has a line for each event |
| Marking which tools only read | The agent app can't tell by itself that `execute` is the one that pays |
| A setup guide for a particular agent app | The general one |

[What is planned for the SDK](https://egress90.github.io/Egress-sdk/egress/roadmap/) is listed on its own site.

## Smaller limits

- One asset for each anchor.
- Limits are per asset code, in amounts of that asset. There is no limit in euros or dollars across assets.
- One server for each state folder.
- The policy is read at the start only.
- The log is read from the beginning for each payout. That is fine for thousands of payouts, and slow for millions.

## Staying out

- A tool that changes the policy, adds a receiver or approves a payout.
- A tool that takes a Stellar account or bank details.
- Any opinion on whether a payment is legal.
