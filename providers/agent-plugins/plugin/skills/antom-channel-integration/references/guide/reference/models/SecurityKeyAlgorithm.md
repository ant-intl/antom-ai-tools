# SecurityKeyAlgorithm

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.security.SecurityKeyAlgorithm`

IBCM registration names for a single key lookup. A registration does not enable a signing or encryption operation. For AUTH credentials, query USER_NAME and PASSWORD separately using the registered algorithm.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Enum values

| Name | Constructor arguments | Description |
| --- | --- | --- |
| `RSA2` |  | Not specified. |
| `HMAC_SHA256` |  | Not specified. |
| `HMAC_SHA384` |  | Not specified. |
| `HMAC_SHA512` |  | Not specified. |
| `ECC_P256` |  | Compatibility alias for ECC_P256v1. |
| `ECC_P384` |  | Compatibility alias for IBCM ECC_P384v1. |
| `AES` |  | Not specified. |
| `MD5` |  | Not specified. |
| `MD2` |  | Not specified. |
| `SHA_1_DIGEST` |  | Not specified. |
| `SHA256` |  | Not specified. |
| `SHA224` |  | Not specified. |
| `SHA384` |  | Not specified. |
| `SHA512` |  | Not specified. |
| `HMAC_SHA1_BASE64` |  | Not specified. |
| `HMAC_SHA224_BASE64` |  | Not specified. |
| `HMAC_SHA256_BASE64` |  | Not specified. |
| `HMAC_SHA384_BASE64` |  | Not specified. |
| `HMAC_SHA512_BASE64` |  | Not specified. |
| `HMAC_MD5_BASE64` |  | Not specified. |
| `DESede` |  | Not specified. |
| `DES` |  | Not specified. |
| `HTTP_BASIC` |  | Not specified. |
| `COMMON` |  | Not specified. |
| `SM4_SHRCCN` |  | Not specified. |
| `SM3` |  | Not specified. |
| `SM4` |  | Not specified. |
| `SM4_BOCSZ` |  | Not specified. |
| `USER_AUTH` |  | Not specified. |
| `APP_AUTH` |  | Not specified. |
| `ONE_KEY_AUTH` |  | Not specified. |
| `SM2` |  | Not specified. |
| `SM2_CBMC` |  | Not specified. |
| `SM2_PABC` |  | Not specified. |
| `SM2_CBM` |  | Not specified. |
| `SM2_CITICSH` |  | Not specified. |
| `SM2_BOCSZ` |  | Not specified. |
| `SM2_BJCN` |  | Not specified. |
| `SM2_SPDBANK` |  | Not specified. |
| `SM2_SHRCCN` |  | Not specified. |
| `ECC_P256v1` |  | Not specified. |
| `RSAMD5` |  | Not specified. |
| `ECC_P512v1` |  | Not specified. |
| `SECP256K1` |  | Not specified. |
| `SECP256R1` |  | Not specified. |
| `RSA1` |  | Not specified. |
| `CMS_BASE64_DESded` |  | Not specified. |
| `ED25519` |  | Not specified. |
| `RSA2Base64` |  | Not specified. |
| `RSA512` |  | Not specified. |
| `PGPSHA256` |  | Not specified. |
| `ECC_P384v1` |  | Not specified. |
| `ECC_P192v1` |  | Not specified. |
| `PGP` |  | Not specified. |
| `CMS_DESded` |  | Not specified. |
| `CMS_RSA1` |  | Not specified. |
| `CMS_RSA2` |  | Not specified. |
| `CMS_RSA512` |  | Not specified. |
| `RSA1_HEX` |  | Not specified. |
| `SHA256withRSA_PSS` |  | Not specified. |

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
