# Security policy

This repository is the code of Shakti Prime BOS, the business system of the Shakti group, built and maintained by TecHaust Technologies.

## Reporting a vulnerability

Please report privately, never in a public issue, pull request or discussion. Use either:

- **GitHub:** [report a vulnerability](https://github.com/techaust/shakti_prime/security/advisories/new) (private vulnerability reporting), or
- **Email:** security@techaust.com

Include:

- what you found;
- where (URL or endpoint, or file and line);
- steps to reproduce;
- any proof of concept.

We acknowledge within 3 business days.

## Scope

**In scope:**

- shaktiprime.com and its subdomains, once they are live;
- the field app and the Tally connector built from this repository;
- the code in this repository.

**Out of scope:**

- third-party services the system uses (AWS, Supabase, Upstash, Cloudflare, Exotel, Meta's WhatsApp, Anthropic, Sarvam AI, LiveKit, Sentry);
- denial of service, spam, social engineering and physical attacks.

## Rules

- Test only against your own accounts and data.
- If you see anyone else's personal data, stop and tell us. Don't access, change or keep it.
- Give us 90 days to fix the issue before you disclose it publicly.

## Safe harbour

If you act in good faith and follow this policy, we will treat your research as authorised, we won't pursue or support legal action against you, and we'll work with you to fix the issue quickly. This policy can't bind third parties or the authorities. We don't offer paid bounties. You may also report through CERT-In's vulnerability disclosure programme.

## Supported versions

Only the latest code is supported: fixes land on `main` and reach production at the next release the owner approves. There are no other supported versions.
