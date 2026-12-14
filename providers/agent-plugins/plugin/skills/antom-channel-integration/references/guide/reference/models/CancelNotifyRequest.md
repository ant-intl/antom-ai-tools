# CancelNotifyRequest

[Model index](README.md)

`com.alipay.iacqintegrationhub.channel.sdk.spi.notify.request.CancelNotifyRequest`

Cancellation result forwarded to iPay.

Extends: `BaseIpayRequest` → [BaseIpayRequest](BaseIpayRequest.md).

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `requestHeaders` | `Map<String, String>` | BaseIpayRequest | Institution contract | Request-header context from the notification source. The gateway client additionally prepares the target headers for iPay. Internal context only; excluded from iPay JSON serialization by @JSONField(serialize = false). |
| `rawBody` | `String` | BaseIpayRequest | Institution contract | Original payload text retained during mapping; not the final serialized body sent to iPay. Internal context only; excluded from iPay JSON serialization by @JSONField(serialize = false). |
| `domain` | `String` | BaseIpayRequest | Institution contract | Actual iPay base address populated by the platform gateway client; setting this field in an adapter cannot change platform egress. Internal context only; excluded from iPay JSON serialization by @JSONField(serialize = false). |
| `notifyType` | `String` | CancelNotifyRequest | Institution contract | Cancellation notification type (CANCEL_RESULT). |
| `result` | `Result` | CancelNotifyRequest | Institution contract | Cancellation result. |
| `cancelRequestId` | `String` | CancelNotifyRequest | Institution contract | Platform cancellation request ID. |
| `paymentRequestId` | `String` | CancelNotifyRequest | Institution contract | Original platform payment request ID. |
| `paymentId` | `String` | CancelNotifyRequest | Institution contract | Original acquirer payment ID. |

[Verified source revisions](../../12-evidence-and-maintenance.md)
