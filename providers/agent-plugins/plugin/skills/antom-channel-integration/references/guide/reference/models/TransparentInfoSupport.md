# TransparentInfoSupport

[Model index](README.md) · [SPI index](../spi/README.md)

`com.alipay.iacqintegrationhub.channel.sdk.spi.base.TransparentInfoSupport`

Same-call inheritance of request transparent information into a response. It does not persist cross-request state or restore historical order context for notifications.

## Fields (including inherited fields)

| Field | Java type / nested definition | Source | Requirements / format | Business meaning |
| --- | --- | --- | --- | --- |

Java declarations do not establish business requiredness or a default value. Validate the confirmed interface and institution contract.

## Declared methods

- `String capture(Object request)` — Validate and copy declared request transparent information before the institution call. Return an independent JSON-object snapshot, or null when the capability or content is absent.
- `void mergeInto(String requestSnapshot, Object response)` — Shallow-merge the request snapshot into a declared response field. Explicit response keys, including null, take precedence. Responses without the capability are unchanged; malformed response JSON falls back to the request snapshot without replacing the business result.

## Artifact reference

See the [bundled SDK 1.5.5 source and artifact baseline](../../12-evidence-and-maintenance.md).
