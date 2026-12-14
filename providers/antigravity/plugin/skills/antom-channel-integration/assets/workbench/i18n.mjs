import {messages as shell} from './i18n-shell.mjs';
import {messages as scope} from './i18n-scope.mjs';
import {messages as delivery, formatDeliveryError} from './i18n-delivery.mjs';
import {messages as uat, formatUatError} from './i18n-uat.mjs';

const english = Object.freeze({...scope, ...delivery, ...uat, ...shell});
const preference = 'antom.aci.workbench.locale';
let locale = 'zh-CN';
// This module is also used by SDK helpers in Node. Only the browser has a language preference.
if (typeof window !== 'undefined') {
  try { if (window.localStorage.getItem(preference) === 'en') locale = 'en'; } catch { /* private mode */ }
}
export const getLocale = () => locale;
export function setLocale(value) {
  if (value !== 'en' && value !== 'zh-CN') return false;
  locale = value;
  try { window.localStorage.setItem(preference,value); } catch { /* storage unavailable */ }
  return true;
}
// Use with interface copy only. Never run object values or rendered HTML through the catalog.
export function t(key) {
  return locale === 'en' && Object.hasOwn(english,key) ? english[key] : key;
}
export function msg(key,...values) {
  return t(key).replace(/\{(\d+)\}/g,(marker,index) => index < values.length ? String(values[index]) : marker);
}
export function translateError(value) {
  if (typeof value !== 'string' || locale !== 'en') return value;
  const translatePart = part => {
    const known = t(part);
    if (known !== part) return known;
    const formatted = formatDeliveryError(part,t,msg);
    if (formatted !== part) return formatted;
    const uatMessage = formatUatError(part,t,msg);
    if (uatMessage !== part) return uatMessage;
    for (const [pattern, key] of serviceMessages) {
      const match = pattern.exec(part);
      if (match) return msg(key,...match.slice(1).map(t));
    }
    return part;
  };
  const whole = translatePart(value);
  if (whole !== value || !value.includes('；')) return whole;
  const parts = value.split('；'), translated = parts.map(translatePart);
  return translated.some((text,index)=>text!==parts[index]) ? translated.join('; ') : value;
}

// API errors may include a field name, limit, SDK version or tool name. Only match
// complete, known service messages; keep unrecognized diagnostics verbatim.
const serviceMessages = [
  [/^生成工程的 SDK 与工作台的 AIS SDK ([\d.]+) 不一致，请重新安装完整 Skill。$/, '生成工程的 SDK 与工作台的 AIS SDK {0} 不一致，请重新安装完整 Skill。'],
  [/^请按当前接入范围和 AIS SDK ([\d.]+) 重新生成开发包。$/, '请按当前接入范围和 AIS SDK {0} 重新生成开发包。'],
  [/^未检测到 (Codex|Claude Code|Qoder) 桌面端。请安装或手动打开工程目录。$/, '未检测到 {0} 桌面端。请安装或手动打开工程目录。'],
  [/^无法打开 (Codex|Claude Code|Qoder) 桌面端。请手动打开工程目录。$/, '无法打开 {0} 桌面端。请手动打开工程目录。'],
  [/^(.+?)格式不正确，最多 (\d+) 项$/, '{0}格式不正确，最多 {1} 项'],
  [/^请选择是否支持(.+)$/, '请选择是否支持{0}'],
  [/^请选择有效的(.+)$/, '请选择有效的{0}'],
  [/^请填写有效的(.+)$/, '请填写有效的{0}'],
  [/^请填写([A-Za-z0-9_-]+|币种|卡品牌|分期数)$/, '请填写{0}'],
];
