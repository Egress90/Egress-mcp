---
title: Approvals
description: How a person approves a large payout, on the command line or through a service of your own, and exactly what is signed.
---

A payout above `limits.approvalAbove` waits for a person. There are two ways to answer, and both can be on at once. The first
answer counts.

## By command line

```sh
egress-mcp approvals        # what is waiting
egress-mcp approve <id>
egress-mcp reject <id>
```

It changes one file in the state folder. Whoever can write there can approve, so protect the folder.

## By webhook

The server can send the request to a service you run: a chat bot, an internal page, a phone. Set it in the policy, with a
secret of at least 32 characters in `EGRESS_APPROVAL_SECRET`:

```yaml
approval:
  timeoutMinutes: 120
  webhook:
    url: https://approvals.example.com/requests
    decisionUrl: https://approvals.example.com/decisions/{id}
```

```mermaid
sequenceDiagram
  participant Agent
  participant Server
  participant Service as Your service
  participant Person
  Agent->>Server: execute
  Server->>Service: POST request, signed
  Service->>Person: Pay 300 USDC to Acme?
  Server-->>Agent: approval_required
  Person->>Service: yes
  Agent->>Server: execute, same plan
  Server->>Service: GET decision
  Service-->>Server: approved, signed
  Server-->>Agent: submitted
```

Your service needs no way to reach the server. The server asks for the decision each time the agent calls `execute`.

### The request

```json
{
  "type": "egress.approval_request",
  "id": "3cd79579-e291-4946-9e44-1d9c27932f9c",
  "planHash": "<64 hex characters>",
  "summary": "Pay 300 USDC to receiver acme via anchor.example",
  "amount": "300",
  "assetCode": "USDC",
  "anchor": "anchor.example",
  "receiver": { "id": "acme", "label": "Acme Supplies Ltd" },
  "createdAt": "2027-01-02T19:06:31.861Z",
  "expiresAt": "2027-01-02T21:06:31.861Z"
}
```

Any 2xx answer means you have it. Otherwise the server sends it again on the next `execute`, so expect the same id more than
once.

### The decision

| You answer | It means |
| --- | --- |
| 202, 204 or 404 | No decision yet |
| 200 with a signed body | The decision |
| Anything else | A problem. The payout keeps waiting, and the log says why |

```json
{ "id": "3cd79579-…", "planHash": "<the same hash>", "decision": "approved", "approver": "ada@example.com" }
```

`decision` is `approved` or `rejected`. `approver` is optional and goes into the log. The id and hash must match the request.

### The signature

Both directions carry this header:

```text
Egress-Signature: t=1798916791, v1=<hex>
```

`v1` is HMAC-SHA256 with your secret over `<t>.request.<body>` for a request and `<t>.decision.<body>` for a decision. `<body>`
is the exact bytes. The word in the middle stops a request from being sent back as a decision.

In Node.js, use the server's own functions:

```js
import { signWebhook, verifyWebhook } from "@egress90/mcp";

verifyWebhook(secret, "request", rawBody, req.headers["egress-signature"]); // true or false
signWebhook(secret, "decision", responseBody);                              // the header's value
```

`verifyWebhook` doesn't look at the age of `t`. An old decision can't be used for another plan, because the id and the hash are
part of what is signed.

### Try it

[`examples/approver.mjs`](https://github.com/Egress90/Egress-mcp/blob/main/examples/approver.mjs) is a small service that asks in
the terminal:

```sh
EGRESS_APPROVAL_SECRET=<the server's secret> node examples/approver.mjs
```

It has no sign-in. Before you build a real one, make sure that it knows who pressed the button, and that the agent can't reach
it.

## Time limits

With `approval.timeoutMinutes`, a request that nobody answers in time expires, and the payout is refused. The plan lives at
least as long. Without it, the request stays open, but the plan runs out after 30 minutes. The most you can set is 10,080
minutes, a week.

Prices can change while you wait. With a currency change, the server asks for the firm quote after the approval, so the person
approves the amount you send and not the amount that arrives.
