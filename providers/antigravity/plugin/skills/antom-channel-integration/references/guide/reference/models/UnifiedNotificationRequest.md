# UnifiedNotificationRequest

[Model index](README.md)

`com.alipay.iacqintegrationhub.channel.sdk.spi.notify.request.UnifiedNotificationRequest`

Original shared webhook message and authenticated body.

Extends: `BaseChannelRequest` → [BaseChannelRequest](BaseChannelRequest.md).

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `requestHeaders` | `Map<String, String>` | BaseChannelRequest | Institution contract | Inbound request headers supplied to the SPI. |
| `channelCode` | `String` | BaseChannelRequest | Institution contract | Canonical channel code supplied by the platform module. |
| `runtimeEnv` | `String` | BaseChannelRequest | Institution contract | Runtime environment information: test, dev, pre, gray, prod. |
| `rawBody` | `String` | BaseChannelRequest | Institution contract | Original request body text. |
| `domain` | `String` | BaseChannelRequest | Institution contract | Platform-selected channel base address for protocol/signature use only; the platform still validates the final HTTP destination. |
| `path` | `String` | BaseChannelRequest | Institution contract | Channel path for the current operation, potentially containing placeholders; the platform dynamic HTTP entry point handles path parameters. |
| `verifiedBody` | `String` | UnifiedNotificationRequest | Institution contract | Authenticated plaintext used for event identification and business mapping. |

[Verified source revisions](../../12-evidence-and-maintenance.md)
