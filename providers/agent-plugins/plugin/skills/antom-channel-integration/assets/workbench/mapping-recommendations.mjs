import { parseJsonObject } from './json-editor.mjs';
import { bindMappingField, mappingRuleFormat } from './mapping-design.mjs';
import { isMappableFieldPath } from './mapping-array-rules.mjs';
import { routeKeyOf } from './mapping-directions.mjs';

const {version, maxMappings, maxKiB} = mappingRuleFormat;
const maxSourceBytes = maxKiB * 1024;

export function planMappingImport(source, item, direction, contract) {
  if (typeof source !== 'string' || !source.trim()) throw new Error('请输入映射 JSON。');
  if (source.length > maxSourceBytes || new TextEncoder().encode(source).length > maxSourceBytes) {
    throw new Error(`映射 JSON 不能超过 ${maxKiB} KB。`);
  }
  const rules = parseJsonObject(source.replace(/^\uFEFF/, ''), '映射规则必须为 JSON 对象');
  if (rules.version !== version) throw new Error(`映射 JSON 的 version 应为 ${version}。`);
  if (rules.spi !== item.method) throw new Error(`当前 SPI 为 ${item.method}，请核对 spi。`);
  if (rules.direction !== direction) throw new Error(`当前报文方向为 ${direction}，请核对 direction。`);
  const { routeKey = 'DEFAULT' } = rules;
  if (routeKey !== routeKeyOf(item)) throw new Error(`当前协议分支为 ${routeKeyOf(item)}，请核对 routeKey。`);
  if (!Array.isArray(rules.mappings) || rules.mappings.length > maxMappings) {
    throw new Error(`mappings 应为数组，最多支持 ${maxMappings} 条映射。`);
  }
  const institutionPaths = new Set();
  const aisPaths = new Set();
  for (const row of rules.mappings) {
    if (!isMappableFieldPath(row?.institutionField) || !isMappableFieldPath(row?.aisField)) throw new Error('请使用双方模型中的完整字段路径，数组内字段用 [] 标记。');
    if (institutionPaths.has(row.institutionField) || (direction === 'response' && aisPaths.has(row.aisField))) {
      throw new Error('mappings 有重复赋值，请核对后重新导入。');
    }
    institutionPaths.add(row.institutionField);
    aisPaths.add(row.aisField);
  }

  let fields = item[direction];
  let applied = 0;
  const rows = rules.mappings.map(({ institutionField, aisField }) => {
    const result = { institutionField, aisField };
    const existing = fields.find(field => field.path === institutionField);
    if (!existing) return { ...result, status: '机构字段不存在' };
    if (existing.aisField) return { ...result, status: existing.aisField === aisField ? '已存在' : '保留现有映射' };
    try {
      const bound = bindMappingField(fields, institutionField, aisField, direction, contract);
      fields = bound.map(field => field.path === institutionField ? { ...field, recommendation: 'imported' } : field);
      applied++;
      return { ...result, status: '可导入', importable: true };
    } catch (error) {
      return { ...result, status: error.message };
    }
  });
  return { fields, rows, applied };
}
