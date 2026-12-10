# Transaction, Notification and Redirect Flows

This page explains where SPIs execute. See the [API index](reference/spi/README.md) for method and field definitions; diagram arrows do not define an alternative API.

## 1. iPay to institution for non-card order creation

```mermaid
sequenceDiagram
    participant I as iPay
    participant W as Platform entry and filters
    participant F as Channel module Facade
    participant A as Adapter SPI and template
    participant P as Platform services
    participant C as Institution
    I->>W: /{channelCode}/channel/pay
    W->>W: Read loadMode=2; establish request context and trace
    W->>W: Apply entry-policy iPay verification/decryption
    W->>F: Resolve SOFA reference by interface + uniqueId
    F->>F: Check PAY registration; construct standard request
    F->>F: Bind ChannelRequestContext: channel, merchant, environment
    F->>A: pay(PayRequest)
    A->>A: Select extension and validate
    A->>P: prepareRoute(request, pay, ChannelRouteKey)
    P-->>A: domain / path for operation, key and sandbox state
    A->>A: mapRequestBody → transport
    A->>P: Optional security computation: sign / encrypt
    A->>A: Insert institution signature/ciphertext
    A->>P: executeFixedUrl / executeDynamicUrl
    P->>P: Verify selected route and Host; construct final address
    P->>C: HTTP request
    C-->>A: Status, headers and body through platform HTTP
    A->>A: Verify/decrypt response → map fields and result codes
    A-->>F: Standard response
    F->>F: Clear ChannelRequestContext in finally
```

The platform entry point is `IpayController`. `PlatformSecurityFilter` handles platform-protocol security when enabled by configuration and `integrationmethod=byMiddleman`. Security processing before the SPI describes responsibility and the normal platform path; it does not imply that disabling security or omitting validation is safe.
`NonIpayRequestFilter` restricts non-iPay traffic at transaction entry points; a marker field alone is not authentication.

In the full protocol template, after route selection, the adapter runs
`validate → mapRequestBody → [mapUrlParameters] → transport.customize → protectRequestToChannel → HTTP → unprotectResponseFromChannel → mapResponse`.
Signing must use **the payload representation actually sent**. Check Form, Query and path parameters separately; see [HTTP](06-routing-and-http.md).

## 2. Institution to platform to iPay

```mermaid
sequenceDiagram
    participant C as Institution
    participant W as ChannelController / entry filters
    participant F as Channel NotifyFacade
    participant A as NotificationService
    participant P as Platform gateway service
    participant I as iPay
    C->>W: POST /{channelCode}/channel/notifyPayment/{merchantId}
    W->>W: Read URL isSandbox; establish context/trace and path merchant
    W->>F: body + headers; select channel NotifyFacade
    F->>F: Check PAYMENT_NOTIFY registration
    F->>F: Bind ChannelRequestContext using platform-resolved merchant header
    F->>A: notifyPayment(BaseChannelRequest)
    A->>A: Verify/decrypt rawBody → validate → map
    A-->>F: PaymentNotifyRequest, not an ACK
    F->>P: invokePaymentNotify(module iPay identity, standard request)
    P->>P: Set iPay domain and fixed path; apply platform security policy
    P->>I: Forward notification; sandbox uses loadmode=2 and markuid=0A
    I-->>P: Forwarding response
    P-->>F: NotifyResponse with string responseText
    F->>A: buildPaymentAck(original request, responseText)
    A-->>F: NotificationAck or null
    F-->>W: Custom acknowledgment or platform response
    F->>F: Clear ChannelRequestContext in finally
    W-->>C: Platform JSON or event-specific HTTP acknowledgment
```

The five trading notification methods forward card authorization, online-bank payment, capture, refund and cancellation results to iPay. A shared webhook verifies or decrypts once and identifies the event before dispatch. After iPay returns a string `responseText`, the selected SPI can construct the institution HTTP reply. The shared webhook and the dedicated dispute endpoint use the same dispute SPI and local receipt. Vaulting uses its dedicated entry and local receipt. See [shared webhooks and acknowledgment methods](07-notifications-and-callbacks.md).

Sandbox notification URLs carry `isSandbox=true`; missing/empty/false means normal traffic even if an inbound loadMode header says otherwise. Adapters preserve the complete configured URL during mapping and do not recognize sandbox themselves. See the [callback contract](07-notifications-and-callbacks.md#callback-sandbox-contract).

## 3. Browser ACS redirect

| Scenario | Adapter work | Platform work |
| --- | --- | --- |
| Card authorization starting in 2D | `authorize` returns the authorization result or the next authentication step on a 3DS upgrade | Orchestrate any next step |
| Staged 3DS | `initPayment` maps the challenge destination and parameters. After successful authentication, `authenticateAuthorize` handles the separate authorization request | Receive the browser return on `acsUrlCallback` and forward it to iPay |
| Non-card redirect payment | `pay` creates the institution order. Map an asynchronous result with `notifyOnlineBankPayment` when applicable | Receive the browser return on `urlCallback` and forward it to iPay |

For `InitPaymentResponse`, map `normalUrl`, `redirectMethod` (defaults to GET) and `redirectParams` (string map) from the challenge instructions. The return leg has its own [callback contract](07-notifications-and-callbacks.md#6-acs-browser-callback). A browser redirect alone gives no transaction result. Never call a second SPI from the first one to simulate platform orchestration.

## 4. Where context is consumed

| Context | Producer | Consumer | Integrator rules |
| --- | --- | --- | --- |
| channelCode | Entry path, module channel.code and uniqueId | Facade, routing, capability validation, result codes | Confirm and keep consistent with the platform; do not choose another channel from institution payloads |
| ChannelRequestContext | Facade: module channelCode, platform-resolved merchantaccount, runtime environment | Adapter security requests and protocol customization | Read with current(); do not bind it yourself or transfer it across threads |
| runtimeEnv | Platform environment utility; populated in BaseChannelRequest and invocation context | Custom logic that needs environment information | May be null; not shadow state and not a basis for selecting another egress domain |
| rawBody | Body string received by the platform/passed to the SPI | Notification verification and protocol mapping | Not raw transport bytes; do not reserialize before verification |
| Sandbox state | ShadowTagInboundFilter | DRM routing, Tracer marker for IBCM queries, logging | Do not infer it again, reset it or select another domain in the adapter |
| Selected address | DomainControlConfig / SelectedChannelRoute | Outbound HTTP validation | Pass the original request along the chain; do not overwrite domain/path |
| traceId/rpcId | SOFA Tracer; entry layer populates MDC | Platform logs | Not transaction primary keys; do not overwrite or fabricate them |

Read the merchant through `ChannelRequestContext.current().getMerchantId()`, not from business payloads. The Facade clears context on success and failure. Isolated tests that bypass the Facade must simulate this lifecycle. See [invocation context](reference/context.md) for methods, missing-value behavior and thread boundaries.

Evidence: IpayController, ChannelController, AbstractFacadeSupport, ChannelFacadeSupport, NotifyFacadeSupport and ChannelInvocationTemplate.
