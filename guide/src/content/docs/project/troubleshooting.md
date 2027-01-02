---
title: Troubleshooting
description: What you see, why, and what to do about it.
---

For the meaning of a message, see [Errors](../reference/errors.md) and [The policy file](../reference/policy.md#every-message).

| You see | Why | Do this |
| --- | --- | --- |
| `npm ci` fails, or `Cannot find module '@egress90/sdk'` | The SDK isn't next to this folder, or wasn't built | Clone it as `Egress-sdk`, and run `npm ci && npm run build` in it |
| `EBADENGINE` | Node.js is older than 22.12 | Install a newer version |
| The agent app shows no Egress tools | The server stopped at the start | Run the same command, with the same settings, in a terminal |
| The app says the server sent invalid JSON | Something prints on standard output | Start `node dist/bin.js` directly, not through `npm run` |
| A change to the policy does nothing | It is read at the start | Restart the server, or the agent app |
| `no approval request …`, or an empty list | The command line uses another state folder | Set `EGRESS_STATE_DIR` to the same whole path in both places |
| The agent says it waits, though you approved | It has to call `execute` again | Tell it to go on |
| `plan … expired` after an approval | The plan ran out first | Prepare again. Set `approval.timeoutMinutes` to get more time |
| `daily cap … would be exceeded`, but nothing was paid | A failed payout is still counted | See [After a payment fails](../reference/errors.md#after-a-payment-fails) |
| The day's limit resets at an odd hour | Days are in UTC | Use `window: rolling` |
| `enabled: false` in the corridor list | The anchor doesn't take this asset through SEP-31 now | Ask the anchor, or use another |
| `BROKEN at line N` | The log was edited, or a write was cut off | Restore it from a backup. Don't delete it: the limits come from it |
| The webhook is called, but nothing is approved | The answer isn't signed, or is for another plan | The reason is in the log, under `approval_webhook_failed` |

## Look at it directly

The [MCP Inspector](https://github.com/modelcontextprotocol/inspector) calls the tools without an agent. It is a separate
program, so read about it before you run it, and use a test key.

## Still stuck?

[Open an issue](https://github.com/Egress90/Egress-mcp/issues/new/choose) with your Node.js version, the agent app, the message,
and your policy with every id, label and address changed. Never post the key or the state folder.
