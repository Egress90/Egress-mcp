---
title: Commands and settings
description: Every command of egress-mcp, its output and exit code, and the five environment variables.
---

`egress-mcp` stands for `node /path/to/Egress-mcp/dist/bin.js`. The package isn't on npm, so the short name works only if you run
`npm link` in the folder.

## Commands

| Command | Needs | Does |
| --- | --- | --- |
| `egress-mcp`, or `serve` | The policy and a signer | Starts the server on standard input and output |
| `approvals` | The state folder | Lists the requests and their states |
| `approve <id>`, `reject <id>` | The state folder | Decides one request |
| `customer update <receiver> <transaction>` | The policy and a signer | Sends the anchor the details it asked for, from the policy |
| `audit verify [--head <hash>]` | The state folder | Checks the log |
| `policy check` | The policy | Checks the policy and prints the limits |
| `help` | | Prints the commands |

| Exit code | Meaning |
| --- | --- |
| 0 | It worked |
| 1 | It didn't. The reason is on standard error |
| 2 | The command was written wrong |

### `serve`

Prints `egress-mcp ready on stdio` on standard error, then waits. Standard output belongs to the protocol.

### `approvals`

One line for each request, with tabs between: id, status, summary, and the end time if there is one. Status is `pending`, `approved`, `rejected` or `expired`.

### `approve` and `reject`

A request can be decided once. Otherwise you see `no approval request …`, `approval … is already …`, or
`approval … expired at …; prepare a new payout`. Approving pays nothing by itself: the agent has to call `execute` again.

### `customer update`

Asks the anchor what it still needs for that transaction, then sends only those values from the receiver's `fields`. If one is
missing in the policy, it lists the names, sends nothing and ends with 1. The log gets the names of the fields, never the
values. Files, such as a photo of a document, can't be sent this way.

### `audit verify`

```text
OK: 13 of 13 lines are chained
head 5f0c…
```

| Output | Meaning |
| --- | --- |
| `OK: N of M lines are chained` | Nothing was changed. `M` is larger only if the log began with version 0.1.0 |
| `BROKEN at line N: …` | That line, or the one before it, was changed, removed or moved |
| `BROKEN: no line has the hash …, so lines are missing from the end` | `--head` got a hash that isn't there any more |

## Settings

| Variable | Needed | Meaning |
| --- | --- | --- |
| `EGRESS_POLICY` | To serve | Path to the policy file |
| `EGRESS_SENDER_SECRET` | This or the next | The secret key of the sending account, for tests |
| `EGRESS_SIGNER_MODULE` | This or the one above | A module that signs. [Write one](../guides/embedding.md#your-own-signer) |
| `EGRESS_APPROVAL_SECRET` | With a webhook | At least 32 characters, shared with your approval service |
| `EGRESS_STATE_DIR` | No | The state folder. Default `.egress`, in the folder the server was started from |

Setting both the secret and the module is an error, so that it is never unclear which key signs.

A new webhook secret:

```sh
node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))'
```

The server doesn't read a `.env` file. Node.js can: `node --env-file=.env dist/bin.js`.
