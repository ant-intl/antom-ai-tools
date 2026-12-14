# ChannelFacade

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.facade.ChannelFacade`

Unified JVM service published by channel modules to the in-process gateway.

<p>This interface defines a module boundary without exposing concrete channel types.
Original payloads and headers are preserved for adapter signature verification, auditing and institution protocol conversion.</p>

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `PayResponse pay(String body, Map<String, String> headers)` — Create the institution order for a non-card payment and return the URL or other information the buyer needs to continue. Card-only adapters can omit pay and leave PAY unregistered.
- `AuthorizeResponse authorize(String body, Map<String, String> headers)` — Submit a card authorization starting in 2D. Return the authorization result for a direct approval or decline, or the next authentication action when the institution requires a 3DS step-up.
- `InitPaymentResponse initPayment(String body, Map<String, String> headers)` — Start cardholder authentication with the institution and return the ACS URL and interaction parameters.
- `AuthenticateAuthorizeResponse authenticateAuthorize(String body, Map<String, String> headers)` — Submit the financial authorization after successful authentication in a staged card 3DS flow.
- `RefundResponse refund(String body, Map<String, String> headers)` — Request a refund against the original card or non-card payment and identify this refund by its own refund request ID.
- `InquiryRefundResponse inquiryRefund(String body, Map<String, String> headers)` — Query the processing result of the refund identified by the refund references.
- `InquiryPaymentResponse inquiryPayment(String body, Map<String, String> headers)` — Use the transaction type and the original transaction identifiers to query a non-card redirect payment, card authorization, capture or cancellation. Use inquiryRefund to query a refund.
- `CancelResponse cancel(String body, Map<String, String> headers)` — Request cancellation of an eligible card or non-card payment within the institution’s cancellation window.
- `CaptureResponse capture(String body, Map<String, String> headers)` — Request capture of the specified amount against a card authorization.
- `ConsultResponse consult(String body, Map<String, String> headers)` — Obtain the next user action for authorization or binding of a payment asset.
- `ApplyTokenResponse applyToken(String body, Map<String, String> headers)` — Exchange an authorization code or refresh token for an access token.
- `RevokeResponse revoke(String body, Map<String, String> headers)` — Revoke the token associated with an existing consent or binding.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
