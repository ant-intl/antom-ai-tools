# PaymentFactor

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.payment.PaymentFactor`

Payment factor object, factors that impact the payment.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `isAuthorization` | `String` | PaymentFactor | Not specified by the SDK; confirm the applicable contract | Whether this is a preauthorization. |
| `captureMode` | `String` | PaymentFactor | Not specified by the SDK; confirm the applicable contract | Capture mode: AUTOMATIC or MANUAL. |
| `installmentInfo` | `CreditPayPlan` → [CreditPayPlan](CreditPayPlan.md) | PaymentFactor | Not specified by the SDK; confirm the applicable contract | Installment plan used by this payment. |
| `recurringType` | `String` | PaymentFactor | Not specified by the SDK; confirm the applicable contract | Recurring payment type. |
| `transactionSource` | `String` | PaymentFactor | Not specified by the SDK; confirm the applicable contract | Transaction initiation source code. |
| `cardOnFileFlag` | `Boolean` | PaymentFactor | Not specified by the SDK; confirm the applicable contract | Stored-credential control flag for card payments. |
| `authRecurringFirst` | `String` | PaymentFactor | Not specified by the SDK; confirm the applicable contract | Control flag for the first or a subsequent recurring charge. |
| `sendCardOnFile` | `Boolean` | PaymentFactor | Not specified by the SDK; confirm the applicable contract | Whether to send card-on-file information. |
| `saveAsset` | `Boolean` | PaymentFactor | Not specified by the SDK; confirm the applicable contract | Whether the platform saves the payment asset. |
| `merchantCardSchemeTransactionId` | `String` | PaymentFactor | Not specified by the SDK; confirm the applicable contract | Merchant-side card-scheme transaction reference. |
| `customerCardSchemeTransactionId` | `String` | PaymentFactor | Not specified by the SDK; confirm the applicable contract | Customer-side card-scheme transaction reference. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
