# revoke — Revoke an authorization or binding token

[SPI index](README.md) · [Integration guide](../../README.md)

## Contract and platform availability

- Interface: `com.alipay.iacqintegrationhub.channel.sdk.spi.vault.VaultService`
- Signature: `RevokeResponse revoke(RevokeRequest request)`
- Optional SDK 1.5.5 method; default behavior throws `UnsupportedOperationException`.
- Platform capability: `ChannelSpiOperation.VAULT_REVOKE`
- Platform endpoint: `POST /{channelCode}/channel/vaults/revoke`; requires explicit channel capability registration and an SPI bean.
- Outbound business operation: `revoke`; protocol key is explicitly `ChannelRouteKey.DEFAULT` or `V1` through `V9`.

Revoke the token associated with an existing consent or binding.

## Request

Type: `com.alipay.iacqintegrationhub.channel.sdk.spi.vault.request.RevokeRequest`. Inherited fields are included; injection and business validation depend on the confirmed invocation.

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `requestHeaders` | `Map<String, String>` | BaseChannelRequest | Provided by the platform; present | Inbound headers collected by the platform for this invocation; no particular header is guaranteed. |
| `channelCode` | `String` | BaseChannelRequest | Provided by the platform; present | Platform channel identity; the adapter must not override it from business input. |
| `runtimeEnv` | `String` | BaseChannelRequest | Provided by the platform; may be absent | Platform runtime environment, not the load-test/sandbox marker. Absence does not imply a test environment. |
| `rawBody` | `String` | BaseChannelRequest | Provided by the platform; present | Original received message text used for protocol parsing and verification; not a byte-stream preservation guarantee. |
| `domain` | `String` | BaseChannelRequest | Provided by the platform during route preparation | Platform-selected institution domain after prepareRoute; the adapter must not choose or override the destination. |
| `path` | `String` | BaseChannelRequest | Provided by the platform during route preparation | Platform-selected operation/protocol path after prepareRoute; dynamic placeholders require raw business substitutions. |
| `accessToken` | `String` | RevokeRequest | Not specified by the SDK; confirm the applicable contract | Access token to revoke. |
| `transparentInfo` | `String` | RevokeRequest | As agreed in the integration contract; JSON-object String; no field-level length or requiredness validation declared | Channel information reusable across related business operations. Upstream owns persistence, correlation and merging across operations.<br>Use putTransparentInfo for one key. Same-call request/response inheritance does not persist state or restore notification history. |

## Response

Type: `com.alipay.iacqintegrationhub.channel.sdk.spi.vault.response.RevokeResponse`. Inherited fields are included; injection and business validation depend on the confirmed invocation.

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `result` | `Result` → [Result](../models/Result.md) | BaseResponse | Not specified by the SDK; confirm the applicable contract | Unified result of the operation. |

## Usage constraints

- Register the selected SPI and confirm institution mapping, security and routing before UAT.


## Implementation and verification

The selected method is generated in `ChannelVaultService.revoke`. Complete validation and mapping in `customize/api/RevokeApiCustomization.java`. Unfinished hooks fail rather than return fabricated success. The two new notification services accept their typed request and return `NotifyResponse`; they do not use the old `BaseChannelRequest -> PaymentNotifyRequest` signature.

Test successful and rejected outcomes, missing or invalid inputs, correlation and retry/idempotency behavior, and applicable signature/encryption failures. Keep authCode, accessToken and refreshToken values out of saved UAT responses and delivery materials.


## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
