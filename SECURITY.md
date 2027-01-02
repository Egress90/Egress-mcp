# Security

## Report a problem

Use **Report a vulnerability** on the [Security tab](https://github.com/Egress90/Egress-mcp/security). Only the maintainers
can read it. Please don't open a public issue.

Say which version you used, how to repeat the problem, and what an attacker gains. Leave out real keys, tokens and personal
details. One maintainer reads reports, with no promised response time and no reward.

## Supported versions

| Version | Fixes |
| --- | --- |
| 0.2.x | Yes |
| 0.1.x | No. Update |

## State of the software

Nobody independent has reviewed this code. It refuses the public Stellar network. Whoever can write to the policy or the state
folder can approve payouts, so keep both away from the agent. The rest is in the
[threat model](https://egress90.github.io/Egress-mcp/security/threat-model/).
