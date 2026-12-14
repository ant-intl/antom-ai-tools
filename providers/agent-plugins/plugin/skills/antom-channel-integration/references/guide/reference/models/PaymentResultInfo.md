# PaymentResultInfo

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.payment.PaymentResultInfo`

Payment result info object.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `avsResultRaw` | `String` | PaymentResultInfo | Not specified by the SDK; confirm the applicable contract | AVS result raw value. |
| `cvvResultRaw` | `String` | PaymentResultInfo | Not specified by the SDK; confirm the applicable contract | CVV result raw value. |
| `networkTransactionId` | `String` | PaymentResultInfo | Not specified by the SDK; confirm the applicable contract | Network transaction ID. |
| `threeDSResult` | `ThreeDSResult` → [ThreeDSResult](ThreeDSResult.md) | PaymentResultInfo | Not specified by the SDK; confirm the applicable contract | 3DS authentication result. |
| `authenticationFlow` | `String` | PaymentResultInfo | Not specified by the SDK; confirm the applicable contract | Authentication flow. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
