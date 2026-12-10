# ChannelNotificationReply

[Model index](README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.facade.response.ChannelNotificationReply`

Facade reply carrying the rendered acknowledgment and standard notification receipt.

Extends: `NotifyResponse` → [NotifyResponse](NotifyResponse.md).

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `result` | `Result` | BaseResponse | Institution contract | Unified result of the operation. |
| `responseText` | `String` | NotifyResponse | Institution contract | Response text. |
| `ack` | `NotificationAck` | ChannelNotificationReply | Institution contract | Channel HTTP acknowledgment. |

## Declared methods

- `NotificationAck getAck()` - Return the channel HTTP acknowledgment.

[Verified source revisions](../../12-evidence-and-maintenance.md)
