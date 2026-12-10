# ChannelLogger

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.log.ChannelLogger`

<p> Platform Logger - provided by the platform runtime. Channel developers call this API for structured logging with trace context.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `void info(String action, String message)` — Log an informational message; use digest for service summaries. action name (e.g. "PAY", "REFUND") log message
- `void warn(String action, String message)` — Log warn level message. action name log message
- `void error(String action, String message, Throwable e)` — Log error level message. action name log message exception
- `void digest(ServiceDigest digest)` — Record a service-call summary. All channel and iPay summaries use this entry point.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
