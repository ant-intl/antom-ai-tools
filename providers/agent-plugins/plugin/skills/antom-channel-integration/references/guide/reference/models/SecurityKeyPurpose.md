# SecurityKeyPurpose

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.security.SecurityKeyPurpose`

IBCM lookup scene. VERIFY uses SIGN and DECRYPT uses ENCRYPT. All other purposes use the scene of the same name.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Enum values

| Name | Constructor arguments | Description |
| --- | --- | --- |
| `SIGN` |  | Signing material. |
| `VERIFY` |  | Verification material in the SIGN scene. |
| `ENCRYPT` |  | Encryption material. |
| `DECRYPT` |  | Decryption material in the ENCRYPT scene. |
| `AUTH` |  | One authentication credential per lookup. |
| `COMMON` |  | General-purpose material. |
| `PGP` |  | PGP material. |
| `SIGNANDENCRYPT` |  | Combined signing and encryption. |

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
