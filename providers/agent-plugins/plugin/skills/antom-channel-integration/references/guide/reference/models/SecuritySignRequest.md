# SecuritySignRequest

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.security.SecuritySignRequest`

Signing input. Omit keyBase64 to use the latest managed signing key. A supplied key applies only to this signing call.

Implements: `java.io.Serializable`.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `merchantId` | `String` | SecuritySignRequest | Required by the platform | Business merchant identifier without the platform subject prefix. |
| `algorithm` | `SecuritySignAlgorithm` → [SecuritySignAlgorithm](SecuritySignAlgorithm.md) | SecuritySignRequest | Required by the platform | Signature algorithm and its fixed output format. |
| `content` | `String` | SecuritySignRequest | Required by the platform | Canonical text to sign. |
| `keyBase64` | `String` | SecuritySignRequest | Optional. Blank or malformed Base64 is rejected. | Standard Base64 of the raw signing key bytes. A null value selects the managed key. Never log or persist this field. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
