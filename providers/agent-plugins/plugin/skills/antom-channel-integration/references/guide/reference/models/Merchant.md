# Merchant

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.payment.Merchant`

Merchant information object.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `referenceMerchantId` | `String` | Merchant | Not specified by the SDK; confirm the applicable contract | Reference merchant ID. |
| `merchantDisplayName` | `String` | Merchant | Not specified by the SDK; confirm the applicable contract | Merchant display name. |
| `merchantMcc` | `String` | Merchant | Not specified by the SDK; confirm the applicable contract | Merchant MCC code. |
| `merchantName` | `String` | Merchant | Not specified by the SDK; confirm the applicable contract | Merchant name. |
| `statementDescriptor` | `String` | Merchant | Not specified by the SDK; confirm the applicable contract | Statement descriptor. |
| `channelSubMerchantId` | `String` | Merchant | Not specified by the SDK; confirm the applicable contract | Institution-side sub-merchant identifier. |
| `channelMerchantId` | `String` | Merchant | Not specified by the SDK; confirm the applicable contract | Institution merchant MID used by the current integration contract. |
| `acquirerTerminalId` | `String` | Merchant | Not specified by the SDK; confirm the applicable contract | Acquirer terminal identifier. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
