# ResultStatusType

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.enums.ResultStatusType`

Result status type enumeration.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `code` | `String` | ResultStatusType | Not specified by the SDK; confirm the applicable contract | No description declared. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Enum values

| Name | Constructor arguments | Description |
| --- | --- | --- |
| `S` | "S" | Success |
| `F` | "F" | Failure |
| `U` | "U" | Unknown |

## Declared methods

- `ResultStatusType getByCode(String code)` — Get enum by code.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
