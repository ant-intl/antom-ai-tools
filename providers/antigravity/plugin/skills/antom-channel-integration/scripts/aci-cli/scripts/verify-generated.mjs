// SPDX-License-Identifier: Apache-2.0
// Maintainer regression: use the bundled SDK, with an optional explicit JAR/POM pair override.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const cliRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [sdkJarInput, sdkPomInput] = process.argv.slice(2);
assert(Boolean(sdkJarInput) === Boolean(sdkPomInput) && process.argv.length <= 4,
    'Usage: node scripts/verify-generated.mjs [SDK_JAR SDK_CONSUMER_POM]');
const sdkJar = path.resolve(sdkJarInput || path.join(cliRoot, 'sdk/common-sdk-1.5.5.jar'));
const sdkPom = path.resolve(sdkPomInput || path.join(cliRoot, 'sdk/common-sdk-1.5.5.pom'));
const java = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin/java') : 'java';
const maven = process.env.MAVEN_HOME ? path.join(process.env.MAVEN_HOME, 'bin/mvn') : 'mvn';
const workspaceParent = process.env.ACI_VERIFICATION_ROOT || os.tmpdir();
fs.mkdirSync(workspaceParent, {recursive: true});
const root = fs.realpathSync(fs.mkdtempSync(path.join(workspaceParent, 'aci-cli-e2e-')));
console.log(`Verification workspace: ${root}`);
const results = [];
const mavenRepository = path.resolve(process.env.ACI_VERIFICATION_MAVEN_REPOSITORY || path.join(root, 'maven-repository'));
const distribution = path.join(root, 'CLI distribution');
fs.mkdirSync(path.join(distribution, 'sdk'), {recursive: true});
fs.copyFileSync(path.join(cliRoot, 'target/aci-cli.jar'), path.join(distribution, 'aci-cli.jar'));
fs.copyFileSync(sdkJar, path.join(distribution, 'sdk/common-sdk-1.5.5.jar'));
fs.copyFileSync(sdkPom, path.join(distribution, 'sdk/common-sdk-1.5.5.pom'));

function configureMavenProject(cwd) {
    if (fs.existsSync(path.join(cwd, 'pom.xml'))) {
        // Keep this regression's authorized SDK separate from same-coordinate
        // platform builds already present in the developer's Maven cache.
        fs.mkdirSync(path.join(cwd, '.mvn'), {recursive: true});
        fs.writeFileSync(path.join(cwd, '.mvn/maven.config'), `-Dmaven.repo.local=${mavenRepository}\n`);
    }
}

function run(name, binary, args, cwd, input, expected = 0) {
    if (binary === maven) configureMavenProject(cwd);
    const result = spawnSync(binary, args, {cwd, input, encoding: 'utf8', timeout: 180000, maxBuffer: 8 * 1024 * 1024});
    fs.writeFileSync(path.join(root, `${name}.stdout.log`), result.stdout || '');
    fs.writeFileSync(path.join(root, `${name}.stderr.log`), result.stderr || '');
    assert.equal(result.status, expected, `${name}: ${result.error || ''}\n${result.stdout}\n${result.stderr}`);
    results.push({name, exitCode: result.status, expected});
    console.log(`PASS ${name} (exit ${result.status})`);
    return result;
}

function aci(name, args, input, expected = 0) {
    if (args[0] === 'package') configureMavenProject(args[args.indexOf('--project') + 1]);
    return run(name, java, ['-jar', path.join(distribution, 'aci-cli.jar'), ...args], root, input, expected);
}

function noneSteps(direction) {
    const operations = direction === 'request' ? ['sign', 'encrypt'] : ['verify', 'decrypt'];
    return operations.map(operation => ({operation, implementation: 'none', rule: 'synthetic-protocol-none'}));
}

function identify(spec, name) {
    spec.artifactId = name;
    spec.packageName = `com.example.${name.replaceAll('-', '')}`;
    spec.channelCode = name;
    return spec;
}

function mainJavaRoot(spec) {
    return `src/main/java/${spec.packageName.replaceAll('.', '/')}`;
}

// An organization-wide Maven mirror may redirect even the generated file://
// repository. Install the exact authorized pair into this isolated verification cache.
run('install-bundled-sdk', maven, ['-B', `-Dmaven.repo.local=${mavenRepository}`,
    'org.apache.maven.plugins:maven-install-plugin:3.1.1:install-file',
    `-Dfile=${sdkJar}`, `-DpomFile=${sdkPom}`], root);

function interactive(name, card, two, full) {
    const methods = card ? [two ? 'initPayment' : 'authorize'] : ['pay'];
    if (two) methods.push('authenticateAuthorize');
    for (const method of ['inquiryPayment', 'cancel', ...(card ? ['capture'] : []), 'refund']) {
        if (full) methods.push(method);
    }
    if (full) methods.push('inquiryRefund');
    if (full) {
        methods.push(card ? 'notifyPayment' : 'notifyOnlineBankPayment');
        if (card) methods.push('notifyCapture');
        methods.push('notifyRefund');
    }
    let threeDS = 'none';
    if (two) {
        threeDS = 'two';
    } else if (card) {
        threeDS = 'one';
    }
    const spec = identify({schemaVersion: 1, groupId: 'com.example', paymentType: card ? 'card' : 'non-card',
        threeDS, spi: methods, security: {}}, name);
    for (const method of methods) {
        const directions = method.startsWith('notify') ? ['notification'] : ['request', 'response'];
        spec.security[method] = {};
        for (const direction of directions) {
            spec.security[method][direction] = noneSteps(direction);
        }
    }
    const config = path.join(root, `${name}.json`);
    fs.writeFileSync(config, JSON.stringify(spec));
    const output = path.join(root, name);
    const generated = aci(`init-${name}`, ['init', '--config', config, '--output', output, '--json']);
    const report = JSON.parse(generated.stdout);
    assert.deepEqual(report.methods, methods);
    const spi = fs.readFileSync(path.join(output, mainJavaRoot(spec), 'spi/ChannelPaymentService.java'), 'utf8');
    assert.equal(spi.includes('authenticateAuthorize('), two);
    assert.equal(spi.includes('capture('), card && full);
    const refundFile = path.join(output, mainJavaRoot(spec), 'spi/ChannelRefundService.java');
    assert.equal(fs.existsSync(refundFile), full);
    if (full) {
        const refund = fs.readFileSync(refundFile, 'utf8');
        assert.match(refund, /RefundResponse refund\(/);
        assert.match(refund, /InquiryRefundResponse inquiryRefund\(/);
        assert.match(refund, /List<ChannelApiExtension</);
    }
    assert.equal(fs.existsSync(path.join(output, mainJavaRoot(spec), 'customize/api/PayApiCustomization.java')), !card);
    run(`compile-${name}`, maven, ['-B', '-Dtest=GeneratedStructureTest,TemplateRuntimeTest,*SecurityContractTest', 'test'], output);
    return output;
}

interactive('card-two', true, true, true);
interactive('card-one', true, false, false);
const nonCard = interactive('non-card', false, false, true);

// Compile the new contracts against the real SDK, including both typed notification interfaces.
const addedMethods = ['consult', 'applyToken', 'revoke', 'notifyVaulting', 'notifyDispute'];
for (const [name, legacy, demonstrationSecurity] of [
    ['card-spi-contracts', true, false], ['vault-dispute-only', false, true]
]) {
    const methods = [...(legacy ? ['pay', 'authenticateAuthorize', 'cancel', 'capture', 'inquiryPayment',
        'refund', 'inquiryRefund', 'notifyPayment', 'notifyOnlineBankPayment', 'notifyCapture', 'notifyRefund', 'initPayment', 'authorize'] : []), ...(legacy ? ['notifyDispute'] : addedMethods)];
    const spec = identify({schemaVersion: 1, groupId: 'com.example', paymentType: legacy ? 'card' : 'non-card',
        threeDS: legacy ? 'two' : 'none', spi: methods,
        securityFeatures: {signature: demonstrationSecurity, encryption: demonstrationSecurity}}, name);
    const config = path.join(root, `${name}.json`);
    fs.writeFileSync(config, JSON.stringify(spec));
    const output = path.join(root, name);
    const generated = JSON.parse(aci(`init-${name}`, ['init', '--config', config, '--output', output, '--json']).stdout);
    assert.equal(generated.sdkVersion, '1.5.5');
    assert.deepEqual(generated.methods, methods);
    for (const service of ['VaultService', 'VaultNotificationService', 'DisputeNotificationService']) {
        assert.equal(fs.existsSync(path.join(output, mainJavaRoot(spec), `spi/Channel${service}.java`)), !legacy || service === 'DisputeNotificationService');
    }
    for (const service of ['PaymentService', 'RefundService', 'NotificationService']) {
        assert.equal(fs.existsSync(path.join(output, mainJavaRoot(spec), `spi/Channel${service}.java`)), legacy);
    }
    if (!legacy) assert.match(fs.readFileSync(path.join(output, mainJavaRoot(spec), 'spi/ChannelVaultNotificationService.java'), 'utf8'),
        /NotifyResponse notifyVaulting\(VaultingNotifyRequest request\)/);
    assert.match(fs.readFileSync(path.join(output, mainJavaRoot(spec), 'spi/ChannelDisputeNotificationService.java'), 'utf8'),
        /NotifyResponse notifyDispute\(DisputeNotifyRequest request\)/);
    run(`compile-${name}`, maven, ['-B', '-Dtest=GeneratedStructureTest,TemplateRuntimeTest,*SecurityContractTest', 'test'], output);
}

// Payment methods compile independently, without enabling an unselected pay capability.
for (const [name, methods, threeDS, paymentType] of [
    ['initialization-only', ['initPayment'], 'two', 'card'],
    ['authorization-only', ['authorize'], 'two', 'card'],
    ['two-stage-card', ['initPayment', 'authenticateAuthorize'], 'two', 'card'],
    ['capture-only', ['capture'], 'none', 'non-card'],
    ['non-card-authorization', ['authorize'], 'none', 'non-card']
]) {
    const spec = identify({schemaVersion: 1, groupId: 'com.example', paymentType, threeDS,
        spi: methods, securityFeatures: {signature: false, encryption: false}}, name);
    const config = path.join(root, `${name}.json`);
    fs.writeFileSync(config, JSON.stringify(spec));
    const output = path.join(root, name);
    const report = JSON.parse(aci(`init-${name}`, ['init', '--config', config, '--output', output, '--json']).stdout);
    assert.deepEqual(report.methods, methods);
    const service = fs.readFileSync(path.join(output, mainJavaRoot(spec), 'spi/ChannelPaymentService.java'), 'utf8');
    assert.doesNotMatch(service, /PayResponse pay\(|spi\.payment\.request\.PayRequest;/);
    assert(!fs.existsSync(path.join(output, 'src/test/resources/scenarios/pay')));
    run(`compile-${name}`, maven, ['-B', '-Dtest=GeneratedStructureTest,TemplateRuntimeTest,*SecurityContractTest', 'test'], output);
}

// Confirmed field mappings compile against actual SDK types and execute independently of result rules.
const mappingRow = (aisField, institutionField, type, required = true) => ({aisField, institutionField, type, required});
const mappingSpec = {schemaVersion: 1, groupId: 'com.example', artifactId: 'mapping-adapter',
    packageName: 'com.example.adapter', channelCode: 'mapping', paymentType: 'non-card', spi: ['pay', 'inquiryPayment', 'notifyPayment'],
    securityFeatures: {signature: false, encryption: false}, fieldMappings: {
        pay: {
            request: [mappingRow('paymentRequestId', 'ref', 'string'), mappingRow('paymentAmount.value', 'amount.value', 'integer'),
                mappingRow('paymentAmount.currency', 'amount.currency', 'string'),
                mappingRow('order.goods[].goodsName', 'basket.items[].name', 'string'),
                mappingRow('order.goods[].goodsQuantity', 'basket.items[].quantity', 'integer', false),
                mappingRow('order.goods[].goodsUnitAmount.value', 'basket.items[].unit.cents', 'integer', false)],
            response: [mappingRow('paymentId', 'record.id', 'string'), mappingRow('paymentAmount.value', 'record.amount', 'integer'),
                mappingRow('paymentAmount.currency', 'record.currency', 'string', false)],
        },
        inquiryPayment: {response: [
            mappingRow('normalUrl', 'record.redirect', 'string', false),
            mappingRow('transactions[].transactionId', 'record.entries[].id', 'string'),
            mappingRow('transactions[].transactionType', 'record.entries[].type', 'string', false),
            mappingRow('transactions[].transactionAmount.value', 'record.entries[].amount.cents', 'integer', false),
        ]},
        notifyPayment: {response: [mappingRow('paymentId', 'object.id', 'string'), mappingRow('paymentAmount.value', 'object.amount', 'integer')]},
    }};
const mappingWorkspace = path.join(root, 'mapping-workspace');
fs.mkdirSync(mappingWorkspace);
const mappingConfig = path.join(mappingWorkspace, 'mapping.json');
const mappingProject = path.join(mappingWorkspace, 'mapping');
fs.writeFileSync(mappingConfig, JSON.stringify(mappingSpec));
aci('init-declared-field-mapping', ['init', '--config', mappingConfig, '--output', mappingProject, '--json']);
fs.copyFileSync(path.join(cliRoot, 'src/test/fixtures/DeclaredFieldMappingTest.java'),
    path.join(mappingProject, 'src/test/java/com/example/adapter/DeclaredFieldMappingTest.java'));
run('test-declared-field-mapping', maven, ['-B', '-Dtest=DeclaredFieldMappingTest', 'test'], mappingProject);

// Two feature choices create platform examples without selecting institution algorithms.
for (const [name, signature, encryption] of [
    ['signature-demo', true, false],
    ['cipher-demo', false, true],
    ['combined-demo', true, true],
    ['no-security-demo', false, false]
]) {
    const spec = identify({schemaVersion: 1, groupId: 'com.example', paymentType: 'non-card',
        threeDS: 'none', spi: ['pay', 'refund', 'inquiryRefund', 'notifyPayment', 'notifyRefund'],
        securityFeatures: {signature, encryption}}, name);
    const config = path.join(root, `${name}.json`);
    fs.writeFileSync(config, JSON.stringify(spec));
    const output = path.join(root, name);
    aci(`generate-${name}`, ['init', '--config', config, '--output', output, '--json']);
    const normalized = JSON.parse(fs.readFileSync(path.join(output, 'adapter-spec.json'), 'utf8'));
    for (const directions of Object.values(normalized.security)) {
        for (const steps of Object.values(directions)) {
            for (const step of steps) {
                const enabled = ['sign', 'verify'].includes(step.operation) ? signature : encryption;
                assert.equal(step.implementation, enabled ? 'demo' : 'none');
                assert.equal(step.algorithm, null);
            }
        }
    }
    const source = fs.readFileSync(path.join(output,
        mainJavaRoot(spec), 'customize/security/ChannelSecurityCustomization.java'), 'utf8');
    assert.equal(source.includes('platform.sign('), signature);
    assert.equal(source.includes('platform.verify('), signature);
    assert.equal(source.includes('platform.encrypt('), encryption);
    assert.equal(source.includes('platform.decrypt('), encryption);
    run(`compile-${name}`, maven, ['-B', '-Dtest=GeneratedStructureTest,TemplateRuntimeTest,*SecurityContractTest', 'test'], output);
    // Saved configuration must be accepted again after feature expansion, not contain conflicting inputs.
    const repeated = identify(normalized, `${name}-repeat`);
    repeated.sdkJar = sdkJar;
    repeated.sdkPom = sdkPom;
    const repeatConfig = path.join(root, `${name}-repeat.json`);
    fs.writeFileSync(repeatConfig, JSON.stringify(repeated));
    aci(`revalidate-${name}`, ['init', '--config', repeatConfig,
        '--output', path.join(root, `${name}-repeat`), '--dry-run', '--json']);
}

const noTerminalOutput = path.join(root, 'no-terminal');
const noTerminal = aci('reject-piped-interaction', ['init', '--output', noTerminalOutput, '--json'], '', 2);
assert.match(JSON.parse(noTerminal.stdout).error, /--config/);
assert(!fs.existsSync(noTerminalOutput));

// A protocol-unimplemented project must fail full packaging, not silently skip its delivery tests.
const rejectedPackage = aci('package-unimplemented', ['package', '--project', nonCard, '--json'], undefined, 5);
assert.equal(JSON.parse(rejectedPackage.stdout).exitCode, 5);

// Render and compile all four platform security calls and custom queryKey hooks against the real SDK.
const secure = JSON.parse(fs.readFileSync(path.join(nonCard, 'adapter-spec.json')));
identify(secure, 'secure');
secure.sdkJar = sdkJar;
secure.sdkPom = sdkPom;
secure.spi = ['pay', 'notifyPayment'];
secure.security = {
    pay: {request: noneSteps('request'), response: noneSteps('response')},
    notifyPayment: {notification: noneSteps('notification')}
};
for (const direction of ['request', 'response']) {
    for (const step of secure.security.pay[direction]) {
        step.implementation = 'platform';
        if (step.operation === 'sign' || step.operation === 'verify') {
            step.algorithm = 'HMAC_SHA256_BASE64';
        } else {
            step.algorithm = 'AES'; step.cipherType = 'SYMMETRIC';
            step.parameters = {mode: 'GCM', padding: 'NoPadding', tagBitLength: 128};
        }
    }
}
secure.security.notifyPayment.notification[0] = {
    operation: 'verify', implementation: 'adapter', keyAlgorithm: 'HMAC_SHA256_BASE64', rule: 'synthetic-custom-verify'
};
const secureConfig = path.join(root, 'secure.json');
fs.writeFileSync(secureConfig, JSON.stringify(secure, null, 2));
aci('secure-dry-run', ['init', '--config', secureConfig, '--output', path.join(root, 'secure'), '--dry-run', '--json']);
assert(!fs.existsSync(path.join(root, 'secure')));
aci('secure-generate', ['init', '--config', secureConfig, '--output', path.join(root, 'secure'), '--json']);
run('compile-secure', maven, ['-B', '-Dtest=GeneratedStructureTest,TemplateRuntimeTest,*SecurityContractTest', 'test'], path.join(root, 'secure'));

// Exercise reversed operation ordering and each custom key purpose without implementing crypto.
const reversed = JSON.parse(JSON.stringify(secure));
identify(reversed, 'reversed');
reversed.security.pay.request.reverse();
reversed.security.pay.response.reverse();
const reversedConfig = path.join(root, 'reversed.json');
fs.writeFileSync(reversedConfig, JSON.stringify(reversed, null, 2));
aci('reversed-generate', ['init', '--config', reversedConfig, '--output', path.join(root, 'reversed'), '--json']);
run('test-reversed-security', maven, ['-B', '-Dtest=*SecurityContractTest', 'test'], path.join(root, 'reversed'));
const custom = JSON.parse(JSON.stringify(secure));
identify(custom, 'custom');
for (const directions of Object.values(custom.security)) {
    for (const steps of Object.values(directions)) {
        for (const step of steps) {
            step.implementation = 'adapter';
            step.keyAlgorithm = ['sign', 'verify'].includes(step.operation) ? 'HMAC_SHA256_BASE64' : 'AES';
            delete step.algorithm;
            delete step.cipherType;
            delete step.parameters;
        }
    }
}
const customConfig = path.join(root, 'custom.json');
fs.writeFileSync(customConfig, JSON.stringify(custom, null, 2));
aci('custom-generate', ['init', '--config', customConfig, '--output', path.join(root, 'custom'), '--json']);
run('test-custom-security', maven, ['-B', '-Dtest=*SecurityContractTest', 'test'], path.join(root, 'custom'));

// A deterministic synthetic protocol completes one generated adapter. This is not an institution implementation.
const delivery = {...secure, artifactId: 'synthetic-adapter', packageName: 'com.example.adapter',
    channelCode: 'example', spi: ['pay', 'notifyPayment'], security: {
    pay: {request: noneSteps('request'), response: noneSteps('response')},
    notifyPayment: {notification: noneSteps('notification')}
}};
delivery.security.pay.request[0] = {operation: 'sign', implementation: 'platform', algorithm: 'HMAC_SHA256_BASE64', rule: 'synthetic-sign'};
delivery.security.pay.response[0] = {operation: 'verify', implementation: 'platform', algorithm: 'HMAC_SHA256_BASE64', rule: 'synthetic-verify'};
const deliveryConfig = path.join(root, 'delivery.json');
fs.writeFileSync(deliveryConfig, JSON.stringify(delivery, null, 2));
const deliveryProject = path.join(root, 'delivery');
aci('delivery-generate', ['init', '--spi-only', '--config', deliveryConfig, '--output', deliveryProject, '--json']);
const changes = JSON.parse(aci('delivery-implement', ['implement', '--project', deliveryProject, '--json']).stdout);
assert.equal(changes.status, 'sources-written');
assert.equal(changes.deliveryVerified, false);
assert.equal(changes.project, fs.realpathSync(deliveryProject));
assert(!fs.existsSync(path.join(deliveryProject, 'target/aci-reference')));
const fixtures = path.join(cliRoot, 'src/test/fixtures');
const generatedDeliveryTest = path.join(deliveryProject, 'src/test/java/com/example/adapter/PayDeliveryTest.java');
const generatedDeliverySource = fs.readFileSync(generatedDeliveryTest, 'utf8');
assert.match(generatedDeliverySource, /selectedSpiMatchesConfirmedProtocol/);
// Keep the actual generated delivery test. Only complete its application hooks and independent fixture inputs.
const protocolRoot = 'src/main/java/com/example/adapter/customize/';
for (const [source, target] of [
    ['ChannelPaymentService.java', 'api/PayApiCustomization.java'],
    ['ChannelNotificationService.java', 'api/NotifyPaymentApiCustomization.java'],
    ['PayV9ApiCustomization.java', 'api/PayV9ApiCustomization.java'],
    ['ChannelSecurityCustomization.java', 'security/ChannelSecurityCustomization.java'],
    ['ChannelTransportCustomization.java', 'transport/ChannelTransportCustomization.java'],
]) {
    fs.copyFileSync(path.join(fixtures, source), path.join(deliveryProject, protocolRoot, target));
}
const scenario = path.join(deliveryProject, 'src/test/resources/scenarios/pay');
for (const name of fs.readdirSync(path.join(fixtures, 'scenarios/pay'))) {
    fs.copyFileSync(path.join(fixtures, 'scenarios/pay', name), path.join(scenario, name));
}
const notificationScenario = path.join(deliveryProject, 'src/test/resources/scenarios/notifyPayment');
for (const name of fs.readdirSync(path.join(fixtures, 'scenarios/notifyPayment'))) {
    fs.copyFileSync(path.join(fixtures, 'scenarios/notifyPayment', name), path.join(notificationScenario, name));
}
const packaged = aci('package-synthetic', ['package', '--project', deliveryProject, '--json']);
assert.equal(JSON.parse(packaged.stdout).status, 'verified-locally');
const deliveryReport = path.join(deliveryProject, 'target/surefire-reports/TEST-com.example.adapter.PayDeliveryTest.xml');
assert.match(fs.readFileSync(deliveryReport, 'utf8'), /name="selectedSpiMatchesConfirmedProtocol case=success"/);
assert.match(fs.readFileSync(deliveryReport, 'utf8'), /name="selectedSpiMatchesConfirmedProtocol case=v9-dynamic"/);
assert.match(fs.readFileSync(deliveryReport, 'utf8'), /name="selectedSpiMatchesConfirmedProtocol case=invalid-signature"/);
assert.match(fs.readFileSync(deliveryReport, 'utf8'), /name="selectedSpiMatchesConfirmedProtocol case=business-rejected"/);
fs.copyFileSync(deliveryReport, path.join(root, 'package-synthetic.generated-delivery.xml'));
const notificationReport = path.join(deliveryProject, 'target/surefire-reports/TEST-com.example.adapter.NotifyPaymentDeliveryTest.xml');
assert.match(fs.readFileSync(notificationReport, 'utf8'), /name="selectedSpiMatchesConfirmedProtocol case=success"/);
assert.match(fs.readFileSync(notificationReport, 'utf8'), /name="selectedSpiMatchesConfirmedProtocol case=invalid-payload"/);

// Mutation checks prove that the generated assertions execute; an unrelated build failure is not enough.
function rejectChangedFixture(name, file, changed, expectedFailure, report = deliveryReport) {
    const original = fs.readFileSync(file);
    try {
        fs.writeFileSync(file, JSON.stringify(changed, null, 2));
        const rejected = aci(name, ['package', '--project', deliveryProject, '--json'], undefined, 5);
        assert.equal(JSON.parse(rejected.stdout).exitCode, 5);
        const evidence = fs.readFileSync(report, 'utf8');
        assert.match(evidence, /<testsuite\b[^>]*(?:failures|errors)="[1-9]\d*"/);
        assert(expectedFailure.test(evidence), `${name}: missing expected named-test failure ${expectedFailure}`);
        fs.copyFileSync(report, path.join(root, `${name}.generated-delivery.xml`));
    } finally {
        fs.writeFileSync(file, original);
    }
}

const securityFixture = JSON.parse(fs.readFileSync(path.join(scenario, 'success.json'), 'utf8'));
securityFixture.security.responseVerify.request.content = 'deliberately-wrong-independent-canonical-text';
rejectChangedFixture('reject-wrong-security-expectation', path.join(scenario, 'success.json'),
    securityFixture, /Synthetic response verification failed/);
const dynamicFixtureFile = path.join(scenario, 'v9-dynamic.json');
const requestFixture = JSON.parse(fs.readFileSync(dynamicFixtureFile, 'utf8'));
requestFixture.expectedRequest.pathParameters = {reference: 'synthetic-wrong-path'};
rejectChangedFixture('reject-wrong-path-expectation', dynamicFixtureFile,
    requestFixture, /synthetic-wrong-path/);
const contextFixture = JSON.parse(fs.readFileSync(path.join(scenario, 'success.json'), 'utf8'));
contextFixture.context.merchantId = 'synthetic-wrong-context-merchant';
rejectChangedFixture('reject-wrong-context-identity', path.join(scenario, 'success.json'),
    contextFixture, /pay\/success: request.headers/);
const notificationFixture = JSON.parse(fs.readFileSync(path.join(notificationScenario, 'success.json'), 'utf8'));
notificationFixture.expectedResult.transparentInfo = '{"extension":"synthetic-wrong-extension"}';
rejectChangedFixture('reject-wrong-notification-extension', path.join(notificationScenario, 'success.json'),
    notificationFixture, /synthetic-wrong-extension/, notificationReport);
const mappingFixture = JSON.parse(fs.readFileSync(path.join(scenario, 'success.json'), 'utf8'));
mappingFixture.resultCode[0].request.channelResultCode = 'wrong-institution-code';
rejectChangedFixture('reject-wrong-result-code-expectation', path.join(scenario, 'success.json'),
    mappingFixture, /pay\/success: result/);
const malformedFailure = JSON.parse(fs.readFileSync(path.join(scenario, 'invalid-signature.json'), 'utf8'));
malformedFailure.http.response.statusCode = 'not-a-status-code';
rejectChangedFixture('reject-malformed-failure-case', path.join(scenario, 'invalid-signature.json'),
    malformedFailure, /response.statusCode must be an integer/);
const unfinishedFailure = JSON.parse(fs.readFileSync(path.join(scenario, 'missing-required-field.json'), 'utf8'));
unfinishedFailure.expectedException.type = 'UnsupportedOperationException';
rejectChangedFixture('reject-unfinished-hook-as-expected-failure', path.join(scenario, 'missing-required-field.json'),
    unfinishedFailure, /Unsupported exception type: UnsupportedOperationException/);

// Mutate actual application code as well as fixture expectations. Each regression must fail a named delivery test.
function discardPreviousTestReport(report, project) {
    assert(project.startsWith(root + path.sep), 'Test reports must belong to this temporary verification workspace');
    assert.equal(path.dirname(report), path.join(project, 'target/surefire-reports'));
    assert.match(path.basename(report), /^TEST-[A-Za-z0-9_.]+\.xml$/);
    // Remove only this expected temporary XML, never an entire report directory or project.
    // A compilation failure cannot borrow the previous mutation's named-test failure evidence.
    if (fs.existsSync(report)) fs.unlinkSync(report);
}

function rejectChangedImplementation(name, file, change, expectedFailure) {
    const original = fs.readFileSync(file, 'utf8');
    const changed = change(original);
    assert.notEqual(changed, original, `${name}: mutation must change the real implementation`);
    try {
        fs.writeFileSync(file, changed);
        discardPreviousTestReport(deliveryReport, deliveryProject);
        run(name, maven, ['-B', '-Dtest=PayDeliveryTest', 'test'], deliveryProject, undefined, 1);
        const evidence = fs.readFileSync(deliveryReport, 'utf8');
        assert.match(evidence, /name="selectedSpiMatchesConfirmedProtocol case=/);
        assert.match(evidence, /<testsuite\b[^>]*(?:failures|errors)="[1-9]\d*"/);
        assert(expectedFailure.test(evidence), `${name}: missing expected named-test failure ${expectedFailure}`);
        fs.copyFileSync(deliveryReport, path.join(root, `${name}.generated-delivery.xml`));
    } finally {
        fs.writeFileSync(file, original);
    }
}
const deliveryPayment = path.join(deliveryProject, protocolRoot, 'api/PayApiCustomization.java');
const deliverySecurity = path.join(deliveryProject, 'src/main/java/com/example/adapter/customize/security/ChannelSecurityCustomization.java');
rejectChangedImplementation('reject-hardcoded-amount', deliveryPayment,
    source => source.replace('body.put("amount", request.getPaymentAmount().getValue());', 'body.put("amount", "1250");'),
    /pay\/second-merchant/);
rejectChangedImplementation('reject-ignored-verification', deliverySecurity,
    source => source.replace('if (!platform.verify(request)) {', 'if (false && !platform.verify(request)) {'),
    /Expected a business exception but invocation returned/);
rejectChangedImplementation('reject-extra-result-code-call', deliveryPayment,
    source => source.replace('JSONObject payload = JSONObject.parseObject(response.getBody());',
        'resultCodes.mapping(request.getChannelCode(), "UNEXPECTED", "Extra mapping", ResultCodeApi.PAY.getCode());\n'
        + '                        JSONObject payload = JSONObject.parseObject(response.getBody());'),
    /No interactions wanted/);
const deliveryTemplate = path.join(deliveryProject, 'src/main/java/com/example/adapter/template/ChannelInvocationTemplate.java');
const fixedSend = 'platformHttpService.executeFixedUrl(request, httpRequest)';
rejectChangedImplementation('reject-extra-http-call', deliveryTemplate,
    source => source.replace(': ' + fixedSend + ';',
        ': ' + fixedSend + ';\n        if (!dynamic) {\n            ' + fixedSend + ';\n        }'),
    /Wanted 1 time/);
rejectChangedImplementation('reject-wrong-header-restored-after-call', deliveryTemplate,
    source => source.replace(': ' + fixedSend + ';',
        ': sendWithWrongHeader(request, httpRequest);').replace('    private static boolean hasPathPlaceholder',
        '    private HttpResponse sendWithWrongHeader(BaseChannelRequest request, HttpRequest httpRequest) {\n'
        + '        String original = httpRequest.getHeaders().put("Signature", "incorrect-at-call-time");\n'
        + '        try {\n'
        + '            return ' + fixedSend + ';\n'
        + '        } finally {\n'
        + '            httpRequest.getHeaders().put("Signature", original);\n'
        + '        }\n'
        + '    }\n\n'
        + '    private static boolean hasPathPlaceholder'),
    /request.headers/);
rejectChangedImplementation('reject-unfinished-hook-implementation', deliveryPayment,
    source => source.replace('throw new IllegalArgumentException("paymentRequestId required");',
        'throw new UnsupportedOperationException("paymentRequestId required");'),
    /unfinished code cannot satisfy a failure case/);
assert.equal(fs.readFileSync(generatedDeliveryTest, 'utf8'), generatedDeliverySource,
    'Never replace generated delivery assertions with a maintainer-written test');
const restored = aci('package-synthetic-restored', ['package', '--project', deliveryProject, '--json']);
assert.equal(JSON.parse(restored.stdout).status, 'verified-locally');
fs.copyFileSync(deliveryReport, path.join(root, 'package-synthetic-restored.generated-delivery.xml'));

// Complete only the generated protocol hooks, keeping the actual wrappers and every generated test.
// Fake platform computation proves delegation/control flow, not institution crypto compatibility.
const completedDemo = identify({schemaVersion: 1, groupId: 'com.example', paymentType: 'non-card',
    threeDS: 'none', spi: ['pay'], securityFeatures: {signature: true, encryption: true},
    sdkJar, sdkPom}, 'completed-demo');
const completedDemoConfig = path.join(root, 'completed-demo.json');
fs.writeFileSync(completedDemoConfig, JSON.stringify(completedDemo));
const completedDemoProject = path.join(root, 'completed-demo');
aci('completed-demo-generate', ['init', '--config', completedDemoConfig, '--output', completedDemoProject, '--json']);
const completedMainRoot = path.join(completedDemoProject, mainJavaRoot(completedDemo));
const completedTestRoot = path.join(completedDemoProject, 'src/test/java', completedDemo.packageName.replaceAll('.', '/'));
const preservedDemoTests = new Map(fs.readdirSync(completedTestRoot)
    .map(name => [name, fs.readFileSync(path.join(completedTestRoot, name), 'utf8')]));

function completeHook(source, declaration, lines) {
    const start = source.indexOf(declaration);
    assert(start >= 0, `Missing generated hook: ${declaration}`);
    assert.equal(source.indexOf(declaration, start + declaration.length), -1, 'Hook must be unique');
    const end = source.indexOf('\n    }', start);
    assert(end > start, `Missing hook boundary: ${declaration}`);
    return source.slice(0, start) + declaration + '\n' + lines.map(line => `        ${line}`).join('\n') + source.slice(end);
}

const completedSecurityFile = path.join(completedMainRoot, 'customize/security/ChannelSecurityCustomization.java');
let completedSecurity = fs.readFileSync(completedSecurityFile, 'utf8');
completedSecurity = completeHook(completedSecurity,
    'protected SecuritySignRequest buildPayRequestSign(ChannelOutboundRequest message) {', [
        'SecuritySignRequest request = new SecuritySignRequest();',
        'request.setContent(message.getBody().toJSONString());',
        'request.setAlgorithm(SecuritySignAlgorithm.HMAC_SHA256_BASE64);',
        'return request;'
    ]);
completedSecurity = completeHook(completedSecurity,
    'protected void applyPayRequestSign(ChannelOutboundRequest message, String result) {', [
        'message.putHeader("Signature", result);'
    ]);
const cipherParameters = [
    'SecurityCipherParameters parameters = new SecurityCipherParameters();',
    'parameters.setMode(SecurityCipherMode.GCM);',
    'parameters.setPadding(SecurityCipherPadding.NoPadding);',
    'parameters.setTagBitLength(128);',
    '// Synthetic fixture values only; no crypto executes and these are not production defaults.',
    'parameters.setIvBase64("synthetic-independent-test-iv");',
    'parameters.setAad("synthetic-independent-test-aad");',
    'request.setParameters(parameters);'
];
completedSecurity = completeHook(completedSecurity,
    'protected SecurityEncryptRequest buildPayRequestEncrypt(ChannelOutboundRequest message) {', [
        'SecurityEncryptRequest request = new SecurityEncryptRequest();',
        'request.setContent(message.getBody().toJSONString());',
        'request.setAlgorithm(SecurityCipherAlgorithm.AES);',
        'request.setCipherType(SecurityCipherType.SYMMETRIC);',
        ...cipherParameters,
        'return request;'
    ]);
completedSecurity = completeHook(completedSecurity,
    'protected void applyPayRequestEncrypt(ChannelOutboundRequest message, String result) {', [
        'com.alibaba.fastjson.JSONObject envelope = new com.alibaba.fastjson.JSONObject();',
        'envelope.put("ciphertext", result);',
        'message.setBody(envelope);'
    ]);
completedSecurity = completeHook(completedSecurity,
    'protected SecurityVerifyRequest buildPayResponseVerify(InboundChannelMessage message, String plainBody) {', [
        'SecurityVerifyRequest request = new SecurityVerifyRequest();',
        'request.setContent(plainBody);',
        'request.setSignature(message.getHeader("Signature"));',
        'request.setAlgorithm(SecuritySignAlgorithm.HMAC_SHA256_BASE64);',
        'return request;'
    ]);
completedSecurity = completeHook(completedSecurity,
    'protected SecurityDecryptRequest buildPayResponseDecrypt(InboundChannelMessage message, String plainBody) {', [
        'SecurityDecryptRequest request = new SecurityDecryptRequest();',
        'request.setCiphertext(com.alibaba.fastjson.JSONObject.parseObject(plainBody).getString("ciphertext"));',
        'request.setAlgorithm(SecurityCipherAlgorithm.AES);',
        'request.setCipherType(SecurityCipherType.SYMMETRIC);',
        ...cipherParameters,
        'return request;'
    ]);
fs.writeFileSync(completedSecurityFile, completedSecurity);

// A private mapping helper and supported platform dependency are valid implementation details.
const completedPaymentFile = path.join(completedMainRoot, 'customize/api/PayApiCustomization.java');
let completedPayment = fs.readFileSync(path.join(fixtures, 'ChannelPaymentService.java'), 'utf8')
    .replaceAll('com.example.adapter', completedDemo.packageName)
    .replace('body.put("reference", request.getPaymentRequestId());', 'body.put("reference", reference(request));');
const helper = '\n    private String reference(PayRequest request) {\n'
    + '        return request.getPaymentRequestId();\n    }\n';
completedPayment = completedPayment.slice(0, completedPayment.lastIndexOf('}')) + helper + '}\n';
fs.writeFileSync(completedPaymentFile, completedPayment);

const completedScenario = path.join(completedDemoProject, 'src/test/resources/scenarios/pay');
const demoCase = JSON.parse(fs.readFileSync(path.join(fixtures, 'scenarios/pay/success.json'), 'utf8'));
const demoRawResponse = '{"ciphertext":"synthetic-response-ciphertext"}';
const demoPlainRequest = demoCase.expectedRequest.body;
const demoPlainResponse = demoCase.http.response.body;
demoCase.context.channelCode = completedDemo.channelCode;
demoCase.resultCode[0].request.channelCode = completedDemo.channelCode;
demoCase.http.response.body = demoRawResponse;
demoCase.expectedRequest.body = '{"ciphertext":"synthetic-request-ciphertext"}';
const demoCipherParameters = {mode: 'GCM', padding: 'NoPadding', tagBitLength: 128,
    ivBase64: 'synthetic-independent-test-iv', aad: 'synthetic-independent-test-aad'};
demoCase.security = {
    requestSign: {calls: 1, request: {merchantId: 'synthetic-merchant', algorithm: 'HMAC_SHA256_BASE64',
        content: demoPlainRequest}, result: 'synthetic-signature'},
    requestEncrypt: {calls: 1, request: {merchantId: 'synthetic-merchant', algorithm: 'AES', cipherType: 'SYMMETRIC',
        content: demoPlainRequest, parameters: demoCipherParameters}, result: 'synthetic-request-ciphertext'},
    responseVerify: {calls: 1, request: {merchantId: 'synthetic-merchant', algorithm: 'HMAC_SHA256_BASE64',
        content: demoRawResponse, signature: 'synthetic-response-signature'}, result: true},
    responseDecrypt: {calls: 1, request: {merchantId: 'synthetic-merchant', algorithm: 'AES', cipherType: 'SYMMETRIC',
        ciphertext: 'synthetic-response-ciphertext', parameters: demoCipherParameters}, result: demoPlainResponse}
};
fs.writeFileSync(path.join(completedScenario, 'success.json'), JSON.stringify(demoCase, null, 2));
run('test-completed-demo-all', maven, ['-B', 'test'], completedDemoProject);
const completedStructureReport = path.join(completedDemoProject, 'target/surefire-reports',
    `TEST-${completedDemo.packageName}.GeneratedStructureTest.xml`);
assert.match(fs.readFileSync(completedStructureReport, 'utf8'), /failures="0"/);
for (const [name, source] of preservedDemoTests) {
    assert.equal(fs.readFileSync(path.join(completedTestRoot, name), 'utf8'), source,
        'Completing hooks/dependencies must not require changing generated test assertions');
}

// An unselected but correctly typed SDK override still fails the selected-SPI contract.
const extraSpi = '\n    @Override\n'
    + '    public com.alipay.iacqintegrationhub.channel.sdk.spi.payment.response.CancelResponse cancel(\n'
    + '            com.alipay.iacqintegrationhub.channel.sdk.spi.payment.request.CancelRequest request) {\n'
    + '        return null;\n    }\n';
const completedSpiFile = path.join(completedMainRoot, 'spi/ChannelPaymentService.java');
const completedSpi = fs.readFileSync(completedSpiFile, 'utf8');
try {
    fs.writeFileSync(completedSpiFile,
        completedSpi.slice(0, completedSpi.lastIndexOf('}')) + extraSpi + '}\n');
    discardPreviousTestReport(completedStructureReport, completedDemoProject);
    run('reject-extra-spi-override', maven, ['-B', '-Dtest=GeneratedStructureTest', 'test'], completedDemoProject, undefined, 1);
    const extraSpiEvidence = fs.readFileSync(completedStructureReport, 'utf8');
    assert.match(extraSpiEvidence, /Missing, extra or incorrectly typed SPI overrides/);
    assert.match(extraSpiEvidence, /cancel\(/);
    fs.copyFileSync(completedStructureReport, path.join(root, 'reject-extra-spi-override.generated-structure.xml'));
} finally {
    fs.writeFileSync(completedSpiFile, completedSpi);
}
run('test-completed-demo-restored', maven, ['-B', 'test'], completedDemoProject);

aci('reject-existing', ['init', '--config', secureConfig, '--output', deliveryProject, '--json'], undefined, 4);
const invalid = {...secure, sdkVersion: '1.5.1'};
fs.writeFileSync(path.join(root, 'invalid.json'), JSON.stringify(invalid));
aci('reject-sdk-version', ['init', '--config', path.join(root, 'invalid.json'), '--output', path.join(root, 'invalid'), '--json'], undefined, 3);
fs.writeFileSync(path.join(root, 'verification.json'), JSON.stringify({root, results}, null, 2));
console.log(`All checks passed. Evidence: ${root}/verification.json`);
