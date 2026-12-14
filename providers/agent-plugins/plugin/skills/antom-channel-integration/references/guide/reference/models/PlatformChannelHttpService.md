# PlatformChannelHttpService

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.http.PlatformChannelHttpService`

Platform-controlled channel HTTP entry. prepareRoute binds the explicit operation and protocol key before outbound mapping/signing. Adapters supply method, headers, query, form and body; the platform owns the destination, normal/sandbox selection and transport policy. Use the original request on the original invocation thread; HTTP success is not business success.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `void prepareRoute(BaseChannelRequest context, String operation, ChannelRouteKey routeKey)` — Implementations must prepare the selected enum route before protocol mapping and signing.
- `HttpResponse executeFixedUrl(BaseChannelRequest context, HttpRequest request)` — Call the channel using the fixed domain/path injected by the platform.

@param context standard platform request and injected routing context
@param request channel HTTP request attributes without the final URL
@return transport result with status, headers and body; not necessarily 2xx
@throws IllegalArgumentException missing request, Host override or unresolved placeholders in a fixed path
@throws IllegalStateException missing platform route or channel/address/sandbox data inconsistent with the selected route
- `HttpResponse executeDynamicUrl(BaseChannelRequest context, Map<String, String> urlParameters, HttpRequest request)` — Call the channel after replacing matching placeholders in the platform path template.

@param context standard platform request and injected routing context
@param urlParameters raw business values for path placeholders; the platform encodes each as one path segment, so do not pre-encode them
@param request channel HTTP request attributes without the final URL
@return transport result with status, headers and body; not necessarily 2xx
@throws IllegalArgumentException missing request, Host override, unresolved placeholders, or null/dot-segment replacement values
@throws IllegalStateException missing platform route or channel/address/sandbox data inconsistent with the selected route

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
