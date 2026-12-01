# NotifyRouteOperation

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.config.NotifyRouteOperation`

Standard notification and URL callback operation types used by the platform to select fixed iPay path templates.

<p>Covers NotificationService notification types and the platform-owned ACS browser-return type.
Each notification constant documents the mapping between route keys and SPI methods; ACS is not implemented by an adapter SPI. Types are not inferred from the message notifyType field.
iPay domains are platform-configured; path templates are maintained in platform code.
A declared type does not mean that its notification endpoint is exposed or its SPI is registered for a channel.</p>

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
