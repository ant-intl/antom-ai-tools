# Buyer

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.payment.Buyer`

Buyer information object.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `referenceBuyerId` | `String` | Buyer | Not specified by the SDK; confirm the applicable contract | Buyer's reference user ID. |
| `buyerName` | `String` | Buyer | Not specified by the SDK; confirm the applicable contract | Buyer name. |
| `buyerPhoneNo` | `String` | Buyer | Not specified by the SDK; confirm the applicable contract | Buyer phone number. |
| `buyerEmail` | `String` | Buyer | Not specified by the SDK; confirm the applicable contract | Buyer email. |
| `buyerNameInfo` | `UserName` → [UserName](UserName.md) | Buyer | Not specified by the SDK; confirm the applicable contract | Structured buyer name. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
