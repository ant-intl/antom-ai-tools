# Acquirer settlement file format

The acquirer sends APO a daily, merchant-level settlement detail file for reconciliation. Open **Integration reference → Settlement file format** in the local ACI workbench, or read the [bundled field dictionary and examples](../../assets/workbench/billing-format.json). Both are available offline.

## File and delivery

| Item | Rule |
| --- | --- |
| Delivery | Upload one UTF-8 CSV per merchant per day to the SFTP directory designated by APO. The acquirer delivers the file. |
| Filename | `settlement_detail_{settlementCurrency}_{settlementBatchId}_{settlementDate}.csv`. Use the currency and batch ID from the detail file and the settlement date in `yyyyMMdd` format. |
| Records | Write the header, one CSV record per detail, then the `<END>` marker on the last line. The source examples put the marker in the first cell and leave the remaining cells empty. |
| Empty day | Send the header and the end marker with zero detail records. |
| Parsing | Match columns by exact header name. Column order can vary between SFTP and dashboard exports. |

## Reading a detail record

- **Identifiers.** For a payment, `transactionRequestId` carries the iPay `paymentRequestId`. For a refund, it carries the `refundRequestId`. Leave it empty for `DISPUTE`. Use `originalTransactionRequestId` for the original payment request on `REFUND`, `CANCEL` and `CAPTURE`. The acquirer's transaction identifier belongs in `acquirerReferenceNo`.
- **Timestamps.** Use ISO 8601 with seconds and a UTC offset. `paymentTime` is the optional time the transaction reached a final state. `settlementTime` is required in UTC+00:00.
- **Amounts and FX.** Use signed amounts in major currency units and three-letter ISO 4217 currency codes. `settlementAmountValue` is the net amount. For cross-currency settlement, use the FX partner's pair order and the matching quote. Leave both `quoteCurrencyPair` and `quotePrice` empty for a same-currency transaction.
- **Fees.** Put transaction-linked fees on the transaction row. A standalone acquirer settlement fee has its own `SETTLEMENT_FEE` row with `settlementAmountValue` and `settlementCurrency`. Its transaction amount and transaction currency may be empty.
- **Collateral and reserves.** The field table calls `collateralFeeAmountValue` a reserve fund and `reserveFeeAmountValue` a margin amount. The transaction type list uses `COLLATERAL_*` for collateral and `RESERVE_*` for reserves. Confirm the accounting correspondence with the settlement team before mapping these amounts to transaction types.

The field dictionary covers identifiers, amounts, fee fields, extension columns and the transaction type values. The two complete CSV examples use synthetic data and illustrate a payment and refund in one batch and a day with no transactions. For a question about a field, use its exact header and apply the conditions in its description, including when a required column has an empty value.

Source document reviewed on 2026-12-11. The bundled examples follow the field table's UTC requirement. [Acquier Settlement File Integration Guide](https://yuque.antfin.com/yrypua/eak25e/gnnix9s483dqg4rg)
