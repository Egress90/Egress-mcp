---
title: Embed or extend it
description: Sign with your own key service, or run the payout service inside your own program.
---

## Your own signer

The server can take its key from a module you write, so that the key never enters the process. Set
`EGRESS_SIGNER_MODULE` to a path or a package name, and leave `EGRESS_SENDER_SECRET` unset.

The module's default export is a function that returns an object with two methods:

```js
export default function createSigner() {
  return {
    publicKey: () => "G...",
    signTransaction: async (xdr, networkPassphrase) => {
      // Send the transaction to your key service, and return the signed XDR.
    },
  };
}
```

A complete example with a local key is in
[`examples/signer-module.mjs`](https://github.com/Egress90/Egress-mcp/blob/main/examples/signer-module.mjs). The SDK's
[page on signers](https://egress90.github.io/Egress-sdk/guides/signers/) explains what to check before you sign.

| Message | Why |
| --- | --- |
| `could not be loaded (ERR_MODULE_NOT_FOUND)` | The path is wrong. Relative paths start at the working folder |
| `must default-export a function` | There is no `export default`, or it isn't a function |
| `failed to create its signer (TypeError)` | Your function threw. Only the kind of error is shown, because its text could hold a key |
| `returned no signer` | A method is missing |
| `a public key that is not a valid G... address` | `publicKey()` must return the address directly, not a promise |

## Run the service in your own program

```ts
import { EgressService, loadPolicy } from "@egress90/mcp";
import { signerFromSecret } from "@egress90/sdk";

const service = new EgressService({
  policy: loadPolicy("policy.yaml"),
  signer: signerFromSecret(process.env.SENDER_SECRET!),
  stateDir: "/var/lib/egress",
});

const prepared = await service.preparePayout({ anchor: "anchor.example", receiverId: "acme", amount: "50" });
if (prepared.allowed) console.log(await service.executePayout(prepared.planId!));
```

| Option | Default | Use |
| --- | --- | --- |
| `policy`, `signer`, `stateDir` | | Required |
| `planTtlMinutes` | 30 | How long a plan works |
| `approvalSecret` | | Needed if the policy has a webhook |
| `clientFor` | An `EgressClient` | Your own client for an anchor, for example with a longer time limit |
| `now` | The system clock | A fixed clock in tests |
| `webhookFetch` | `fetch` | Another way to reach your approval service |

| Method | Does |
| --- | --- |
| `listCorridors()` | Anchors, receivers and limits |
| `getQuote({ anchor, receiverId, amount, firm })` | A price |
| `preparePayout({ anchor, receiverId, amount })` | Checks, and saves a plan |
| `executePayout(planId)` | Checks again, and pays |
| `payoutStatus(transactionId)` | Asks the anchor, and records refunds |
| `updateCustomer(receiverId, transactionId)` | Sends details the anchor asked for, from the policy |
| `approvals.list()`, `.decide(id, status)` | The approval records |
| `audit.entries()`, `.verify()` | The log |

Keep `updateCustomer`, `approvals` and `audit` away from anything an agent can call.

## Serve it over another transport

`createServer(service)` returns an MCP server that isn't connected yet. Connect it to any transport of the
[MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk).

:::caution
Over a network, you must check who is calling. Egress has no sign-in of its own, and everyone who reaches the tools shares the
same limits. Support for this is [an open issue](https://github.com/Egress90/Egress-mcp/issues/2).
:::

## One folder, one server

`execute` runs one at a time inside one process. Two processes on the same state folder could both read the same total and both
pay. Give each server its own folder, and remember that limits are then counted apart.
