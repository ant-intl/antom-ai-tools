# TransactionType

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.enums.TransactionType`

Transaction type enumeration.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `code` | `String` | TransactionType | Not specified by the SDK; confirm the applicable contract | No description declared. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Enum values

| Name | Constructor arguments | Description |
| --- | --- | --- |
| `PAYMENT` | "PAYMENT" | Payment |
| `REFUND` | "REFUND" | Refund |
| `CAPTURE` | "CAPTURE" | Capture |
| `CANCEL` | "CANCEL" | Cancel |
| `CHARGEBACK` | "CHARGEBACK" | Chargeback |
| `CREDIT_ADJUSTMENT` | "CREDIT_ADJUSTMENT" | Credit adjustment |
| `DEBIT_ADJUSTMENT` | "DEBIT_ADJUSTMENT" | Debit adjustment |
| `PAY` | "PAY" | Non-card payment |

## Declared methods

- `TransactionType getByCode(String code)` — Get enum by code.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
