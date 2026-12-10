# NotifyFacade

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.facade.NotifyFacade`

Channel notification entry points, shared webhook, ACS and online-bank browser returns.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `NotifyResponse notify(String body, Map<String, String> headers)` - Verify a shared webhook, identify its event type and dispatch to the corresponding channel notification SPI.
- `NotifyResponse notifyPayment(String body, Map<String, String> headers)` - Map the final card authorization result to the standard payment notification. The institution sends capture results to notifyCapture.
- `NotifyResponse notifyOnlineBankPayment(String body, Map<String, String> headers)` - Handle the non-card payment notification through the channel adapter and its iPay gateway route.
- `NotifyResponse notifyCapture(String body, Map<String, String> headers)` - Map the institution’s capture result and capture identifiers to the standard capture notification.
- `NotifyResponse notifyRefund(String body, Map<String, String> headers)` - Map the institution’s refund result and original refund references to the standard refund notification.
- `NotifyResponse notifyCancel(String body, Map<String, String> headers)` - Map the institution’s cancellation result and original transaction references to the standard cancellation notification.
- `NotifyResponse notifyVaulting(String body, Map<String, String> headers)` - Process the authorization or binding outcome and the token information supplied by the institution. The channel handles the business result directly.
- `NotifyResponse notifyDispute(String body, Map<String, String> headers)` - Process a dispute on the original payment using the dispute identifier and status. The dedicated webhook and authenticated shared webhook dispatch to this same SPI. The channel handles the business result directly.
- `AcsUrlCallbackResponse acsUrlCallback(Map<String, String[]> parameters, Map<String, String> headers)` - Accept browser query parameters for the platform-owned ACS callback. The Facade extracts agreed parameters for iPay; the Controller decides the redirect. No adapter callback SPI is invoked.
- `AcsUrlCallbackResponse acsUrlCallback(Map<String, String[]> parameters, Map<String, String> headers, String transparentInfo)` - Forward the ACS query parameters and JSON body to iPay. For a form submission, the platform serializes the form fields as JSON.
- `AcsUrlCallbackResponse urlCallback(Map<String, String[]> parameters, Map<String, String> headers)` - Forward online-bank browser query parameters and return the iPay redirect information.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
