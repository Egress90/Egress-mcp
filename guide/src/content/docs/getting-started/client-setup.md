---
title: Set it up safely
description: Connect the server to your agent app, and keep the agent away from the files that control it.
---

The agent app starts the server itself and talks to it over standard input and output. The server opens no port.

## Before you connect

1. Build both repositories, as in the [quick start](quick-start.md).
2. Write a policy and check it with `policy check`.
3. Make a folder for the server's records, outside any folder the agent works in.
4. Make a key for the Stellar test network, used for nothing else.

## Connect it

Most agent apps take a block like this. The file it goes in differs, so look in your app's own help for "MCP servers".

```json
{
  "mcpServers": {
    "egress": {
      "command": "node",
      "args": ["/opt/egress/Egress-mcp/dist/bin.js"],
      "env": {
        "EGRESS_POLICY": "/etc/egress/policy.yaml",
        "EGRESS_STATE_DIR": "/var/lib/egress",
        "EGRESS_SENDER_SECRET": "S..."
      }
    }
  }
}
```

Use whole paths. The app starts the server from a folder you don't control, and a relative `EGRESS_STATE_DIR` is the usual
reason why an approval can't be found. On Windows, write paths with forward slashes.

The server reads the policy once, when it starts. Restart it after you change the file.

## Check that it works

Ask the agent: "List the payout corridors." You should see your anchors, receivers and limits. Two answers mean trouble:

| In the answer | It means |
| --- | --- |
| `"enabled": false` | The anchor doesn't accept this asset through SEP-31 now |
| `"error": …` | The anchor couldn't be reached, or refused the sign-in |

If the tools don't appear at all, run the same command in a terminal with the same settings and read what it prints.

## Keep the agent out

The limits are only as strong as the files behind them. Anything that can write to the state folder can approve a payout.

- **No terminal or file tools for the agent** that reach the policy, the state folder, or the app's own configuration with the
  key in it.
- **A separate user account** for the server, if the app allows it. Give that account read access to the policy and write
  access to the state folder.
- **Your app's permission prompts** left on for `egress_execute_payout`, if it has them. That is a second check, for free.
- **Little money** on the sending account.

If the agent must have a terminal, have payouts approved [through your own service](../guides/approvals.md#by-webhook) on
another machine, and know that the agent can still edit files on this one.

## Keep the key out of the file

`EGRESS_SENDER_SECRET` is meant for testing. To sign with a key service or a hardware wallet, leave it out and point
`EGRESS_SIGNER_MODULE` at a small module of your own. See [Embed or extend it](../guides/embedding.md#your-own-signer).

## Let someone approve

The person who approves needs the same folder, and neither the policy nor the key:

```sh
export EGRESS_STATE_DIR=/var/lib/egress
node /opt/egress/Egress-mcp/dist/bin.js approvals
node /opt/egress/Egress-mcp/dist/bin.js approve <id>
```
