# NotifyType

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.enums.NotifyType`

Notification type enumeration.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `code` | `String` | NotifyType | Not specified by the SDK; confirm the applicable contract | No description declared. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Enum values

| Name | Constructor arguments | Description |
| --- | --- | --- |
| `PAYMENT_RESULT` | "PAYMENT_RESULT" | Final card authorization result notification |
| `REFUND_RESULT` | "REFUND_RESULT" | Refund result notification |
| `CAPTURE_RESULT` | "CAPTURE_RESULT" | Capture result notification |
| `CANCEL_RESULT` | "CANCEL_RESULT" | Cancellation result notification |
| `DISPUTE_RESULT` | "DISPUTE_RESULT" | Dispute notification |
| `ONLINE_BANK_PAYMENT_RESULT` | "ONLINE_BANK_PAYMENT_RESULT" | Non-card redirect payment result |

## Declared methods

- `NotifyType getByCode(String code)` — Get enum by code.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
