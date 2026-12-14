# AcquirerInfo

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.payment.AcquirerInfo`

Acquirer information object.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `acquirerName` | `String` | AcquirerInfo | Not specified by the SDK; confirm the applicable contract | Acquirer name. |
| `referenceRequestId` | `String` | AcquirerInfo | Not specified by the SDK; confirm the applicable contract | Reference request ID assigned by APO. |
| `acquirerMerchantId` | `String` | AcquirerInfo | Not specified by the SDK; confirm the applicable contract | Merchant ID assigned by the acquirer. |
| `acquirerResultCode` | `String` | AcquirerInfo | Not specified by the SDK; confirm the applicable contract | Acquirer result code. |
| `acquirerResultMessage` | `String` | AcquirerInfo | Not specified by the SDK; confirm the applicable contract | Acquirer result message. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
