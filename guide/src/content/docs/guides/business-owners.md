---
title: For the person in charge
description: How to choose limits, add receivers, approve payouts and check the log, for someone who runs a business and not a server.
---

You decide who can be paid and how much. Someone technical can set up the server, but these choices are yours.

## Choose the limits

Ask yourself one question: *if the agent did the worst thing it is allowed to do, could I live with it?*

| Limit | A way to choose it |
| --- | --- |
| `perPayout` | Your largest normal invoice |
| `daily` | The most you would lose before you notice. Start with one or two normal days |
| `monthly` | Your usual month, with a little room |
| `approvalAbove` | Low at first. You can set it to `"0"`, so that you approve every payout |

Start low. Raising a limit takes a minute, and a payout can't be taken back.

## Add a receiver

Take the details from your own records, such as a signed contract. **Don't take them from an email or from the agent.** Changing
the bank details on an invoice is one of the oldest tricks there is, and an agent that reads your mail can be fooled by it.

```yaml
receivers:
  - id: acme-supplier
    label: Acme Supplies Ltd
    anchor: anchor.example
    customerId: "the id the anchor gave you"
    limits:
      perPayout: "300"
```

Check the file with `egress-mcp policy check`, then restart the server.

## Approve a payout

When a payout is above your amount, the agent stops and tells you. See what is waiting:

```sh
egress-mcp approvals
```

Each line has the id, the status, and a summary such as `Pay 300 USDC to receiver acme-supplier via anchor.example`. Compare it
with the invoice itself, not with what the agent says about it. Then:

```sh
egress-mcp approve <id>
```

or `reject`. After that, tell the agent to go on. Nothing is paid until it does.

You have as long as `approval.timeoutMinutes`, or about 30 minutes if that isn't set. Afterwards, the agent has to prepare a
new payout. If you would rather press a button somewhere else, someone can connect
[your own approval service](approvals.md#by-webhook).

## When an anchor wants to know more

Anchors must know who they pay. If one needs more details about a receiver, the agent tells you which. Add them under that
receiver's `fields` in the policy, then run the command the agent shows:

```sh
egress-mcp customer update <receiver> <transaction>
```

The agent can't send these details, and it never sees them.

## Check the log

Once a month, or after anything odd:

```sh
egress-mcp audit verify
```

`OK` means that no line was changed since it was written. Write down the `head` it prints, somewhere else. Next time, run
`audit verify --head <that value>` to prove that nobody cut lines off the end. Then compare the payouts in the log with your
account on [a Stellar explorer](https://stellar.expert/explorer/testnet).

## If something looks wrong

1. Stop the server: close the agent app, or remove Egress from its settings.
2. Move the money off the sending account.
3. Copy the state folder before anyone changes it.
4. Ask the anchor to hold payouts that haven't left yet.
