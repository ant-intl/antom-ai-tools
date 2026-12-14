# MessageService

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.mq.MessageService`

<p> Reserved messaging contract; an explicit runtime implementation is required before use.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `boolean sendMessage(String topic, String msgKey, String content)` — Send a message to the specified topic. message topic message key (for dedup/tracing) message body content true if sent successfully
- `boolean sendDelayMessage(String topic, String msgKey, String content, int delaySeconds)` — Send a delayed message. message topic message key message body content delay time in seconds true if sent successfully

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
