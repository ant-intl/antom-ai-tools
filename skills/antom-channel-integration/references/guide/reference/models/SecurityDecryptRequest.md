# SecurityDecryptRequest

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.security.SecurityDecryptRequest`

Decryption input; pass the same IV, AAD and block parameters used during encryption.

Implements: `java.io.Serializable`.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `merchantId` | `String` | SecurityDecryptRequest | Not specified by the SDK; confirm the applicable contract | Business merchant identifier without the platform subject prefix. |
| `cipherType` | `SecurityCipherType` → [SecurityCipherType](SecurityCipherType.md) | SecurityDecryptRequest | Not specified by the SDK; confirm the applicable contract | Decryption type: symmetric or asymmetric. |
| `algorithm` | `SecurityCipherAlgorithm` → [SecurityCipherAlgorithm](SecurityCipherAlgorithm.md) | SecurityDecryptRequest | Not specified by the SDK; confirm the applicable contract | Algorithm used to create the complete ciphertext. |
| `ciphertext` | `String` | SecurityDecryptRequest | Not specified by the SDK; confirm the applicable contract | Base64 ciphertext, or an ASCII-armored PGP message when pgp.armor is true. |
| `parameters` | `SecurityCipherParameters` → [SecurityCipherParameters](SecurityCipherParameters.md) | SecurityDecryptRequest | Not specified by the SDK; confirm the applicable contract | Algorithm-specific decryption parameters. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
