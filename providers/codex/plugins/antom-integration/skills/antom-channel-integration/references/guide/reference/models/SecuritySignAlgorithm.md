# SecuritySignAlgorithm

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.security.SecuritySignAlgorithm`

IBCM keyed-signature catalogue, not a guarantee that every protocol is enabled.
Reserved protocols fail explicitly until their platform material and protocol requirements are implemented.
Names preserve the IBCM registry spelling; unkeyed digests and encryption-only entries are excluded.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Enum values

| Name | Constructor arguments | Description |
| --- | --- | --- |
| `RSA1` |  | Legacy RSA/SHA-1, Base64 signature. |
| `RSA1_HEX` |  | IBCM protocol identifier; its signature output remains Base64. |
| `RSA2` |  | RSA/SHA-256, Base64 signature. |
| `RSA512` |  | RSA/SHA-512, Base64 signature. |
| `RSAMD5` |  | Legacy RSA/MD5, Base64 signature. |
| `HMAC_SHA256` |  | Legacy HMAC-SHA256 with IBCM's native lowercase hexadecimal signature. |
| `HMAC_SHA1_BASE64` |  | Legacy HMAC-SHA1, Base64 signature. |
| `HMAC_SHA224_BASE64` |  | HMAC-SHA224, Base64 signature. |
| `HMAC_SHA256_BASE64` |  | HMAC-SHA256, Base64 signature; used by DOKU. |
| `HMAC_SHA384_BASE64` |  | HMAC-SHA384, Base64 signature. |
| `HMAC_SHA512_BASE64` |  | HMAC-SHA512, Base64 signature. |
| `HMAC_MD5_BASE64` |  | Legacy HMAC-MD5, Base64 signature. |
| `ECC_P256v1` |  | ECDSA P-256 protocol provided by IBCM. |
| `RSA2Base64` |  | RSA/SHA-256 over decoded Base64 input, not over ordinary UTF-8 text. |
| `SHA256withRSA_PSS` |  | IBCM RSA-PSS/SHA256 protocol. |
| `SECP256K1` |  | ECDSA secp256k1 with SHA-256 and a Base64-encoded DER signature. |

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
