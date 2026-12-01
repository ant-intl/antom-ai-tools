# DisputeNotifyRequest

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.spi.notify.request.DisputeNotifyRequest`

Dispute notification request object.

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
| `disputeId` | `String` | DisputeNotifyRequest | Not specified by the SDK; confirm the applicable contract | Dispute ID. |
| `paymentId` | `String` | DisputeNotifyRequest | Not specified by the SDK; confirm the applicable contract | Payment ID. |
| `disputeStatus` | `String` | DisputeNotifyRequest | Not specified by the SDK; confirm the applicable contract | Dispute status. |
| `disputeAmount` | `Amount` → [Amount](Amount.md) | DisputeNotifyRequest | Not specified by the SDK; confirm the applicable contract | Dispute amount. |
| `disputeTime` | `String` | DisputeNotifyRequest | Not specified by the SDK; confirm the applicable contract | Dispute time (ISO 8601). |
| `disputeReason` | `String` | DisputeNotifyRequest | Not specified by the SDK; confirm the applicable contract | Dispute reason. |
| `verifiedBody` | `String` | DisputeNotifyRequest | Provided by the platform on the shared webhook entry | Authenticated plaintext supplied by the platform after shared webhook verification. The dedicated entry leaves this field unset. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
