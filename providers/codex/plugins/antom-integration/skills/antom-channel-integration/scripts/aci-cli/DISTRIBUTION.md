# ACI CLI Installation and Distribution Boundaries

Supported build environment: macOS/Linux, Java 8 and Maven 3.6.3 or later. Java 8 is the compatibility test baseline. Windows is not currently a supported packaging environment.

The browser workbench uses `init --spi-only`. It generates the selected SDK entry points, Spring registration, Maven project and a structure test. Optional `unifiedNotifications` lists the selected transaction or dispute notifications sharing a webhook, for example `["notifyRefund","notifyDispute"]`. The shared handler verifies the original notification and identifies the verified event. The workbench writes the selected scope and implementation instructions beside the generated sources. Implement institution-specific field conversions in the adapter. After generation, choose Codex, Claude Code or Qoder in the workbench to continue in the desktop app. The regular CLI template described below remains available when invoking `init` without this option.

Antom AI Tools bundles the runnable CLI, source, templates and AIS SDK 1.5.5 with its standalone consumer POM in the Skill's `scripts/aci-cli/`. From that directory, run `sh bin/aci --help`. The SDK is included with the Skill and CLI, so `init` needs no separate SDK download or setup. See the [CLI build and usage guide](README.md#build-and-usage) and [Skill workflows](../../SKILL.md#start-with-the-users-outcome).

`mvn package` or `mvn clean verify` produces `target/aci-cli-0.1.0.zip`. It contains `aci-cli.jar`, `sdk/common-sdk-1.5.5.jar`, `sdk/common-sdk-1.5.5.pom`, `README.md`, `DISTRIBUTION.md` and `THIRD-PARTY-NOTICES.md` directly at the archive root, with no enclosing parent directory or source launcher.

To use the standalone binary distribution:

1. Verify its published checksum. Checksums detect corruption; they are not a publisher signature.
2. Extract the ZIP into a directory, keep its bundled `sdk/` beside `aci-cli.jar`, and run `java -jar aci-cli.jar --help` from that directory.
3. Run `java -jar aci-cli.jar init`. Use the arrow keys and Enter for choices. For automation, use `java -jar aci-cli.jar init --config specification.json --output ./adapter --json`.
4. Complete each selected `customize/api/*ApiCustomization`, its security and transport hooks, and independent test fixtures. Security selection asks only whether signatures and encryption are needed; enabled platform-call examples are unfinished until the institution protocol is implemented. Then run `java -jar /installation/aci-cli.jar package --project ./adapter --json`.

Packaging executes the project's Maven build. Only use it on trusted local source. SDK integrity, successful tests and a normal JAR do not imply institution protocol certification, dependency compatibility approval or production approval. Additional runtime dependencies are listed for platform review in `target/aci-delivery/dependency-audit.json`.

The bundled AIS SDK 1.5.5 was built from `iacqintegrationhub` branch `kicc-channel-integration`, commit `645c9e547eaa9a2b7cff94d10783c96b927579b8`, including routing and transparent-info contracts. Route keys are `DEFAULT` and `V1` through `V9`. Verify the platform delivery checksums. The CLI rejects a missing context class, and generated compilation tests exercise `V9` route preparation. Do not edit the generated lock file to conceal a different SDK resolved from a local Maven cache. Generated security calls read the platform merchant identity; tests supply it separately in `context.json` and clear the thread context in `finally`.

To release a CLI or template change, build and test it from the CLI source directory:

```sh
mvn clean verify
node scripts/verify-distribution.mjs
cp target/aci-cli.jar aci-cli.jar
sh bin/aci --version
```

Include the refreshed `aci-cli.jar` and the matching `sdk/` files in the Skill release; the installed launcher and workbench both run this JAR. For a first-install smoke check, extract the candidate Skill into a new directory and generate an adapter without a `target/` directory or a global `aci` command. The extracted ZIP's executable discovers the adjacent `sdk/` independently of your working directory. For source and full guidance, consult this Skill's references and the Antom AI Tools repository.

The Skill includes its [Apache-2.0 component license](THIRD-PARTY-NOTICES.md#component-license), CLI source, SDK and [third-party notices](THIRD-PARTY-NOTICES.md). Binary distributions also preserve the built dependency licenses and use the actual resolved component inventory. Skill archives include the packaged executable at the CLI root, SDK JAR and standalone consumer POM, and exclude the Maven target directory; a generated CycloneDX inventory is not included. Production credentials, local Maven settings, real institution data and other platform-internal libraries are excluded from distributions.
