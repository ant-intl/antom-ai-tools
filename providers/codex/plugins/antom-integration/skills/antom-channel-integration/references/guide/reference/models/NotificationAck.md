# NotificationAck

[Model index](README.md)

`com.alipay.iacqintegrationhub.channel.sdk.spi.notify.response.NotificationAck`

Channel HTTP acknowledgment with status, media type, protocol headers and body.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `statusCode` | `int` | NotificationAck | Institution contract | HTTP status code. |
| `contentType` | `String` | NotificationAck | Institution contract | Response media type and optional character set. |
| `headers` | `Map<String, String>` | NotificationAck | Institution contract | Institution protocol response headers. |
| `body` | `String` | NotificationAck | Institution contract | Response body; null produces an empty entity. |

[Verified source revisions](../../12-evidence-and-maintenance.md)
