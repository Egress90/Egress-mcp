---
title: Egress MCP server
description: Let an AI agent pay suppliers and staff in their own currency, inside limits that a person sets and the agent can't change.
---

Egress MCP is a server that gives an AI agent five payout tools. The agent can ask for a payout. The server decides whether
it is allowed, from a file that a person wrote, and only then pays through a Stellar anchor.

It speaks the [Model Context Protocol](https://modelcontextprotocol.io), so it works with any agent app that can start a
local MCP server.

```mermaid
flowchart LR
  Person -->|writes| Policy[Policy file]
  Person -->|approves large payouts| Server
  Agent[AI agent] -->|asks| Server[Egress MCP]
  Policy --> Server
  Server -->|writes| Log[Audit log]
  Server --> SDK[Egress SDK]
  SDK --> Anchor
  SDK --> Stellar
  Anchor -->|local currency| Receiver
```

## What the agent can and can't do

| It can | It can't |
| --- | --- |
| See who may be paid, and the limits | Add a person, or change who someone is |
| Ask for a quote | Name a Stellar account to pay |
| Prepare and execute a payout to someone on the list | Go over a limit, or split a payout to get past the daily one |
| Ask for the status | Approve its own large payout |
| | See the key, the receivers' details or the log |

This holds only if the agent has no other way to your files. An agent with a terminal on the same machine could run the
approve command itself. [Set it up safely](getting-started/client-setup.md#keep-the-agent-out) shows how to avoid that.

## What you control

- **Who:** a list of receivers, each with an anchor.
- **How much:** limits per payout, per day and per month, for everyone and for one receiver.
- **When a person is asked:** every payout above an amount you choose, by command line or through your own service.
- **What is kept:** a log in which every line is chained to the one before, so a change shows.

## Where it stands

Version 0.2.0 is for the **Stellar test network**. It refuses the public network's passphrase. 66 automatic tests pass,
including runs of the real server and its commands against a stand-in anchor. It hasn't completed a payout through a live
anchor, and nobody independent has reviewed it. [Limits and what's next](project/limitations.md) has the whole list.

## Where to start

| You want to | Read |
| --- | --- |
| See it work in two minutes | [Quick start](getting-started/quick-start.md) |
| Connect it to your agent | [Set it up safely](getting-started/client-setup.md) |
| Decide the limits and approve payouts | [For the person in charge](guides/business-owners.md) |
| Write the agent's instructions | [For agent builders](guides/agent-builders.md) |
| Judge the risk | [Threat model](security/threat-model.md) |
| Pay from your own code, without an agent | [Egress SDK](https://egress90.github.io/Egress-sdk/) |
