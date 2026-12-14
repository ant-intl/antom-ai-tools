# NotificationService

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.spi.notify.NotificationService`

Maps institution trading notifications to iPay requests and optionally formats a separate acknowledgment for each event.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `PaymentNotifyRequest notifyPayment(BaseChannelRequest request)` - Map the final card authorization result to the standard payment notification. The institution sends capture results to notifyCapture.
- `NotificationAck buildPaymentAck(BaseChannelRequest request, String responseText)` (default) - Construct the institution HTTP acknowledgment for this notification. Return null for the platform standard response.
- `PaymentNotifyRequest notifyOnlineBankPayment(BaseChannelRequest request)` (default) - Map the non-card redirect payment result to PaymentNotifyRequest. Dedicated and shared webhooks use this SPI and its buildOnlineBankPaymentAck method.
- `NotificationAck buildOnlineBankPaymentAck(BaseChannelRequest request, String responseText)` (default) - Construct the institution HTTP acknowledgment for this notification. Return null for the platform standard response.
- `PaymentNotifyRequest notifyReceivePayment(BaseChannelRequest request)` (default) - Reserved for the result of an offline payment collection. The SDK declares this SPI. The platform currently provides no connected entry point.
- `NotificationAck buildReceivePaymentAck(BaseChannelRequest request, String responseText)` (default) - Construct the institution HTTP acknowledgment for this notification. Return null for the platform standard response.
- `CaptureNotifyRequest notifyCapture(BaseChannelRequest request)` (default) - Map the institution’s capture result and capture identifiers to the standard capture notification.
- `NotificationAck buildCaptureAck(BaseChannelRequest request, String responseText)` (default) - Construct the institution HTTP acknowledgment for this notification. Return null for the platform standard response.
- `RefundNotifyRequest notifyRefund(BaseChannelRequest request)` (default) - Map the institution’s refund result and original refund references to the standard refund notification.
- `NotificationAck buildRefundAck(BaseChannelRequest request, String responseText)` (default) - Construct the institution HTTP acknowledgment for this notification. Return null for the platform standard response.
- `CancelNotifyRequest notifyCancel(BaseChannelRequest request)` (default) - Map the institution’s cancellation result and original transaction references to the standard cancellation notification.
- `NotificationAck buildCancelAck(BaseChannelRequest request, String responseText)` (default) - Construct the institution HTTP acknowledgment for this notification. Return null for the platform standard response.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
