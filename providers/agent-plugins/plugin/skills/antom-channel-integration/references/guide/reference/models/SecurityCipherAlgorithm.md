# SecurityCipherAlgorithm

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.security.SecurityCipherAlgorithm`

Algorithms registered by IBCM EncryptHelper. Names match the IBCM registry exactly.
Mode, padding and algorithm-specific options belong to SecurityCipherParameters.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Enum values

| Name | Constructor arguments | Description |
| --- | --- | --- |
| `AES` |  | AES; requires explicit block mode and padding parameters. |
| `DES` |  | DES; for institution protocol compatibility only, not recommended for new integrations. |
| `DESede` |  | Triple DES; for institution protocol compatibility only. |
| `RSA2` |  | RSA encryption with an IBCM RSA2 key registration; select padding explicitly. |
| `PGP` |  | OpenPGP; uses the IBCM byte-oriented encryptPlus/decryptPlus methods. |
| `CMS_DESded` |  | CMS envelope with Triple DES; encryption requires an institution X.509 certificate. |
| `CMS_BASE64_DESded` |  | CMS envelope; unlike CMS_DESded, encryption content must already be Base64 encoded. |
| `SM2` |  | IBCM SM2 format; decryption returns Base64-encoded plaintext. |
| `SM2_CBMC` |  | CBMC SM2/SM4 envelope; requires an institution certificate with SubjectKeyIdentifier and a KMI private key. |
| `SM2_CITICSH` |  | CITICSH SM2; Base64 input/output. Outbound C1C3C2 differs from inbound ASN.1/hex framing. |
| `SM4` |  | IBCM SM4 format; encryption takes Base64 content and uses IBCM's text-key interpretation. |
| `SM4_BOCSZ` |  | BOCSZ SM4 format; encryption takes text and uses decoded key bytes. |

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
