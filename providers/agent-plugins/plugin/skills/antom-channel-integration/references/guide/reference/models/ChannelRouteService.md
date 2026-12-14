# ChannelRouteService

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.config.ChannelRouteService`

Host-owned route lookup by channelCode, operation and ChannelRouteKey. Route keys identify explicit protocol variants within one operation; they neither register a capability nor select an environment themselves.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `ChannelRoute resolve(String channelCode, String operation, ChannelRouteKey routeKey)`

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
