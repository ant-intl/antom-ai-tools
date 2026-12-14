# PaymentMethod

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.payment.PaymentMethod`

Payment method object.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `paymentMethodType` | `String` | PaymentMethod | Not specified by the SDK; confirm the applicable contract | Payment method type, such as "CARD", "APPLEPAY", "GOOGLEPAY" or "ALIPAY_CN". |
| `paymentMethodMetadata` | `PaymentMethodMetadata` → [PaymentMethodMetadata](PaymentMethodMetadata.md) | PaymentMethod | Not specified by the SDK; confirm the applicable contract | Payment method metadata. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
