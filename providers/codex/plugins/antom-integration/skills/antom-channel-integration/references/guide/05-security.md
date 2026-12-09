# Implement institution security

[Guide index](README.md) · [SDK requests and examples](reference/security.md) · [Invocation context](reference/context.md)

The adapter protects messages exchanged with the institution. The host handles the iPay gateway boundary, binds the merchant and provides `PlatformChannelSecurityService`. Keep key lookup inside that service.

## 1. Derive the protocol from the institution contract

For each SPI and protocol variant, extract the rules for the outbound request, inbound response, inbound notification and outbound acknowledgment (ACK) that apply. Reuse rules only when the contract agrees. Generate the implementation and tests from the supplied documents and sanitized examples. Ask only for missing facts that change the wire format, trust decision or key registration. Never request live credentials.

| Decision | Evidence to capture |
| --- | --- |
| Signed bytes | HTTP method, final encoded path and query, signed headers and their case, selected fields or exact raw body, order, separators, charset and trailing newline |
| Canonicalization | Missing vs. empty fields, repeated keys, array order, escaping, decimal scale, date format, timestamp units and nonce rules |
| Protection order | Signed plaintext or ciphertext, envelope fields, digest input, signature location, prefix and encoding |
| Keys and parameters | Purpose and registered algorithm, cipher mode, padding, IV, tag length, AAD and any certificate or packet requirements |
| Acceptance | Required verification for success and error paths, replay checks, ACK format, failure behavior and independent expected vectors |

Keep the original headers and body available until the protocol has authenticated them. For a signature over the raw body, serializing parsed JSON again can change the signature. Finalize timestamps, request IDs, URLs and signed fields once. Send those exact values through the [HTTP adapter](06-routing-and-http.md).

## 2. Choose the narrowest matching SDK call

| Institution requirement | Implementation |
| --- | --- |
| Supported signature or MAC with a managed key | Call [sign](reference/security.md#sign) or [verify](reference/security.md#verify). Leave `keyBase64` unset. The platform selects the current key. |
| Supported cipher or PGP packet | Call [encrypt](reference/security.md#encrypt) or [decrypt](reference/security.md#decrypt) with the exact [cipher parameters](reference/security.md#securitycipherparameters). Carry the IV and envelope as specified. |
| Plain SHA digest | Call [digest](reference/security.md#digest) on the specified text. A digest alone cannot authenticate a sender. |
| A supported signing algorithm explicitly requires an invocation-specific derived signing key | Derive it using an approved library and a confirmed secure source. Supply the raw key bytes in standard Base64 through `SecuritySignRequest.keyBase64` for that call only. Reject missing derivation input before calling `sign`. |
| Separate authentication materials or a computation outside the platform API | Use [queryKey](reference/security.md#querykey) for each required material, then a compatible, established library for the documented computation. Confirm the registration, storage encoding and supported runtime dependency first. |

For every keyed operation, obtain `merchantId` from `ChannelRequestContext.current().getMerchantId()` on the bound thread. This also applies to explicit-key signing. Missing context or merchant must stop the operation. Never take the merchant from JSON, order data or a client ID. The host owns context lifecycle. Do not bind, clear or propagate it to background workers in production.

Asymmetric signing and decryption use the platform private key. Verification and encryption use the institution public key. Symmetric operations use shared material. The platform selects the current version. Never retry with another merchant, an older key, a weaker algorithm or an unsigned request.

## 3. Implement the actual message path

Inspect the generated project first. For a minimal SPI-only project, inject `PlatformChannelSecurityService` into the adapter's protocol component and call it on the actual SPI path. For a full scaffold, reuse the existing security customization and its context-aware wrappers. Replace the selected examples and throwing hooks. A feature flag alone cannot determine the protocol.

| Integration point, when present | Work to generate |
| --- | --- |
| `protectRequestToChannel` | Build the final input, run protection steps in contract order, add signature headers or envelope fields and send the protected body exactly once. |
| `unprotectResponseFromChannel` | Extract required headers and raw body for both success and error responses. Authenticate and decrypt before mapping any business result. |
| `unprotectNotificationFromChannel` | Authenticate the original notification before applying business state. Generate the documented ACK and protect it when required. |

For **signed ciphertext**, encrypt first and sign the specified envelope. On receipt, verify the covered bytes before decryption. For **signed plaintext**, sign first and encrypt the signed content. On receipt, decrypt into temporary data and verify before exposing it to business code. Keep direction-specific rules independent. See [Java examples](reference/security.md#minimal-example).

Treat a missing signature, invalid envelope, `verify == false`, failed tag check or SDK exception as a security failure. Stop the affected path. Never issue the outbound HTTP call after a protection failure, mark an untrusted payment as failed or successful, or return a success ACK for an unauthenticated notification. Use the project's [result handling](04-mapping-and-results.md) and [notification contract](07-notifications-and-callbacks.md) for the documented error or retry path.

## 4. Test the security boundary

- Assert exact canonical bytes and the final HTTP headers, path, query and body against independent, sanitized vectors. Include whitespace, non-ASCII, empty fields and reordered JSON where applicable.
- Test the inbound response and notification separately. Tamper with a covered byte, signature, IV, AAD or tag. Assert that no trusted result or success ACK escapes. Cover both `false` and thrown verification failures.
- Test missing context, missing or mismatched material, incorrect encoding, nonce freshness and key rotation where applicable. Isolated tests may bind synthetic context and must clear it in `finally`.
- Mock only platform boundaries for adapter unit tests. Record separately whether institution vectors and the managed-key runtime have been verified. A stubbed success cannot establish cryptographic interoperability.

Keep raw keys, credentials, full card data, canonical messages and sensitive payloads out of logs, exceptions, reports, prompts, fixtures and delivery artifacts. Use synthetic test material. See [test guidance](../TESTING.md).
