# DisputeNotificationService

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.spi.notify.DisputeNotificationService`

Dispute Notification SPI - Optional, implement if supporting disputes.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `NotifyResponse notifyDispute(DisputeNotifyRequest request)` (default) - Process a dispute on the original payment using the dispute identifier and status. The dedicated webhook and authenticated shared webhook dispatch to this same SPI.
- `NotificationAck buildDisputeAck(DisputeNotifyRequest request, String responseText)` (default) - Construct the institution HTTP acknowledgment for this notification. Return null for the platform standard response.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
