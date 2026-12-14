# applyToken — Obtain or refresh an access token

[SPI index](README.md) · [Integration guide](../../README.md)

## Contract and platform availability

- Interface: `com.alipay.iacqintegrationhub.channel.sdk.spi.vault.VaultService`
- Signature: `ApplyTokenResponse applyToken(ApplyTokenRequest request)`
- Optional SDK 1.5.5 method; default behavior throws `UnsupportedOperationException`.
- Platform capability: `ChannelSpiOperation.VAULT_APPLY_TOKEN`
- Platform endpoint: `POST /{channelCode}/channel/vaults/applyToken`; requires explicit channel capability registration and an SPI bean.
- Outbound business operation: `applyToken`; protocol key is explicitly `ChannelRouteKey.DEFAULT` or `V1` through `V9`.

Exchange an authorization code or refresh token for an access token.

## Request

Type: `com.alipay.iacqintegrationhub.channel.sdk.spi.vault.request.ApplyTokenRequest`. Inherited fields are included; injection and business validation depend on the confirmed invocation.

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `requestHeaders` | `Map<String, String>` | BaseChannelRequest | Provided by the platform; present | Inbound headers collected by the platform for this invocation; no particular header is guaranteed. |
| `channelCode` | `String` | BaseChannelRequest | Provided by the platform; present | Platform channel identity; the adapter must not override it from business input. |
| `runtimeEnv` | `String` | BaseChannelRequest | Provided by the platform; may be absent | Platform runtime environment, not the load-test/sandbox marker. Absence does not imply a test environment. |
| `rawBody` | `String` | BaseChannelRequest | Provided by the platform; present | Original received message text used for protocol parsing and verification; not a byte-stream preservation guarantee. |
| `domain` | `String` | BaseChannelRequest | Provided by the platform during route preparation | Platform-selected institution domain after prepareRoute; the adapter must not choose or override the destination. |
| `path` | `String` | BaseChannelRequest | Provided by the platform during route preparation | Platform-selected operation/protocol path after prepareRoute; dynamic placeholders require raw business substitutions. |
| `grantType` | `String` | ApplyTokenRequest | As agreed in the integration contract; AUTHORIZATION_CODE or REFRESH_TOKEN | Token grant mode.<br>Use the source GrantType codes. The source does not define field-level requiredness validation. |
| `paymentMethodType` | `String` | ApplyTokenRequest | Not specified by the SDK; confirm the applicable contract | Payment method type. |
| `authCode` | `String` | ApplyTokenRequest | Not specified by the SDK; confirm the applicable contract | Authorization code from the wallet redirect. |
| `refreshToken` | `String` | ApplyTokenRequest | As agreed in the integration contract | Refresh token used in REFRESH_TOKEN mode.<br>Use [REDACTED] in local records; supply actual token material only in the secure execution environment. |
| `transparentInfo` | `String` | ApplyTokenRequest | As agreed in the integration contract; JSON-object String; no field-level length or requiredness validation declared | Channel information reusable across related business operations. Upstream owns persistence, correlation and merging across operations.<br>Use putTransparentInfo for one key. Same-call request/response inheritance does not persist state or restore notification history. |

## Response

Type: `com.alipay.iacqintegrationhub.channel.sdk.spi.vault.response.ApplyTokenResponse`. Inherited fields are included; injection and business validation depend on the confirmed invocation.

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `result` | `Result` → [Result](../models/Result.md) | BaseResponse | Not specified by the SDK; confirm the applicable contract | Unified result of the operation. |
| `accessToken` | `String` | ApplyTokenResponse | Not specified by the SDK; confirm the applicable contract | Access token for authorized deduction. |
| `accessTokenExpiryTime` | `String` | ApplyTokenResponse | Not specified by the SDK; confirm the applicable contract | Access token expiry time (ISO 8601). |
| `refreshToken` | `String` | ApplyTokenResponse | Not specified by the SDK; confirm the applicable contract | Refresh token. |
| `refreshTokenExpiryTime` | `String` | ApplyTokenResponse | Not specified by the SDK; confirm the applicable contract | Refresh token expiry time (ISO 8601). |
| `pspCustomerInfo` | `PspCustomerInfo` → [PspCustomerInfo](../models/PspCustomerInfo.md) | ApplyTokenResponse | Not specified by the SDK; confirm the applicable contract | PSP customer info. |
| `transparentInfo` | `String` | ApplyTokenResponse | As agreed in the integration contract; JSON-object String; no field-level length or requiredness validation declared | Channel information reusable across related business operations. Upstream owns persistence, correlation and merging across operations.<br>Use putTransparentInfo for one key. Same-call request/response inheritance does not persist state or restore notification history. |

## Usage constraints

- Register the selected SPI and confirm institution mapping, security and routing before UAT.
- `grantType`: Token grant mode. AUTHORIZATION_CODE or REFRESH_TOKEN Use the source GrantType codes. The source does not define field-level requiredness validation.
- `refreshToken`: Refresh token used in REFRESH_TOKEN mode.  Use [REDACTED] in local records; supply actual token material only in the secure execution environment.

## Implementation and verification

The selected method is generated in `ChannelVaultService.applyToken`. Complete validation and mapping in `customize/api/ApplyTokenApiCustomization.java`. Unfinished hooks fail rather than return fabricated success. The two new notification services accept their typed request and return `NotifyResponse`; they do not use the old `BaseChannelRequest -> PaymentNotifyRequest` signature.

Test successful and rejected outcomes, missing or invalid inputs, correlation and retry/idempotency behavior, and applicable signature/encryption failures. Keep authCode, accessToken and refreshToken values out of saved UAT responses and delivery materials.


## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
