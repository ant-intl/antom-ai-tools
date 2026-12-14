# PaymentCodeForm

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.action.PaymentCodeForm`

Payment code form for displaying a payment code for user scanning.

Extends: `ActionForm` → [ActionForm](ActionForm.md).

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `actionFormType` | `String` | ActionForm | Not specified by the SDK; confirm the applicable contract | Action form type: RedirectActionForm, ChallengeActionForm, PaymentCodeForm. |
| `codeDetail` | `CodeDetail` → [CodeDetail](CodeDetail.md) | PaymentCodeForm | Not specified by the SDK; confirm the applicable contract | Code detail for payment code display. |
| `expireTime` | `String` | PaymentCodeForm | Not specified by the SDK; confirm the applicable contract | Expiry time of the payment code. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
