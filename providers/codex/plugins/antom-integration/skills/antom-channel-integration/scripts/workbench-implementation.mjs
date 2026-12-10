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

const implementationGoal = '依据机构接口文档或用户指定的规则，直接修改当前工程，完成实现、测试和打包，交付可用的 Adapter JAR。';

export function implementationPrompt(scope, methods) {
  return [
    '使用 antom-channel-integration Skill。' + implementationGoal,
    '读取 adapter-spec.json、integration-scope.json 和现有源码。所选 SPI 有 ' + methods.join('、') + '。下文用 ACI_SKILL_DIR 表示 SKILL.md 所在目录，按 references/implementation-workflow.md 执行。',
    '用户已指定字段映射或安全处理逻辑时，按指定规则开发，无需另交机构文档。结合已有文档和脱敏样例补足其他规则。遇到关键缺失或冲突，只询问影响实现的部分，同时继续其他可完成的工作。',
    '用 node "$ACI_SKILL_DIR/scripts/aci-contract.mjs" --project . --spi <方法名> 核对 AIS SDK 契约。直接在 Java 中实现请求、响应及通知的字段转换，处理必填条件、金额单位、枚举、数组、透传和异常。',
    '若为未经修改的 SPI 骨架，可自行提取非敏感规则，先运行 sh "$ACI_SKILL_DIR/scripts/aci-cli/bin/aci" implement --project . --rules <规则文件> --dry-run --json，核对变更后去掉 --dry-run 执行，再补全协议逻辑。已有开发或无法自动生成时，直接在原源码中增量修改，保留已有工作。禁止用 init 覆盖工程。无需用户编写规则文件或代码。',
    '逐方向落实签名原文、签名验签、加解密顺序、编码和密钥用途。优先使用 PlatformChannelSecurityService，商户取自 ChannelRequestContext。验签失败立即停止。禁止索取或保存真实密钥。',
    ...(scope.paymentType === 'mixed' ? ['卡与非卡共用 SPI 时，按已确认的识别条件选择协议，分别实现字段转换。'] : []),
    '结果码按 SPI 选择 ResultCodeApi 常量，例如 initPayment 用 ResultCodeApi.INIT_PAYMENT，notifyPayment 用 ResultCodeApi.PAYMENT_NOTIFY。ResultCodeHelper.mapping 直接传枚举，ResultCodeService.mapping 传 getCode()。按原码层级选择重载，见 references/result-code-rules.md。',
    ...(methods.some(method => !method.startsWith('notify')) ? ['出站调用选择对应的 ChannelRouteKey，先由平台 prepareRoute 确定路由，再组装、保护报文，通过 PlatformChannelHttpService 发起请求。'] : []),
    scope.unifiedNotifications?.length
      ? '同一 webhook 处理 ' + scope.unifiedNotifications.join('、') + '。核对 integration-scope.json 中 unifiedEventRules 的可选识别依据。实现 UnifiedNotificationHandler，按协议完成安全校验并识别 NotifyType。未知事件显式失败。业务通知复用 verifiedBody，按需实现回执。'
      : '',
    ...(methods.some(method => method.startsWith('notify') && !scope.unifiedNotifications?.includes(method))
      ? ['专用通知在安全校验后映射业务字段，按协议需要覆盖对应回执方法。默认返回平台标准回执。'] : []),
    ...(scope.notifications?.includes('notifyOnlineBankPayment') ? ['非卡跳转支付结果用 notifyOnlineBankPayment 映射 PaymentNotifyRequest，按机构协议覆盖 buildOnlineBankPaymentAck 构造回执。'
      + (scope.unifiedNotifications?.includes('notifyOnlineBankPayment') ? '共用 webhook 在验签后识别该事件时返回 ONLINE_BANK_PAYMENT_RESULT。' : '')] : []),
    '补齐所选 SPI 的真实调用路径测试，用独立预期覆盖成功、缺失字段、异常结果及适用的验签失败和回执。只模拟平台边界。禁止编造规则、跳过测试或保留未实现的业务占位逻辑。',
    '在当前工程运行 `mvn test`，修复失败并复测。本地编译可用 `mvn -B -q compile jar:jar`。最终运行 `sh "$ACI_SKILL_DIR/scripts/aci-cli/bin/aci" package --project . --json`，修复可解决的失败后重试。',
    '仅在打包成功且核实产物后，给出 artifact 路径、sha256、已实现的 SPI 和实际测试结果。若仍受阻，说明阻塞原因和缺少的最少信息。不得把编译产物当成交付验收结果或宣称已通过机构联调。',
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
    return portable + '\n请读取本机 Skill ' + JSON.stringify(skill) + ' 及其相对引用。' + implementationGoal;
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
    url.searchParams.set(tool.promptKey, '请阅读工程根目录的 IMPLEMENTATION.md 和 antom-channel-integration Skill。' + implementationGoal);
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
