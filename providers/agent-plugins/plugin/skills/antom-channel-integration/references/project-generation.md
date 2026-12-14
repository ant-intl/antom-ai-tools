# Project Creation and CLI Boundaries

## Available workflow

The default onboarding interface is the [local browser workbench](workbench.md). Each flow starts with an empty institution-code form. Select the channel capabilities and generate the source project directly. The contract reference remains available in the left navigation. Implement the institution protocol in the generated SPI classes; the developer may ask the Skill for help with individual conversions. Terminal/chat intake is available on request or when the workbench cannot run.

This Skill's `scripts/aci-cli/` contains Java CLI source, versioned templates and tests. Resolve that directory relative to this Skill's `SKILL.md`, not to the adapter project. Run the installed launcher with `sh bin/aci --help`. Maintainers rebuilding the CLI from source use `mvn clean verify` in that directory.
The baseline is Java 8 and Maven 3.6.3+. macOS/Linux are supported; Windows is unverified. Installing the Skill includes the runnable CLI and AIS SDK 1.5.5 with its standalone consumer POM. Java runs the generator; Maven and the template dependencies compile and test the adapter. See the [CLI build and usage guide](../scripts/aci-cli/README.md#build-and-usage).
Examples using `aci` assume the CLI bin directory is on PATH. Otherwise use its actual launcher or `java -jar <cli-path>/aci-cli.jar`; do not assume an identically named command is installed.
Without the CLI, use a platform-supplied project, check [scaffold differences](baseline-scaffold.md), and test/package with Maven. Do not invent installer packages or download URLs.

## Confirm the generation inputs

Use this intake for a request to **create a new adapter**, not for knowledge questions or an existing project's implementation. Read the user's request and supplied specification first and retain the known values. A valid institution code explicitly supplied by the user is the first prerequisite; collect it before asking about any other missing or conflicting requirement. Use the user's language, short questions and understandable choices. Show only missing fields and their choices; keep SDK explanations, interface details, naming rules, examples and progress summaries out of the questionnaire. If a real conflict must be resolved, explain only that conflict in one sentence.

Do not create an adapter directory, write its generation configuration, copy a demo, or run `init` (even `--dry-run`) while these choices are unresolved. Read-only inspection of the CLI, SDK and existing workspace is fine. Ask, wait for the reply, and then continue; an unanswered or preselected option is not a confirmed choice.

The workbench can maintain its empty workflow record before intake is complete; this is not an adapter project or generation configuration. Browser users enter and confirm their choices directly. For cards, 2D/3DS/both are workbench scope metadata; serialize `threeDS=none/one/two` according to the selected 3DS interaction. Keep the additional UAT scenario dimensions below in workbench scope and the source ZIP's `integration-scope.json`; do not add unsupported fields to CLI JSON.

### 1. Require a user-supplied institution code

If the user has not explicitly supplied a valid institution code for this task, open only one free-text input box labeled **Institution code** in the user's language. Use the client's question/input tool; do not replace the input box with a paragraph asking the user to reply in chat when the tool is available. In Codex, call `request_user_input_async` with exactly one question `title` and omit `options`. Use an equivalent free-text form tool in other clients. Display no options, examples, placeholder, prefilled value or naming hints. Only clients without a suitable input tool may fall back to one short text question.

Wait for the user's answer before asking about payment type, 3DS, transactions, notifications, security or output location. Do not combine these questions with the institution code field, send a second question call while its answer is pending, or treat silence as permission to use a demo code. Preserve any other choices already supplied without asking about them yet. Do not write a generation configuration, copy a demo, or run `init`, including `--dry-run`, before the code is supplied.

A display name is optional and never substitutes for the code, even when its spelling could form valid identifiers. Do not infer the code from a name, username, directory, example, Maven coordinates, Java package or channelCode. A user-supplied code must be nonempty and usable under the identifier rules below; if it is unusable, ask only for a usable institution code and keep the other questions pending. When the user has already explicitly supplied a valid code, this prerequisite is met without a repeat question or an additional naming-approval round. Preserve an existing platform-assigned channelCode or organization namespace separately.

### 2. Collect the payment scenario

After collecting the institution code, allow **card**, **non-card (APM)** or both in one adapter (`paymentType=mixed`). Wallet payments are APM. When a developer specifies only a wallet payment method, use `paymentType=non-card` and proceed to the missing capabilities.

Once the payment type is known, ask about only the applicable scenarios:

| Topic | Choices to present | Generation consequence |
| --- | --- | --- |
| Card 3DS | No 3DS / one call / separate calls | Record `threeDS=none/one/two`. Select `initPayment` for the 3DS challenge and `authenticateAuthorize` for the financial authorization after authentication when those stages are supported |
| Payment transactions | Non-card order creation, card 2D authorization and subsequent operations | Select `pay` for non-card order creation. For initial card 2D authorization select `authorize`, including when the response requests 3DS. Select `capture` for card capture and `inquiryPayment` or `cancel` where applicable |
| Refund transactions | Refund; optionally refund inquiry | Translate to `refund`, `inquiryRefund`; selecting refund inquiry requires the abstract `refund` method |
| Non-card notifications | Redirect payment, refund and cancellation results where supported | Select `notifyOnlineBankPayment` for non-card redirect payment results, via a dedicated or shared webhook. Offline `notifyReceivePayment` remains reserved |
| Card notifications | Authorization, capture, refund or cancellation results | Select `notifyPayment`, `notifyCapture`, `notifyRefund` and `notifyCancel` by event. An unselected abstract `notifyPayment` in NotificationService is satisfied by an unsupported bridge |

For shared transaction or dispute webhooks, select the notification events in scope. During development, implement route selection, protocol-specific conversions, security and acknowledgments in source using the institution's specification.

For browser onboarding, also collect the scenario dimensions used to construct UAT cases:

| Scope field | User choices |
| --- | --- |
| `cardBrands` | Supported card brands for card integrations |
| `currencies` | Supported three-letter currency codes |
| `transactionModes` | `auth_capture`, `sales`, or both for card payments |
| `installments` | Explicit supported/not-supported choice; supported installment terms |
| `captureTypes` / `refundTypes` / `cancelTypes` | `full`, `partial`, or both for each selected transaction |
| `vaulting` | For wallets and other APM assets, select the applicable consult, applyToken, revoke or notifyVaulting methods. Card binding selects authorize in the payment capabilities |
| `disputeNotifications` | Dispute occurrence (`occurred`) and/or decision (`decision`) notifications |

In the workbench, Auth-Capture makes the outgoing `capture` SPI available for explicit selection. Select `notifyCapture` separately when the institution sends capture results. These checkout choices do not impose SDK method restrictions on a separately specified adapter scope. Payment inquiry remains the `inquiryPayment` capability. Vaulting and dispute-notification choices map to the actual SDK 1.5.5 methods. Occurrence and decision events select `notifyDispute` only once; neither category requires payment or payment notifications. Unsupported categories generate no related implementation. The browser UAT panel covers its supported checkout APIs; selecting an optional SDK method alone does not provide a confirmed UAT entry or fixture. Installment and partial cancellation payloads still need internal contracts; dispute status strings require confirmation. The SPI reference lists the actual platform POST entries, which still require channel capability registration. Keep tokens and auth codes redacted.

Non-card uses `threeDS=none`. Confirm whether the institution supports order creation, payment inquiry, cancellation, refunds and notifications. A successful order creation can return a redirect or instructions while the payment is pending. Respect any explicit scope, such as “pay only, no notifications”.

When a requested method requires an unrequested method, ask one concise dependency question before adding it. Keep other dependency details internal instead of adding them to the questionnaire. `notifyRefund` does not by itself require the `refund` transaction, and `notifyCapture` does not require the `capture` transaction. Do not invent those dependencies.

The wizard and JSON configuration support independent selection of the card stages. A card-only project generates only its selected payment methods and inherits the SDK default for `pay`. Refund-only, notification-only, vaulting-only and dispute-notification-only integrations are also supported. Register each selected capability with the platform. The SDK reserves `notifyReceivePayment` for future platform wiring. The platform handles ACS and onlineBankUrlCallback directly. Do not scaffold browser callback methods. Use notifyOnlineBankPayment for the separate server notification.

### 3. Derive and use project identifiers

Preserve explicit user-provided identifiers. Otherwise directly derive channelCode, Maven coordinates and the Java package from the supplied institution code and use them without a second confirmation. The user does not need to approve an identifier proposal. If a Maven groupId is supplied but the Java package is not, use that groupId plus `.adapter` as the package. Respect an existing organization namespace when supplied; an inferred namespace does not establish ownership or platform registration.

Normalize ASCII letters to lowercase. Keep hyphens in the artifact token and convert underscores to hyphens; remove these separators for the channel/Java namespace token. Prefix a Java namespace token with `channel_` if it starts with a digit or is a Java keyword. Do not truncate a code or invent a different institution to conceal a validation error. Ask only if the code cannot yield valid identifiers, explicit inputs conflict, or a real collision requires another code/destination.

For example, institution code `acme` directly produces:

| Generated value | Derived value | Constraint |
| --- | --- | --- |
| channelCode | `acichannelacme` | 2–64 characters, lowercase first letter, then lowercase letters/digits/underscore/hyphen; platform registration still required |
| Maven groupId | `com.acme.channel` | Valid lowercase Java-name segments; at least two segments, under 160 characters |
| Maven artifactId | `channel-acme-adapter` | 2–64 characters, lowercase first letter, then lowercase letters/digits/hyphen |
| Maven version | `1.0.0-SNAPSHOT` | CLI default unless explicitly supplied; 1–64 characters, starts with a digit |
| Java package | `com.acme.channel.adapter` | Valid lowercase Java-name segments; no Java keywords or hyphens |
| Output location | A separate `channel-acme-adapter/` under the user's selected workspace | Show the resolved path; it must be nonexistent or empty, not the Skill directory |

These are generation conventions, not SDK-mandated names. Report the chosen values in the generation summary without pausing for approval. Use a channel-specific code when the user supplies one; do not claim the derived channelCode is already registered. Institution codes and display names stay in the intake summary. The CLI JSON has no `companyName`, `companyCode`, `institutionCode`, `company` or `channelAlias` field; serialize only its supported keys.

Different institution codes can normalize to the same namespace. Before generation, check available project manifests for actual channelCode, package or Maven-coordinate collisions; do not hide a conflict by changing identifiers silently. The CLI checks direct sibling adapter manifests when previewing/generating. This workspace check is not a platform-wide uniqueness guarantee; registration still requires platform review. Ask about a different code or explicit identifiers only when a real conflict exists.

### 4. Ask only two security questions

Ask exactly two global yes/no questions: **Does the adapter need signature handling?** and **Does the adapter need encryption handling?** Retain answers already supplied. Serialize them as `securityFeatures: {"signature": true/false, "encryption": true/false}`; do not ask per-method security questions during scaffold creation.

Signature handling enables request-signing and response/notification-verification examples for the selected methods. Encryption handling enables request-encryption and response/notification-decryption examples. Enabled features demonstrate typed platform calls; their protocol-input, algorithm/parameter and result-placement hooks remain unfinished and fail until implemented. Disabled features generate no computation for their operations. These global choices shape the skeleton, not certify institution security behavior.

Do not request algorithms, operation order, `platform` versus `adapter`, key algorithms, cipher parameters or rule references for scaffold creation. Decide these during implementation from the institution protocol; custom computation may query keys through the platform and use a mature library. Do not request real keys, merchant credentials or production payloads. If either yes/no answer is missing, ask only for that answer and leave creation pending.

Advanced JSON configuration can separately specify the existing detailed `security` contract per method/direction instead of `securityFeatures`. Use it only when those rules are already supplied; do not turn it into the default intake or combine the two forms. The advanced form retains explicit operation order, implementation, algorithm/keyAlgorithm, static parameters and non-secret rule references.

### 5. Summarize, preview and generate

Summarize the supplied institution code, payment type/3DS mode, transaction and notification methods, derived or explicit identifiers, output path and the two security booleans for information only. Explicitly state whether refund and refund inquiry are included or excluded; when neither is selected, explain that no `ChannelRefundService` will be generated even if `notifyRefund` is selected. Compare the configuration and dry-run methods with the user's confirmed scope; a user-selected refund missing from `spi` is an input omission to correct before generation. Do not auto-enable refund transactions because a notification is selected. Do not ask whether the user accepts the names or wants you to proceed again. Ask only for unresolved scope/boolean answers, an unavailable output location or an actual conflict.

Once the required inputs and prerequisites are available, write the actual configuration, run the documented JSON dry run, inspect the methods and file list, and generate into the selected destination. SDK paths come from the CLI's local default; do not ask users to type JAR/POM locations unless diagnosing missing/mismatched artifacts. Report unfinished mapping/security hooks separately from successful skeleton generation.

### Example questions

If only "Create an adapter for me" is known, use the question tool to open only the institution code input. A request containing an institution display name but no explicit code follows the same first step. For `request_user_input_async`, pass this shape after translating the title to the user's language:

```json
{"questions": [{"title": "Institution code"}]}
```

Keep the form title short, and omit `options`. Do not preface it with an explanation of the scaffold, SDK, naming conventions or next steps.

Wait for the user's code answer. After a valid answer, ask for missing payment type with card/non-card choices in a subsequent tool call. Offer both families together when applicable. For card capabilities, ask about no/one-call/two-call 3DS and the remaining transaction/notification choices. After a non-card answer, omit the 3DS questions; collect only actual institution capabilities. Ask only the two signature/encryption yes/no security questions; derived identifiers do not need confirmation. Retain answers already supplied and do not present a generated demo as the result of an unanswered questionnaire.

## When the user provides a CLI

1. Confirm the tool's source, inspect --help, version and command help; the name aci alone does not establish identity.
2. Verify template/SDK compatibility and follow the intake above: first obtain a valid user-supplied institution code and wait for that answer before asking about missing card/non-card, applicable 3DS, SPI and notification scope. Derive project identifiers automatically once the code is supplied.
3. Resolve the two global signature/encryption choices from the supplied scope or ask only for missing choices. Use `securityFeatures` for a scaffold. Defer detailed protocol rules and the computation mode to implementation; enabled demonstration hooks must not be presented as completed security.
4. Prefer supported noninteractive input and structured output. Inspect a preview file list when available; do not overwrite existing projects.
5. When required inputs are resolved, generate with the derived/explicit identifiers in the designated directory without another naming approval, then implement real mappings/security rules. A compiling skeleton is not a finished integration.
6. Run real tests before packaging. Report missing SDK, required implementations or security rules instead of skipping tests and declaring delivery readiness.

## Commands

For an implementation request, extract scope and rules from supplied documents or the user’s instructions. Create the CLI input yourself. Use the full template directly for a new project, including confirmed field mappings and either compact or detailed security. In an existing workbench adapter, [implement in place](implementation-workflow.md#agent-execution) and continue through verified packaging. The browser keeps its direct SPI-only generation flow.

Template 0.2.0 supports AIS SDK 1.5.5. The Skill and CLI ZIP include its JAR and standalone consumer POM in the CLI's sdk/ directory. After building the CLI or extracting its ZIP, generation reads these files automatically without a separate download or path prompt.
Humans can run `aci init` in a real terminal, enter the company/institution code and use arrow keys to select capabilities, Enter to confirm and Ctrl+C to cancel. Project identifiers are derived without a naming-approval question; JSON preserves explicitly supplied coordinates and namespaces. Security asks only signature/encryption yes/no. Piped numeric selections are unsupported.
For new projects only, agents should use `aci init --config adapter-spec.json --output ./my-adapter --dry-run --json`, inspect the plan, then remove --dry-run. Do not simulate numbered line-by-line input. The source distribution includes examples/non-card.json; do not assume a binary ZIP includes it.

JSON omits sdkJar/sdkPom by default. If overrides are necessary, supply both; relative paths resolve from the configuration-file directory. Output paths resolve from the working directory.
If bundled SDK files are missing or mismatched, restore them from the matching repository or release package and verify their hashes. Do not download untrusted JARs, invent dependencies or bypass artifact checks.
The concise `securityFeatures` form applies the two booleans to every selected method's applicable directions. Enabled examples delegate to platform security; implement the actual order, algorithm, signing input, signature placement and runtime IV/AAD/PGP in typed hooks before delivery. Do not fix production randomness or enter real keys. Advanced `security` JSON retains explicit per-direction rules when required.

The workbench invokes SPI-only generation. The full CLI template also offers a default extension in `customize/api` for each selected SPI. Use the institution's protocol and SDK contracts to implement validation and mapping for each confirmed protocol. Implement common security and transport in `customize/security` and `customize/transport`. Add further implementations only for confirmed protocol variants. See [protocol routing](guide/06-routing-and-http.md#2-select-an-explicit-protocol-route-before-mapping). `GeneratedStructureTest` validates structure. `*SecurityContractTest` uses synthetic hooks to verify template security contracts. Initial `*DeliveryTest` is expected to fail while business logic or enabled security hooks remain unfinished.
For a trusted project, `aci package --project ./my-adapter --json` runs all tests, dependency-tree and plain-JAR checks. It requires actual passing, non-skipped structure, selected-method security and selected-method delivery reports. Additional runtime or provided dependencies require platform review because SOFABoot shares the classpath. Reports appear in target/aci-delivery; the command neither uploads nor configures the platform. Maven plugins execute code, so package is not a malicious-code sandbox.

The SDK uses a file repository with provided scope; no install-sdk command is required. Correct version mismatches, nonempty output directories and missing policy rules instead of bypassing tests. Local CLI success is not proof of protocol correctness, vulnerability clearance or rollout approval.

The bundled AIS SDK 1.5.5 must contain ChannelRequestContext, ChannelRouteKey, PlatformChannelHttpService.prepareRoute, the selected SPI signatures and declared transparentInfo models. Version equality alone is insufficient: compare the bundled JAR/POM checksums. The CLI rejects a missing context class. Do not edit generation-lock.json to conceal Maven cache mismatches.

If a card-only project is asked to implement `pay` during compilation, check which 1.5.5 artifact Maven resolved. `PaymentService.pay` is a default method in the bundled JAR. To refresh that coordinate for a generated project, run the following from its root:

```sh
sdk=lib/repository/com/alipay/iacqintegrationhub/common-sdk/1.5.5/common-sdk-1.5.5
mvn install:install-file -Dfile="$sdk.jar" -DpomFile="$sdk.pom"
```

Source that previously created a `PaymentService` using a Java lambda must use an explicit implementation class when recompiling.

Generated security code reads merchantId from ChannelRequestContext. Protocol hooks supply input, signatures, parameters and result placement, not another merchant identity. Each independent scenario contains a context object to simulate platform identity; follow [testing](TESTING.md) and always clear context in finally.
