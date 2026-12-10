# SecurityCipherParameters

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.security.SecurityCipherParameters`

Named IBCM encryption options; unrelated options are rejected rather than silently ignored.

Implements: `java.io.Serializable`.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `mode` | `SecurityCipherMode` → [SecurityCipherMode](SecurityCipherMode.md) | SecurityCipherParameters | Not specified by the SDK; confirm the applicable contract | Required for AES, DES, DESede, RSA2, SM4 and SM4_BOCSZ; RSA2 requires ECB. |
| `padding` | `SecurityCipherPadding` → [SecurityCipherPadding](SecurityCipherPadding.md) | SecurityCipherParameters | Not specified by the SDK; confirm the applicable contract | Required for block ciphers and RSA2; GCM, CTR and CFB require NoPadding. |
| `ivBase64` | `String` | SecurityCipherParameters | Not specified by the SDK; confirm the applicable contract | Required for CBC, CFB, CTR and GCM. Base64 of the institution-protocol IV/nonce.<br>Generate a fresh IV for encryption; never reuse a GCM/CTR nonce with the same key.<br>IBCM does not prepend it to ciphertext; carry it in the institution-defined message field. |
| `tagBitLength` | `Integer` | SecurityCipherParameters | Not specified by the SDK; confirm the applicable contract | Required for GCM only: authentication tag size in bits (96, 104, 112, 120 or 128). |
| `aad` | `String` | SecurityCipherParameters | Not specified by the SDK; confirm the applicable contract | Optional GCM authenticated text. Must be identical when decrypting; not encrypted. |
| `convert2C1C3C2` | `Boolean` | SecurityCipherParameters | Not specified by the SDK; confirm the applicable contract | SM2_CITICSH decryption only. Null/true uses IBCM's ASN.1-to-C1C3C2 conversion;<br>false expects IBCM's hex representation instead. Not used when encrypting. |
| `pgp` | `SecurityPgpParameters` → [SecurityPgpParameters](SecurityPgpParameters.md) | SecurityCipherParameters | Not specified by the SDK; confirm the applicable contract | PGP only; required for PGP encryption/decryption, absent for all other algorithms. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
