import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DomainError } from './workbench-model.mjs';

const desktopTools = new Map([
  ['codex', {label:'Codex', url:'codex://threads/new', folderKey:'path', promptKey:'prompt'}],
  ['claude', {label:'Claude Code', url:'claude://code/new', folderKey:'folder', promptKey:'q'}],
  ['qoder', {label:'Qoder'}],
]);
const runNative = promisify(execFile);
function startDesktop(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {shell:false, detached:true, stdio:'ignore'});
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

const native = {
  platform: process.platform,
  env: process.env,
  start: startDesktop,
  run: (command, args) => runNative(command, args, {shell:false, windowsHide:true, timeout:7000}),
};
const lookupMacHandler = `ObjC.import('AppKit');
  function run(argv) {
    const workspace = $.NSWorkspace.sharedWorkspace;
    const app = argv[0] === 'name' ? workspace.fullPathForApplication(argv[1])
      : workspace.URLForApplicationToOpenURL($.NSURL.URLWithString(argv[1])).path;
    return Boolean(ObjC.unwrap(app));
  }`;

export const supportsImplementationDesktop = id => desktopTools.has(id);

export function implementationPrompt(scope, methods) {
  return [
    '使用 antom-channel-integration skill，在当前工程根目录实现渠道 Adapter 并运行本地回归。',
    '读取 adapter-spec.json 和 integration-scope.json。本次选择的 SPI 有 ' + methods.join('、') + '。',
    '对照渠道开发文档、报文样例和 AIS SDK 的请求与响应类型，直接在 Java 源码中实现字段映射。核实字段含义、必填条件、格式、金额单位、枚举值和缺失处理，覆盖出站请求、渠道响应以及所选通知的解析与回执。缺少文档依据的规则请列为待确认项。',
    ...(scope.paymentType === 'mixed' ? ['卡与非卡共用 SPI 时，根据渠道文档中的识别条件选择处理逻辑，在源码中分别实现各协议的字段转换。'] : []),
    '在每个 SPI 的结果码映射中直接指定 common-sdk 的 ResultCodeApi 常量，例如 initPayment 使用 ResultCodeApi.INIT_PAYMENT，notifyPayment 使用 ResultCodeApi.PAYMENT_NOTIFY。调用 SDK 的 ResultCodeHelper.mapping 时直接传该枚举常量。Helper 按渠道原码层数提供单级、二级、三级重载，示例见 Skill 的 references/result-code-rules.md。直接调用底层 ResultCodeService.mapping 时传枚举的 getCode()。',
    '依据渠道协议在源码中确定路由及签名、验签和加解密要求。出站调用选择相应的 ChannelRouteKey，由平台 prepareRoute 获取该路由的 URL。',
    scope.unifiedNotifications?.length
      ? '同一 webhook 服务处理 ' + scope.unifiedNotifications.join('、') + '。按通知 SPI 名读取 integration-scope.json 中 unifiedEventRules 的可选识别依据。'
        + '请将填写的内容与机构协议或已验签的报文样例核对，依据不足时列为待确认项。实现 UnifiedNotificationHandler 验签（密文时验签并解密），再按已核实的事件字段与取值返回对应 NotifyType。未知事件显式失败。平台负责分派业务通知。按事件协议需要覆盖该业务的回执方法。'
      : methods.some(method => method.startsWith('notify')) ? '使用已选的专用通知 SPI，按事件协议需要覆盖对应回执方法。默认返回平台标准回执。' : '',
    ...(scope.notifications?.includes('notifyOnlineBankPayment') ? ['非卡跳转支付结果用 notifyOnlineBankPayment 映射 PaymentNotifyRequest，按机构协议覆盖 buildOnlineBankPaymentAck 构造回执。'
      + (scope.unifiedNotifications?.includes('notifyOnlineBankPayment') ? '共用 webhook 在验签后识别该事件时返回 ONLINE_BANK_PAYMENT_RESULT。' : '')] : []),
    '在所选 SPI 的占位方法中完成实现，保留其他本地工作。补充真实 SPI 路径的测试，覆盖路由、映射、验签失败及回执。不得编造签名规则、成功响应或测试结果。',
    '在工程根目录运行 `mvn test` 验证实现。需要本地编译 JAR 时运行 `mvn -B -q compile jar:jar`。完成开发和验收后，将 ACI_SKILL_DIR 指向本机 Skill 安装目录，运行 `sh "$ACI_SKILL_DIR/scripts/aci-cli/bin/aci" package --project . --json` 生成交付包。',
  ].filter(Boolean).join('\n');
}

function windowsTool(env, name) {
  return path.win32.join(env.SystemRoot || 'C:\\Windows', 'System32', name);
}

// Resolve only desktop registrations. Qoder's IDE protocol addresses a different product.
async function qoderApplication({platform, env, run}) {
  if (platform === 'linux' && (env.DISPLAY || env.WAYLAND_DISPLAY)) {
    const {stdout} = await run('/usr/bin/gio', ['mime', 'text/markdown']);
    return stdout.split(/\s+/).find(id => /^(?:com\.qoder\.)?qoder\.desktop$/i.test(id));
  }
  if (platform === 'win32') {
    const appPath = '\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\Qoder.exe';
    const registrations = ['HKCU' + appPath, 'HKLM' + appPath, 'HKCR\\Applications\\Qoder.exe\\shell\\open\\command'];
    for (const key of registrations) {
      try {
        const {stdout} = await run(windowsTool(env, 'reg.exe'), ['query', key, '/ve']);
        const executable = stdout.match(/\bREG_SZ[ \t]+"?([^\r\n"]+?\.exe)(?="|\s|$)/im)?.[1];
        if (executable && path.win32.isAbsolute(executable) && path.win32.basename(executable).toLowerCase() === 'qoder.exe') return executable;
      } catch { /* Try the next desktop registration. */ }
    }
  }
}

// Query the OS registration without launching a UI or looking up an agent executable on PATH.
async function desktopRegistration(tool, runtime) {
  const {platform, env, run} = runtime;
  try {
    if (platform === 'darwin') {
      const query = tool.url ? ['scheme', tool.url] : ['name', tool.label];
      const {stdout} = await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', lookupMacHandler, ...query]);
      return stdout.trim() === 'true' && tool.label;
    }
    if (!tool.url) return await qoderApplication(runtime);
    const scheme = new URL(tool.url).protocol.slice(0, -1);
    if (platform === 'linux' && (env.DISPLAY || env.WAYLAND_DISPLAY)) {
      const {stdout} = await run('/usr/bin/xdg-mime', ['query', 'default', 'x-scheme-handler/' + scheme]);
      return stdout.trim().endsWith('.desktop');
    }
    if (platform === 'win32') {
      const reg = windowsTool(env, 'reg.exe');
      try {
        await run(reg, ['query', 'HKCR\\' + scheme, '/v', 'URL Protocol']);
      } catch {
        await run(reg, ['query', 'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\' + scheme + '\\UserChoice', '/v', 'ProgId']);
      }
      return true;
    }
  } catch { /* No registered desktop handler, or the desktop service is unavailable. */ }
  return false;
}

export async function availableImplementationTools(runtime = native) {
  return Promise.all([...desktopTools].map(async ([id, tool]) => ({
    id, label: tool.label, available: Boolean(await desktopRegistration(tool, runtime)),
  })));
}

export async function implementationDirectory(workspace, project) {
  const id = project.generation?.generationId;
  if (!/^[a-f0-9-]{36}$/.test(id || '') || !/^[a-z][a-z0-9-]{1,63}$/.test(project.spec?.artifactId || '')) {
    throw new DomainError('请重新生成当前版本的 SPI 骨架。', 409);
  }
  const expected = path.join(await realpath(workspace), 'generated', id, project.spec.artifactId);
  if (await realpath(expected).catch(() => '') !== expected) throw new DomainError('生成工程已移动，请重新生成。', 409);
  const note = await lstat(path.join(expected, 'IMPLEMENTATION.md')).catch(() => null);
  if (!note?.isFile() || note.size > 32768) throw new DomainError('工程实现说明不可用，请重新生成。', 409);
  return expected;
}

export async function readImplementationPrompt(directory) {
  const file = await open(path.join(directory, 'IMPLEMENTATION.md'), constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > 32768) throw new DomainError('请重新生成当前设计的实现提示词。', 409);
    const portable = await file.readFile('utf8');
    const skill = fileURLToPath(new URL('../SKILL.md', import.meta.url));
    return portable + '\n本次工作台使用的 Skill 入口：' + JSON.stringify(skill) + '。请读取该文件及其相对引用。';
  } finally { await file.close(); }
}

export async function launchImplementationDesktop(id, directory, runtime = native) {
  const tool = desktopTools.get(id);
  if (!tool) throw new DomainError('请选择支持的桌面应用。');
  const registration = await desktopRegistration(tool, runtime);
  if (!registration) throw new DomainError(`未检测到 ${tool.label} 桌面端。请安装或手动打开工程目录。`, 409);

  let target;
  if (tool.url) {
    const url = new URL(tool.url);
    url.searchParams.set(tool.folderKey, directory);
    url.searchParams.set(tool.promptKey, '请阅读工程根目录的 IMPLEMENTATION.md，按其中的说明实现渠道 Adapter。');
    target = url.href.replaceAll('+', '%20');
  } else {
    target = path.join(directory, 'IMPLEMENTATION.md');
  }
  try {
    if (runtime.platform === 'darwin') {
      await runtime.run('/usr/bin/open', tool.url ? [target] : ['-a', registration, target]);
    } else if (runtime.platform === 'linux') {
      if (tool.url) await runtime.run('/usr/bin/gio', ['open', target]);
      else await runtime.run('/usr/bin/gtk-launch', [registration, pathToFileURL(target).href]);
    } else if (tool.url) {
      await runtime.run(windowsTool(runtime.env, 'rundll32.exe'), ['url.dll,FileProtocolHandler', target]);
    } else {
      await runtime.start(registration, [target]);
    }
  } catch {
    throw new DomainError(`无法打开 ${tool.label} 桌面端。请手动打开工程目录。`, 409);
  }
  return {mode: tool.url ? 'project' : 'app'};
}
