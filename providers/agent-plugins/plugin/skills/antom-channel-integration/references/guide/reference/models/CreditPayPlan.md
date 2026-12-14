# CreditPayPlan

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.payment.CreditPayPlan`

Credit pay plan object.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `installmentNum` | `String` | CreditPayPlan | Not specified by the SDK; confirm the applicable contract | Number of installments. |
| `interval` | `String` | CreditPayPlan | Not specified by the SDK; confirm the applicable contract | Interval between installments; MONTH denotes a month. |
| `tenorId` | `String` | CreditPayPlan | Not specified by the SDK; confirm the applicable contract | Installment tenor identifier. |
| `planId` | `String` | CreditPayPlan | Not specified by the SDK; confirm the applicable contract | Installment plan ID. |
| `channelPlanCode` | `String` | CreditPayPlan | Not specified by the SDK; confirm the applicable contract | Institution installment plan code. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
