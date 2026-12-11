/**
 * The release public keys the connector trusts (docs/03-roadmap-appendix/phase5.md §2 question 2,
 * §9.2), as Ed25519 SPKI PEM. A release installs only when CI's signature verifies with one of them
 * (`release-signing.ts`); the BOS only says where a release is. The private key exists only as the
 * GitHub secret `TALLY_CONNECTOR_SIGNING_KEY`, which the owner makes (README, "Releases"); its public
 * key is added here before the first release, and the release workflow refuses to sign with a key
 * whose public key is not listed. Until then the list is empty and the connector installs nothing.
 *
 * A second key may be listed while the signing key is changed: connectors built with both accept
 * releases signed by either, and the old one is removed once every connector runs such a build.
 */
export const RELEASE_PUBLIC_KEYS: readonly string[] = [];
