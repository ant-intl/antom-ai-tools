# SecurityKeyRequest

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.security.SecurityKeyRequest`

Latest-key lookup for custom adapter calculation, without plaintext, internal subject or tenant fields.
The platform adds the AIS_ALIPAY_ prefix to the business merchant identifier.

Implements: `java.io.Serializable`.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `merchantId` | `String` | SecurityKeyRequest | Not specified by the SDK; confirm the applicable contract | Business merchant identifier without the platform subject prefix. |
| `purpose` | `SecurityKeyPurpose` → [SecurityKeyPurpose](SecurityKeyPurpose.md) | SecurityKeyRequest | Not specified by the SDK; confirm the applicable contract | Computation purpose used by the platform to select the key scene, type and owner. |
| `keyAlgorithm` | `SecurityKeyAlgorithm` → [SecurityKeyAlgorithm](SecurityKeyAlgorithm.md) | SecurityKeyRequest | Not specified by the SDK; confirm the applicable contract | Key storage algorithm classification. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
