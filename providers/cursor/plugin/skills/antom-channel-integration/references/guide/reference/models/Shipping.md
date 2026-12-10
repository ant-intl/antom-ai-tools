# Shipping

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.payment.Shipping`

Shipping information object.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `shippingName` | `ShippingName` → [ShippingName](ShippingName.md) | Shipping | Not specified by the SDK; confirm the applicable contract | Recipient name. |
| `shippingAddress` | `ShippingAddress` → [ShippingAddress](ShippingAddress.md) | Shipping | Not specified by the SDK; confirm the applicable contract | Recipient address. |
| `shippingPhoneNo` | `String` | Shipping | Not specified by the SDK; confirm the applicable contract | Recipient phone number. |
| `shippingEmail` | `String` | Shipping | Not specified by the SDK; confirm the applicable contract | Recipient email address. |
| `shippingAddressType` | `String` | Shipping | Not specified by the SDK; confirm the applicable contract | Shipping address type. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
