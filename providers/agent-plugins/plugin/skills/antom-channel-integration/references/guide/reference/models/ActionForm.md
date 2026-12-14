# ActionForm

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.action.ActionForm`

Base action form for describing user interaction required in payment flow.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `actionFormType` | `String` | ActionForm | Not specified by the SDK; confirm the applicable contract | Action form type: RedirectActionForm, ChallengeActionForm, PaymentCodeForm. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
