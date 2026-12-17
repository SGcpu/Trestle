# Security Policy

## Non-Production Boundary

**Trestle is an offline developer and educational simulator.** It is **not** intended for production financial workloads, real payment processing, or storing real customer PII, Aadhaar/PAN numbers, or live bank credentials.

All cryptographic keys (`opensetu-rs256-v1`), default workspace credentials (`cli_opensetu_dev_01`), and persona datasets are synthetic sandbox fixtures.

## Reporting a Vulnerability

If you discover a security vulnerability in Trestle (for example, in signature verification, path handling, or dependency security):

1. **Do not** open a public GitHub issue with exploit details.
2. Report it privately via **GitHub Security Advisories** (*Security → Advisories → Report a vulnerability*) on the repository, or contact the maintainers directly.
3. Include steps to reproduce, affected files, and any suggested remediation. We aim to acknowledge reports within 48 hours.
