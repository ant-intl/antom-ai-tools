# ThreeDSResult

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.payment.ThreeDSResult`

3DS authentication result object.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `threeDSVersion` | `String` | ThreeDSResult | Not specified by the SDK; confirm the applicable contract | 3DS protocol version, such as "1.0.2", "2.1.0" or "2.2.0". |
| `eci` | `String` | ThreeDSResult | Not specified by the SDK; confirm the applicable contract | Electronic Commerce Indicator (ECI) returned by the card scheme. |
| `cavv` | `String` | ThreeDSResult | Not specified by the SDK; confirm the applicable contract | Cardholder Authentication Value. |
| `xid` | `String` | ThreeDSResult | Not specified by the SDK; confirm the applicable contract | Transaction ID assigned by the directory server (3DS 1.0). |
| `dsTransId` | `String` | ThreeDSResult | Not specified by the SDK; confirm the applicable contract | 3DS directory-server transaction identifier. |
| `paResStatus` | `String` | ThreeDSResult | Not specified by the SDK; confirm the applicable contract | 3DS authentication status code. |
| `cavvAlgorithm` | `String` | ThreeDSResult | Not specified by the SDK; confirm the applicable contract | CAVV algorithm identifier. |
| `cardBrand` | `String` | ThreeDSResult | Not specified by the SDK; confirm the applicable contract | Card brand code. |
| `enrolled` | `String` | ThreeDSResult | Not specified by the SDK; confirm the applicable contract | 3DS enrollment authentication result. |
| `preAuthenPaResStatus` | `String` | ThreeDSResult | Not specified by the SDK; confirm the applicable contract | 3DS pre-authentication stage status code. |
| `threedsSensible` | `String` | ThreeDSResult | Not specified by the SDK; confirm the applicable contract | 3DS context-selection identifier. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
