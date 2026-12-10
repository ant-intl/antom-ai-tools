# ApplyTokenRequest

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.spi.vault.request.ApplyTokenRequest`

Apply token request object.

Extends: `BaseChannelRequest` → [BaseChannelRequest](BaseChannelRequest.md).

Implements: `com.alipay.iacqintegrationhub.channel.sdk.spi.base.TransparentInfoSource`.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `requestHeaders` | `Map<String, String>` | BaseChannelRequest | Not specified by the SDK; confirm the applicable contract | Inbound request headers supplied to the SPI. |
| `channelCode` | `String` | BaseChannelRequest | Not specified by the SDK; confirm the applicable contract | Canonical channel code supplied by the platform module. |
| `runtimeEnv` | `String` | BaseChannelRequest | Not specified by the SDK; confirm the applicable contract | Runtime environment information: test, dev, pre, gray, prod. |
| `rawBody` | `String` | BaseChannelRequest | Not specified by the SDK; confirm the applicable contract | Original request body text. |
| `domain` | `String` | BaseChannelRequest | Not specified by the SDK; confirm the applicable contract | Platform-selected channel base address for protocol/signature use only; the platform still validates the final HTTP destination. |
| `path` | `String` | BaseChannelRequest | Not specified by the SDK; confirm the applicable contract | Channel path for the current operation, potentially containing placeholders; the platform dynamic HTTP entry point handles path parameters. |
| `grantType` | `String` | ApplyTokenRequest | Not specified by the SDK; confirm the applicable contract | Grant type: AUTHORIZATION_CODE or REFRESH_TOKEN. |
| `paymentMethodType` | `String` | ApplyTokenRequest | Not specified by the SDK; confirm the applicable contract | Payment method type. |
| `authCode` | `String` | ApplyTokenRequest | Not specified by the SDK; confirm the applicable contract | Authorization code from the wallet redirect. |
| `refreshToken` | `String` | ApplyTokenRequest | Not specified by the SDK; confirm the applicable contract | Refresh token (when grantType is REFRESH_TOKEN). |
| `transparentInfo` | `String` | ApplyTokenRequest | Not specified by the SDK; confirm the applicable contract | Channel information reusable across related business operations. Upstream owns persistence, correlation and merging across operations. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `void putTransparentInfo(String key, Object value)` — Add or replace one literal key while preserving other JSON-object members. Empty content is treated as an empty object; parsing or serialization failure preserves the original field and throws. The value may be null, an object or an array.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
