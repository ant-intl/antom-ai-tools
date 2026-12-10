# SecurityKeyMaterial

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.security.SecurityKeyMaterial`

Actual key material for adapter-side in-process computation. Never write it to logs, business payloads or configuration files.
value retains its stored format without encoding conversion; the platform does not infer PEM/DER/Base64 format.
toString excludes material, but printing getValue() or JSON serialization still exposes it.

Implements: `java.io.Serializable`.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `value` | `String` | SecurityKeyMaterial | Not specified by the SDK; confirm the applicable contract | Actual material string in the managed store's format, for in-process computation only; never write it to logs or business payloads. |
| `codeType` | `String` | SecurityKeyMaterial | May be null | Encoding metadata returned by IBCM. The value retains its stored format. |
| `keyVersion` | `String` | SecurityKeyMaterial | Not specified by the SDK; confirm the applicable contract | Actual matched key version, retaining the provider's string representation; the SDK does not force integer conversion. |
| `keyType` | `SecurityKeyType` → [SecurityKeyType](SecurityKeyType.md) | SecurityKeyMaterial | Not specified by the SDK; confirm the applicable contract | Explicitly requested material type or the type inferred by the platform. |
| `keyAlgorithm` | `SecurityKeyAlgorithm` → [SecurityKeyAlgorithm](SecurityKeyAlgorithm.md) | SecurityKeyMaterial | Not specified by the SDK; confirm the applicable contract | Key category selected for this lookup, allowing adapters to verify the material type required by a custom algorithm. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
