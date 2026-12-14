import { t, msg } from './i18n.mjs';

const whitespace = /[ \t\r\n]+/y;
const number = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const literal = /true|false|null/y;
const hex = /^[0-9a-f]$/i;
const scrollListeners = new WeakSet();

function scanString(text, start) {
  const invalid = (offset, message) => ({ kind: 'invalid', start, end: Math.min(offset + 1, text.length), offset, message });
  for (let offset = start + 1; offset < text.length; offset += 1) {
    const character = text[offset];
    if (character === '"') return { kind: 'string', start, end: offset + 1 };
    if (character.charCodeAt(0) < 32) return invalid(offset, '字符串包含未转义的控制字符');
    if (character !== '\\') continue;
    offset += 1;
    if (text[offset] === 'u') {
      for (let digit = 0; digit < 4; digit += 1) {
        offset += 1;
        if (offset >= text.length || !hex.test(text[offset])) return invalid(offset, 'Unicode 转义需要四位十六进制数字');
      }
    } else if (offset >= text.length || !'"\\/bfnrt'.includes(text[offset])) {
      return invalid(offset, '无效的字符串转义');
    }
  }
  return invalid(text.length, '字符串缺少结束引号');
}

function* tokens(text) {
  for (let start = 0; start < text.length;) {
    const character = text[start];
    if (character === '"') {
      const token = scanString(text, start);
      yield token;
      start = token.end;
      continue;
    }
    if ('{}[]:,'.includes(character)) {
      yield { kind: 'punctuation', start, end: start + 1 };
      start += 1;
      continue;
    }
    let kind, pattern;
    if (' \t\r\n'.includes(character)) [kind, pattern] = ['space', whitespace];
    else if ('-0123456789'.includes(character)) [kind, pattern] = ['number', number];
    else if ('tfn'.includes(character)) [kind, pattern] = ['literal', literal];
    if (pattern) {
      pattern.lastIndex = start;
      const match = pattern.exec(text);
      if (match) {
        const end = pattern.lastIndex;
        yield { kind, start, end };
        start = end;
        continue;
      }
    }
    yield { kind: 'invalid', start, end: start + 1, offset: start, message: '无效的 JSON 字符' };
    start += 1;
  }
}

function locate(text, offset, message) {
  const lines = text.slice(0, offset).split(/\r\n|\r|\n/);
  return { offset, line: lines.length, column: lines.at(-1).length + 1, message: t(message) };
}

// Native parsing handles valid input. This state machine locates errors without
// depending on the wording or positional metadata of an engine's SyntaxError.
function locateSyntaxError(text) {
  const frames = [{ kind: 'root', state: 'value' }];
  for (const token of tokens(text)) {
    if (token.kind === 'space') continue;
    if (token.kind === 'invalid') return locate(text, token.offset, token.message);
    const frame = frames.at(-1);
    const mark = token.kind === 'punctuation' ? text[token.start] : '';
    const fail = message => locate(text, token.start, message);
    const close = frame.kind === 'object' ? '}' : ']';
    if (frame.state === 'end') {
      if (frame.kind === 'root') return fail('JSON 值后存在多余内容');
      if (mark === close) frames.pop();
      else if (mark === ',') frame.state = frame.kind === 'object' ? 'key' : 'value';
      else return fail(msg('此处应为逗号或 {0}', close));
    } else if (frame.state === 'first-key' || frame.state === 'key') {
      if (mark === '}' && frame.state === 'first-key') frames.pop();
      else if (token.kind === 'string') frame.state = 'colon';
      else return fail('此处应为带双引号的属性名');
    } else if (frame.state === 'colon') {
      if (mark !== ':') return fail('属性名后缺少冒号');
      frame.state = 'value';
    } else if (mark === ']' && frame.state === 'first-value') {
      frames.pop();
    } else if (!mark || mark === '{' || mark === '[') {
      frame.state = 'end';
      if (mark === '{') frames.push({ kind: 'object', state: 'first-key' });
      if (mark === '[') frames.push({ kind: 'array', state: 'first-value' });
    } else {
      return fail('此处缺少 JSON 值');
    }
  }
  const { kind, state } = frames.at(-1);
  if (state === 'colon') return locate(text, text.length, '属性名后缺少冒号');
  if (state === 'value') return locate(text, text.length, '此处缺少 JSON 值');
  if (state === 'key') return locate(text, text.length, '此处缺少属性名');
  if (kind !== 'root') return locate(text, text.length, msg('缺少结束符 {0}', kind === 'object' ? '}' : ']'));
  return locate(text, text.length, 'JSON 格式不正确');
}

function inspectJsonObject(text, objectError = '请求报文必须为 JSON 对象') {
  let value;
  try { value = JSON.parse(text); }
  catch { return { diagnostic: locateSyntaxError(text) }; }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { diagnostic: locate(text, text.search(/[^ \t\r\n]/), objectError) };
  }
  return { value, diagnostic: null };
}

export function jsonDiagnostic(text) {
  return inspectJsonObject(text).diagnostic;
}

function errorText(error) {
  return msg('第 {0} 行，第 {1} 列：{2}', error.line, error.column, error.message);
}

export function parseJsonObject(text, objectError) {
  const { value, diagnostic } = inspectJsonObject(text, objectError);
  if (diagnostic) throw new SyntaxError(errorText(diagnostic));
  return value;
}

const escapeHtml = text => String(text).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

export function highlightJson(text) {
  const lexemes = [...tokens(text)];
  return lexemes.map((token, index) => {
    const escaped = escapeHtml(text.slice(token.start, token.end));
    if (token.kind === 'space') return escaped;
    const next = lexemes[index + (lexemes[index + 1]?.kind === 'space' ? 2 : 1)];
    const kind = token.kind === 'string' && next && text[next.start] === ':' ? 'key' : token.kind;
    return `<span class="json-token-${kind}">${escaped}</span>`;
  }).join('');
}

export function formatJson(text) {
  parseJsonObject(text);
  const lexemes = [...tokens(text)].filter(token => token.kind !== 'space');
  let output = '';
  let level = 0;
  let previous = '';
  const newline = () => {
    if (output.length + level * 2 > 1024 * 1024) throw new RangeError(t('报文展开后过长，无法格式化'));
    output += '\n' + '  '.repeat(level);
  };
  for (const token of lexemes) {
    const value = text.slice(token.start, token.end);
    if (value === '}' || value === ']') {
      level -= 1;
      if (previous !== '{' && previous !== '[') newline();
      output += value;
    } else {
      if (previous === '{' || previous === '[' || previous === ',') newline();
      output += value === ':' ? ': ' : value;
      if (value === '{' || value === '[') level += 1;
    }
    previous = value;
  }
  return output;
}

export function renderJsonEditor(id, value, { disabled = false, rows = 13, scope = '' } = {}) {
  const escapedId = escapeHtml(id);
  return `<div class="field json-editor" data-json-editor>
    <div class="json-editor-surface">
      <div class="json-editor-toolbar">
        <div class="json-editor-label">
          <label for="${escapedId}">${t('请求报文')}</label>
          <span>JSON</span>
        </div>
        <button type="button" class="btn btn-small json-editor-format" data-action="format-json-editor" ${disabled ? 'disabled' : ''}>${t('格式化')}</button>
      </div>
      <div class="json-editor-viewport">
        <pre class="json-editor-lines" data-json-editor-lines aria-hidden="true"></pre>
        <pre class="json-editor-highlight" data-json-editor-highlight aria-hidden="true"></pre>
        <textarea id="${escapedId}" name="${escapedId}" rows="${escapeHtml(rows)}" wrap="off" spellcheck="false"
          autocapitalize="off" autocomplete="off" data-checkout-editor-scope="${escapeHtml(scope)}" aria-describedby="${escapedId}-error" ${disabled ? 'disabled' : ''}>
${escapeHtml(value)}</textarea>
      </div>
    </div>
    <p id="${escapedId}-error" class="json-editor-error" data-json-editor-error aria-live="polite" hidden></p>
  </div>`;
}

function syncJsonEditorScroll(textarea) {
  const editor = textarea.closest('[data-json-editor]');
  if (!editor) return;
  const viewport = textarea.parentElement;
  viewport.style.setProperty('--json-scrollbar-x', `${textarea.offsetWidth - textarea.clientWidth}px`);
  viewport.style.setProperty('--json-scrollbar-y', `${textarea.offsetHeight - textarea.clientHeight}px`);
  const backdrop = editor.querySelector('[data-json-editor-highlight]');
  backdrop.scrollTop = textarea.scrollTop;
  backdrop.scrollLeft = textarea.scrollLeft;
  editor.querySelector('[data-json-editor-lines]').scrollTop = textarea.scrollTop;
}

function showDiagnostic(textarea, message) {
  const output = textarea.closest('[data-json-editor]')?.querySelector('[data-json-editor-error]');
  if (!output) return;
  if (output.textContent !== message) output.textContent = message;
  output.hidden = !message;
  textarea.setAttribute('aria-invalid', String(Boolean(message)));
}

export function refreshJsonEditor(textarea) {
  const editor = textarea?.closest('[data-json-editor]');
  if (!editor) return null;
  const text = textarea.value;
  const lineCount = text.split(/\r\n|\r|\n/).length;
  editor.querySelector('[data-json-editor-lines]').textContent = Array.from({ length: lineCount }, (_, index) => index + 1).join('\n') + '\n';
  editor.querySelector('[data-json-editor-highlight]').innerHTML = highlightJson(text) + '\n';
  const diagnostic = jsonDiagnostic(text);
  showDiagnostic(textarea, diagnostic ? errorText(diagnostic) : '');
  if (!scrollListeners.has(textarea)) {
    textarea.addEventListener('scroll', () => syncJsonEditorScroll(textarea), { passive: true });
    scrollListeners.add(textarea);
  }
  syncJsonEditorScroll(textarea);
  return diagnostic;
}

export function focusJsonEditorError(textarea) {
  const diagnostic = refreshJsonEditor(textarea);
  if (!diagnostic || textarea.disabled) return diagnostic;
  textarea.focus();
  textarea.setSelectionRange(diagnostic.offset, diagnostic.offset);
  const height = Number.parseFloat(textarea.ownerDocument.defaultView?.getComputedStyle(textarea).lineHeight);
  if (Number.isFinite(height)) {
    const top = (diagnostic.line - 1) * height;
    if (top < textarea.scrollTop || top + height > textarea.scrollTop + textarea.clientHeight) {
      textarea.scrollTop = Math.max(0, top - height);
    }
  }
  syncJsonEditorScroll(textarea);
  return diagnostic;
}

export function formatJsonEditor(textarea) {
  if (!textarea || textarea.disabled || focusJsonEditorError(textarea)) return false;
  let formatted;
  try {
    formatted = formatJson(textarea.value);
  } catch (error) {
    showDiagnostic(textarea, error.message);
    return false;
  }
  if (formatted !== textarea.value) {
    textarea.value = formatted;
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    refreshJsonEditor(textarea);
  }
  return true;
}
