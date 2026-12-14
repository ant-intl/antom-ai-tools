# Good

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.payment.Good`

Goods information object.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `referenceGoodsId` | `String` | Good | Not specified by the SDK; confirm the applicable contract | Reference goods ID. |
| `goodsName` | `String` | Good | Not specified by the SDK; confirm the applicable contract | Goods name. |
| `goodsCategory` | `String` | Good | Not specified by the SDK; confirm the applicable contract | Goods category. |
| `goodsUnitAmount` | `Amount` → [Amount](Amount.md) | Good | Not specified by the SDK; confirm the applicable contract | Goods unit amount. |
| `goodsQuantity` | `Integer` | Good | Not specified by the SDK; confirm the applicable contract | Goods quantity. |
| `goodsUrl` | `String` | Good | Not specified by the SDK; confirm the applicable contract | Goods URL. |
| `deliveryMethodType` | `String` | Good | Not specified by the SDK; confirm the applicable contract | Delivery method type. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
