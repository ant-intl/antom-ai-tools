# ShippingAddress

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.payment.ShippingAddress`

Shipping address information object.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `region` | `String` | ShippingAddress | Not specified by the SDK; confirm the applicable contract | Region/Country. |
| `zipCode` | `String` | ShippingAddress | Not specified by the SDK; confirm the applicable contract | ZIP code. |
| `state` | `String` | ShippingAddress | Not specified by the SDK; confirm the applicable contract | State/Province. |
| `city` | `String` | ShippingAddress | Not specified by the SDK; confirm the applicable contract | City. |
| `address1` | `String` | ShippingAddress | Not specified by the SDK; confirm the applicable contract | Address line 1. |
| `address2` | `String` | ShippingAddress | Not specified by the SDK; confirm the applicable contract | Address line 2. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
