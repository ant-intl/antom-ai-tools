# notifyDispute — Accept a dispute or chargeback event

[SPI index](README.md) · [Integration guide](../../README.md)

## Contract and platform availability

- Interface: `com.alipay.iacqintegrationhub.channel.sdk.spi.notify.DisputeNotificationService`
- Signature: `NotifyResponse notifyDispute(DisputeNotifyRequest request)`
- Optional SDK 1.5.5 method; default behavior throws `UnsupportedOperationException`.
- Platform capability: `ChannelSpiOperation.DISPUTE_NOTIFY`
- Platform endpoint: `POST /{channelCode}/channel/notifyDispute/{merchantId}`. A verified `DISPUTE_RESULT` on `commonNotify` uses this same SPI and its `buildDisputeAck` hook. Register `DISPUTE_NOTIFY` for both entries and `IDENTIFY_NOTIFY_TYPE` for the shared entry.
- This SPI does not select an institution egress route.

Process a dispute on the original payment using the dispute identifier and status. The dedicated webhook and authenticated shared webhook dispatch to this same SPI.

## Request

Type: `com.alipay.iacqintegrationhub.channel.sdk.spi.notify.request.DisputeNotifyRequest`. Inherited fields are included; injection and business validation depend on the confirmed invocation.

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `requestHeaders` | `Map<String, String>` | BaseChannelRequest | Provided by the platform; present | Inbound headers collected by the platform for this invocation; no particular header is guaranteed. |
| `channelCode` | `String` | BaseChannelRequest | Provided by the platform; present | Platform channel identity; the adapter must not override it from business input. |
| `runtimeEnv` | `String` | BaseChannelRequest | Provided by the platform; may be absent | Platform runtime environment, not the load-test/sandbox marker. Absence does not imply a test environment. |
| `rawBody` | `String` | BaseChannelRequest | Provided by the platform; present | Original received message text used for protocol parsing and verification; not a byte-stream preservation guarantee. |
| `domain` | `String` | BaseChannelRequest | Not supplied for notification input | No institution egress route is populated for an inbound notification. |
| `path` | `String` | BaseChannelRequest | Not supplied for notification input | No institution egress route is populated for an inbound notification. |
| `disputeId` | `String` | DisputeNotifyRequest | Not specified by the SDK; confirm the applicable contract | Dispute ID. |
| `paymentId` | `String` | DisputeNotifyRequest | Not specified by the SDK; confirm the applicable contract | Payment ID. |
| `disputeStatus` | `String` | DisputeNotifyRequest | As agreed in the integration contract | Institution dispute status.<br>String in the SDK; no occurrence/decision code or enum is declared. Confirm each selected event mapping. |
| `disputeAmount` | `Amount` → [Amount](../models/Amount.md) | DisputeNotifyRequest | Not specified by the SDK; confirm the applicable contract | Dispute amount. |
| `disputeTime` | `String` | DisputeNotifyRequest | Not specified by the SDK; confirm the applicable contract | Dispute time (ISO 8601). |
| `disputeReason` | `String` | DisputeNotifyRequest | Not specified by the SDK; confirm the applicable contract | Dispute reason. |
| `verifiedBody` | `String` | DisputeNotifyRequest | Provided by the platform on the shared webhook entry | Authenticated plaintext supplied by the platform after shared webhook verification. The dedicated entry leaves this field unset. |

## Response

Type: `com.alipay.iacqintegrationhub.channel.sdk.spi.notify.response.NotifyResponse`. Inherited fields are included; injection and business validation depend on the confirmed invocation.

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `result` | `Result` → [Result](../models/Result.md) | BaseResponse | Not specified by the SDK; confirm the applicable contract | Unified result of the operation. |
| `responseText` | `String` | NotifyResponse | Not specified by the SDK; confirm the applicable contract | Response text. |

## Usage constraints

- The adapter returns its own `NotifyResponse`. Its optional `buildDisputeAck` customizes the HTTP reply to the institution. With the default hook the platform sends the standard JSON reply. This event completes locally.
- The dedicated webhook supplies the raw body and headers for verification by the adapter. The shared webhook supplies the authenticated body in verifiedBody after event identification. Both entries call notifyDispute.
- The path merchantId supplies platform merchant identity; isSandbox is an optional URL Boolean, default false.
- `disputeStatus`: Institution dispute status.  String in the SDK; no occurrence/decision code or enum is declared. Confirm each selected event mapping.

## Implementation and verification

The selected method is generated in `ChannelDisputeNotificationService.notifyDispute`. Complete validation and mapping in `customize/api/NotifyDisputeApiCustomization.java`. Unfinished hooks fail rather than return fabricated success. The two new notification services accept their typed request and return `NotifyResponse`; they do not use the old `BaseChannelRequest -> PaymentNotifyRequest` signature.

Test successful and rejected outcomes, missing or invalid inputs, correlation and retry/idempotency behavior, and applicable signature/encryption failures. Keep authCode, accessToken and refreshToken values out of saved UAT responses and delivery materials.


## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
