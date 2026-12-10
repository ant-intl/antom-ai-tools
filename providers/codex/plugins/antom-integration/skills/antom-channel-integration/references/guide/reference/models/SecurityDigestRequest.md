# SecurityDigestRequest

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.security.SecurityDigestRequest`

Unkeyed digest input.

Implements: `java.io.Serializable`.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `algorithm` | `SecurityDigestAlgorithm` → [SecurityDigestAlgorithm](SecurityDigestAlgorithm.md) | SecurityDigestRequest | Not specified by the SDK; confirm the applicable contract | SHA digest algorithm. |
| `content` | `String` | SecurityDigestRequest | Not specified by the SDK; confirm the applicable contract | UTF-8 text whose digest is calculated. |
| `encoding` | `SecurityEncoding` → [SecurityEncoding](SecurityEncoding.md) | SecurityDigestRequest | Not specified by the SDK; confirm the applicable contract | Output encoding; defaults to Base64.<br>Explicit initializer: `SecurityEncoding.BASE64`. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
