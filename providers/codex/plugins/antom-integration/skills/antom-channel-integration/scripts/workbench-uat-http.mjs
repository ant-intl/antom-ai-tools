import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';
import { CHECKOUT_TRANSIENT_BODY_FIELDS, checkoutBodyWithTransientFields, checkoutTestDataValue, checkoutTransientBodyPaths } from '../assets/workbench/checkout-templates.mjs';

const DEFAULT_TIMEOUT = 15_000;
const RESPONSE_LIMIT = 64 * 1024;
const RESPONSE_HEADER_LIMIT = 16 * 1024;
const HEADER_VALUE_LIMIT = 4096;
const METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
const MANAGED_HEADERS = new Set([
  'host', 'connection', 'proxy-connection', 'content-length', 'transfer-encoding', 'te', 'trailer', 'upgrade',
  'keep-alive', 'expect', 'proxy-authorization', 'proxy-authenticate', 'accept-encoding',
]);
const MASK = '[REDACTED]';
const isMask = value => /^(?:\[REDACTED\]|\*+)$/i.test(value);
const isSecretName = name => /(?:authorization|cookie|token|apikey|privatekey|secret|signature|password|credential|authcode)$/i.test(name.replace(/[-_]/g, ''));
const isSensitiveName = name => isSecretName(name) || /^(?:cardno|cardnumber|pan|cvv|cvc|cpf|payeremail|businessno|cardpassworddigest|paymentmethodid)$/i.test(name.replace(/[-_]/g, ''));
const isSensitiveQueryName = name => isSensitiveName(name) || /^(?:key|pwd|auth)$/i.test(name);
const isSensitiveResponseHeader = name => isSensitiveName(name)
  || /^(?:set-cookie2|(?:www|proxy)-authenticate|(?:proxy-)?authentication-info|x-(?:auth|session)(?:-id|-key)?)$/.test(name);
const CHECKOUT_TEST_DATA = {
  cardNo: /^\d{12,19}$/,
  cvv: /^\d{3,4}$/,
  cpf: /^(?:\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/,
  payerEmail: /^[^@\s]+@[^@\s]+\.[^@\s]+$/,
  businessNo: /^[\x21-\x7e]+$/,
  cardPasswordDigest: /^[\x21-\x7e]+$/,
  paymentMethodId: /^[\x21-\x7e]+$/,
};
const TRACE_HEADERS = ['x-trace-id', 'trace-id', 'x-traceid', 'traceid', 'x-b3-traceid', 'sofatraceid', 'x-sofa-trace-id', 'sofa-trace-id'];
const TRACE_FIELDS = ['traceId', 'traceID', 'trace_id', 'trace-id', 'traceid', 'sofaTraceId', 'sofatraceid', 'sofa_trace_id'];
const TRACE_ENVELOPES = ['result', 'data', 'response', 'error', 'header', 'headers', 'meta', 'metadata'];

const blockedAddresses = new BlockList();
for (const [address, prefix] of [['0.0.0.0', 8], ['169.254.0.0', 16], ['224.0.0.0', 3],
  ['100.100.100.200', 32], ['168.63.129.16', 32]]) blockedAddresses.addSubnet(address, prefix, 'ipv4');
for (const [address, prefix] of [['2001::', 32], ['2002::', 16], ['fd00:ec2::', 64], ['fd20:ce::', 64]]) {
  blockedAddresses.addSubnet(address, prefix, 'ipv6');
}
const routableIPv6 = new BlockList();
routableIPv6.addAddress('::1', 'ipv6');
routableIPv6.addSubnet('2000::', 3, 'ipv6');
routableIPv6.addSubnet('fc00::', 7, 'ipv6');
const loopbackIPv6 = new BlockList();
loopbackIPv6.addAddress('::1', 'ipv6');

export class UatHttpError extends Error {
  constructor(message, status = 422) {
    super(message);
    this.name = 'UatHttpError';
    this.status = status;
  }
}

/** Accept the Antom Signature header or a bare Base64 signature. */
export function normalizeSandboxSignature(value) {
  const invalid = () => new UatHttpError('请输入 RSA256 签名值或完整的 Signature 请求头。');
  if (typeof value !== 'string' || !value.trim() || value.length > HEADER_VALUE_LIMIT || /[\x00-\x1f\x7f]/.test(value)) throw invalid();
  const text = value.trim().replace(/^signature\s*:\s*/i, '');
  let signature = text;
  let keyVersion;
  if (text.includes(',') || /^(?:algorithm|keyVersion|signature)\s*=/i.test(text)) {
    const attributes = new Map();
    for (const attribute of text.split(',')) {
      const match = /^([a-z]+)\s*=\s*(\S+)$/i.exec(attribute.trim());
      const name = match?.[1].toLowerCase();
      if (!['algorithm', 'keyversion', 'signature'].includes(name) || attributes.has(name)) throw invalid();
      attributes.set(name, match[2]);
    }
    signature = attributes.get('signature');
    keyVersion = attributes.get('keyversion');
    if (!signature || attributes.get('algorithm')?.toUpperCase() !== 'RSA256'
      || (keyVersion !== undefined && !/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(keyVersion))) throw invalid();
  }
  let decoded;
  try { decoded = decodeURIComponent(signature); } catch { throw invalid(); }
  if (!/^[a-z0-9+/]+={0,2}$/i.test(decoded) || (decoded.includes('=') && decoded.length % 4 !== 0)
    || Buffer.from(decoded, 'base64').toString('base64').replace(/=+$/, '') !== decoded.replace(/=+$/, '')) throw invalid();
  const header = `algorithm=RSA256${keyVersion ? `,keyVersion=${keyVersion}` : ''},signature=${encodeURIComponent(decoded)}`;
  if (header.length > HEADER_VALUE_LIMIT) throw invalid();
  return header;
}

function hostnameOf(url) {
  return url.hostname.replace(/^\[|\]$/g, '');
}

function allowedAddress(address) {
  const family = isIP(address);
  if (family === 4) return !blockedAddresses.check(address, 'ipv4');
  return family === 6 && !address.includes('%') && routableIPv6.check(address, 'ipv6') && !blockedAddresses.check(address, 'ipv6');
}

function isLoopback(address) {
  return isIP(address) === 4 ? address.startsWith('127.') : loopbackIPv6.check(address, 'ipv6');
}

/** Accept explicit test URLs without normalizing alternate spellings of IPv4 literals. */
export function validateUatTarget(value, { optional = false } = {}) {
  if ((value === undefined || value === null || typeof value === 'string' && !value.trim()) && optional) return '';
  const invalid = () => new UatHttpError('请填写有效的 HTTPS 测试地址，本机回环地址可使用 HTTP。');
  if (typeof value !== 'string' || value.length > 4096) throw invalid();
  const text = value.trim();
  const authority = text.match(/^https?:\/\/(\[[0-9a-f:.]+\]|[a-z0-9.-]+)(?::(\d+))?(?=[/?#]|$)/i);
  if (!authority || /[\s\\]/.test(text) || text.includes('#')) throw invalid();
  let url;
  try { url = new URL(text); } catch { throw invalid(); }
  const hostname = hostnameOf(url);
  const family = isIP(hostname);
  const local = ['localhost', '127.0.0.1', '::1'].includes(hostname);
  const validDomain = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
  if ((family !== 6 && authority[1].toLowerCase() !== hostname)
    || (family === 6 && isIP(authority[1].slice(1, -1)) !== 6)
    || (!family && hostname !== 'localhost' && (hostname.length > 253 || !validDomain.test(hostname)))
    || url.username || url.password || url.port === '0' || (url.protocol !== 'https:' && !local)) throw invalid();
  if ([...url.searchParams.keys()].some(isSensitiveQueryName)) {
    throw new UatHttpError('测试地址的查询参数不能包含凭据。');
  }
  if (family && !allowedAddress(hostname)) throw new UatHttpError('测试地址指向不可执行的网络地址。');
  return url.href;
}

function normalizedHeaders(headers) {
  if (!headers || typeof headers !== 'object' || Array.isArray(headers)) throw new UatHttpError('请求头格式无效。');
  const entries = Object.entries(headers);
  if (entries.length > 32) throw new UatHttpError('请求头最多允许 32 项。');
  const result = new Map();
  for (const [name, value] of entries) {
    const key = name.toLowerCase();
    if (name.length > 128 || result.has(key) || typeof value !== 'string' || value.length > HEADER_VALUE_LIMIT) throw new UatHttpError('请求头名称或值无效。');
    try { http.validateHeaderName(name); http.validateHeaderValue(name, value); }
    catch { throw new UatHttpError('请求头名称或值无效。'); }
    if (MANAGED_HEADERS.has(key) || key.startsWith('proxy-')) throw new UatHttpError('请求头包含由工作台管理的连接或报文传输字段。');
    result.set(key, value);
  }
  return result;
}

function prepareHeaders(saved, supplied) {
  const headers = normalizedHeaders(saved);
  const transient = normalizedHeaders(supplied);
  for (const [name, value] of transient) {
    if (!headers.has(name) || !isMask(headers.get(name))) throw new UatHttpError('临时请求头只能补充已脱敏的请求头。');
    if (!value.trim() || isMask(value)) throw new UatHttpError('请为已脱敏的请求头填写本次测试值。');
  }
  for (const [name, value] of headers) {
    if (isMask(value)) {
      if (!transient.has(name)) throw new UatHttpError(`请为请求头 ${name} 填写本次测试值。`);
      headers.set(name, transient.get(name));
    } else if (value && isSecretName(name)) throw new UatHttpError('请以临时请求头的方式提供测试凭据。');
  }
  headers.set('accept-encoding', 'identity');
  return { headers: Object.fromEntries(headers), transient };
}

function prepareBody(saved, transient, method) {
  if (!transient || typeof transient !== 'object' || Array.isArray(transient)) throw new UatHttpError('本次请求的临时报文参数必须是 JSON 对象。');
  const entries = Object.entries(transient);
  if (method === 'GET' || method === 'HEAD') {
    if (entries.length) throw new UatHttpError('当前请求方法不支持临时报文参数。');
    return;
  }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new UatHttpError('测试请求报文必须是 JSON 对象。');
  const paths = checkoutTransientBodyPaths(saved);
  for (const path of CHECKOUT_TRANSIENT_BODY_FIELDS) {
    const value = checkoutTestDataValue(saved, path);
    if (value !== undefined && value !== MASK && value !== null && value !== '') {
      throw new UatHttpError(`请仅在本次请求中使用 ${path.split('.').at(-1)}。`);
    }
  }
  for (const [path, value] of entries) {
    const name = path.split('.').at(-1);
    if (!paths.includes(path) || !Object.hasOwn(CHECKOUT_TEST_DATA, name)) throw new UatHttpError('临时报文参数只能补充收银台报文中已脱敏的字段。');
    if (typeof value !== 'string' || value.length > 512 || !/^[\x21-\x7e]+$/.test(value) || isMask(value) || !CHECKOUT_TEST_DATA[name].test(value)) {
      throw new UatHttpError(`本次测试值 ${name} 的格式无效。`);
    }
  }
  for (const path of paths) {
    if (!Object.hasOwn(transient, path)) throw new UatHttpError(`请填写 ${path.split('.').at(-1)} 的本次测试值。`);
  }
  return checkoutBodyWithTransientFields(saved, transient);
}

function networkError(error) {
  if (error?.name === 'TimeoutError') return new UatHttpError('测试请求超时，请检查测试地址后重试。', 504);
  if (error?.name === 'AbortError') return new UatHttpError('测试请求已取消。', 409);
  if (/^(?:CERT_|ERR_TLS_|DEPTH_ZERO_|SELF_SIGNED_|UNABLE_TO_VERIFY_)/.test(error?.code || '')) {
    return new UatHttpError('测试地址的 HTTPS 证书验证失败。', 502);
  }
  return new UatHttpError('无法连接测试地址或读取响应，请检查地址和网络。', 502);
}

function withAbort(promise, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

async function resolveTarget(url, workbenchPort, signal) {
  const hostname = hostnameOf(url);
  const family = isIP(hostname);
  const addresses = family ? [{ address: hostname, family }]
    : hostname === 'localhost' ? [{ address: '127.0.0.1', family: 4 }]
      : await withAbort(lookup(hostname, { all: true, verbatim: true }), signal);
  if (!addresses.length || addresses.some(({ address }) => !allowedAddress(address))) {
    throw new UatHttpError('测试地址解析到了不可执行的网络地址。');
  }
  const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80));
  if (port === workbenchPort && addresses.some(({ address }) => isLoopback(address))) {
    throw new UatHttpError('测试请求不能指向当前工作台。');
  }
  return addresses;
}

function echoedValues(transient) {
  const echoes = new Set();
  for (const [name, value] of transient) {
    const values = [value, value.trim()];
    if (name.endsWith('authorization')) values.push(value.replace(/^\S+\s+/, ''));
    if (name.endsWith('cookie')) values.push(...value.split(';').map(pair => pair.slice(pair.indexOf('=') + 1).trim()));
    if (name === 'signature') {
      const signature = /(?:^|,)\s*signature\s*=\s*([^,\s]+)/i.exec(value)?.[1];
      if (signature) {
        values.push(signature);
        try { values.push(decodeURIComponent(signature)); } catch { /* Mask the original even if malformed. */ }
      }
    }
    for (const candidate of values) if (candidate) {
      echoes.add(candidate);
      echoes.add(JSON.stringify(candidate).slice(1, -1));
      echoes.add(encodeURIComponent(candidate));
      echoes.add(encodeURIComponent(candidate).replace(/%[0-9A-F]{2}/g, part => part.toLowerCase()));
    }
  }
  return [...echoes].sort((first, second) => second.length - first.length);
}

function redactEchoes(value, echoes, truncated = false) {
  let suffixLength = 0;
  if (truncated) {
    // An encoded value can overlap a longer echo form. Match the longest suffix before any replacements.
    for (const echo of echoes) {
      for (let i = Math.min(echo.length, value.length); i > suffixLength; i--) {
        if (value.endsWith(echo.slice(0, i))) { suffixLength = i; break; }
      }
    }
  }
  if (suffixLength) value = value.slice(0, -suffixLength);
  for (const echo of echoes) value = value.replaceAll(echo, MASK);
  return suffixLength ? value + MASK : value;
}

function safeResponse(bytes, encoding, echoes, truncated) {
  if (encoding && encoding.toLowerCase() !== 'identity') return { body: '响应使用了工作台无法展示的内容编码。', redacted: true };
  let raw;
  try { raw = new TextDecoder('utf-8', { fatal: !truncated }).decode(bytes); }
  catch { return { body: '响应不是可展示的 UTF-8 文本。', redacted: true }; }
  if (raw.includes('\0')) return { body: '响应不是可展示的 UTF-8 文本。', redacted: true };
  let body;
  try {
    let changed = false;
    const sanitized = JSON.stringify(JSON.parse(raw), (key, value) => {
      if (value !== MASK && value !== null && value !== '' && isSensitiveName(key)) {
        changed = true;
        return MASK;
      }
      if (typeof value !== 'string' && typeof value !== 'number') return value;
      const text = String(value);
      const redacted = redactEchoes(text, echoes);
      if (text === redacted) return value;
      changed = true;
      return redacted;
    });
    body = redactEchoes(changed ? sanitized : raw, echoes, truncated);
  } catch {
    body = redactEchoes(raw, echoes, truncated).replace(/(["']?)([a-z][\w-]*)\1(\s*[:=]\s*)("(?:[^"\\]|\\.)*(?:"|$)|'(?:[^'\\]|\\.)*(?:'|$)|[^\s,;&}]+)/gi,
      (match, quote, name, sep, value) => isSensitiveName(name) ? `${quote}${name}${quote}${sep}${value.startsWith('"') ? `"${MASK}"` : MASK}` : match)
      .replace(/^([\t ]*([a-z][\w-]*)[\t ]*:[\t ]*)[^\r\n]*/gim, (match, prefix, name) => isSensitiveName(name) ? prefix + MASK : match)
      .replace(/(<([a-z][\w-]*)\b[^>]*>)[^<]*/gi, (match, prefix, name) => isSensitiveName(name) ? prefix + MASK : match);
  }
  body = body.replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, MASK);
  return { body, redacted: body !== raw };
}

function safeResponseHeaderValue(value, echoes) {
  const scrubbedUrls = value
    .replace(/(\/\/)[^/?#<>\s]+@/g, `$1${MASK}@`)
    .replace(/([?&#])([^=?&#\s<>]+)=[^&#\s<>]*/g, (match, delimiter, key) => {
      let name;
      try { name = decodeURIComponent(key); } catch { return match; }
      return isSensitiveQueryName(name) || /^(?:code|sid|session(?:[-_]?id)?)$/i.test(name)
        ? `${delimiter}${key}=${MASK}` : match;
    });
  return safeResponse(Buffer.from(scrubbedUrls), undefined, echoes, false).body;
}

function safeResponseHeaders(headers, echoes) {
  const entries = [];
  const nameEchoes = echoes.map(value => value.toLowerCase());
  let remaining = RESPONSE_HEADER_LIMIT * 2;
  let redacted = false;
  for (const [rawName, rawValues] of Object.entries(headers)) {
    const name = rawName.toLowerCase();
    if (nameEchoes.some(echo => name.includes(echo))) {
      redacted = true;
      continue;
    }
    const values = rawValues.map(value => {
      const safe = isSensitiveResponseHeader(name) ? MASK : safeResponseHeaderValue(value, echoes);
      if (safe !== value) redacted = true;
      return safe;
    });
    const entry = [name, values.length === 1 ? values[0] : values];
    const bytes = Buffer.byteLength(JSON.stringify(entry));
    if (bytes > remaining) {
      redacted = true;
      continue;
    }
    remaining -= bytes;
    entries.push(entry);
  }
  return { headers: Object.fromEntries(entries), redacted };
}

function safeTraceId(value, echoes) {
  const id = typeof value === 'string' ? value.trim() : '';
  return /^[a-z0-9][a-z0-9._:-]{0,127}$/i.test(id) && redactEchoes(id, echoes) === id ? id : '';
}

function responseTraceId(headers, body, echoes) {
  for (const name of TRACE_HEADERS) {
    const id = safeTraceId(headers[name], echoes);
    if (id) return id;
  }
  const traceparent = /^00-([a-f0-9]{32})-([a-f0-9]{16})-[a-f0-9]{2}$/.exec(headers.traceparent);
  if (traceparent && !/^0+$/.test(traceparent[1]) && !/^0+$/.test(traceparent[2])) {
    const id = safeTraceId(traceparent[1], echoes);
    if (id) return id;
  }
  const b3 = /^([a-f0-9]{16}|[a-f0-9]{32})-([a-f0-9]{16})(?:-[01d](?:-[a-f0-9]{16})?)?$/.exec(headers.b3);
  if (b3 && !/^0+$/.test(b3[1]) && !/^0+$/.test(b3[2])) {
    const id = safeTraceId(b3[1], echoes);
    if (id) return id;
  }
  let parsed;
  try { parsed = JSON.parse(body); } catch { return ''; }
  for (const record of [parsed, ...TRACE_ENVELOPES.map(name => parsed?.[name])]) {
    for (const value of [...TRACE_FIELDS.map(name => record?.[name]), record?.trace?.id]) {
      const id = safeTraceId(value, echoes);
      if (id) return id;
    }
  }
  return '';
}

function exchange(url, addresses, { method, headers, payload, signal, maxResponseBytes, onSent }) {
  return new Promise((resolve, reject) => {
    const secure = url.protocol === 'https:';
    const client = secure ? https : http;
    const [first] = addresses;
    const outgoing = client.request(url, {
      method, headers, agent: false, signal, autoSelectFamily: true, maxHeaderSize: RESPONSE_HEADER_LIMIT,
      lookup: (_hostname, options, callback) => options.all
        ? callback(null, addresses) : callback(null, first.address, first.family),
    }, response => {
      onSent();
      const chunks = [];
      let received = 0;
      const finish = truncated => resolve({
        statusCode: response.statusCode, contentType: response.headers['content-type'], encoding: response.headers['content-encoding'],
        bytes: Buffer.concat(chunks, received), truncated, responseHeaders: response.headers, distinctHeaders: response.headersDistinct,
      });
      response.on('error', reject);
      response.on('data', chunk => {
        const remaining = maxResponseBytes - received;
        if (remaining > 0) {
          const part = chunk.subarray(0, remaining);
          chunks.push(part);
          received += part.length;
        }
        if (chunk.length > remaining) { finish(true); response.destroy(); }
      });
      response.on('end', () => finish(false));
    });
    let connected = false;
    let finished = false;
    // A queued write only counts after the connection is established and the request is flushed.
    function markSent() {
      if (connected && finished) onSent();
    }
    outgoing.once('socket', socket => {
      connected = secure ? socket.authorized : Boolean(socket.remoteAddress);
      if (connected) markSent();
      else socket.once(secure ? 'secureConnect' : 'connect', () => {
        connected = !secure || socket.authorized;
        markSent();
      });
    });
    outgoing.once('finish', () => {
      finished = true;
      markSent();
    });
    outgoing.on('error', reject);
    outgoing.end(payload);
  });
}

/** Send one request from the developer's machine. Redirects and proxy settings are not used. */
export async function executeUatRequest(request, {
  signal, workbenchPort, timeoutMs = DEFAULT_TIMEOUT, maxResponseBytes = RESPONSE_LIMIT, transientHeaders = {}, transientBody = {},
} = {}) {
  const url = new URL(validateUatTarget(request?.url));
  const method = request?.method;
  if (!METHODS.has(method)) throw new UatHttpError('测试请求方法无效。');
  const { headers, transient } = prepareHeaders(request.headers, transientHeaders);
  const body = prepareBody(request.body, transientBody, method);
  let payload;
  if (body) {
    payload = Buffer.from(JSON.stringify(body));
    if (payload.length > 128 * 1024) throw new UatHttpError('测试请求报文内容过长。');
    headers['content-type'] ??= 'application/json';
    headers['content-length'] = String(payload.length);
  }
  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const start = performance.now();
  let requestSent = false;
  try {
    combined.throwIfAborted();
    const addresses = await resolveTarget(url, workbenchPort, combined);
    combined.throwIfAborted();
    const { bytes, encoding, contentType, statusCode, truncated, responseHeaders, distinctHeaders } = await exchange(url, addresses, {
      method, headers, payload, signal: combined, maxResponseBytes: Math.min(RESPONSE_LIMIT, maxResponseBytes),
      onSent: () => { requestSent = true; },
    });
    const echoes = echoedValues([...transient, ...Object.entries(transientBody)]);
    const safe = safeResponse(bytes, encoding, echoes, truncated);
    const safeHeaders = safeResponseHeaders(distinctHeaders, echoes);
    const mediaType = contentType?.split(';', 1)[0].trim().toLowerCase() || '';
    return {
      statusCode, durationMs: Math.round(performance.now() - start), truncated,
      contentType: /^[\w!#$&^.+-]+\/[\w!#$&^.+-]+$/.test(mediaType)
        && !echoes.some(echo => mediaType.includes(echo.toLowerCase())) ? mediaType : '', body: safe.body,
      traceId: responseTraceId(responseHeaders, safe.body, echoes),
      responseHeaders: safeHeaders.headers, redacted: safe.redacted || safeHeaders.redacted,
    };
  } catch (error) {
    if (error instanceof UatHttpError) throw error;
    const failure = networkError(combined.aborted ? combined.reason : error);
    if (requestSent && !signal?.aborted && failure.status !== 409) {
      failure.requestSent = true;
      failure.durationMs = Math.round(performance.now() - start);
    }
    throw failure;
  }
}
