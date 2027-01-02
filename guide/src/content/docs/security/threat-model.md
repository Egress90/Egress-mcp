---
title: Threat model
description: What the server protects against when an agent is tricked or wrong, which test shows it, and what it can't protect you from.
---

This page covers the Egress MCP server 0.2.0. Nobody outside the project has audited it. The payment itself is covered by the
[SDK's threat model](https://egress90.github.io/Egress-sdk/security/threat-model/).

**The starting point:** the agent can't be trusted. It may be fooled by an invoice, a web page or a message, or just be wrong. So
nothing that matters depends on what the agent says.

```mermaid
flowchart LR
  subgraph Untrusted
    Mail[Emails, invoices, web pages] --> Agent
    AnchorText[Text from the anchor] --> Agent
  end
  subgraph Trusted
    Server
    Policy[Policy file] --> Server
    State[State folder] <--> Server
    Key[Signer] --> Server
    Person --> State
  end
  Agent -->|five tools| Server
```

To report a problem, follow the [security policy](../project/security.md). Don't open a public issue.

## Attacks and answers

The last column names the file in `test/` that shows it.

| Attack | Answer | Test file |
| --- | --- | --- |
| The agent is told to pay a stranger | Only receivers in the policy can be paid. No tool takes an account, a bank number or a name | `service` |
| The agent is told to pay too much | Limits are checked at `prepare` and again at `execute` | `policy`, `service` |
| A large amount is split into many | The daily and monthly limits add them up | `service` |
| Many payouts to one receiver | Limits for a receiver | `service` |
| The agent runs the same plan twice | A plan works once | `service` |
| The plan is changed after the approval | The approval holds a hash of the plan | `service`, `webhook` |
| The agent says a person approved | Only the command line or a signed webhook answer counts | `service`, `cli`, `webhook` |
| A forged or reused webhook answer | Signed, and tied to one plan. A request can't be sent back as a decision | `webhook` |
| A request is approved days later | It can be given a time limit | `service` |
| A typing mistake in the policy lifts a limit | Unknown keys are refused, and so are limits that match no asset | `policy`, `cli` |
| The log is changed to free up budget | The chain breaks, and `audit verify` names the line | `audit`, `cli` |
| A damaged log line hides a payout | Payouts stop | `audit` |
| A refund is counted twice | Only an increase counts, and never more than was sent | `service` |
| Keys or tokens reach the agent or the log | They are taken out of both | `service`, `cli` |
| The agent asks for receivers' details | No tool returns them | `service` |
| Real money by accident | The public network's passphrase is refused | `policy` |

## What stays your risk

1. **Whoever can write to your files is the boss.** The policy, the state folder and the app's settings decide everything. An
   agent with a terminal under the same user can approve its own payouts. [Keep it
   out](../getting-started/client-setup.md#keep-the-agent-out).
2. **Everything inside the limits can happen without you.** A fooled agent can pay a listed receiver up to the daily limit, in
   amounts below `approvalAbove`. Choose the limits with that in mind.
3. **The anchor decides which account is paid.** The policy lists receivers and anchors, not Stellar accounts. If an anchor is
   taken over, money goes where the attacker says, inside your limits.
4. **The log isn't signed.** Someone who can write to it can build a new chain. Keep the `head` somewhere else.
5. **The key is in memory** with `EGRESS_SENDER_SECRET`. Use a signer module for anything that matters.
6. **A signer module is code you run.** Point to a file that only you can change.
7. **Two servers on one folder** could each use the last of a limit.
8. **Text from the anchor reaches the agent.** It could hold instructions. The limits still apply.
9. **An anchor can lie about a refund** and so give budget back. It can never give back more than was sent to it.
10. **Packages.** Install with `npm ci`, so that the lock file decides the versions.

## Out of scope

Whether an invoice is real, identity and sanctions checks, the safety of the agent app, and people with access to the machine.

## Before production

Version 0.2.0 can't be used with real money. These would come first:

- [ ] An independent review of both repositories
- [ ] A finished payout through a live anchor
- [ ] The server under its own user, with the agent unable to reach its files
- [ ] A key in a key service, on an account with a small balance
- [ ] `approvalAbove` and `daily` set for every asset
- [ ] The head of the log copied elsewhere on a schedule
- [ ] Someone who is told about `payout_pay_failed` and `approval_webhook_failed`
