# ChannelRoute

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.config.ChannelRoute`

Outbound address view selected by the platform for the channel, business operation and current sandbox context.
Adapters may read it for URL-related signatures, but may not replace platform egress configuration with an arbitrary address.
This object contains only the selected address, not HTTP transport settings such as connection pools, timeouts or retries.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `domain` | `String` | ChannelRoute | Not specified by the SDK; confirm the applicable contract | Configured channel base address supplied by the platform; callers must not derive it from external headers. |
| `path` | `String` | ChannelRoute | Not specified by the SDK; confirm the applicable contract | Operation-specific path. Business placeholders may remain for replacement by the platform dynamic-URL invocation entry point. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
