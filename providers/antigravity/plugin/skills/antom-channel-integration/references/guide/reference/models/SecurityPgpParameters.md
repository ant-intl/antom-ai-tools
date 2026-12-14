# SecurityPgpParameters

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.security.SecurityPgpParameters`

PGP envelope options. Public/private keys and the private-key password are queried by the platform.

Implements: `java.io.Serializable`.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `encryptAlgorithm` | `SecurityPgpCipherAlgorithm` → [SecurityPgpCipherAlgorithm](SecurityPgpCipherAlgorithm.md) | SecurityPgpParameters | Not specified by the SDK; confirm the applicable contract | Required for PGP encryption; leave absent for decryption, whose packet carries this value. |
| `signAndVerify` | `boolean` | SecurityPgpParameters | Not specified by the SDK; confirm the applicable contract | When true, encrypt also signs and decrypt also verifies. Does not select sign-only operations. |
| `signHashAlgorithm` | `SecurityPgpHashAlgorithm` → [SecurityPgpHashAlgorithm](SecurityPgpHashAlgorithm.md) | SecurityPgpParameters | Not specified by the SDK; confirm the applicable contract | Required only when encrypting with signAndVerify=true. |
| `armor` | `boolean` | SecurityPgpParameters | Not specified by the SDK; confirm the applicable contract | True: armored text output/input; false: Base64 of the binary PGP packet. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
