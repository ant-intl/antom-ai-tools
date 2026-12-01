# PaymentService

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.spi.payment.PaymentService`

Non-card order creation, card authentication and authorization, and subsequent payment operations. Override and register each supported method. Every method defaults to UnsupportedOperationException.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `PayResponse pay(PayRequest request)` — Create the institution order for a non-card payment and return the URL or other information the buyer needs to continue. Card-only adapters can omit pay and leave PAY unregistered.
- `InitPaymentResponse initPayment(InitPaymentRequest request)` — Start cardholder authentication with the institution and return the ACS URL and interaction parameters.
- `AuthorizeResponse authorize(AuthorizeRequest request)` — Submit a card authorization starting in 2D. Return the authorization result for a direct approval or decline, or the next authentication action when the institution requires a 3DS step-up.
- `AuthenticateAuthorizeResponse authenticateAuthorize(AuthenticateAuthorizeRequest request)` — Submit the financial authorization after successful authentication in a staged card 3DS flow.
- `CancelResponse cancel(CancelRequest request)` — Request cancellation of an eligible card or non-card payment within the institution’s cancellation window.
- `CaptureResponse capture(CaptureRequest request)` — Request capture of the specified amount against a card authorization.
- `InquiryPaymentResponse inquiryPayment(InquiryPaymentRequest request)` — Use the transaction type and the original transaction identifiers to query a non-card redirect payment, card authorization, capture or cancellation. Use inquiryRefund to query a refund.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
