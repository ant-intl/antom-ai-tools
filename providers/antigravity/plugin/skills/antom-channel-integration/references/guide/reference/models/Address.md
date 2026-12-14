# Address

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.base.Address`

Address object.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `region` | `String` | Address | Not specified by the SDK; confirm the applicable contract | Two-letter country/region code; refer to ISO 3166. |
| `state` | `String` | Address | Not specified by the SDK; confirm the applicable contract | State/County/Province. |
| `city` | `String` | Address | Not specified by the SDK; confirm the applicable contract | City/District/Suburb/Town/Village. |
| `address1` | `String` | Address | Not specified by the SDK; confirm the applicable contract | Address line 1 (street address/PO box/company name). |
| `address2` | `String` | Address | Not specified by the SDK; confirm the applicable contract | Address line 2 (apartment/suite/unit/building). |
| `zipCode` | `String` | Address | Not specified by the SDK; confirm the applicable contract | ZIP or postal code. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
