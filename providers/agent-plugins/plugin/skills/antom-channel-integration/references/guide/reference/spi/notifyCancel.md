# notifyCancel — Accept a cancellation result

[SPI index](README.md)

`CancelNotifyRequest notifyCancel(BaseChannelRequest request)` maps a dedicated cancellation webhook or an authenticated CANCEL_RESULT from the shared handler. Register CANCEL_NOTIFY and issue the acknowledgment through buildCancelAck if required.

## Request

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `requestHeaders` | `Map<String, String>` | BaseChannelRequest | Institution contract | Inbound request headers supplied to the SPI. |
| `channelCode` | `String` | BaseChannelRequest | Institution contract | Canonical channel code supplied by the platform module. |
| `runtimeEnv` | `String` | BaseChannelRequest | Institution contract | Runtime environment information: test, dev, pre, gray, prod. |
| `rawBody` | `String` | BaseChannelRequest | Institution contract | Original request body text. |
| `domain` | `String` | BaseChannelRequest | Institution contract | Platform-selected channel base address for protocol/signature use only; the platform still validates the final HTTP destination. |
| `path` | `String` | BaseChannelRequest | Institution contract | Channel path for the current operation, potentially containing placeholders; the platform dynamic HTTP entry point handles path parameters. |

## Response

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

[Notification workflow](../../07-notifications-and-callbacks.md)
