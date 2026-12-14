# SecurityEncryptRequest

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.security.SecurityEncryptRequest`

Encryption input; algorithm parameters and output formats follow IBCM EncryptHelper.

Implements: `java.io.Serializable`.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `merchantId` | `String` | SecurityEncryptRequest | Not specified by the SDK; confirm the applicable contract | Business merchant identifier without the platform subject prefix. |
| `cipherType` | `SecurityCipherType` → [SecurityCipherType](SecurityCipherType.md) | SecurityEncryptRequest | Not specified by the SDK; confirm the applicable contract | Encryption type: symmetric or asymmetric. |
| `algorithm` | `SecurityCipherAlgorithm` → [SecurityCipherAlgorithm](SecurityCipherAlgorithm.md) | SecurityEncryptRequest | Not specified by the SDK; confirm the applicable contract | IBCM encryption algorithm. |
| `content` | `String` | SecurityEncryptRequest | Not specified by the SDK; confirm the applicable contract | Text to encrypt; CMS_BASE64_DESded, SM4 and SM2_CITICSH require Base64 content. |
| `parameters` | `SecurityCipherParameters` → [SecurityCipherParameters](SecurityCipherParameters.md) | SecurityEncryptRequest | Not specified by the SDK; confirm the applicable contract | Algorithm-specific encryption parameters. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
