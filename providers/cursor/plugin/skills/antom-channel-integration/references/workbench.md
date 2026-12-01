# Browser Workbench

## Start locally

Download the repository ZIP from GitHub using **Code → Download ZIP**, then extract it. The launcher, CLI and AIS SDK are in `skills/antom-channel-integration/`. You can also use that directory in an existing clone. [Antom AI Tools on GitHub](https://github.com/ant-intl/antom-ai-tools)

From your adapter workspace, run the launcher using the path to the extracted repository or clone.

```sh
node /absolute/path/to/antom-ai-tools/skills/antom-channel-integration/scripts/aci-workbench.mjs \
  --workspace ./.aci-workbench
```

The launcher opens Google Chrome and serves only on `127.0.0.1:4178`. Use `--port 0` to allocate an available local port, or `--no-open` for automated checks. It prints the actual URL. Do not use another browser when Chrome cannot be opened. Stop the process with Ctrl+C after the workbench is no longer needed.

Node.js 20+ opens the PC workbench. Source generation uses Java, the bundled CLI and the AIS SDK. Download the source without installing Maven. After implementing the institution protocol, use Maven to build and test the adapter locally.

Use the **Chinese / English** switch in the header to change the interface language. The workbench remembers the choice in this browser. Switching languages leaves project data, request and response payloads, and exported files unchanged.

The local workbench uses Node built-ins. It requires no npm installation, web service, CDN, hosting account or Antom MCP connection. It reports missing build prerequisites in the browser.

## Workflow and stored materials

Select both payment families for one adapter that handles card and non-card transactions. Select a shared SPI only once; implement any protocol differences in the adapter.

The left navigation lists independent channel flows and the field-contract reference. Each flow keeps its own scope, generated sources, delivery materials, UAT history and Antom review records.

1. **Integration scope.** Choose the institution code, one or both payment families, capabilities, 3DS and security. For cards, select 2D authorization (`authorize`), 3DS challenge initiation (`initPayment`) and post-authentication authorization (`authenticateAuthorize`) according to the institution flow. Card binding selects `authorize`. For APM, `pay` creates the non-card order. Select `notifyOnlineBankPayment` to receive the redirect payment result. In the shared webhook, assign it `ONLINE_BANK_PAYMENT_RESULT`; the dedicated endpoint and shared webhook use the same mapping and `buildOnlineBankPaymentAck`. For institution-side asset binding, select the required operations and binding result notification. Checkout coverage can be completed later through **Edit range** in UAT.
   For a shared webhook, select the notifications delivered to the common URL. Optional event identification notes are saved in `integration-scope.json`; verify them against the institution protocol during development. Asset binding notifications use their dedicated webhook.

2. **Source project.** Generate the skeleton for the selected SPI methods and shared events. Download or open the project to implement the institution protocol.
3. **Artifact delivery.** Scan the completed JAR, review institution API details, result codes and security requirements, and export the JAR, unified `delivery.csv` and checksum manifest in one ZIP. Use the optional delivery prompt to prepare supplemental protocol details. See the [delivery package checklist](delivery.md#delivery-package).
4. **UAT verification.** Record checkout exchanges or institution notification evidence for the current delivery. The formal package uses current-scope evidence; earlier scenario runs can be exported separately.
5. **Antom review.** After exporting the formal evidence package, record the actual reviewer's decision and offline reference.

Changing only the display name preserves prior approvals and evidence. Changes to generated SPI, payment family, 3DS protocol or security require a new build and delivery. Changes confined to UAT keep the existing JAR and delivery. Extending the currency list keeps the original sandbox configuration and baseline exchanges; complete the additional currency tasks using real responses before exporting a fresh formal package. For other verification scope changes, check whether Antom needs to reconfirm the environment.

Keep private and symmetric keys, credentials and complete card data out of the workspace and exports. Record key identifiers, purpose, environment, format, handoff status and a designated secure-channel reference. The JAR reference and SHA-256 identify the artifact used for UAT readiness. Scanned interfaces and dependencies are maintained from the artifact. Missing Maven metadata may leave dependency versions unresolved; the workbench reports the available declarations. Selecting a different JAR refreshes artifact metadata and returns delivery to draft. Selecting the same unchanged JAR preserves the submitted handoff. The archive is inspected for metadata without executing its code. Existing attachments remain readable and their metadata appears in the delivery CSV.

The existing `<workspace>/project.json` remains the default flow, preserving its attachments and generated projects. New flows are stored in `<workspace>/projects/<id>/`, each with its own `project.json`, attachments and generated files. Reloading or restarting with the same workspace restores all flows and their scenario run histories. Internal file paths stay in the local workspace.

## Implement the channel protocol

Generate the source project from the selected capabilities. Download the source ZIP or open the generated directory in a supported desktop coding app. The project contains the selected SPI entry points, `integration-scope.json` and `IMPLEMENTATION.md`. Use the field-contract reference to look up the AIS types, then implement and test the institution's request, response and notification rules in Java. The Skill can assist from an institution specification or redacted messages; no mapping file is required.

The delivery page scans the completed adapter JAR for implemented interfaces and dependencies. It displays the target AIS SDK and the version declared in the JAR. Rebuild against the target SDK if the versions disagree.

## Local UAT workflow

Send the delivery ZIP to your Antom contact through the agreed offline channel. After you submit the delivery in the workbench, checkout flows can send signed requests to the fixed online sandbox and export recorded scenario runs while the environment is being prepared. Share those runs with Antom as needed.

If the environment stays pending, give your Antom contact the delivery manifest so they can confirm readiness for that JAR and scope. Once the workbench shows that the environment is ready, run the required checkout cases for that environment and record any in-scope notifications. To export the formal UAT ZIP, complete the verification scope, obtain an HTTP response for each required checkout case and currency, and supply evidence for every selected notification. Exporting this ZIP unlocks the review record.

### Verify a notification-only channel

A notification-only flow lists institution-triggered events in UAT. Dispute occurrence and decision use separate evidence entries when both are selected. During delivery, record the notification interface, the documented ACK or lack of business result codes where applicable, and merchant identity only when the protocol uses it.

The delivery manifest identifies the notification events Antom will verify. Once the workbench shows that the environment is ready, record the redacted callback, actual ACK and trace ID for each event. You can also use the reference from Antom's offline verification receipt for that event. Save only evidence of an actual event. The workbench binds it to the submitted JAR, scope and confirmed environment. A new environment requires fresh evidence. Export the formal UAT ZIP after all applicable entries are recorded and register the review outcome after Antom replies. The ZIP contains `uat/notification-evidence.json` and a coverage entry referencing each recorded item.

### Record the offline Antom review

After sending the formal UAT ZIP, open **Antom review** and copy the receipt template. The JSON identifies this flow, its delivered JAR and the exact ZIP by SHA-256. Antom supplies `status` (`approved` or `changes_requested`), `reviewer`, `record`, and optional `notes`. A `changes_requested` receipt can list in-scope methods in `affectedSpi`. Import the returned JSON, check the prefilled conclusion and save. Use the affected SPI list to locate the implementation in the source project. Manual registration is also available. The import compares package identifiers locally; receipt authenticity comes from the agreed offline handoff.

### Run a single case

1. **Select an interface.** The catalog shows one entry per selected interface. The controls below the JSON editor adjust supported scenarios without adding entries to the catalog.
2. **Prepare the request.** Enter the sandbox Client-Id, select the scenario, and edit the JSON. Use **Format** to reindent it. Syntax diagnostics show the line and column. Request-Time displays Beijing time to the second and updates until you copy the signing content. Enable **Auto-replace request ID** to generate a new ID for the current operation when copying. Copying fixes the request and timestamp for signing and sending. Paste the signature, then use **Send** below the body. Copy and sign again after changing the request. Card values, tokens and signatures are used for the current request and masked in evidence. [Antom signing guide](https://docs.antom.com/ac/ams/digital_signature)
3. **Review the execution.** The record shows the URL, request headers and body, HTTP status, response headers and body, and detected Trace ID. Antom determines the verification outcome during review.
4. **Download the results ZIP.** `uat/cases.json` contains the latest dispatched execution per interface across single cases and scenario runs. It includes the request, response or transport error, with credentials and temporary test values masked. `uat/coverage.json` records execution coverage. When all formal evidence requirements above are met, the same action produces the formal verification package.

Adding a currency retains the delivered adapter and the existing sandbox exchanges. For payment, capture and refund, `uat/currency-coverage.json` contains the latest complete HTTP exchange for each required currency, including the request and response headers and bodies, HTTP status and trace. Repeating a currency replaces only its own exchange. If an older workspace contains only an execution ID and its exchange cannot be recovered, rerun that currency before exporting the formal ZIP.

### Checkout request examples

The bundled card payment example uses `CARD`, `paymentMethodMetaData` and `paymentFactor.isAuthorization`. All non-card payments use APM. The institution's `paymentMethodType` identifies the wallet or other specific payment method in the request. The PIX example uses BRL and includes CPF and payer email.

The online sandbox uses `https://open-sea-global.alipay.com` and the paths below. [Antom API environments](https://docs.antom.com/ac/ams/api)

| Interface | Sandbox path | Request fields used by the workflow |
| --- | --- | --- |
| Card payment | `/ams/sandbox/api/v1/payments/pay` | `paymentRequestId`, `order`, `paymentAmount`, `paymentMethod`, `merchantRegion`, `settlementStrategy`, `paymentFactor` |
| Non-card payment (APM, including wallets) | `/ams/sandbox/api/v1/payments/pay` | `paymentRequestId`, `order`, `paymentAmount`, `paymentMethod`, `settlementStrategy` |
| Payment inquiry | `/ams/sandbox/api/v1/payments/inquiryPayment` | `paymentRequestId` |
| Capture | `/ams/sandbox/api/v1/payments/capture` | `paymentId`, `captureRequestId`, `captureAmount` |
| Refund | `/ams/sandbox/api/v1/payments/refund` | `paymentId`, `refundRequestId`, `referenceRefundId`, `refundAmount` |
| Cancellation | `/ams/sandbox/api/v1/payments/cancel` | `paymentRequestId` |
| Refund inquiry | `/ams/sandbox/api/v1/payments/inquiryRefund` | `refundRequestId` |

Choose the card acquiring region to set `merchantRegion` and the currencies of `paymentAmount` and `order.orderAmount`. Singapore uses SGD, Brazil BRL, Europe EUR, Korea KRW and Hong Kong HKD. Brazil also uses `cpf` and `payerEmail`. Korea uses `businessNo` and `cardPasswordDigest` in place of `cvv`. Supply these test values before copying the signing content. For other case currencies, the initial sample keeps the case currency and uses Singapore as the sample region. Set the actual region in the request JSON according to the UAT contract.

The card authentication control sets `paymentMethod.paymentMethodMetaData.is3DSAuthentication` to `false` for 2D or `true` for 3DS. Card payment examples default to automatic capture by omitting `paymentFactor.captureMode`. Choosing manual capture sets it to `MANUAL`. The installment control sets `creditPayPlan.installmentNum`. [Antom card payment API](https://docs.antom.com/ac/cashierpay/cardinfocallmerchant) [Antom capture modes](https://docs.antom.com/ac/cashierpay/capture)

Regular card payment uses card details. Token payment uses `paymentMethod.paymentMethodId`. Merchant-stored card payment sets `paymentMethod.paymentMethodMetaData.isCardOnFile` to `true` and uses card details. The storage control sets `paymentMethod.paymentMethodMetaData.tokenize` for the request. [Antom card-on-file guide](https://docs.antom.com/ac/pm/cof)

### Chain related cases

1. **Choose a scenario and start a new run.** Presets use compatible checkout cases from the saved scope. The workbench replaces built-in sample request IDs with run-specific IDs. Use a fresh ID when supplying your own. A capture scenario starts with manual authorization and references the payment ID for capture. Complete any required checkout authentication before continuing. [Antom capture API](https://docs.antom.com/ac/ams/capture)
2. **Send each step.** Once the preceding step receives an HTTP response and the required fields are available, send the next request. The preview can reference the payment acceptance ID from the response and the payment request ID from the sent request. Refund inquiry can also use the refund acceptance and request IDs. Supply any unresolved fields or adjust resolved values before sending. Start a new run to repeat a recorded step.
3. **Review a run in the history.** Choose the scenario and run to see its requests, responses and field references. Runs retain separate records when the same case is used in another scenario or the scenario is run again. You can resume an incomplete run under the same scope, delivery and environment. Earlier runs become read-only when those change. The workbench imports scenario steps still present in older workspace data as read-only runs.
4. **Download the selected run ZIP.** After the first dispatch is recorded, export that run for offline handoff. The ZIP contains the latest execution per interface within that run, including request and response headers and bodies, trace, preceding execution IDs, field sources, manual overrides and associated evidence. It also records the run's scope and environment.

Scope, delivery and environment changes affect the current execution coverage. Changing delivery materials returns delivery to draft. Saved request edits carry through delivery submission and readiness changes. Saving an edited single-case request preserves the previous execution for export until a newer one is available. Updating a case or its evidence invalidates the formal verification export and review.

## Field contracts

Open **Field contracts** and select an SPI to switch between its request fields, response fields and error codes. Expand object and array fields in place, or open a type to read its model or enum definition. Search by method, field name, full path (such as `order.goods[].goodsName`) or error code. Select a result to open the matching field or code in context.

The reference uses the bundled AIS SDK 1.5.5 contract snapshot and its field notes. The target project's actual SDK takes precedence when versions differ. Required, conditional and undeclared constraints follow the source definition.

Each method also lists its API-scoped business result codes and platform framework codes from the bundled [business catalog](result-code-catalog.md) and [mapping rules](result-code-rules.md). The card stages show their own catalog groups: AUTHORIZE for `authorize`, INITPAYMENT for `initPayment`, and AUTHENTICATEAUTHORIZE for `authenticateAuthorize`. Non-card order creation through `pay` requires its own confirmed codes. Capture and cancellation inquiry groups are conditional references, requiring confirmation of the supported transaction type and entry. Methods not covered by the business catalog show that confirmation is pending, alongside the documented framework results. Search also accepts result codes.

SDK 1.5.5 exposes separate initialization and authorization choices; checkout UAT still presents a single payment entry. SDK migrations compare artifact checksums as well as version numbers. Previous materials and execution evidence remain historical records; a different artifact, including another 1.5.5 build, requires a fresh scaffold and delivery confirmation. Old generation records do not satisfy the current generation gate.

## Integration boundaries

The workbench runs on the developer's machine and stores records under the local workspace. The local process sends each explicitly started request to the fixed Antom online sandbox. It applies a timeout, caps the displayed and saved response, masks recognized sensitive values and does not follow redirects. Antom confirms the handed-over records through its normal review process.

Browser requests go to the workbench's localhost API for form data, CSV exports, historical attachments and UAT ZIP downloads. The developer handles every transfer to Antom offline.

## Interface style

Follow the [Antom documentation center](https://docs.antom.com/) and its [integration guide](https://docs.antom.com/integration_guide): a white header and content area, `#FAFBFC` navigation, `#CFD8E5` borders and `#0066FF` links and primary actions. Use the locally bundled Open Sans faces, with system Chinese fallbacks, and Fira Mono for code. Keep body and navigation text at 14px, secondary text at 12-13px, and use clear heading levels and section separators.

Use task names and concise instructions. Avoid marketing headlines, decorative English labels, artificial avatars, gradients, glowing indicators and repeated progress panels. Keep status colors for actual workflow states. Brand assets and font sources and licenses are recorded beside the bundled files in `assets/workbench/`.

## Local validation

```sh
node --test /absolute/path/to/antom-channel-integration/scripts/workbench-model.test.mjs \
  /absolute/path/to/antom-channel-integration/scripts/aci-workbench.test.mjs \
  /absolute/path/to/antom-channel-integration/scripts/workbench-uat-http.test.mjs \
  /absolute/path/to/antom-channel-integration/scripts/workbench-uat-chain.test.mjs
node /absolute/path/to/antom-channel-integration/scripts/check-content.mjs
```

These checks exercise local workflow rules and HTTP behavior. They do not verify a real channel, remote deployment, cryptographic conformance or an internal review outcome.
