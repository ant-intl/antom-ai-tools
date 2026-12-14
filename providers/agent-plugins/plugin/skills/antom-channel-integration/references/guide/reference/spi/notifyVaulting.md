# notifyVaulting — Accept an authorization or binding result

[SPI index](README.md) · [Integration guide](../../README.md)

## Contract and platform availability

- Interface: `com.alipay.iacqintegrationhub.channel.sdk.spi.notify.VaultNotificationService`
- Signature: `NotifyResponse notifyVaulting(VaultingNotifyRequest request)`
- Optional SDK 1.5.5 method; default behavior throws `UnsupportedOperationException`.
- Platform capability: `ChannelSpiOperation.VAULTING_NOTIFY`
- Platform endpoint: `POST /{channelCode}/channel/notifyVaulting/{merchantId}`; requires explicit channel capability registration and an SPI bean.
- This SPI does not select an institution egress route.

Process the authorization or binding outcome and the token information supplied by the institution.

## Request

Type: `com.alipay.iacqintegrationhub.channel.sdk.spi.notify.request.VaultingNotifyRequest`. Inherited fields are included; injection and business validation depend on the confirmed invocation.

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `requestHeaders` | `Map<String, String>` | BaseChannelRequest | Provided by the platform; present | Inbound headers collected by the platform for this invocation; no particular header is guaranteed. |
| `channelCode` | `String` | BaseChannelRequest | Provided by the platform; present | Platform channel identity; the adapter must not override it from business input. |
| `runtimeEnv` | `String` | BaseChannelRequest | Provided by the platform; may be absent | Platform runtime environment, not the load-test/sandbox marker. Absence does not imply a test environment. |
| `rawBody` | `String` | BaseChannelRequest | Provided by the platform; present | Original received message text used for protocol parsing and verification; not a byte-stream preservation guarantee. |
| `domain` | `String` | BaseChannelRequest | Not supplied for notification input | No institution egress route is populated for an inbound notification. |
| `path` | `String` | BaseChannelRequest | Not supplied for notification input | No institution egress route is populated for an inbound notification. |
| `result` | `Result` → [Result](../models/Result.md) | VaultingNotifyRequest | Not specified by the SDK; confirm the applicable contract | Vaulting result. |
| `accessToken` | `String` | VaultingNotifyRequest | Not specified by the SDK; confirm the applicable contract | Access token. |
| `accessTokenExpiryTime` | `String` | VaultingNotifyRequest | Not specified by the SDK; confirm the applicable contract | Access token expiry time (ISO 8601). |
| `refreshToken` | `String` | VaultingNotifyRequest | Not specified by the SDK; confirm the applicable contract | Refresh token. |
| `paymentMethodType` | `String` | VaultingNotifyRequest | Not specified by the SDK; confirm the applicable contract | Payment method type. |

## Response

Type: `com.alipay.iacqintegrationhub.channel.sdk.spi.notify.response.NotifyResponse`. Inherited fields are included; injection and business validation depend on the confirmed invocation.

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `result` | `Result` → [Result](../models/Result.md) | BaseResponse | Not specified by the SDK; confirm the applicable contract | Unified result of the operation. |
| `responseText` | `String` | NotifyResponse | Not specified by the SDK; confirm the applicable contract | Response text. |

## Usage constraints

- The adapter returns its own `NotifyResponse`. Its optional `buildVaultingAck` customizes the HTTP reply to the institution. With the default hook the platform sends the standard JSON reply. This event completes locally.
- The platform supplies typed JSON fields together with rawBody and requestHeaders. Verify/decrypt the original payload before trusting or mapping business fields.
- The path merchantId supplies platform merchant identity; isSandbox is an optional URL Boolean, default false.


## Implementation and verification

The selected method is generated in `ChannelVaultNotificationService.notifyVaulting`. Complete validation and mapping in `customize/api/NotifyVaultingApiCustomization.java`. Unfinished hooks fail rather than return fabricated success. The two new notification services accept their typed request and return `NotifyResponse`; they do not use the old `BaseChannelRequest -> PaymentNotifyRequest` signature.

Test successful and rejected outcomes, missing or invalid inputs, correlation and retry/idempotency behavior, and applicable signature/encryption failures. Keep authCode, accessToken and refreshToken values out of saved UAT responses and delivery materials.


## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
