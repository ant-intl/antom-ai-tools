import { routeKeyOf } from './mapping-directions.mjs';

const directions = [['request', '请求'], ['response', '响应'], ['notification', '通知']];

export const DELIVERY_INFORMATION_FIELDS = [
  { key: 'channelCode', label: '渠道编码', maxLength: 128 },
  { key: 'sdkVersion', label: 'AIS SDK 版本', required: true, maxLength: 100 },
  { key: 'implementationPackage', label: '实现包名', required: true, maxLength: 255 },
  { key: 'protocolReference', label: '机构协议版本与引用', maxLength: 2000 },
  { key: 'contacts', label: '开发与联调联系人', maxLength: 2000 },
  { key: 'limits', label: '已知限制', maxLength: 8000, multiline: true },
];

export const DELIVERY_ADAPTER_FIELDS = [
  { key: 'name', label: 'JAR 文件名', required: true, maxLength: 255 },
  { key: 'version', label: '制品版本', required: true, maxLength: 100 },
  { key: 'sha256', label: 'SHA-256', required: true, maxLength: 64 },
  { key: 'handoffReference', label: '交付文件引用', required: true, maxLength: 2000 },
];

export const DELIVERY_TABLES = {
  interfaces: { title: '接口实现', summaryFields: ['implementationClass'], columns: [
    { key: 'method', label: '接口', required: true, readonly: true },
    { key: 'implementationClass', label: '实现类', required: true, readonly: true },
    { key: 'spi', label: 'SPI', readonly: true },
    { key: 'requestType', label: '入参类型', readonly: true },
    { key: 'responseType', label: '出参类型', readonly: true },
    { key: 'institutionApi', label: '机构接口', required: true },
    { key: 'fixedAck', label: '固定 ACK（协议适用时填写）', maxLength: 2000 },
    { key: 'noResultCodeReason', label: '无业务结果码的协议依据（如适用）', maxLength: 2000 },
    { key: 'notes', label: '说明', multiline: true },
  ] },
  mapping: { title: '字段映射', legacy: true, columns: [
    { key: 'method', label: '接口', required: true },
    { key: 'direction', label: '方向', required: true, options: directions },
    { key: 'sourceField', label: '源字段', required: true, placeholder: '完整字段路径，如 paymentAmount.value' },
    { key: 'targetField', label: '目标字段', required: true, placeholder: '机构报文中的完整字段路径' },
    { key: 'conversion', label: '转换规则', required: true, multiline: true, placeholder: '金额单位、枚举、时区或格式转换规则' },
    { key: 'missingBehavior', label: '缺失处理', required: true, multiline: true, placeholder: '字段为空或缺失时如何处理' },
  ] },
  resultCodes: { title: '结果码映射', summaryFields: ['institutionCode', 'standardCode'], columns: [
    { key: 'method', label: '接口', required: true },
    { key: 'institutionCode', label: '机构结果码', required: true },
    { key: 'standardCode', label: 'AIS 标准结果码', required: true },
    { key: 'status', label: 'AIS 结果状态', required: true, options: [['S', 'S'], ['F', 'F'], ['U', 'U']] },
    { key: 'notes', label: '触发条件与说明', multiline: true },
  ] },
  endpoints: { title: '历史地址与通知配置', legacy: true, summaryFields: ['environment', 'url'], columns: [
    { key: 'method', label: '接口', required: true },
    { key: 'environment', label: '环境', required: true, options: [['UAT', 'UAT'], ['PRODUCTION', '生产']] },
    { key: 'url', label: '请求或通知地址', required: true, placeholder: 'https://' },
    { key: 'httpMethod', label: 'HTTP 方法', required: true, options: [['POST', 'POST'], ['GET', 'GET'], ['PUT', 'PUT'], ['PATCH', 'PATCH'], ['DELETE', 'DELETE']] },
    { key: 'notificationAck', label: '通知 ACK', multiline: true },
  ] },
  tests: { title: '历史本地测试', legacy: true, summaryFields: ['name', 'status'], columns: [
    { key: 'method', label: '接口', required: true },
    { key: 'name', label: '测试用例', required: true },
    { key: 'expected', label: '预期结果', required: true, multiline: true },
    { key: 'actual', label: '实际结果', required: true, multiline: true },
    { key: 'status', label: '测试状态', required: true, options: [['passed', '通过'], ['failed', '未通过'], ['not-run', '未执行']] },
    { key: 'reference', label: '测试记录引用' },
  ] },
  dependencies: { title: '依赖与版本', readonly: true, summaryFields: ['version', 'scope'], columns: [
    { key: 'coordinates', label: '依赖坐标', required: true },
    { key: 'version', label: '版本', required: true },
    { key: 'scope', label: 'Scope', required: true, options: [['provided', 'provided'], ['compile', 'compile'], ['runtime', 'runtime'], ['test', 'test'], ['system', 'system'], ['import', 'import']] },
    { key: 'purpose', label: '用途', required: true, multiline: true },
  ] },
  security: { title: '安全处理', summaryFields: ['mode', 'algorithm'], columns: [
    { key: 'methods', label: '适用接口', required: true, multiple: true },
    { key: 'direction', label: '方向', required: true, options: directions },
    { key: 'mode', label: '处理类型', required: true, options: [['signature', '签名'], ['verification', '验签'], ['encryption', '加密'], ['decryption', '解密']] },
    { key: 'algorithm', label: '算法', required: true },
    { key: 'keyId', label: '密钥标识', required: true },
    { key: 'rule', label: '计算规则', required: true, multiline: true },
    { key: 'placement', label: '签名或密文字段', required: true, placeholder: '请求头或 JSON 字段路径' },
    { key: 'failurePolicy', label: '失败处理', required: true, multiline: true },
  ] },
};

export const DELIVERY_LABELS = {
  overview: '交付概览', adapter: 'Adapter JAR', scope: '接入场景', keys: '密钥交付记录', legacy: '本地制品与历史材料', sdkSource: '制品 AIS SDK 版本来源',
  merchantMapping: '机构商户号对应关系', notes: '交付说明',
  id: '密钥标识', purpose: '用途', environment: '环境', format: '格式', handoffReference: '安全交付引用', status: '交付状态',
  inputMappings: '入参字段映射', outputMappings: '出参字段映射', scanRequired: '请先扫描交付 JAR',
  scannedInterfaces: 'JAR 实现接口', institutionApi: '机构接口', resultRules: '结果码映射', securityMethods: '安全处理适用接口',
  invalid: '交付信息格式无效', tooLong: '内容过长', incomplete: '请补齐',
};

export function deliverySdkIssue(target, declared, reported) {
  if (declared.length > 1) return `制品声明了多个 AIS SDK 版本（${declared.join('、')}），请统一为 ${target} 后重新构建并选择 JAR。`;
  const version = declared[0] || reported;
  if (version && version !== target) return `制品的 AIS SDK 版本为 ${version}，请使用 ${target} 重新构建并选择 JAR。`;
  return '';
}

export function completeDeliveryRow(key, row) {
  return DELIVERY_TABLES[key].columns.every(column => !column.required || (column.multiple
    ? Array.isArray(row[column.key]) && row[column.key].length
    : typeof row[column.key] === 'string' && row[column.key].trim()));
}

export function missingInterfaceSections(information, method) {
  const records = key => information[key].filter(row => row.method === method || row.method === '*');
  const callback = method.startsWith('notify') && information.interfaces.find(row => row.method === method);
  return [
    ['interfaces', DELIVERY_LABELS.institutionApi, records('interfaces')],
    ['resultCodes', DELIVERY_LABELS.resultRules, records('resultCodes'), callback?.noResultCodeReason],
  ].filter(([key, , rows, alternative]) => (!rows.length && !alternative?.trim()) || rows.some(row => !completeDeliveryRow(key, row)))
    .map(([, label]) => label);
}

export function createDeliveryInformation(sdkVersion = '') {
  return {
    version: 1,
    adapter: Object.fromEntries(DELIVERY_ADAPTER_FIELDS.map(({ key }) => [key, ''])),
    ...Object.fromEntries(DELIVERY_INFORMATION_FIELDS.map(({ key }) => [key, key === 'sdkVersion' ? sdkVersion : ''])),
    ...Object.fromEntries(Object.keys(DELIVERY_TABLES).map(key => [key, []])),
  };
}

// Older drafts track inherited API names with a three-part key. Preserve local edits on rescan.
export function seedDeliveryDesign(information, mapping, priorKeys = []) {
  const names = new Map((mapping?.interfaces || []).filter(item => routeKeyOf(item) === 'DEFAULT' && item.name)
    .map(item => [item.method, item.name]));
  const tracked = new Set(priorKeys);
  const keys = [];
  for (const entry of information.interfaces) {
    const key = JSON.stringify([entry.method, 'interface', '']);
    const name = names.get(entry.method);
    if (!name) continue;
    keys.push(key);
    if (!tracked.has(key) && !entry.institutionApi) entry.institutionApi = name;
  }
  return keys;
}

// Identity columns also describe which existing rules a supplement must preserve.
const supplementKeys = {
  interfaces: ['method'],
  resultCodes: ['method', 'institutionCode'],
  security: ['direction', 'mode', 'placement', 'keyId'],
};
const contextKeys = ['projectId', 'scopeRevision', 'artifactSha256', 'deliveryFingerprint'];

function supplementColumns(section) {
  return DELIVERY_TABLES[section].columns.filter(column => !column.readonly || column.key === 'method');
}

export function deliveryProposalPrompt(analysis, translate = text => text) {
  const schema = Object.fromEntries(Object.keys(supplementKeys).map(section => [section,
    supplementColumns(section).map(({ key, label, multiple, options }) => ({
      key, label: translate(label), ...(multiple ? { type: 'string[]' } : {}), ...(options ? { values: options.map(([value]) => value) } : {}),
    })),
  ]));
  const header = Object.fromEntries(contextKeys.map(key => [key, analysis[key]]));
  const interfaces = analysis.interfaces.map(({ method, spi, requestType, responseType, implementationClass }) =>
    ({ method, spi, requestType, responseType, implementationClass }));
  return [
    translate('根据我提供的渠道协议和 Adapter 实现，生成 UTF-8 文件 delivery-supplement.json，供我在本地工作台导入。'),
    translate('仅填写有依据的机构接口、结果码或安全规则。不确定的记录请省略。密钥仅填标识。'),
    translate('保留模板中的流程标识和指纹。information 的各项是记录数组，仅使用下方已扫描的接口及字段定义。'),
    translate('interfaces 中至少填写 institutionApi 或 notes；其他表按完整规则填写，说明 notes 可选。通知报文用 notification，ACK 用 response。'),
    translate('工作台只补充空白接口信息及新增规则。只生成文件，无需访问工作台或代为导入。'),
    translate('文件模板'), JSON.stringify({ version: 1, ...header, information: {} }, null, 2),
    translate('已扫描接口'), JSON.stringify(interfaces, null, 2),
    translate('information 各表字段'), JSON.stringify(schema, null, 2),
  ].join('\n');
}

export function planDeliverySupplement(proposal, analysis) {
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  if (!object(proposal) || proposal.version !== 1 || !object(proposal.information)
      || Object.keys(proposal).some(key => !['version', ...contextKeys, 'information'].includes(key))) {
    throw new Error('请选择由交付 Prompt 生成的 JSON 文件。');
  }
  if (contextKeys.some(key => proposal[key] !== analysis[key])) throw new Error('流程、JAR 或草稿已变更。请重新复制 Prompt。');
  const information = structuredClone(analysis.information);
  const methods = new Set(information.interfaces.map(row => row.method));
  const changes = [];
  let skipped = 0;
  for (const [section, rows] of Object.entries(proposal.information)) {
    if (!Object.hasOwn(supplementKeys, section) || !Array.isArray(rows) || rows.length > 1000) {
      throw new Error('交付文件包含无效的数据表。');
    }
    const title = DELIVERY_TABLES[section].title;
    const columns = supplementColumns(section);
    for (const [index, source] of rows.entries()) {
      const fail = message => { throw new Error(`${title}第 ${index + 1} 条：${message}`); };
      if (!object(source) || Object.keys(source).some(key => !columns.some(column => column.key === key))) fail('含有未知字段。');
      const row = {};
      for (const { key, label, required, multiple, options, maxLength } of columns) {
        const value = source[key];
        if (multiple) {
          if (!Array.isArray(value) || !value.length || value.some(method => !methods.has(method))) fail('请选择已扫描的接口。');
          row[key] = [...new Set(value)];
          continue;
        }
        if (value !== undefined && (typeof value !== 'string' || value.length > (maxLength || 8000))) fail(`${label}格式无效。`);
        row[key] = (value || '').trim();
        if (!row[key] && required && !(section === 'interfaces' && key === 'institutionApi')) fail(`缺少${label}。`);
        if (row[key] && options && !options.some(([option]) => option === row[key])) fail(`${label}取值无效。`);
      }
      if (Object.hasOwn(row, 'method') && !methods.has(row.method)) fail('请选择已扫描的接口。');
      const sameRule = candidate => supplementKeys[section].every(key => candidate[key] === row[key]);
      const existing = information[section].filter(sameRule);
      if (section === 'interfaces') {
        const target = existing[0];
        const fill = Object.entries(row).filter(([key, value]) => key !== 'method' && value && !target[key]);
        if (!row.institutionApi && !row.notes) fail('请填写机构接口或说明。');
        if (!fill.length) { skipped++; continue; }
        Object.assign(target, Object.fromEntries(fill));
        changes.push({ section, row: { method: row.method, ...Object.fromEntries(fill) } });
        continue;
      }
      if (section === 'security') {
        const covered = new Set(existing.flatMap(candidate => candidate.methods));
        row.methods = row.methods.filter(method => !covered.has(method));
        if (!row.methods.length) { skipped++; continue; }
      } else if (existing.length) { skipped++; continue; }
      if (information[section].length >= 1000) fail('已达记录上限。');
      information[section].push(row);
      changes.push({ section, row });
    }
  }
  return { information, changes, skipped };
}
