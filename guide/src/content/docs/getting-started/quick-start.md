---
title: Quick start
description: Watch an agent pay, get refused and wait for approval, on your own machine and without an account.
---

You need Git, npm and Node.js 22.12 or later. Nothing here uses real money, and after the install nothing uses the network.

## 1. Build both repositories

The server uses the Egress SDK from a folder next to it:

```sh
git clone https://github.com/Egress90/Egress-sdk
git clone https://github.com/Egress90/Egress-mcp
(cd Egress-sdk && npm ci && npm run build)
cd Egress-mcp
npm ci
npm test
```

The end should read `Tests  66 passed (66)`.

## 2. Watch a session

```sh
npm run demo
```

A stand-in agent talks to the real server, which talks to a stand-in anchor. The policy allows 500 USDC per payout and asks a
person above 200.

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

Below that, the demo lists the 13 events it logged. The script is
[`examples/local-session.ts`](https://github.com/Egress90/Egress-mcp/blob/main/examples/local-session.ts).

## 3. Check a policy of your own

```sh
cp policy.example.yaml policy.yaml
EGRESS_POLICY=policy.yaml node dist/bin.js policy check
```

```text
OK: 1 anchor(s), 1 receiver(s)
perPayout	500 USDC
daily	1000 USDC
monthly	5000 USDC
approvalAbove	200 USDC
```

Misspell a key, such as `perPayuot`, and run it again. The server refuses to start with a policy it doesn't understand:

```text
The policy file is not valid:
- limits: Unrecognized key: "perPayuot"
- limits.perPayout.USDC is required (the policy fails closed without a cap)
```

## Next

- [Set it up safely](client-setup.md) with your agent app.
- [The policy file](../reference/policy.md) explains every key.
- [How it works](../concepts/how-it-works.md) follows one request through the server.

:::note
A payout through a real anchor needs an anchor that accepts you as a customer, an account with its asset, and receivers from
your own records. The [SDK's testnet page](https://egress90.github.io/Egress-sdk/getting-started/testnet/) lists what to ask
for.
:::
