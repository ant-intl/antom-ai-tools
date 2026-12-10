# ResultCodeApi

[Model index](README.md) · [Result-code mapping rules](../../../result-code-rules.md)

`com.alipay.iacqintegrationhub.channel.sdk.api.error.ResultCodeApi`

Platform API scope for institution result-code mapping in AisResultCodeConfig. Each SPI selects its constant explicitly. For example, `initPayment` passes `ResultCodeApi.INIT_PAYMENT` to the scaffold mapper or `ResultCodeApi.INIT_PAYMENT.getCode()` to `ResultCodeService.mapping`.

## Fields

| Field | Java type | Meaning |
| --- | --- | --- |
| `code` | `String` | Case-sensitive API identifier used by the parameter center. |

## Enum values

| Constant | Configuration key |
| --- | --- |
| `PAY` | "pay" |
| `INIT_PAYMENT` | "initPayment" |
| `AUTHORIZE` | "authorize" |
| `AUTHENTICATE_AUTHORIZE` | "authenticateAuthorize" |
| `CANCEL` | "cancel" |
| `CAPTURE` | "capture" |
| `INQUIRY_PAYMENT` | "inquiryPayment" |
| `REFUND` | "refund" |
| `INQUIRY_REFUND` | "inquiryRefund" |
| `VAULT_CONSULT` | "consult" |
| `VAULT_APPLY_TOKEN` | "applyToken" |
| `VAULT_REVOKE` | "revoke" |
| `PAYMENT_NOTIFY` | "paymentNotify" |
| `ONLINE_BANK_PAYMENT_NOTIFY` | "onlineBankPaymentNotify" |
| `RECEIVE_PAYMENT_NOTIFY` | "receivePaymentNotify" |
| `CAPTURE_NOTIFY` | "captureNotify" |
| `REFUND_NOTIFY` | "refundNotify" |
| `CANCEL_NOTIFY` | "cancelNotify" |
| `VAULTING_NOTIFY` | "notifyVaulting" |
| `DISPUTE_NOTIFY` | "notifyDispute" |
