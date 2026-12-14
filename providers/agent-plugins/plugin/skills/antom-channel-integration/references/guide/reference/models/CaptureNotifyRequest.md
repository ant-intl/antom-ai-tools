# CaptureNotifyRequest

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.spi.notify.request.CaptureNotifyRequest`

Capture result notification request object.

Extends: `BaseIpayRequest` → [BaseIpayRequest](BaseIpayRequest.md).

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `requestHeaders` | `Map<String, String>` | BaseIpayRequest | Not specified by the SDK; confirm the applicable contract | Request-header context from the notification source. The gateway client additionally prepares the target headers for iPay. Internal context only; excluded from iPay JSON serialization by `@JSONField(serialize = false)`. |
| `rawBody` | `String` | BaseIpayRequest | Not specified by the SDK; confirm the applicable contract | Original payload text retained during mapping; not the final serialized body sent to iPay. Internal context only; excluded from iPay JSON serialization by `@JSONField(serialize = false)`. |
| `domain` | `String` | BaseIpayRequest | Not specified by the SDK; confirm the applicable contract | Actual iPay base address populated by the platform gateway client; setting this field in an adapter cannot change platform egress. Internal context only; excluded from iPay JSON serialization by `@JSONField(serialize = false)`. |
| `result` | `Result` → [Result](Result.md) | CaptureNotifyRequest | Not specified by the SDK; confirm the applicable contract | Capture result. |
| `captureRequestId` | `String` | CaptureNotifyRequest | Not specified by the SDK; confirm the applicable contract | Capture request ID. |
| `captureId` | `String` | CaptureNotifyRequest | Not specified by the SDK; confirm the applicable contract | Capture ID. |
| `captureAmount` | `Amount` → [Amount](Amount.md) | CaptureNotifyRequest | Not specified by the SDK; confirm the applicable contract | Capture amount. |
| `urlParam` | `String` | CaptureNotifyRequest | Not specified by the SDK; confirm the applicable contract | URL parameter. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
