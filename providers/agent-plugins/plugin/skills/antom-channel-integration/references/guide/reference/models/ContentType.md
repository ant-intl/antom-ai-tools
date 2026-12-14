# ContentType

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.http.ContentType`

HTTP Content-Type enumeration.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `value` | `String` | ContentType | Not specified by the SDK; confirm the applicable contract | The MIME type value. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Enum values

| Name | Constructor arguments | Description |
| --- | --- | --- |
| `JSON` | "application/json" | JSON format. |
| `FORM_URLENCODED` | "application/x-www-form-urlencoded" | Form URL-encoded format. |
| `XML` | "application/xml" | XML format. |

## Declared methods

- `String getValue()` — Get the MIME type string. the MIME type

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
