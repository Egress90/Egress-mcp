---
title: Errors
description: What each message means and what to do, and how to find out what happened to a payment.
---

What the tools answer in the normal case is in [The five tools](mcp-tools.md). Messages about the policy file are in
[The policy file](policy.md#every-message).

## When the server starts

| Message | Do this |
| --- | --- |
| `Set EGRESS_SENDER_SECRET to a testnet secret key (S...)` | Set it, or use `EGRESS_SIGNER_MODULE` |
| `EGRESS_SENDER_SECRET is not a valid Stellar secret key` | Check for a missing character. It starts with `S` |
| `Set either EGRESS_SIGNER_MODULE or EGRESS_SENDER_SECRET, not both` | Remove one |
| `EGRESS_SIGNER_MODULE …` | See [your own signer](../guides/embedding.md#your-own-signer) |
| `Set EGRESS_APPROVAL_SECRET: the policy configures an approval webhook` | Set it |
| `EGRESS_APPROVAL_SECRET must be at least 32 characters` | Make a longer one |
| `ENOENT: no such file or directory` | The path to the policy is wrong. Use a whole path |

## While it runs

| Message | Do this |
| --- | --- |
| `audit log line N is not valid JSON; run: egress-mcp audit verify` | A line is damaged, often after a full disk. Payouts stop until a person repairs it from a backup |
| `could not lock …` | Check that only one server uses the folder, then try again |
| `approval webhook answered HTTP N` | Look at your approval service. The command line still works |
| `the approval decision is not signed with EGRESS_APPROVAL_SECRET` | The secrets differ, or the body was changed after signing |
| `the approval decision is for another plan` | The service answered with the wrong id or hash |
| `unknown transaction …` | The id isn't from this server, or the state folder is another one |

Other messages come from the SDK, the anchor or Horizon. The
[SDK's error page](https://egress90.github.io/Egress-sdk/reference/errors/) explains them.

## After a payment fails

`execute` gave an error and you don't know whether money left. Find the event:

```sh
grep payout_pay_failed .egress/audit.jsonl | tail -1
```

| `outcome` | What happened | What to do |
| --- | --- | --- |
| `not_sent` | A check refused it. Nothing went to Stellar | Fix the cause, then prepare a new payout |
| `rejected` | Stellar refused it. No money left, apart from perhaps the network fee | The same |
| `unknown` | Nobody can say yet | Look up `stellarTransactionHash` in [an explorer](https://stellar.expert/explorer/testnet) |

For `unknown`: if the explorer shows the transaction as successful, the money is with the anchor, and `status` will follow it.
If it still isn't there ten minutes later, it can't happen any more, because a payment is valid for five minutes. Only then
prepare a new payout.

The amount stays counted in every case. For `not_sent` and `rejected` it comes back when the anchor reports the payout as
expired and someone asks for its status.

If there is no `payout_pay_failed` line and the last one is `payout_submitted`, the program stopped while it was paying. Treat
that as `unknown`, and look at the sending account's payments for the amount.
