import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => JSON.parse(readFileSync(resolve(root, file), 'utf8'));
const portable = 'providers/agent-plugins/plugin';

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
});
