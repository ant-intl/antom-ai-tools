/** The offline receipt identifies the formal package and the SPI needing changes. */
export function readReviewReceipt(receipt, context, methods) {
  if (!receipt || Array.isArray(receipt) || receipt.schemaVersion !== 1) throw new Error('请选择版本为 1 的复核回执 JSON。');
  for (const [key, label] of [['flowId','接入流程'], ['artifactSha256','正式 JAR'], ['uatPackageSha256','UAT 复核包']]) {
    if (!context?.[key] || receipt[key] !== context[key]) throw new Error('回执与当前' + label + '不匹配。');
  }
  if (!['approved','changes_requested'].includes(receipt.status)) throw new Error('回执状态须为 approved 或 changes_requested。');
  const text = (key, label, max, required) => {
    const value = receipt[key] ?? '';
    if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw new Error('请核对回执中的' + label + '。');
    return value.trim();
  };
  const affectedSpi = receipt.affectedSpi ?? [];
  if (!Array.isArray(affectedSpi) || affectedSpi.some(method => !methods.includes(method))) throw new Error('回执列出了当前接入范围之外的 SPI。');
  if (affectedSpi.length && receipt.status !== 'changes_requested') throw new Error('只有需要补充的回执可以列出待处理 SPI。');
  return {schemaVersion:1, ...context, status:receipt.status, reviewer:text('reviewer','复核人',160,true),
    record:text('record','复核记录',4096,true), notes:text('notes','复核说明',16384,false), affectedSpi:[...new Set(affectedSpi)]};
}
