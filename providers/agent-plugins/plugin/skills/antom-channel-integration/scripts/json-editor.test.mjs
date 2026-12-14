import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getLocale, setLocale } from '../assets/workbench/i18n.mjs';
import { formatJson, highlightJson, jsonDiagnostic, parseJsonObject, renderJsonEditor } from '../assets/workbench/json-editor.mjs';

test('reports the exact line and column of malformed request JSON', () => {
  for (const [text, line, column] of [
    ['{\n  "amount": 50\n  "currency": "USD"\n}', 3, 3],
    ['{\r\n  "amount": 50,\r\n}', 3, 1],
    ['{\n  "arr": [1,]\n}', 2, 13],
    ['{\n  "bad": "\\q"\n}', 2, 12],
    ['{\n  "bad": "\\u12x4"\n}', 2, 15],
    ['{\n  "amount":', 2, 12],
    ['\n  [1, 2]', 2, 3],
  ]) {
    const error = jsonDiagnostic(text);
    assert.deepEqual([error.line, error.column], [line, column], text);
    assert.throws(() => parseJsonObject(text), new RegExp(`\\b${line}\\b.+\\b${column}\\b`));
  }
  assert.equal(jsonDiagnostic('{"amount":50,"a":[1,{"b":"\\u2028"}]}'), null);
});

test('formats whitespace without changing keys, strings or number spellings', () => {
  const input = ' { "big":9007199254740993,"exp":1.00E+05,"escaped":"\\u0061","exp":-0,"nested":[{},[true,null]] } ';
  const expected = [
    '{', '  "big": 9007199254740993,', '  "exp": 1.00E+05,', '  "escaped": "\\u0061",', '  "exp": -0,',
    '  "nested": [', '    {},', '    [', '      true,', '      null', '    ]', '  ]', '}',
  ].join('\n');
  assert.equal(formatJson(input), expected);
  assert.equal(formatJson(expected), expected);
});

test('highlights token kinds and escapes untrusted editor contents and attributes', () => {
  const text = '{"<key>":"</textarea><script>&","n":3,"yes":true}';
  const highlighted = highlightJson(text);
  assert.match(highlighted, /json-token-key/);
  assert.match(highlighted, /json-token-string/);
  assert.match(highlighted, /json-token-number/);
  assert.match(highlighted, /json-token-literal/);
  assert.match(highlighted, /&lt;script&gt;&amp;/);
  assert.doesNotMatch(highlighted, /<script>/);
  const markup = renderJsonEditor('request', text, { scope: '" onfocus="alert(1)' });
  assert.match(markup, /aria-describedby="request-error"/);
  assert.match(markup, /&lt;\/textarea&gt;&lt;script&gt;/);
  assert.doesNotMatch(markup, /<script>|onfocus="alert/);
});

test('switching the editor language updates its labels and diagnostic without translating request values', t => {
  const initialLocale = getLocale();
  t.after(() => setLocale(initialLocale));

  setLocale('zh-CN');
  const zhLabel = renderJsonEditor('request', '').match(/<label for="request">([^<]+)<\/label>/)[1];
  const invalid = '{\n  "amount": 1 "currency": "USD"}';
  const zhDiagnostic = jsonDiagnostic(invalid);
  assert.match(zhLabel, /\p{Script=Han}/u);
  const body = JSON.stringify({ description: zhLabel });

  setLocale('en');
  const html = renderJsonEditor('request', body);
  assert.match(html, /<label for="request">Request body<\/label>/);
  assert.match(html, />Format<\/button>/);
  assert.ok(html.includes(`{&quot;description&quot;:&quot;${zhLabel}&quot;}</textarea>`));
  assert.deepEqual(parseJsonObject(body), { description: zhLabel });
  const enDiagnostic = jsonDiagnostic(invalid);
  assert.equal(enDiagnostic.message, 'Expected a comma or }');
  assert.equal(enDiagnostic.offset, zhDiagnostic.offset);
  assert.throws(() => parseJsonObject(invalid), /Line 2, column 15: Expected a comma or }/);

  setLocale('zh-CN');
  assert.deepEqual(jsonDiagnostic(invalid), zhDiagnostic);
});
