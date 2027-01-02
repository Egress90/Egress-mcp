---
title: Security policy
description: How to report a vulnerability, and which versions get fixes.
---

## Report a problem

Use **Report a vulnerability** on the [Security tab](https://github.com/Egress90/Egress-mcp/security). Only the maintainers can
read it. Please don't open a public issue.

Say which version you used, how to repeat the problem, and what an attacker gains. Leave out real keys, tokens and personal
details.

## What counts

- A payout to someone who isn't in the policy, or above a limit
- A payout above `approvalAbove` without a person's yes
- A key, a token or a receiver's details in a tool's answer, an error or the log
- A change to the log that `audit verify` doesn't notice, when the head is known

What is listed under [What stays your risk](../security/threat-model.md#what-stays-your-risk) is known. A way to make one of those
smaller is welcome as an ordinary issue.

## What to expect

One maintainer reads reports, with no promised response time and no reward. You are credited in the changelog if you want.

## Supported versions

| Version | Fixes |
| --- | --- |
| 0.2.x | Yes |
| 0.1.x | No. It accepts misspelled limits and can't show a changed log. Update |
