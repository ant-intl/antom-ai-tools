import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { queryContracts } from './aci-contract.mjs';
import { loadContracts } from './workbench-contracts.mjs';

const cli = fileURLToPath(new URL('./aci-contract.mjs', import.meta.url));
const field = (model, name) => model.fields.find(item => item.name === name);

test('CLI lists business signatures and preserves SDK-only availability', async () => {
  const processResult = spawnSync(process.execPath, [cli], { encoding: 'utf8' });
  assert.equal(processResult.status, 0, processResult.stderr);
  const list = JSON.parse(processResult.stdout);
  const catalog = await loadContracts();
  assert.equal(list.sdkVersion, catalog.sdkVersion);
  assert.deepEqual(list.methods.map(item => item.id), catalog.methods.map(item => item.id));
  assert.equal(list.methods.find(item => item.id === 'notifyReceivePayment').availability, 'sdk_only');
  assert.equal(list.methods.find(item => item.id === 'pay').signature, 'PayResponse pay(PayRequest request)');
  assert.ok(list.methods.every(item => item.service && !item.request && !item.mappingFields));
});

test('project scope uses only the selected SPI names and never outputs manifest data', async () => {
  const reads = [];
  const read = async (file, encoding) => {
    reads.push([file, encoding]);
    return JSON.stringify({ spi: ['pay', 'notifyPayment'], channelCode: 'private-sample', unrelated: 'private-sample' });
  };
  const args = ['--project', 'private-sample'];
  const list = await queryContracts(args, read);
  assert.deepEqual(reads, [[path.join('private-sample', 'adapter-spec.json'), 'utf8']]);
  assert.deepEqual(list.methods.map(item => item.id), ['pay', 'notifyPayment']);
  const detail = await queryContracts([...args, '--spi', 'notifyPayment'], read);
  assert.equal(detail.response.name, 'PaymentNotifyRequest');
  assert.doesNotMatch(JSON.stringify([list, detail]), /private-sample/);
  await assert.rejects(queryContracts([...args, '--spi', 'refund'], read), /outside the selected project/);
});

test('malformed, empty and unknown project selections fail closed without disclosing input', async () => {
  for (const text of ['{broken: private-sample}', 'null', '{}', '{"spi":[]}', '{"spi":"pay"}',
    '{"spi":["pay","pay"]}', '{"spi":["pay","private-sample"]}']) {
    await assert.rejects(queryContracts(['--project', 'private-sample'], async () => text), error => {
      assert.match(error.message, /adapter-spec.json/);
      assert.doesNotMatch(error.message, /private-sample/);
      return true;
    });
  }
});

test('SPI details preserve inherited fields, scoped requirements, nested references and sources', async () => {
  const pay = await queryContracts(['--spi', 'pay']);
  const channel = field(pay.request, 'channelCode');
  assert.equal(channel.inheritedFrom, 'BaseChannelRequest');
  assert.equal(channel.requirement, 'platform');
  assert.match(pay.sources[channel.inheritedFrom], /BaseChannelRequest\.java$/);
  assert.match(pay.source.documentation, /spi\/pay\.md$/);
  assert.equal(field(pay.request, 'paymentRequestId').requirement, 'required');
  assert.equal(field(pay.request, 'paymentFactor').requirement, 'conditional');
  assert.equal(field(pay.request, 'paymentRedirectUrl').requirement, 'unspecified');
  assert.equal(field(pay.response, 'result').inheritedFrom, 'BaseResponse');
  assert.deepEqual(field(pay.response, 'result').nestedTypes, ['Result']);
  assert.ok(field(pay.request, 'paymentRequestId').description);
  assert.ok(!Object.hasOwn(pay, 'mappingFields'));
});

test('model navigation distinguishes nested types, String references, enums and security DTOs', async () => {
  const model = name => queryContracts(['--model', name]);
  assert.deepEqual(field(await model('Order'), 'goods').nestedTypes, ['Good']);
  const mode = field(await model('PaymentFactor'), 'captureMode');
  assert.deepEqual(mode.relatedEnumTypes, ['CaptureMode']);
  assert.equal(mode.enumTypes, undefined);
  const capture = await model('CaptureMode');
  assert.equal(capture.kind, 'enum');
  assert.deepEqual(capture.values.map(value => value.name), ['AUTOMATIC', 'MANUAL']);
  const key = await model('SecurityKeyRequest');
  assert.deepEqual(field(key, 'keyType').enumTypes, ['SecurityKeyType']);
  assert.deepEqual(await model(key.qualifiedName), key);
  assert.ok(field(await model('SecuritySignRequest'), 'keyBase64'));
  assert.ok(field(await model('SecurityKeyMaterial'), 'codeType'));
});

test('unknown lookups and invalid option combinations return only a JSON error and nonzero status', async () => {
  for (const args of [['--model', 'private-sample'], ['--spi', 'private-sample'], ['--project', 'private-sample'],
    ['--spi'], ['--other', 'private-sample'], ['--model', 'Order', '--spi', 'pay']]) {
    const child = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
    assert.equal(child.status, 1);
    assert.equal(child.stdout, '');
    assert.ok(JSON.parse(child.stderr).error);
    assert.doesNotMatch(child.stderr, /private-sample/);
  }
  await assert.rejects(queryContracts(['--spi', 'pay', '--spi', 'capture']), /Usage/);
});
