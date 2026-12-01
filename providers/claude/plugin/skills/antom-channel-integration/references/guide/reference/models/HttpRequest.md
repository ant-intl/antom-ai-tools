# HttpRequest

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.http.HttpRequest`

Channel HTTP request content.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `method` | `String` | HttpRequest | Not specified by the SDK; confirm the applicable contract | HTTP method: GET, POST, PUT, DELETE, etc. |
| `headers` | `Map<String, String>` | HttpRequest | Not specified by the SDK; confirm the applicable contract | Request headers. |
| `body` | `String` | HttpRequest | Not specified by the SDK; confirm the applicable contract | Request body (for POST/PUT). |
| `contentType` | `ContentType` → [ContentType](ContentType.md) | HttpRequest | Not specified by the SDK; confirm the applicable contract | Content type (takes precedence over Content-Type in headers). |
| `queryParams` | `Map<String, String>` | HttpRequest | Not specified by the SDK; confirm the applicable contract | Query parameters (auto-appended to URL). |
| `formParams` | `Map<String, String>` | HttpRequest | Not specified by the SDK; confirm the applicable contract | When nonempty, the platform encodes these parameters as a form-urlencoded body, replacing body, and supplies the form content type if absent.<br>Callers must ensure an explicit contentType matches the form body; the platform does not ignore nonempty form parameters when the content type differs. |
| `attributes` | `Map<String, Object>` | HttpRequest | Not specified by the SDK; confirm the applicable contract | Reserved extension attributes for the internal platform HTTP request; arbitrary attributes are not necessarily consumed by interceptors.<br>Do not pass key material or override platform domain/sandbox identity here. New attributes require explicit platform consumption logic. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
