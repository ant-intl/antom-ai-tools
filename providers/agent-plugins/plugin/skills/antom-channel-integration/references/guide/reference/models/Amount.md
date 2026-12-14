# Amount

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.base.Amount`

Amount object representing a monetary value with currency.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `currency` | `String` | Amount | Not specified by the SDK; confirm the applicable contract | Three-letter ISO 4217 currency code, such as "USD", "EUR" or "CNY". |
| `value` | `String` | Amount | Not specified by the SDK; confirm the applicable contract | Amount in the smallest currency unit. For example, 100 cents represents USD 1.00, while 100 represents JPY 100. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
