# VaultNotificationService

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.spi.notify.VaultNotificationService`

Vault Notification SPI - Optional, implement if supporting vaulting.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `NotifyResponse notifyVaulting(VaultingNotifyRequest request)` (default) - Process the authorization or binding outcome and the token information supplied by the institution.
- `NotificationAck buildVaultingAck(VaultingNotifyRequest request, String responseText)` (default) - Construct the institution HTTP acknowledgment for this notification. Return null for the platform standard response.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
