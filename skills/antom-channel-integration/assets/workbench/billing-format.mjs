import { getLocale, t } from './i18n.mjs';

const esc = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
const label = value => esc(typeof value === 'string' ? value : value[getLocale() === 'en' ? 'en' : 'zh']);

function billingTable({headers, rows}, title) {
  const cellContent = value => typeof value === 'string' ? `<code>${esc(value)}</code>` : label(value);
  return `<div class="contract-table-wrap" role="region" tabindex="0" aria-label="${title}">
    <table class="contract-table billing-table">
      <thead><tr>${headers.map(column => `<th scope="col">${label(column)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${cellContent(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>`;
}

export function renderBillingFormat({sections}, sectionId) {
  const selected = sections.find(section => section.id === sectionId) || sections[0];
  const title = label(selected.title);
  const navigation = sections.map(section => `<button type="button" class="contract-nav-button" data-billing-section="${esc(section.id)}"
    ${section === selected ? 'aria-current="page"' : ''}>${label(section.title)}</button>`).join('');
  return `<section class="contract-browser billing-reference"><div class="contract-layout">
    <nav class="contract-nav" aria-label="${t('账单规范目录')}">${navigation}</nav>
    <article class="contract-main"><h2 id="billing-section-title" tabindex="-1">${title}</h2>
      ${(selected.paragraphs || []).map(p => `<p>${label(p)}</p>`).join('')}
      ${selected.table ? billingTable(selected.table, title) : ''}
      ${selected.example ? `<pre class="billing-example" tabindex="0" role="region" aria-label="${t('CSV 示例')}"><code>${esc(selected.example)}</code></pre>` : ''}
    </article></div></section>`;
}
