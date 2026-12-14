# VaultingNotifyRequest

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.spi.notify.request.VaultingNotifyRequest`

Vaulting result notification request object.

Extends: `BaseChannelRequest` → [BaseChannelRequest](BaseChannelRequest.md).

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `requestHeaders` | `Map<String, String>` | BaseChannelRequest | Not specified by the SDK; confirm the applicable contract | Inbound request headers supplied to the SPI. |
| `channelCode` | `String` | BaseChannelRequest | Not specified by the SDK; confirm the applicable contract | Canonical channel code supplied by the platform module. |
| `runtimeEnv` | `String` | BaseChannelRequest | Not specified by the SDK; confirm the applicable contract | Runtime environment information: test, dev, pre, gray, prod. |
| `rawBody` | `String` | BaseChannelRequest | Not specified by the SDK; confirm the applicable contract | Original request body text. |
| `domain` | `String` | BaseChannelRequest | Not specified by the SDK; confirm the applicable contract | Platform-selected channel base address for protocol/signature use only; the platform still validates the final HTTP destination. |
| `path` | `String` | BaseChannelRequest | Not specified by the SDK; confirm the applicable contract | Channel path for the current operation, potentially containing placeholders; the platform dynamic HTTP entry point handles path parameters. |
| `result` | `Result` → [Result](Result.md) | VaultingNotifyRequest | Not specified by the SDK; confirm the applicable contract | Vaulting result. |
| `accessToken` | `String` | VaultingNotifyRequest | Not specified by the SDK; confirm the applicable contract | Access token. |
| `accessTokenExpiryTime` | `String` | VaultingNotifyRequest | Not specified by the SDK; confirm the applicable contract | Access token expiry time (ISO 8601). |
| `refreshToken` | `String` | VaultingNotifyRequest | Not specified by the SDK; confirm the applicable contract | Refresh token. |
| `paymentMethodType` | `String` | VaultingNotifyRequest | Not specified by the SDK; confirm the applicable contract | Payment method type. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
