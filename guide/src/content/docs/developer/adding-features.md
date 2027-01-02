---
title: Add a feature
description: The order of work for a change to the server, with a worked example.
---

1. **Decide who controls it.** If it loosens anything, it belongs in the policy file or on the command line, never in a tool.
2. **Write the test** through the MCP client, with the refusal as well as the good case.
3. **Change the policy's shape** in `policy.ts`, if needed. Keep old files working, and add the wrong cases to the table in
   `policy.test.ts`.
4. **Put the rule in `evaluate()`** if it is about an amount or a receiver. It then runs at both `prepare` and `execute`.
5. **Log it.** Add an event if a person would want to know that it happened.
6. **Update the docs:** the policy, the tools or the commands, the events, the threat model and the changelog. Add the key to
   `policy.example.yaml`.

## Example: limits for one receiver

**The shape.** `receivers[].limits` takes `perPayout` and `daily`. Because the policy refuses unknown keys, older servers stop at a
file that uses it, instead of ignoring the limit.

**The rule.** `evaluate()` compares both, next to the shared limits, and adds its own reason:

```text
daily cap of 250 USDC for receiver acme would be exceeded (already 200)
```

**What was spent.** `AuditLog.spent()` got an option to count one receiver. Nothing new is stored.

**The tests.** One for the rule alone, with amounts at the edge, and one through the tools, with two payouts to the same
receiver.

## A new tool

Ask first, in an issue. Each tool is something a fooled agent can use. A good one reads, or does something the policy can
limit. Its answer must hold no details about receivers and no secrets.

## Questions for a review

- What is the worst a fooled agent can do with this?
- What happens if the file is missing, damaged or from an older version?
- Is there a moment when money has left but isn't counted?
- Can two calls at the same time both pass?
- Could the reason for a refusal reveal something the agent shouldn't know?
