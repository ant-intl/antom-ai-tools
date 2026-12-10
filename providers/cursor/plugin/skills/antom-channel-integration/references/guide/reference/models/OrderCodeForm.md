# OrderCodeForm

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.payment.OrderCodeForm`

Order code form object.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `barcodeData` | `String` | OrderCodeForm | Not specified by the SDK; confirm the applicable contract | Barcode data. |
| `digitData` | `String` | OrderCodeForm | Not specified by the SDK; confirm the applicable contract | Digit data. |
| `qrData` | `String` | OrderCodeForm | Not specified by the SDK; confirm the applicable contract | QR code data. |
| `payCodeUrl` | `String` | OrderCodeForm | Not specified by the SDK; confirm the applicable contract | Pay code URL. |
| `expireTime` | `String` | OrderCodeForm | Not specified by the SDK; confirm the applicable contract | Expire time. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
