# SecurityVerifyRequest

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.security.SecurityVerifyRequest`

Verification input; only the latest active key is considered.

Implements: `java.io.Serializable`.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `merchantId` | `String` | SecurityVerifyRequest | Not specified by the SDK; confirm the applicable contract | Business merchant identifier without the platform subject prefix. |
| `algorithm` | `SecuritySignAlgorithm` → [SecuritySignAlgorithm](SecuritySignAlgorithm.md) | SecurityVerifyRequest | Not specified by the SDK; confirm the applicable contract | Algorithm matching the institution signature protocol. |
| `content` | `String` | SecurityVerifyRequest | Not specified by the SDK; confirm the applicable contract | Exact original text covered by the signature. |
| `signature` | `String` | SecurityVerifyRequest | Not specified by the SDK; confirm the applicable contract | Signature value using the selected algorithm's fixed format. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
