# ChallengeActionForm

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.action.ChallengeActionForm`

Challenge action form for 3DS verification or identity authentication.

Extends: `ActionForm` → [ActionForm](ActionForm.md).

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `actionFormType` | `String` | ActionForm | Not specified by the SDK; confirm the applicable contract | Action form type: RedirectActionForm, ChallengeActionForm, PaymentCodeForm. |
| `challengeRenderUrl` | `String` | ChallengeActionForm | Not specified by the SDK; confirm the applicable contract | Challenge URL for 3DS or identity verification. |
| `challengeRenderData` | `String` | ChallengeActionForm | Not specified by the SDK; confirm the applicable contract | Challenge render data (for SDK rendering). |
| `challengeType` | `String` | ChallengeActionForm | Not specified by the SDK; confirm the applicable contract | Challenge type. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
