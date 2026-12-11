# Browser Workbench

## Start locally

After installing from SkillCenter, ask your agent to open the Antom channel integration workbench in the current project. For an explicit project-local installation, run these commands from the developer's project directory:

```sh
atc skill add antom-channel-integration --dir ./.tools/skills
node ./.tools/skills/antom-channel-integration/scripts/aci-workbench.mjs --workspace ./.aci-workbench
```

Run from the developer's workspace, not inside the Skill installation:

```sh
node /absolute/path/to/antom-channel-integration/scripts/aci-workbench.mjs \
  --workspace /absolute/path/to/developer-workspace/.aci-workbench
```

The launcher opens Google Chrome and serves only on `127.0.0.1:4178`. Use `--port 0` to allocate an available local port, or `--no-open` for automated checks. It prints the actual URL. Do not use another browser when Chrome cannot be opened. Stop the process with Ctrl+C after the workbench is no longer needed.

Node.js 20+ opens the PC workbench. Source generation uses Java, the bundled CLI and the AIS SDK. Download the source without installing Maven. After implementing the institution protocol, use Maven to build and test the adapter locally.

Use the **Chinese / English** switch in the header to change the interface language. The workbench remembers the choice in this browser. Switching languages leaves project data, request and response payloads, and exported files unchanged.

The local workbench uses Node built-ins. It requires no npm installation, web service, CDN, hosting account or Antom MCP connection. It reports missing build prerequisites in the browser.

## Workflow and stored materials

Select both payment families for one adapter that handles card and non-card transactions. Select a shared SPI only once; implement any protocol differences in the adapter.

The left navigation lists independent channel flows and integration documentation. Open **Integration reference → Settlement file format** for the daily acquirer CSV, its field definitions, transaction types and examples. See the [settlement file guide](guide/settlement-file.md). Each flow keeps its own scope, generated sources, delivery materials, UAT history and Antom review records.

1. **Integration scope.** Choose the institution code, one or both payment families, capabilities, 3DS and security. For cards, select 2D authorization (`authorize`), 3DS challenge initiation (`initPayment`) and post-authentication authorization (`authenticateAuthorize`) according to the institution flow. Card binding selects `authorize`. For APM, `pay` creates the non-card order. Select `notifyOnlineBankPayment` to receive the redirect payment result. In the shared webhook, assign it `ONLINE_BANK_PAYMENT_RESULT`; the dedicated endpoint and shared webhook use the same mapping and `buildOnlineBankPaymentAck`. For institution-side asset binding, select the required operations and binding result notification. Checkout coverage can be completed later through **Edit range** in UAT.
   For a shared webhook, select the notifications delivered to the common URL. Optional event identification notes are saved in `integration-scope.json`; verify them against the institution protocol during development. Asset binding notifications use their dedicated webhook.

2. **Source project.** Generate the skeleton for the selected SPI methods and shared events. Open the project with an agent. Supply the institution specification or describe the required field mapping and security rules directly. The [agent procedure](implementation-workflow.md#agent-execution) takes the current source through implementation, testing and local JAR packaging. The source ZIP also works offline.
3. **Artifact delivery.** Scan the completed JAR, review institution API details, result codes and security requirements, and export the JAR, unified `delivery.csv` and checksum manifest in one ZIP. See [agent delivery assistance](agent-delivery-assistance.md) for supplemental protocol details.
4. **UAT verification.** Record checkout exchanges or institution notification evidence for the current delivery. The formal package uses current-scope evidence; earlier scenario runs can be exported separately.
5. **Antom review.** After exporting the formal evidence package, record the actual reviewer's decision and offline reference.

Changing only the display name preserves prior approvals and evidence. Changes to generated SPI, payment family, 3DS protocol or security require a new build and delivery. Changes confined to UAT keep the existing JAR and delivery. Extending the currency list keeps the original sandbox configuration and baseline exchanges; complete the additional currency tasks using real responses before exporting a fresh formal package. Other verification scope changes may require a refreshed readiness manifest.

Keep private and symmetric keys, credentials and complete card data out of the workspace and exports. Record key identifiers, purpose, environment, format, handoff status and a designated secure-channel reference. The JAR reference and SHA-256 identify the artifact used for UAT readiness. Scanned interfaces and dependencies are maintained from the artifact. Missing Maven metadata may leave dependency versions unresolved; the workbench reports the available declarations. Selecting a different JAR refreshes artifact metadata and returns delivery to draft. Selecting the same unchanged JAR preserves the submitted handoff. The archive is inspected for metadata without executing its code. Existing attachments remain readable and their metadata appears in the delivery CSV.

The existing `<workspace>/project.json` remains the default flow, preserving its attachments and generated projects. New flows are stored in `<workspace>/projects/<id>/`, each with its own `project.json`, attachments and generated files. Reloading or restarting with the same workspace restores all flows and their scenario run histories. Internal file paths stay in the local workspace.

## Implement the channel protocol

Open the source project in Codex, Claude Code or Qoder, or extract the downloaded ZIP and ask your agent to read `IMPLEMENTATION.md`. The agent reads `adapter-spec.json`, `integration-scope.json` and the existing Java sources. It can use institution documentation, instructions you give directly, or both. Supply redacted messages when useful. You do not need to write a mapping file, Java code or tests.

For example, ask the agent to implement the selected payment and refund SPIs using an attached protocol, or describe a specific change such as preserving leading zeros when mapping a payment ID and signing the final encrypted envelope. The agent asks only for missing or conflicting details that affect behavior. It completes independent work while those details are pending.

The agent edits the current adapter. For an untouched SPI skeleton it can preview and apply `aci implement` using rules it derives itself. For existing implementations it makes targeted edits and preserves local changes. It completes the field conversions, security hooks, result mapping and acknowledgments, tests the selected SPI paths, and fixes build and test failures. It runs `aci package --project . --json` in the actual adapter and verifies the returned JAR path and SHA-256 digest. A successful local package still needs sandbox verification and Antom review.

The delivery page scans the completed adapter JAR for implemented interfaces and dependencies. It displays the target AIS SDK and the version declared in the JAR. Rebuild against the target SDK if the versions disagree.

## Local UAT workflow

### Verify a notification-only channel

A notification-only flow lists institution-triggered events in UAT. Dispute occurrence and decision use separate evidence entries when both are selected. During delivery, record the notification interface, the documented ACK or lack of business result codes where applicable, and merchant identity only when the protocol uses it.

Send the delivery archive to Antom. Its manifest includes the scope fingerprint, checkout methods and notification event IDs. When Antom returns the confirmed environment manifest offline, give that file to the Skill for import into the selected flow using the [local readiness helper](#internal-readiness-integration). A pure notification flow uses an empty gateway endpoint map. For each event, register the redacted callback, its actual ACK and trace ID, or the reference from Antom's offline verification receipt. Save only evidence of an actual event. The workbench binds it to the submitted JAR, scope and confirmed environment. A new environment requires fresh evidence. Export the formal UAT ZIP after all applicable entries are recorded and register the review outcome after Antom replies. The ZIP contains `uat/notification-evidence.json` and a coverage entry referencing each recorded item.

### Record the offline Antom review

After sending the formal UAT ZIP, open **Antom review** and copy the receipt template. The JSON identifies this flow, its delivered JAR and the exact ZIP by SHA-256. Antom supplies `status` (`approved` or `changes_requested`), `reviewer`, `record`, and optional `notes`. A `changes_requested` receipt can list in-scope methods in `affectedSpi`. Import the returned JSON, check the prefilled conclusion and save. Use the affected SPI list to locate the implementation in the source project. Manual registration is also available. The import compares package identifiers locally; receipt authenticity comes from the agreed offline handoff.

### Run a single case

1. **Select an interface.** The catalog shows one entry per selected interface. The controls below the JSON editor adjust supported scenarios without adding entries to the catalog.
2. **Prepare the request.** Enter the sandbox Client-Id, select the scenario, and edit the JSON. Use **Format** to reindent it. Syntax diagnostics show the line and column. Request-Time displays Beijing time to the second and updates until you copy the signing content. Enable **Auto-replace request ID** to generate a new ID for the current operation when copying. Copying fixes the request and timestamp for signing and sending. Paste the signature, then use **Send** below the body. Copy and sign again after changing the request. Card values, tokens and signatures are used for the current request and masked in evidence. [Antom signing guide](https://docs.antom.com/ac/ams/digital_signature)
3. **Review the execution.** The record shows the URL, request headers and body, HTTP status, response headers and body, and detected Trace ID. Antom determines the verification outcome during review.
4. **Download the results ZIP.** `uat/cases.json` contains the latest dispatched execution per interface across single cases and scenario runs. It includes the request, response or transport error, with credentials and temporary test values masked. `uat/coverage.json` records execution coverage. Once the selected interfaces have HTTP responses in the confirmed sandbox, the same action produces the formal verification package and unlocks the local Antom review record.

Adding a currency retains the delivered adapter and the existing sandbox exchanges. For payment, capture and refund, `uat/currency-coverage.json` contains the latest complete HTTP exchange for each required currency, including the request and response headers and bodies, HTTP status and trace. Repeating a currency replaces only its own exchange. If an older workspace contains only an execution ID and its exchange cannot be recovered, rerun that currency before exporting the formal ZIP.

### Checkout request examples

The defaults follow Paytool's direct merchant previews. The card API uses `CARD`, `paymentMethodMetaData` and `paymentFactor.isAuthorization`. All non-card payments use APM. The institution's `paymentMethodType` identifies the wallet or other specific payment method in the request. The PIX example uses BRL and includes CPF and payer email. [Paytool request previews](http://paytool.alipay.net/)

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

The card authentication control sets `paymentMethod.paymentMethodMetaData.is3DSAuthentication` to `false` for 2D or `true` for 3DS. Card payment examples default to automatic capture by omitting `paymentFactor.captureMode`. Choosing manual capture sets it to `MANUAL`. The installment control sets `creditPayPlan.installmentNum`. [Antom card payment API](https://docs.antom.com/ac/cashierpay/cardinfocallmerchant) [Antom capture modes](https://docs.antom.com/ac/cashierpay/capture) [Paytool request previews](http://paytool.alipay.net/)

Regular card payment uses card details. Token payment uses `paymentMethod.paymentMethodId`. Merchant-stored card payment sets `paymentMethod.paymentMethodMetaData.isCardOnFile` to `true` and uses card details. The storage control sets `paymentMethod.paymentMethodMetaData.tokenize` for the request. [Antom card-on-file guide](https://docs.antom.com/ac/pm/cof) [Paytool request previews](http://paytool.alipay.net/)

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

### Internal readiness integration

An internal integrator writes `<flow-directory>/internal/uat-readiness.json`, where the default flow directory is `<workspace>` and a new flow directory is `<workspace>/projects/<id>`. This is a local integration seam, not a deployment service. Pass the concrete flow directory to the internal helper to inspect its submitted artifact/scope, validate a confirmed manifest, or return to waiting:

```sh
node <skill-root>/scripts/aci-workbench-internal.mjs status --workspace <flow-directory>
node <skill-root>/scripts/aci-workbench-internal.mjs uat-ready --workspace <flow-directory> --config <confirmed-manifest.json>
node <skill-root>/scripts/aci-workbench-internal.mjs uat-wait --workspace <flow-directory>
```

A ready manifest requires `schemaVersion: 1`, `status: "ready"`, the current submitted `artifactSha256` and `scopeFingerprint`, and an `endpoints` object containing the fixed sandbox URL for every method reported by `status`. For older manifests with the other fixed endpoints, the workbench can derive an omitted capture URL. Each pending-contract case requires `caseFixtures[caseId]` with a nonempty confirmed request `body` object and may explicitly declare `method: "POST"`. Fixtures may not contain secret values, complete card data or unresolved placeholders.

Optional fields are `baseUrl` (the fixed sandbox origin), ISO `readyAt`, and `environmentRevision`. Update `environmentRevision` when internal configuration or the environment instance changes. Routes, fixtures, artifact, scope and environment revision determine the configuration fingerprint. Re-reading an unchanged configuration preserves results. The formal verification export requires a valid ready manifest tied to the current delivery. Reimport it after each delivery resubmission so its modification time is at least the submission time. The helper validates and writes the manifest locally.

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
