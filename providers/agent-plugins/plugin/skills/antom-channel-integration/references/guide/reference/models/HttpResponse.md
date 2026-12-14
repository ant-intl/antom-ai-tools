# HttpResponse

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.http.HttpResponse`

HTTP response.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `statusCode` | `int` | HttpResponse | Not specified by the SDK; confirm the applicable contract | Actual HTTP status. The current platform uses -1 for client-captured transport failure, not a real downstream status. |
| `headers` | `Map<String, String>` | HttpResponse | Not specified by the SDK; confirm the applicable contract | Response headers. |
| `body` | `String` | HttpResponse | Not specified by the SDK; confirm the applicable contract | Response body. |
| `success` | `boolean` | HttpResponse | Not specified by the SDK; confirm the applicable contract | Reserved builder field. Public isSuccess() uses statusCode; this field cannot override a non-2xx result. |
| `costMs` | `long` | HttpResponse | Not specified by the SDK; confirm the applicable contract | Duration in milliseconds returned by this HTTP execution. The platform outbound summary separately records total retry duration. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `boolean isSuccess()` — Check only whether statusCode is 2xx; neither the success field nor business result codes are read.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
