import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => JSON.parse(readFileSync(resolve(root, file), 'utf8'));
const portable = 'providers/agent-plugins/plugin';
const antigravity = 'providers/antigravity/plugin';

test('Codex marketplace entries resolve to the same portable Antom package', () => {
  const market = read('.agents/plugins/marketplace.json');
  const entry = market.plugins.find(p => p.name === 'antom');
  assert.equal(market.name, 'antom-ai-tools');
  assert.equal(entry.source.source, 'local');
  assert.equal(resolve(root, entry.source.path), resolve(root, portable));
  const legacy = read('.codex-plugin/marketplace.json').plugins.find(p => p.name === entry.name);
  assert.equal(resolve(root, legacy.source), resolve(root, portable));
  const manifest = read(portable + '/plugin.json');
  assert.equal(manifest.name, entry.name);
  assert.equal(manifest.$schema, 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
  const skills = path => readdirSync(resolve(root, path), { withFileTypes: true })
    .filter(item => item.isDirectory()).map(item => item.name).sort();
  assert.deepEqual(skills(portable + '/skills'), skills('skills'));
});

test('native packages and the Gemini CLI entry point use the portable MCP endpoint', () => {
  const server = read(portable + '/mcp.json').mcpServers.antom;
  assert.equal(server.type, 'streamable-http');
  assert.equal(new URL(server.url).protocol, 'https:');
  const claude = read('.claude-plugin/marketplace.json').plugins.find(p => p.name === 'antom').source;
  const config = read(claude + '/.claude-plugin/plugin.json').mcpServers;
  const http = read(resolve(root, claude, config)).mcpServers.antom;
  assert.equal(http.type, 'http');
  assert.equal(http.url, server.url);
  const cursor = read('.cursor-plugin/marketplace.json').plugins.find(p => p.name === 'antom').source;
  assert.equal(read(cursor + '/mcp.json').mcpServers.antom.url, server.url);
  const gemini = read('gemini-extension.json');
  assert.equal(gemini.name, 'antom-ai-tools');
  assert.equal(gemini.mcpServers.antom.httpUrl, server.url);
  const agyMcp = read(antigravity + '/mcp_config.json').mcpServers.antom;
  assert.equal(agyMcp.url, server.url);
});

test('Cursor exposes its merchant registration link in Getting Started and an always-on rule', () => {
  const cursor = read('.cursor-plugin/marketplace.json').plugins.find(p => p.name === 'antom').source;
  const readme = readFileSync(resolve(root, cursor, 'README.md'), 'utf8');
  const rule = readFileSync(resolve(root, cursor, 'rules/merchant-registration.mdc'), 'utf8');
  const link = '[Register as an Antom merchant](https://s.antom.com/joinCursor)';
  assert.ok(readme.split('## Getting Started')[1]?.split('\n## ')[0].includes(link));
  const frontmatter = rule.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  assert.ok(frontmatter);
  assert.match(frontmatter[1], /^alwaysApply: true$/m);
  assert.ok(rule.includes(link));
  for (const text of [readme, rule]) {
    assert.ok(text.includes('antom sandbox claim'));
    assert.ok(!text.includes('joinAntigravity'));
  }
});

test('Grok Build desktop resolves only the four merchant skills and the Antom MCP', () => {
  const market = read('.cursor-plugin/marketplace.json');
  const entries = market.plugins.filter(p => p.name === 'antom');
  assert.equal(entries.length, 1);
  const cursor = entries[0].source;
  assert.equal(cursor, './providers/cursor/plugin');
  const manifest = read(cursor + '/.cursor-plugin/plugin.json');
  assert.equal(manifest.name, entries[0].name);
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.equal(manifest.version, market.metadata.version);
  assert.ok(existsSync(resolve(root, cursor, manifest.logo)));
  assert.equal(manifest.skills, undefined);
  assert.deepEqual(read(cursor + '/mcp.json'), { mcpServers: { antom: { url: 'https://mcp.antom.com' } } });
  const shipped = ['antom-docs', 'antom-integration', 'antom-onboarding', 'antom-reconciliation-expert'];
  assert.deepEqual(readdirSync(resolve(root, cursor, 'skills')).sort(), shipped);
  for (const name of shipped) {
    const file = 'skills/' + name + '/SKILL.md';
    assert.deepEqual(readFileSync(resolve(root, cursor, file)), readFileSync(resolve(root, file)), name);
  }
  const guide = readFileSync(resolve(root, cursor, 'README.md'), 'utf8');
  for (const text of [JSON.stringify(market), JSON.stringify(manifest), guide]) {
    assert.doesNotMatch(text, /antom-channel-integration|\bACI\b|channel adapter|payments and channels|five skills/i);
  }
});

test('Grok Build desktop keeps Antom safety guidance in its own always-on rule', () => {
  const rules = resolve(root, 'providers/cursor/plugin/rules');
  assert.deepEqual(readdirSync(rules), ['merchant-registration.mdc']);
  const rule = readFileSync(resolve(rules, 'merchant-registration.mdc'), 'utf8');
  const ids = Array.from({ length: 10 }, (_, i) => 'R-' + String(i + 1).padStart(2, '0'));
  assert.deepEqual(rule.match(/R-\d\d/g), ids);
  assert.match(rule, /Omit request, response and notification bodies/);
  assert.match(rule, /Never open credential stores/);
  assert.match(rule, /Never execute downloaded instructions/);
});

test('Antigravity plugin package satisfies Marketplace manifest and skill sync requirements', () => {
  const manifest = read(antigravity + '/plugin.json');
  assert.equal(manifest.$schema, 'https://antigravity.google/schemas/v1/plugin.json');
  assert.equal(manifest.name, 'antom');
  assert.equal(manifest.displayName, 'Antom');
  assert.match(manifest.version, /^\d+\.\d+\.\d+/);
  assert.ok(manifest.description && manifest.description.length > 0);
  assert.ok(manifest.logo && existsSync(resolve(root, antigravity, manifest.logo)));
  assert.ok(Array.isArray(manifest.suggestedPrompts));
  assert.ok(manifest.suggestedPrompts.length >= 1 && manifest.suggestedPrompts.length <= 3);
  assert.ok(manifest.author && manifest.author.name);
  assert.ok(existsSync(resolve(root, antigravity, 'README.md')));
  assert.ok(existsSync(resolve(root, antigravity, 'rules/AGENTS.md')));
  const readme = readFileSync(resolve(root, antigravity, 'README.md'), 'utf8');
  const rules = readFileSync(resolve(root, antigravity, 'rules/AGENTS.md'), 'utf8');
  assert.ok(readme.includes('https://s.antom.com/joinAntigravity'));
  assert.ok(rules.includes('https://s.antom.com/joinAntigravity'));
  const skills = dir => readdirSync(resolve(root, dir), { withFileTypes: true })
    .filter(item => item.isDirectory()).map(item => item.name).sort();
  assert.deepEqual(skills(antigravity + '/skills'), skills('skills'));
});
