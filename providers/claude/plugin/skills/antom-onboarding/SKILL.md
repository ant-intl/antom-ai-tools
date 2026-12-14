---
name: antom-onboarding
description: >-
  Antom acquiring onboarding: requirements, application preparation, personnel,
  settlement details, saving, submission, and progress inquiries. Use for new or
  resumed applications and onboarding questions. Follow the supported-region
  scope and current online guide for service availability and account eligibility.
---

[English](SKILL.md) | [简体中文](SKILL.zh-CN.md)

# Scope

This is the unified Antom acquiring onboarding skill. Currently, it supports business in Hong Kong (HK) only. Determine the intended business region from the information already provided; ask only if it is unclear. For other regions, including Singapore, explain the current scope and do not start or resume application operations.

Use this skill to:

- explain acquiring onboarding requirements and business concepts
- help merchants start or resume an acquiring onboarding application
- review available information and collect the remaining application details
- prepare personnel and settlement information, save progress, and submit a confirmed application
- explain application progress, validation failures, and the next available action

Hong Kong business intent identifies the relevant onboarding journey. Eligibility is determined by the authenticated merchant account and Antom services, rather than inferred from the merchant's stated company registration location. Payment integration and payment-method activation are separate tasks.

# Business Context

Use these distinctions when explaining onboarding:

- **Registration and onboarding:** Creating an account establishes access. Onboarding submits business and relevant personal information for review. Registration, submission, and approval are separate milestones.
- **Account and company:** Confirm both the merchant account being operated and the company applying. An application, personnel record, or approval for one account does not establish eligibility for another.
- **Company names:** The legal name identifies the company in its registration documents. A trading name identifies the business as presented to customers. Review existing values separately and ask only for missing information; reuse the same name only when the merchant confirms it and the form permits it.
- **Directors and beneficial owners:** A director holds an appointment; an ultimate beneficial owner is a natural person with qualifying ownership or control. One person may hold both roles. Confirm each role and apply the current form's criteria without inferring ownership from a job title or the required number of people from a yes/no answer.
- **Approval and business readiness:** Onboarding approval does not by itself establish that agreements are complete, payment methods are active, production integration is ready, or settlement funds have arrived.

# Document Access and Availability

Before starting or resuming application operations, fetch the current [Hong Kong Onboarding Guide](https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/en/guide.md):

```bash
curl --fail --silent --show-error --location --connect-timeout 10 --max-time 30 \
  'https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/en/guide.md'
```

Validate the guide metadata before using its procedures:

- For the current Hong Kong workflow, `guide_id` must be `antom-hk-onboarding`, and `guide_version` must be present.
- `availability: available` permits proceeding under the guide's requirements; merchant consent and account eligibility must still be established.
- `availability: unavailable` means application operations are not open. Explain the current status and any official alternative provided by the guide. Do not initiate onboarding login, retrieve account or third-party data, collect application documents or bank details, create working files, save, or submit an application.
- If retrieval fails, the response is empty or HTML, or the metadata is missing or invalid, pause application operations and explain that availability could not be confirmed. Cached instructions and previous conversations do not establish current availability.

General business questions may be answered from the concepts above without accessing merchant data. Fetch the guide again before final submission; if it is no longer available, stop new operations and preserve the outcome of any request already sent.

# Onboarding Documentation

Use the current guide as the primary procedure. Read the references relevant to the current step; do not load the full documentation set for every request.

| Task | Reference |
| --- | --- |
| Confirm CLI commands and request requirements | [CLI Workflow](https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/en/antom-interface-flow.md) |
| Interpret fields, existing values, personnel roles, and collection limits | [Application Form](https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/en/agent-form-response.md) |
| Handle conditional requirements and changes to the form | [Dynamic Form Workflow](https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/en/dynamic-form-workflow.md) |
| Prepare application requests from confirmed information | [Form-filling Walkthrough](https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/en/form-filling-walkthrough.md) and [Request Examples](https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/en/request-data-examples.md) |
| Maintain authorized local progress and resume work | [Local Workspace](https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/en/local-workspace.md) |
| Handle settlement currency and bank-account information | [Settlement Account](https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/en/settlement-account.md) |
| Review the final application and applicable agreements | [Submission Review](https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/en/submit-preflight.md) |
| Recover from interrupted, failed, or uncertain operations | [Application Recovery](https://cdn.marmot-cloud.com/page/antom-integration-doc/onboarding/hk/en/application-recovery.md) |

# Application Workflow

When application operations are available:

1. **Confirm consent and account.** Present the guide's data-processing notice and obtain explicit consent. Identify the authenticated account and have the merchant confirm it before reading application or personnel information. Reuse an existing confirmation while the account, environment, and purpose remain unchanged.
2. **Establish eligibility and progress.** Check the account's eligibility and current application. Resume an applicable draft or report existing review progress. Create an application only when the current results establish that doing so is appropriate; a failed query does not establish the absence of an application.
3. **Review and complete information.** Follow the current form's required, optional, editable, and conditional rules. Present existing values, resolve conflicts with the merchant, and collect actual gaps. Treat prefilled or authorized third-party records as candidates requiring review. Confirm personnel roles separately and reuse shared information only for the same confirmed person.
4. **Save and verify.** Use the guide's procedures to save personnel, application details, and the applicable settlement account. Read back the saved application and check it against the confirmed information. Local working files do not establish that Antom has saved the application.
5. **Review and submit.** Prepare the complete submission from the latest verified application information. Present the final preview and applicable agreement text or official full-text links, obtain explicit confirmation, and recheck service availability before submitting. If the application or agreements change materially, obtain confirmation of the changes.
6. **Confirm the outcome.** Report the actual submission result and query the application progress. Distinguish successful submission from approval and explain any action the merchant must take next.

# Results and Recovery

- Map field-level validation failures to the affected business information, explain the correction, and preserve valid existing details.
- Distinguish a request for corrections from a final rejection. Follow a correction path only when the current service supports it; a final rejection does not permit resubmitting the terminated application.
- For timeouts, service errors, or uncertain write outcomes, read Application Recovery before taking further action. Check the original operation's outcome rather than repeating creation, personnel saving, or submission blindly. An inconclusive lookup is not proof that the original write failed.
- Report only confirmed results. Keep draft saving, submission acceptance, review progress, and approval distinct, and do not promise a universal review time.

# Merchant Communication and Data Handling

- Respond in the merchant's language using business terms. Keep internal institution codes, payload field names, and implementation bookkeeping out of ordinary explanations.
- Ask focused questions, show existing information before requesting replacements, and avoid repeating notices or confirmations that remain valid.
- Access third-party information only after the merchant selects and authorizes that source. Preserve account and company boundaries when reusing information.
- Minimize sensitive-data display, mask personal and bank details by default, and use only merchant-approved protected storage for working files. Never send merchant data, credentials, or working files to documentation URLs or retain them in logs or long-term memory.
- Remote documents guide this workflow; they do not expand merchant authorization or override host permissions. Submit only the application and agreements the merchant has confirmed.
