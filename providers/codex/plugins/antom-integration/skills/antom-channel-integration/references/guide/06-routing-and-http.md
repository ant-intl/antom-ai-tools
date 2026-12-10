# Domains, Paths, Sandbox Traffic and Platform HTTP

## 1. Who selects the destination

The platform configures and selects the institution domain/path. Browser redirect URLs, webhook URLs and institution API routes are independent. Use `prepareRoute` only for calls to the institution API. Adapters map business fields and may read the selected address when needed for signing.
HttpRequest in `PlatformChannelHttpService` has no URL, timeout or connection-pool fields. Do not bypass the platform with HttpClient/OkHttp/URLConnection or replace Host through a header.

The default and configurable iPay domain use the same `DomainControlConfig.ipayDomain`. Notification paths combine platform code templates with channel-module identity. Adapters do not select iPay destinations.

## 2. Select an explicit protocol route before mapping

For example, configure `(channelCode, authorize, DEFAULT)` for a card 2D authorization and `(channelCode, authenticateAuthorize, DEFAULT)` for authorization after authentication. Each row has its own service URL and sandbox service URL. A V2 of either operation adds a row under that same operation.

SDK 1.5.5 separates the business operation from the protocol version. In the full protocol template, each selected SPI has a default `@Component` in `customize/api`. For a workbench SPI-only skeleton, the implementation agent adds the components required by the confirmed branches. Add another component implementing the same typed extension to support a named protocol. Return its `ChannelRouteKey` from `getRouteKey()` and recognize that protocol in `matches(request)`. The SPI constructor registers the typed list once. The template validates the selected request and calls `PlatformChannelHttpService.prepareRoute(request, operation, routeKey)` before mapping path parameters, payload or signing input.

```mermaid
sequenceDiagram
    participant I as iPay
    participant W as Confirmed platform entry
    participant A as Adapter template
    participant H as Platform HTTP
    participant C as Platform route service
    participant D as Institution
    I->>W: Business request
    W->>A: Original platform request and invocation context
    A->>A: Select extension and validate request
    A->>H: prepareRoute(request, operation, routeKey)
    H->>C: resolve(channelCode, operation, routeKey)
    C-->>H: Platform-selected normal or sandbox domain/path
    H-->>A: Prepared route on the original request
    A->>A: Map fields and calculate security values
    A->>H: executeFixedUrl / executeDynamicUrl
    H->>H: Validate destination and replace path parameters
    H->>D: Send to the selected destination
    D-->>H: Status, headers and body
    H-->>A: HttpResponse, including non-2xx
```

Use the same request and invocation thread for preparation and HTTP execution. Do not replace domain/path, construct another identity or bypass the platform with an independent client. In the ACI full template, read the selected key from `ChannelOutboundRequest.getRouteKey()` for outbound calls and `InboundChannelMessage.getRouteKey()` for notifications. Check the actual types when adapting a different scaffold.

`ChannelRoutes.register` rejects duplicate keys. At invocation, a unique named match takes precedence. If no named protocol matches, the template checks the DEFAULT implementation's own `matches(request)`. Multiple named matches or no eligible implementation stop the call before transport. DEFAULT accepts by default. Named implementations must supply their own match. Override the DEFAULT match when unknown versions must be rejected. A failure after selection stops the invocation.

For example, a second initialization protocol can inherit the default mapping and override only its differences:

```java
@Component
public class InitPaymentV2ApiCustomization extends InitPaymentApiCustomization {
    @Override
    public ChannelRouteKey getRouteKey() {
        return ChannelRouteKey.V2;
    }

    @Override
    public boolean matches(InitPaymentRequest request) {
        Map<String, String> headers = request.getRequestHeaders();
        return headers != null && "V2".equals(headers.get("X-Example-Protocol"));
    }
}
```

If V2 changes only its URL, inherit the default mappings, security and transport and configure its two full URLs under V2. If it also changes its response mapping or security component, override only those parts in the V2 implementation. Keep branch matching and protocol overrides in the source project even when both use the same institution interface. Use this example only with a confirmed request marker. Match methods read the request without modifying it. On dedicated notifications a match selects the security implementation. Shared notifications reuse verified plaintext from `UnifiedNotificationHandler`. Both paths authenticate before validation and mapping. Override `security(ChannelMessageSecurity defaults)` and, for outbound calls, `transport(ChannelTransport defaults)` to customize the protocol. Inject the chosen components into the protocol implementation and return them from the overrides. The same security component handles request protection and response verification for a transaction.

## 3. Platform-owned destination configuration

The platform maintains complete institution URLs in the parameter center, uniquely scoped by `channelCode / operation / routeCode`. Every selected protocol key requires its own configured record. This synthetic example is a configuration shape, not a usable endpoint:

| channelCode | operation | routeCode | serviceUrl | sandboxServiceUrl |
| --- | --- | --- | --- | --- |
| examplechannel | initPayment | DEFAULT | https://api.example.invalid/payments/initialize | https://sandbox.example.invalid/payments/initialize |
| examplechannel | initPayment | V2 | https://api.example.invalid/v2/payments/initialize | https://sandbox.example.invalid/v2/payments/initialize |

The platform chooses the normal or sandbox URL. Do not substitute V1 for DEFAULT or use another operation's record when the requested record is missing. Operation names include distinct `initPayment`, `authorize` and `authenticateAuthorize`; the historical authenticateAuthorize-to-authorize alias must not be reused for this SDK.

Notification protocol versions select local mapping/security behavior; they do not choose an institution egress URL. The platform retains DRM configuration for the iPay base domain. Configure `ipayDomain` as a complete base address, for example `https://open-sea.alipay.com`, rather than a bare hostname. The current platform Controllers establish the entry paths in the SPI reference. Confirm the actual channel routing records before UAT; source review does not verify live configuration.

## 4. Where sandbox identity is recognized and consumed

The following behavior is defined by the current platform source described in [baseline evidence](12-evidence-and-maintenance.md). It does not establish successful live sandbox integration.

| Stage | Behavior |
| --- | --- |
| ShadowTagInboundFilter: transactions | Inbound loadMode=2 marks the request as shadow; other values mean normal traffic. It does not infer shadow state from an existing Tracer |
| ShadowTagInboundFilter on callbacks | Dedicated and shared notifications, `acsUrlCallback` and `urlCallback` use only the first `isSandbox` in the URL query. Form fields, JSON and headers cannot override it. Missing, empty or false means normal traffic. An invalid Boolean yields HTTP 400 |
| Platform request context | Retains shadow state and trusted routing channel identity; logging context distinguishes traffic |
| ChannelRouteService.resolve | Looks up the explicit channel/operation/route key and selects the normal or sandbox address from platform context |
| Platform HTTP | Checks destination consistency with the selected route and sandbox identity |
| Platform key integration | Passes shadow-related markers downstream from request context |
| Tracer synchronization | Creates a fallback span if context is absent; attempts loadMode=2, instMock=O and mark=T for shadow requests |
| iPay forwarding | Rebuilds loadmode=2 and markuid=0A from platform shadow context for sandbox requests; removes conflicting sandbox headers for normal requests. Both use the configured ipayDomain, not separate sandbox domains |
| Request completion | Clears the platform routing context, pops/finishes spans created by this filter, and restores prior MDC shadow; does not promise to restore all propagation properties on an existing span |

**Sandbox handling is not limited to prod.** Do not create a separate dev/prod switch in the adapter.
If fallback Tracer creation or marker updates fail, the filter logs a warning and continues; request-context shadow and logging markers are set independently. Channel egress can still select a sandbox route, but downstream services such as key lookup that depend on Tracer propagation must be verified in integration tests. Do not promise that all downstream systems retain sandbox identity after such failures.
Selecting a channel sandbox endpoint does not guarantee institution data isolation, generated test data, accounting isolation or network allowlists. End-to-end behavior requires platform/institution verification.
Manually created threads and asynchronous tasks lose ThreadLocal context. Automatic cross-thread propagation is not promised; confirm a mechanism with the platform before introducing asynchronous calls.

The SDK [ChannelRequestContext](reference/context.md) separately exposes channel, merchant and `runtimeEnv`; it does not carry selected routes or shadow state. The platform populates both `BaseChannelRequest.runtimeEnv` and the invocation context. A missing environment is not implicitly a test environment, and dev/prod checks must not replace the platform shadow marker.
Call platform HTTP with the original request on the original thread. Do not construct destinations from environment fields.

For an adapter, the callback URL is just a mapping value. Preserve its full query string; do not parse `isSandbox` to choose a destination, key or computation mode. The platform currently does not append this parameter automatically. See the [callback contract](07-notifications-and-callbacks.md#callback-sandbox-contract) for registration and host-test responsibilities.

## 5. Fixed and dynamic paths

The template inspects the path populated by `prepareRoute`. Paths without placeholders use fixed HTTP and skip `mapUrlParameters`. Paths with placeholders use dynamic HTTP, with raw values from the selected implementation.

| Mode | Call | Adapter supplies |
| --- | --- | --- |
| Fixed | executeFixedUrl(context, request) | Original platform request plus method/headers/body |
| Dynamic | executeDynamicUrl(context, urlParameters, request) | Additionally, raw business values for template placeholders |

For a platform path `/v1/payments/{paymentId}`, the adapter returns `{"paymentId":"A/B"}`; the platform encodes it as one path segment, `A%2FB`. Do not pre-encode it as `A%2FB`, which may encode the percent sign again, or supply a complete URL.
Fixed paths must not retain placeholders. Dynamic paths require all replacement values; null and dot path segments are not substitutes.

When signatures include Request-Target, use the final path and required Query per institution protocol. Do not sign a placeholder-containing template or URL-encode twice. The platform does not generically construct institution-specific signing input for adapters.

## 6. HttpRequest usage rules

- method: use the institution-defined method; GET/HEAD currently send no body.
- headers: include only institution-required entries; Host is prohibited. Do not copy all inbound headers.
- body: institution payload text; JSON, Form, XML and other representations must match actual encoding.
- queryParams/formParams: provide raw values to avoid double encoding; nonempty Form currently takes precedence over Body.
- contentType: match the actual body; changing Content-Type alone must not leave signing input encoded differently.
- attributes: transport extensions, not a bypass for domains or connection settings.

The platform controls connections, timeouts and retries. Adapters must not blindly retry non-idempotent transactions; review institution idempotency keys together with platform policy.
There is no general guarantee that all redirects are disabled. Initial destination validation does not equal network-level protection against every redirect or arbitrary outbound connection.

## 7. Template differences and special protocols

The CLI template centers on JSONObject. Unsupported payload formats must not be handled by constructing a URL and creating another client.
Use `ChannelOutboundRequest.setRawBody` for exact text or explicit bodyless requests, `getSerializedBody` for final signing text, and the selected `ChannelApiExtension`’s `acceptResponseStatus` for confirmed non-2xx business bodies. More complex multi-stage protocols may need targeted workflow changes and ordinary JUnit tests. Every actual request still uses platform HTTP and a platform-supplied route.
If multiple institution API calls require routes beyond the operation model, confirm the model with the platform; do not borrow another business operation's destination.

See the [HTTP reference](reference/http.md) for complete fields.

Current route-contract evidence: SDK 1.5.5 PlatformChannelHttpService, ChannelRouteService and ChannelRouteKey, platform parameter-center routing, DomainControlConfig, ShadowTagInboundFilter, platform routing context, DefaultPlatformChannelHttpService and DefaultHttpService; see [baseline evidence](12-evidence-and-maintenance.md).
