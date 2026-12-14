import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { checkoutSigningContent } from '../assets/workbench/checkout-templates.mjs';
import { executeUatRequest, normalizeSandboxSignature, UatHttpError, validateUatTarget } from './workbench-uat-http.mjs';

async function withServer(handler, exercise) {
  const server = http.createServer(handler);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  try {
    const { port } = server.address();
    await exercise(`http://127.0.0.1:${port}`, port);
  } finally {
    await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
  }
}

const request = (url, patch = {}) => ({ url, method: 'POST', body: { testId: 'synthetic' }, headers: {}, ...patch });
const rejection = status => error => error instanceof UatHttpError && error.status === status;

test('sandbox signatures accept full RSA256 headers and encode Base64 once', () => {
  const raw = '+/8=';
  const encoded = '%2B%2F8%3D';
  assert.equal(normalizeSandboxSignature(raw), `algorithm=RSA256,signature=${encoded}`);
  assert.equal(normalizeSandboxSignature('Signature: %2b%2f8%3d'), `algorithm=RSA256,signature=${encoded}`);
  assert.equal(normalizeSandboxSignature(`Signature: signature=${raw}, keyVersion=2, algorithm=rsa256`),
    `algorithm=RSA256,keyVersion=2,signature=${encoded}`);
  assert.equal(normalizeSandboxSignature(`algorithm=RSA256,signature=${encoded}`), `algorithm=RSA256,signature=${encoded}`);
  for (const value of [undefined, '', '[REDACTED]', 'Z', 'Z===', '%ZZ', 'AB==', 'A'.repeat(4096),
    `Signature: algorithm=RSA256\r\n,signature=${raw}`, `algorithm=RSA512,signature=${raw}`,
    `algorithm=RSA256,signature=${raw},signature=${raw}`, `algorithm=RSA256,signature=${raw},keyVersion=bad version`,
    `algorithm=RSA256,signature=${raw},unknown=1`, `signature=${raw}`, `algorithm=RSA256,signature=${raw},`]) {
    assert.throws(() => normalizeSandboxSignature(value), rejection(422));
  }
});

test('test URLs allow loopback HTTP and HTTPS, rejecting credentials and ambiguous network addresses', () => {
  assert.equal(validateUatTarget(' http://localhost:4321/pay '), 'http://localhost:4321/pay');
  assert.equal(validateUatTarget('https://10.2.3.4/pay?testCase=one'), 'https://10.2.3.4/pay?testCase=one');
  assert.equal(validateUatTarget('http://[0:0:0:0:0:0:0:1]:4321/pay'), 'http://[::1]:4321/pay');
  assert.equal(validateUatTarget('', { optional: true }), '');
  for (const value of ['http://example.test/pay', 'file:///path', 'https://a:b@example.test/pay', 'http://2130706433/',
    'http://127.1/', 'http://0x7f000001/', 'http://%31%32%37.0.0.1/', 'https://foo..test/', 'https://example.test./',
    'https://127.0.0.1:0/', 'https://example.test/pay#fragment', 'https://example.test/?access_token=synthetic',
    'https://169.254.169.254/', 'https://[::ffff:127.0.0.1]/', 'https://[fe80::1]/', 'https://[fd00:ec2::254]/', 'https://100.100.100.200/']) {
    assert.throws(() => validateUatTarget(value), rejection(422), value);
  }
});

test('one JSON request uses custom headers, scrubs responses and returns HTTP error status to the caller', async () => {
  const token = 'synthetic-local-value';
  let observed;
  await withServer(async (incoming, response) => {
    const chunks = [];
    for await (const chunk of incoming) chunks.push(chunk);
    observed = { body: JSON.parse(Buffer.concat(chunks)), headers: incoming.headers, method: incoming.method };
    response.writeHead(422, { 'Content-Type': `text/${token}`, 'Set-Cookie': 'test-cookie=synthetic' });
    response.end(JSON.stringify({ message: 'Test error', trace: incoming.headers['x-test-trace'],
      echoedCredential: incoming.headers.authorization, echoedToken: token, accessToken: 'synthetic-issued-token',
      paymentMethod: { cardNumber: '4000000000000000', cvc: 123 } }));
  }, async origin => {
    const result = await executeUatRequest(request(origin, { headers: { 'X-Test-Trace': 'trace-a', Authorization: '[REDACTED]' } }),
      { transientHeaders: { authorization: `Bearer ${token}` } });
    assert.equal(observed.method, 'POST');
    assert.deepEqual(observed.body, { testId: 'synthetic' });
    assert.equal(observed.headers.authorization, `Bearer ${token}`);
    assert.equal(observed.headers['content-type'], 'application/json');
    assert.equal(observed.headers['content-length'], '22');
    assert.equal(observed.headers['accept-encoding'], 'identity');
    assert.equal(observed.headers.cookie, undefined);
    assert.equal(result.statusCode, 422);
    assert.equal(result.contentType, '');
    assert.equal(result.truncated, false);
    assert.ok(result.durationMs >= 0);
    assert.equal(result.redacted, true);
    assert.deepEqual(JSON.parse(result.body), { message: 'Test error', trace: 'trace-a', echoedCredential: '[REDACTED]',
      echoedToken: '[REDACTED]', accessToken: '[REDACTED]', paymentMethod: { cardNumber: '[REDACTED]', cvc: '[REDACTED]' } });
    assert.equal(result.responseHeaders['content-type'], 'text/[REDACTED]');
    assert.equal(result.responseHeaders['set-cookie'], '[REDACTED]');
  });
});

test('response headers preserve repeated values and redact credentials and sensitive URL parts', async () => {
  const bareSignature = 'AbCdEfGh';
  const transientBody = bodyOverrides({ cardNo: '0000000000000000' });
  await withServer((_incoming, response) => {
    response.writeHead(302, {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Trace-Id': 'trace-safe',
      'X-Proxy-Hop': ['first', 'second'],
      'Set-Cookie': ['session=one-synthetic', 'other=two-synthetic'],
      'WWW-Authenticate': 'Bearer synthetic-challenge',
      'X-Api-Key': 'synthetic-key',
      'X-Echo-Signature': bareSignature,
      'X-Echo-Mixed': 'left ' + bareSignature + ' right',
      'X-Echo-Card': transientBody['paymentMethod.paymentMethodMetaData.cardNo'],
      'X-Reflected-AbCdEfGh': 'reflected-header-name',
      Location: 'https://synthetic-user:synthetic-pass@example.test/next?source=uat&access%5Ftoken=synthetic-token;synthetic-extra,tail',
      Link: '</next?source=uat#authCode=synthetic-code>; rel="next"',
    });
    response.end('{"ok":true}');
  }, async origin => {
    const result = await executeUatRequest(request(origin, { headers: { Signature: '[REDACTED]' }, body: maskedCheckoutBody(['cardNo']) }),
      { transientHeaders: { Signature: normalizeSandboxSignature(bareSignature) }, transientBody });
    const headers = result.responseHeaders;
    assert.equal(result.statusCode, 302);
    assert.equal(result.traceId, 'trace-safe');
    assert.equal(result.redacted, true);
    assert.equal(headers['content-type'], 'application/json; charset=utf-8');
    assert.equal(headers['x-trace-id'], 'trace-safe');
    assert.deepEqual(headers['x-proxy-hop'], ['first', 'second']);
    assert.deepEqual(headers['set-cookie'], ['[REDACTED]', '[REDACTED]']);
    for (const name of ['www-authenticate', 'x-api-key', 'x-echo-signature', 'x-echo-card']) assert.equal(headers[name], '[REDACTED]');
    assert.equal(headers['x-echo-mixed'], 'left [REDACTED] right');
    assert.equal(headers['x-reflected-abcdefgh'], undefined);
    assert.equal(headers.location, 'https://[REDACTED]@example.test/next?source=uat&access%5Ftoken=[REDACTED]');
    assert.equal(headers.link, '</next?source=uat#authCode=[REDACTED]>; rel="next"');
    assert.doesNotMatch(JSON.stringify(result), /synthetic-(?:user|pass|token|extra|code|challenge|key)|AbCdEfGh|0000000000000000|one-synthetic|two-synthetic/i);
  });
});

test('response trace extraction prefers explicit headers and supports W3C, B3, SOFA and JSON paths', async () => {
  const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';
  const spanId = '00f067aa0ba902b7';
  const replies = [
    [{ 'X-Trace-Id': 'trace.header-01', traceparent: `00-${traceId}-${spanId}-01` }, { traceId: 'trace-body' }, 'trace.header-01'],
    [{ 'Trace-Id': 'trace-header-02' }, {}, 'trace-header-02'],
    [{ 'X-B3-TraceId': traceId }, {}, traceId],
    [{ b3: `${traceId}-${spanId}-1` }, {}, traceId],
    [{ traceparent: `00-${traceId}-${spanId}-01` }, {}, traceId],
    [{ sofaTraceId: 'trace-sofa' }, {}, 'trace-sofa'],
    [{ traceparent: `00-${'0'.repeat(32)}-${spanId}-01` }, { result: { trace_id: 'trace-result' } }, 'trace-result'],
    [{ 'X-Trace-Id': 'ambiguous, combined' }, { trace: { id: 'trace-structured' } }, 'trace-structured'],
    [{ 'X-Trace-Id': 'a'.repeat(129) }, { traceId: 'contains\na line break', data: { traceId: 'trace-data' } }, 'trace-data'],
    [{ 'X-Request-Id': 'request-only' }, { transactionId: 'payment-only', trace: 'message-only', info: { traceId: 'unrelated' } }, ''],
  ];
  await withServer((incoming, response) => {
    const [headers, body] = replies[Number(incoming.url.slice(1))];
    response.writeHead(422, { 'Content-Type': 'application/json', ...headers });
    response.end(JSON.stringify(body));
  }, async origin => {
    for (const [index, [, , expected]] of replies.entries()) {
      const result = await executeUatRequest(request(`${origin}/${index}`));
      assert.equal(result.traceId, expected, `response ${index}`);
    }
  });
});

test('trace extraction excludes temporary credentials echoed in trace headers or body fields', async () => {
  const transient = 'synthetic-private-value';
  await withServer((incoming, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json', 'X-Trace-Id': `prefix-${transient}` });
    response.end(JSON.stringify({ traceId: transient, data: { traceId: incoming.url === '/fallback' ? 'trace-safe' : transient } }));
  }, async origin => {
    for (const [path, expected] of [['/masked', ''], ['/fallback', 'trace-safe']]) {
      const result = await executeUatRequest(request(origin + path, { headers: { Authorization: '[REDACTED]' } }),
        { transientHeaders: { Authorization: `Bearer ${transient}` } });
      assert.equal(result.traceId, expected);
      assert.equal(JSON.stringify(result).includes(transient), false);
    }
  });
});

test('full, encoded and bare sandbox signature echoes are masked in body, media type and trace', async () => {
  const signatures = ['+/8=', 'AbCdEfGh'];
  await withServer((incoming, response) => {
    const bare = signatures[Number(incoming.url.slice(1))];
    const encoded = encodeURIComponent(bare);
    const header = `algorithm=RSA256,keyVersion=2,signature=${encoded}`;
    assert.equal(incoming.headers.signature, header);
    response.writeHead(200, { 'Content-Type': `text/${bare}`, 'X-Trace-Id': bare });
    response.end(JSON.stringify({ echoedHeader: header, echoedEncoded: encoded, echoedBare: bare, traceId: bare,
      data: { traceId: 'trace-safe' } }));
  }, async origin => {
    for (const [index, bare] of signatures.entries()) {
      const result = await executeUatRequest(request(`${origin}/${index}`, { headers: { Signature: '[REDACTED]' } }), {
        transientHeaders: { Signature: normalizeSandboxSignature(`algorithm=RSA256,keyVersion=2,signature=${bare}`) },
      });
      assert.equal(result.contentType, '');
      assert.equal(result.traceId, 'trace-safe');
      assert.equal(result.redacted, true);
      assert.deepEqual(JSON.parse(result.body), { echoedHeader: '[REDACTED]', echoedEncoded: '[REDACTED]', echoedBare: '[REDACTED]',
        traceId: '[REDACTED]', data: { traceId: 'trace-safe' } });
    }
  });
});

test('a truncated response masks a partial percent-encoded signature echo', async () => {
  const raw = '+/8=';
  const prefix = 'echo ';
  await withServer((_incoming, response) => response.end(prefix + encodeURIComponent(raw)), async origin => {
    const result = await executeUatRequest(request(origin, { headers: { Signature: '[REDACTED]' } }), {
      transientHeaders: { Signature: normalizeSandboxSignature(raw) }, maxResponseBytes: prefix.length + 5,
    });
    assert.equal(result.truncated, true);
    assert.equal(result.redacted, true);
    assert.equal(result.body, `${prefix}[REDACTED]`);
  });
});

const maskedCheckoutBody = fields => ({ paymentMethod: { paymentMethodType: 'CARD',
  paymentMethodMetaData: Object.fromEntries(fields.map(name => [name, '[REDACTED]'])) } });
const bodyOverrides = values => Object.fromEntries(Object.entries(values).map(([name, value]) =>
  [`paymentMethod.paymentMethodMetaData.${name}`, value]));

test('checkout test data fills a one-request body copy and is redacted from echoed JSON and media type', async () => {
  const values = { cardNo: '0000000000000000', cvv: '000', cpf: '000.000.000-00', payerEmail: 'synthetic@example.test' };
  const body = maskedCheckoutBody(Object.keys(values));
  const transientBody = bodyOverrides(values);
  const original = structuredClone(body);
  let payload;
  await withServer(async (incoming, response) => {
    const chunks = [];
    for await (const chunk of incoming) chunks.push(chunk);
    payload = Buffer.concat(chunks).toString('utf8');
    response.writeHead(200, { 'Content-Type': `text/${values.cardNo}` });
    response.end(JSON.stringify({ cardNo: values.cardNo, supplied: values.payerEmail, encoded: encodeURIComponent(values.payerEmail),
      checkout: { payerEmail: 'other@example.test', cpf: '99999999999', businessNo: 'synthetic-business', cardPasswordDigest: 'synthetic-digest' } })
      .replace(values.payerEmail, values.payerEmail.replace('@', '\\u0040')));
  }, async origin => {
    const result = await executeUatRequest(request(origin, { body }), { transientBody });
    assert.deepEqual(JSON.parse(payload).paymentMethod.paymentMethodMetaData, values);
    assert.equal(checkoutSigningContent('pay', 'SANDBOX_SYNTHETIC', '1685599933871', body, transientBody),
      `POST /ams/sandbox/api/v1/payments/pay\nSANDBOX_SYNTHETIC.1685599933871.${payload}`);
    assert.deepEqual(body, original);
    assert.equal(result.contentType, '');
    assert.equal(result.redacted, true);
    assert.deepEqual(JSON.parse(result.body), { cardNo: '[REDACTED]', supplied: '[REDACTED]', encoded: '[REDACTED]',
      checkout: { payerEmail: '[REDACTED]', cpf: '[REDACTED]', businessNo: '[REDACTED]', cardPasswordDigest: '[REDACTED]' } });
  });
});

test('temporary checkout fields reject missing values, unexpected paths and raw saved values before connecting', async () => {
  const body = maskedCheckoutBody(['cardNo', 'cvv']);
  const valid = bodyOverrides({ cardNo: '0000000000000000', cvv: '000' });
  let hits = 0;
  await withServer((_incoming, response) => { hits++; response.end(); }, async origin => {
    for (const transientBody of [undefined, null, [], bodyOverrides({ cardNo: '0000000000000000' }),
      bodyOverrides({ cardNo: '0000000000000000', cvv: 'x99' }), bodyOverrides({ cardNo: 'short', cvv: '000' }),
      { ...valid, ...bodyOverrides({ cpf: '00000000000' }) }, { ...valid, '__proto__.cvv': '000' }]) {
      await assert.rejects(executeUatRequest(request(origin, { body }), { transientBody }), rejection(422));
    }
    const raw = structuredClone(body);
    raw.paymentMethod.paymentMethodMetaData.cvv = '000';
    await assert.rejects(executeUatRequest(request(origin, { body: raw }), { transientBody: valid }), rejection(422));
    await assert.rejects(executeUatRequest(request(origin), { transientBody: valid }), rejection(422));
    await assert.rejects(executeUatRequest(request(origin, { method: 'GET' }), { transientBody: valid }), rejection(422));
    assert.equal(hits, 0);
  });
});

test('a truncated checkout response masks a partial echo of a temporary value', async () => {
  const values = { businessNo: 'synthetic-business', cardPasswordDigest: 'synthetic-digest' };
  const prefix = 'digest echo: ';
  await withServer((_incoming, response) => {
    response.writeHead(200, { 'Content-Type': 'text/plain' });
    response.end(prefix + values.cardPasswordDigest);
  }, async origin => {
    const result = await executeUatRequest(request(origin, { body: maskedCheckoutBody(Object.keys(values)) }),
      { transientBody: bodyOverrides(values), maxResponseBytes: prefix.length + 'synthetic-'.length });
    assert.equal(result.truncated, true);
    assert.equal(result.redacted, true);
    assert.equal(result.body, `${prefix}[REDACTED]`);
  });
});

test('GET sends no body and redirects are shown without following them', async () => {
  const visits = [];
  await withServer(async (incoming, response) => {
    visits.push(incoming.url);
    const chunks = [];
    for await (const chunk of incoming) chunks.push(chunk);
    assert.equal(Buffer.concat(chunks).length, 0);
    assert.equal(incoming.headers['content-length'], undefined);
    if (incoming.url === '/empty') return response.writeHead(204).end();
    response.writeHead(307, { Location: '/follow', 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Redirect response');
  }, async origin => {
    const result = await executeUatRequest(request(`${origin.replace('127.0.0.1', 'localhost')}/start`, { method: 'GET' }));
    assert.equal(result.statusCode, 307);
    assert.equal(result.body, 'Redirect response');
    assert.equal(result.contentType, 'text/plain');
    const empty = await executeUatRequest(request(`${origin}/empty`, { method: 'HEAD' }));
    assert.equal(empty.statusCode, 204);
    assert.equal(empty.body, '');
    assert.deepEqual(visits, ['/start', '/empty']);
  });
});

test('self-targets, invalid transport headers and incomplete credential overrides do not send anything', async () => {
  let hits = 0;
  await withServer((_incoming, response) => { hits++; response.end(); }, async (origin, port) => {
    await assert.rejects(executeUatRequest(request(origin), { workbenchPort: port }), rejection(422));
    await assert.rejects(executeUatRequest(request(`http://localhost:${port}/`), { workbenchPort: port }), rejection(422));
    await assert.rejects(executeUatRequest(request(origin, { method: 'CONNECT' })), rejection(422));
    for (const headers of [{ Host: 'other.example.test' }, { 'Content-Length': '99' }, { 'Transfer-Encoding': 'chunked' },
      { 'X-Test-Trace': 'one\r\ntwo' }, { Authorization: 'raw-credential' }, { Authorization: '[REDACTED]' }]) {
      await assert.rejects(executeUatRequest(request(origin, { headers })), rejection(422));
    }
    await assert.rejects(executeUatRequest(request(origin), { transientHeaders: { 'X-Other': 'unconfigured-value' } }), rejection(422));
    assert.equal(hits, 0);
  });
});

test('transport errors distinguish a flushed request from a refused connection', async () => {
  let closedOrigin;
  await withServer(async (incoming, _response) => {
    for await (const chunk of incoming) assert.ok(chunk.length > 0);
    incoming.socket.destroy();
  }, async origin => {
    closedOrigin = origin;
    await assert.rejects(executeUatRequest(request(origin)), error =>
      rejection(502)(error) && error.requestSent === true && error.durationMs >= 0);
  });
  await assert.rejects(executeUatRequest(request(closedOrigin)), error =>
    rejection(502)(error) && error.requestSent === undefined);
});

test('large responses are bounded, stalled requests time out, and caller cancellation is honored', async () => {
  await withServer((incoming, response) => {
    if (incoming.url === '/stall') return;
    response.writeHead(200, { 'Content-Type': 'text/plain' });
    response.end('a'.repeat(2048));
  }, async origin => {
    const partial = await executeUatRequest(request(origin), { maxResponseBytes: 32 });
    assert.equal(partial.body, 'a'.repeat(32));
    assert.equal(partial.truncated, true);
    await assert.rejects(executeUatRequest(request(`${origin}/stall`), { timeoutMs: 75 }), error =>
      rejection(504)(error) && error.requestSent === true && error.durationMs >= 0);
    const controller = new AbortController();
    const pending = executeUatRequest(request(`${origin}/stall`), { signal: controller.signal });
    controller.abort();
    await assert.rejects(pending, error => rejection(409)(error) && error.requestSent === undefined);
  });
});
