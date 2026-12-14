# Result

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.model.base.Result`

Unified result object for all API responses.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |
| `resultStatus` | `String` | Result | Not specified by the SDK; confirm the applicable contract | Result status. Valid values: S (Success), F (Failure), U (Unknown). |
| `resultCode` | `String` | Result | Not specified by the SDK; confirm the applicable contract | Result code indicating the specific outcome. |
| `resultMessage` | `String` | Result | Not specified by the SDK; confirm the applicable contract | Human-readable result message. |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `Result success()` — Create a successful result without a specific transaction status; this does not replace business result fields such as paymentResultInfo.
- `Result fail(String code, String message)` — Create a definitively failed result, retaining the standard code and message supplied by the caller.
- `Result unknown(String code, String message)` — Create a result with undetermined status, for example when a channel result code is unmapped; do not arbitrarily classify payment as successful or failed.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
