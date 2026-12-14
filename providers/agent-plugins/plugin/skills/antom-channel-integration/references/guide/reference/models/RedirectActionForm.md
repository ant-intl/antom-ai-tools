# RedirectActionForm

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.action.RedirectActionForm`

Redirect action form for navigating user to a specified page.

Extends: `ActionForm` → [ActionForm](ActionForm.md).

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `actionFormType` | `String` | ActionForm | Not specified by the SDK; confirm the applicable contract | Action form type: RedirectActionForm, ChallengeActionForm, PaymentCodeForm. |
| `redirectUrl` | `String` | RedirectActionForm | Not specified by the SDK; confirm the applicable contract | Redirect URL (normal browser URL). |
| `appLinkUrl` | `String` | RedirectActionForm | Not specified by the SDK; confirm the applicable contract | App link URL (for mobile app deep link). |
| `schemeUrl` | `String` | RedirectActionForm | Not specified by the SDK; confirm the applicable contract | Scheme URL。/ Scheme URL. |
| `method` | `String` | RedirectActionForm | Not specified by the SDK; confirm the applicable contract | HTTP method for redirect: GET or POST. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
