# Order

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.payment.Order`

Order information object.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `referenceOrderId` | `String` | Order | Not specified by the SDK; confirm the applicable contract | Merchant-side order ID. |
| `orderDescription` | `String` | Order | Not specified by the SDK; confirm the applicable contract | Order description. |
| `orderAmount` | `Amount` → [Amount](Amount.md) | Order | Not specified by the SDK; confirm the applicable contract | Order amount. |
| `buyer` | `Buyer` → [Buyer](Buyer.md) | Order | Not specified by the SDK; confirm the applicable contract | Buyer information. |
| `merchant` | `Merchant` → [Merchant](Merchant.md) | Order | Not specified by the SDK; confirm the applicable contract | Merchant information. |
| `goods` | `List<Good>` → [Good](Good.md) | Order | Not specified by the SDK; confirm the applicable contract | Goods information list. |
| `shipping` | `Shipping` → [Shipping](Shipping.md) | Order | Not specified by the SDK; confirm the applicable contract | Shipping information. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
