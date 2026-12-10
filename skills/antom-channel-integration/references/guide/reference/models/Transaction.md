# Transaction

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.payment.Transaction`

Transaction object representing a subsequent action (capture/cancel) result.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `transactionId` | `String` | Transaction | Not specified by the SDK; confirm the applicable contract | Unique transaction ID assigned by Channels. |
| `transactionRequestId` | `String` | Transaction | Not specified by the SDK; confirm the applicable contract | Unique transaction request ID assigned by merchant. |
| `transactionAmount` | `Amount` → [Amount](Amount.md) | Transaction | Not specified by the SDK; confirm the applicable contract | Transaction amount. |
| `transactionType` | `String` | Transaction | Not specified by the SDK; confirm the applicable contract | Transaction type. See TransactionType for the SDK codes. PAY identifies a non-card payment. |
| `transactionResult` | `Result` → [Result](Result.md) | Transaction | Not specified by the SDK; confirm the applicable contract | Transaction result. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `Result success()` — Create a successful result for transactionResult without automatically creating or updating a Transaction instance.
- `Result fail(String code, String message)` — Create a definitively failed result for a subsequent action; the caller must still map transaction identity and amount separately.
- `Result unknown(String code, String message)` — Create an unknown-status result for a subsequent action; do not treat a failed inquiry as a failed transaction.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
