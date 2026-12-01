# SecuritySignRequest

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.security.SecuritySignRequest`

Signing input; the platform selects the latest merchant key.

Implements: `java.io.Serializable`.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `merchantId` | `String` | SecuritySignRequest | Not specified by the SDK; confirm the applicable contract | Business merchant identifier without the platform subject prefix. |
| `algorithm` | `SecuritySignAlgorithm` → [SecuritySignAlgorithm](SecuritySignAlgorithm.md) | SecuritySignRequest | Not specified by the SDK; confirm the applicable contract | Signature algorithm and its fixed output format. |
| `content` | `String` | SecuritySignRequest | Not specified by the SDK; confirm the applicable contract | Canonical text to sign. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
