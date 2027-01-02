---
title: How the code is laid out
description: What each file does, where each decision is made, and the rules the design follows.
---

```text
src/
  bin.ts        The commands
  server.ts     The five MCP tools. A thin layer over the service
  service.ts    Prepare, execute, status, refunds, customer updates
  policy.ts     The policy's shape, and evaluate(), which says yes or no
  approval.ts   Requests for approval, as files
  webhook.ts    Sends requests, reads signed decisions
  audit.ts      The log, its chain, and what was spent
  signer.ts     Where the key comes from
  lock.ts       One writer at a time for a file
  money.ts      Exact amounts
  index.ts      What the package exports
```

```mermaid
flowchart TB
  bin --> server --> service
  service --> policy & approval & webhook & audit & sdk[Egress SDK]
  bin --> signer & approval & audit & policy
  approval & audit --> lock
  policy & audit --> money
```

## Where a decision is made

| Question | Place |
| --- | --- |
| Is this payout inside the limits? | `evaluate()` in `policy.ts`. It has no side effects, so it is easy to test |
| What was spent? | `AuditLog.spent()` |
| Did a person agree? | `EgressService.awaitApproval()` |
| Is the anchor's request for payment right? | The SDK |

## Rules

1. **The agent's words decide nothing.** A tool argument can choose between things a person allowed, and no more.
2. **Refuse when unsure.** A missing limit, an unknown key, a damaged log: no payout.
3. **Count before paying.** A crash must never leave money sent but not counted.
4. **One source for what was spent**, the log. A second total could disagree with it.
5. **Never claim a failure that isn't certain.** `unknown` is an answer.
6. **Details about receivers stay in the policy.** Not in answers, the log or errors.
7. **Files, not a database.** A person can read and back up everything with ordinary tools.

## Why it is like this

**Two calls to pay.** With one call, a person could approve only what the agent said it would do. With a plan, they approve
something that is stored and hashed.

**The log is read again for each payout.** It is slower than keeping a total in memory, and always right, also after a restart.

**The decision is fetched, not received.** The server runs on someone's machine, often behind a router. Asking for the decision
means that it never has to accept a connection.

**Approving isn't a tool.** If it were, a fooled agent would use it.
