---
title: Compatibility
description: Supported versions of Node.js, MCP and the SDK, and what was really tested.
---

| | Supported | Tested |
| --- | --- | --- |
| Node.js | 22.12 or later | 22 and 24 on Linux, in the checks on GitHub |
| Egress SDK | 0.2.0, from the folder next to this one | 0.2.0 |
| `@modelcontextprotocol/sdk` | `^1.32.3` | 1.32.3 |
| Transport | Standard input and output | The same |
| Agent apps | Any that starts a local MCP server | The official MCP client. No particular app |
| Operating systems | Any that runs Node.js | Linux. Version 0.1.0 was developed on Windows 11 |
| Stellar networks | The test network and local ones | A stand-in for Horizon |
| Anchors | Any with SEP-10, SEP-12 and SEP-31 | The stand-in in `test/anchor.ts` |

If you use it with an agent app or an anchor, please
[open an issue](https://github.com/Egress90/Egress-mcp/issues/new/choose) and say how it went, even if it worked.

## Files from older versions

| File | From 0.1.0 |
| --- | --- |
| Policy | Works, unless it has an unknown key, a receiver or anchor listed twice, or a limit for an asset you don't use. Run `policy check` |
| Audit log | Works. Its old lines still count towards the limits, and the chain starts after them |
| Plans and approvals | Finish or drop them before you update |
