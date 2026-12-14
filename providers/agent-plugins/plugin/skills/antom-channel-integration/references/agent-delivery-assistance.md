# Complete delivery information from the Adapter JAR

Use this workflow to prepare institution API details, result-code rules and security rules from the institution protocol or adapter implementation. For help implementing request, response or notification fields, give the Skill the generated adapter source, the selected SPI and the relevant protocol examples. Apply and test those changes in the adapter project.

## Generate a file from the workbench Prompt

After scanning the JAR and saving the delivery draft, the developer can copy the Prompt in **Bulk interface details**. It provides the scanned signatures, editable schema and the exact flow, artifact, scope and draft identifiers. Use the implementation or protocol the developer supplies. Skip rules whose behavior cannot be established. Keep key material, credentials and card data out of the file.

Return `delivery-supplement.json` with the Prompt's version and identifiers. The developer selects **Import delivery JSON**, reviews the proposed additions and confirms the import. It fills blank interface details and adds new rules while preserving existing entries. The workbench rejects stale drafts and files for another flow or artifact. If the task asks specifically to inspect a local workbench artifact, use the developer's flow URL and the inspection command below.

## Inspect the selected artifact

Run from the developer workspace. Resolve `<skill-root>` from this Skill installation.

```sh
node <skill-root>/scripts/aci-delivery-assist.mjs inspect --url '<local-flow-url>'
```

The command reads the local workbench's scanned interface inventory and artifact hash, downloads that exact JAR into a local evidence directory, and uses JDK `javap` to inspect the adapter implementation classes and their nested classes. It never executes adapter code. The JSON result identifies `analysisPath`, `artifactPath`, `bytecodePath`, `bytecodeStatus`, `artifactSha256`, `scopeRevision` and `deliveryFingerprint`.

Read `analysisPath` and the relevant implementation methods in `bytecodePath`. Include nested `ChannelApiExtension` implementations, inherited method owners and helper classes when tracing result codes or security processing. The command includes the scanner's `declaringClass` even when it is outside the Spring scan package. For other local helper classes referenced by those bodies, use JDK `javap` against `artifactPath` and the exact class names in the analysis inventory. Use the developer's actual protocol documentation when implementation delegates to external configuration.

If `bytecodeStatus` is not `ready`, report the concrete missing evidence. JDK `javap` is required for implementation disassembly. The scanned interface and dependency inventory remains available in `analysisPath`.

## Direct updates requested by the developer

Use the following proposal format only for a requested direct update. The page's file import uses its own additive file template as described above.

Use the current implementation and supplied protocol to fill the institution API, result-code rules and security processing. Retain existing confirmed entries. Leave unresolved dynamic values blank and ask only for the missing protocol or configuration facts needed to resolve them. Keep original keys, credentials and complete card values out of proposals.

The proposal is a JSON object with the exact `projectId`, `artifactSha256`, `scopeRevision` and `deliveryFingerprint` returned by `inspect`, followed by an `information` object. Its editable fields are as follows.

| Field | Shape and meaning |
| --- | --- |
| `interfaces` | Rows with `method`, `institutionApi` and `notes`. SPI names, implementation classes and types come from the scanner. |
| `resultCodes` | Rows with `method`, `institutionCode`, `standardCode`, `status` and `notes`. Status is `S`, `F` or `U`. |
| `security` | Rows with `methods` as an array of scanned method names, `direction`, `mode`, `algorithm`, `keyId`, `rule`, `placement` and `failurePolicy`. Processing modes are `signature`, `verification`, `encryption` and `decryption`. |

`merchantMapping` and `notes` may also be supplied at the proposal's top level. Merchant mapping describes how the platform merchant identifier corresponds to an institution merchant number or institution-side Client-Id.

For each method included in `resultCodes`, supply its complete desired list, including confirmed current rows. The server replaces those methods' lists and preserves other methods. Security updates replace overlapping method coverage and preserve unaffected rules. Use explicit scanned method names. Historical field records remain available in CSV exports.

Every proposed rule must be traceable to the analyzed implementation or supplied protocol. When the institution response codes are obtained from runtime configuration, request the actual result-code configuration instead of manufacturing mappings from platform enums. Dependencies and version metadata are read from the JAR and cannot be supplied by the proposal.

### Save back to the same local flow

Write the proposal JSON inside the developer workspace, then apply it.

```sh
node <skill-root>/scripts/aci-delivery-assist.mjs apply --url '<local-flow-url>' --input '<proposal.json>'
```

The server checks the flow, JAR hash, scope revision and delivery fingerprint before saving the proposal atomically. If the JAR or saved form changed after inspection, inspect again and rebuild the proposal against the latest state. Never edit the running workspace's `project.json` directly.

Confirm the helper's success response and read the latest analysis or workbench state to verify the imported rows. Report the sections completed and any specific unresolved fields. The user can review the populated forms and choose **Package delivery**. Packaging validates the required sections before exporting the unified CSV for offline handoff.
