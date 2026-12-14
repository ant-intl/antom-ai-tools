# notifyCapture — Accept a card capture result

[SPI index](README.md) · [Integration guide](../../README.md)

## Contract and platform availability

- Interface: `com.alipay.iacqintegrationhub.channel.sdk.spi.notify.NotificationService`
- Signature: `CaptureNotifyRequest notifyCapture(BaseChannelRequest request)`
- Java requirement: Optional; the SDK throws UnsupportedOperationException unless overridden.
- Platform capability: `ChannelSpiOperation.CAPTURE_NOTIFY`
- Platform endpoint: `POST /{channelCode}/channel/notifyCapture/{merchantId}`; requires explicit channel capability registration and an SPI bean.
- This SPI does not select an institution egress route.

Map the institution’s capture result and capture identifiers to the standard capture notification.

## Request

Type: `com.alipay.iacqintegrationhub.channel.sdk.spi.base.BaseChannelRequest`. Inherited fields are included; injection and business validation depend on the confirmed invocation.

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `requestHeaders` | `Map<String, String>` | BaseChannelRequest | Provided by the platform; present | Inbound headers collected by the platform for this invocation; no particular header is guaranteed. |
| `channelCode` | `String` | BaseChannelRequest | Provided by the platform; present | Platform channel identity; the adapter must not override it from business input. |
| `runtimeEnv` | `String` | BaseChannelRequest | Provided by the platform; may be absent | Platform runtime environment, not the load-test/sandbox marker. Absence does not imply a test environment. |
| `rawBody` | `String` | BaseChannelRequest | Provided by the platform; present | Original received message text used for protocol parsing and verification; not a byte-stream preservation guarantee. |
| `domain` | `String` | BaseChannelRequest | Not supplied for notification input | No institution egress route is populated for an inbound notification. |
| `path` | `String` | BaseChannelRequest | Not supplied for notification input | No institution egress route is populated for an inbound notification. |

## Response

Type: `com.alipay.iacqintegrationhub.channel.sdk.spi.notify.request.CaptureNotifyRequest`. Inherited fields are included; injection and business validation depend on the confirmed invocation.

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `requestHeaders` | `Map<String, String>` | BaseIpayRequest | Required; preserve the corresponding notification input | Preserve the received notification value in the standard object forwarded by the platform. Internal context only; excluded from iPay JSON serialization by `@JSONField(serialize = false)`. |
| `rawBody` | `String` | BaseIpayRequest | Required; preserve the corresponding notification input | Preserve the received notification value in the standard object forwarded by the platform. Internal context only; excluded from iPay JSON serialization by `@JSONField(serialize = false)`. |
| `domain` | `String` | BaseIpayRequest | Provided by the platform before iPay forwarding | iPay destination set by the platform; it may be absent when the adapter SPI returns. Internal context only; excluded from iPay JSON serialization by `@JSONField(serialize = false)`. |
| `result` | `Result` → [Result](../models/Result.md) | CaptureNotifyRequest | Required; Result | Standard result of this business call or notification, including status, error code and message; not an HTTP status.<br>Specific error codes are determined by platform result-code mapping configuration. |
| `captureRequestId` | `String` | CaptureNotifyRequest | Required; String(64) | Unique capture request ID used for capture idempotency.<br>Repeated requests with the same ID that have reached final S/F status should return a consistent result; the scaffold provides no idempotency storage. |
| `captureId` | `String` | CaptureNotifyRequest | Optional; String(64) | Unique capture acceptance ID generated after the institution accepts the capture.<br>Not the paymentId of the original payment. |
| `captureAmount` | `Amount` → [Amount](../models/Amount.md) | CaptureNotifyRequest | Required; Amount | Amount corresponding to this capture result. |
| `urlParam` | `String` | CaptureNotifyRequest | Not specified by the SDK; confirm the applicable contract | URL parameter. |

## Usage constraints

- The input is the institution notification; the output CaptureNotifyRequest is the standard capture notification. Do not confuse their field structures.
- The platform handles the notification ACK based on the actual iPay response. Confirm the institution-required ACK format during integration.

API definition: alipay.ais.payments.notifyCapture. See [Payment field definitions](../payment-sources.md)
and [Machine-readable field notes](../payment-field-notes.json).

## Implementation and verification

The CLI connects executeNotification through `spi/ChannelNotificationService.notifyCapture`. Implement validate and map in `customize/api/NotifyCaptureApiCustomization.java` and complete the enabled verification and decryption hooks.

Verify the signature before mapping. Confirm that the institution ACK requirements are compatible with the platform endpoint.

Test real field mapping, missing fields, exceptions that must not become success, verification failure preventing forwarding, notification correlation IDs, and ACK behavior. For operations making HTTP calls, also cover non-2xx responses.
See [Mapping rules](../../04-mapping-and-results.md); [Security](../../05-security.md); [Notifications](../../07-notifications-and-callbacks.md).


## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
