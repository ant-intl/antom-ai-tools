// SPDX-License-Identifier: Apache-2.0
// Validate local resources; this is not a security or license clearance.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const skillRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const excluded = new Set(['target', 'node_modules', '.git', '.gitnexus', '.idea', '.codefuse', '.DS_Store', '__pycache__']);
const localizedScripts = new Set(['scripts/aci-workbench.mjs', 'scripts/aci-workbench.test.mjs',
    'scripts/workbench-implementation.mjs', 'scripts/workbench-delivery.mjs',
    'scripts/workbench-model.mjs', 'scripts/workbench-model.test.mjs', 'scripts/workbench-mixed-ui.test.mjs',
    'scripts/workbench-routing-ui.test.mjs', 'scripts/workbench-contract-renderer.test.mjs', 'scripts/workbench-delivery.test.mjs',
    'scripts/workbench-interface-mapping.mjs',
    'scripts/workbench-mapping-import.mjs', 'scripts/workbench-mapping-import.test.mjs', 'scripts/workbench-uat-http.mjs']);

/** Match rendered heading anchors, including repeated headings and explicit HTML IDs. */
function markdownAnchors(content) {
    const anchors = new Set();
    const counts = new Map();
    const prose = content.replace(/^```[^\n]*\n[\s\S]*?^```[^\n]*$/gm, '');
    for (const heading of prose.matchAll(/^#{1,6}\s+(.+?)(?:\s+#+)?\s*$/gm)) {
        const slug = heading[1].replace(/<[^>]*>/g, '').toLowerCase()
            .replace(/[^\p{L}\p{N}_ -]/gu, '').replace(/ /g, '-');
        const count = counts.get(slug) || 0;
        counts.set(slug, count + 1);
        let anchor = slug;
        if (count > 0) anchor = `${slug}-${count}`;
        anchors.add(anchor);
    }
    for (const match of prose.matchAll(/\b(?:id|name)=["']([^"']+)["']/g)) anchors.add(match[1]);
    return anchors;
}

/** Check the distributable tree including bundled SDK files, without changing it or reading build output. */
export function checkContent(root = skillRoot) {
    const files = [];
    const pending = [root];
    while (pending.length) {
        const directory = pending.pop();
        for (const entry of fs.readdirSync(directory, {withFileTypes: true})) {
            if (excluded.has(entry.name)) continue;
            const file = path.join(directory, entry.name);
            assert(!entry.isSymbolicLink(), `Symlinks are not distributable: ${file}`);
            if (entry.isDirectory()) pending.push(file);
            else files.push(file);
        }
    }

    let links = 0;
    let textFiles = 0;
    let localizedTextFiles = 0;
    const anchorCache = new Map();
    for (const file of files) {
        const relative = path.relative(root, file).split(path.sep).join('/');
        const textFile = /\.(?:md|txt|ftl|java|xml|pom|mjs|js|html|css|json|ya?ml)$/.test(file) || relative === 'scripts/aci-cli/bin/aci';
        if (textFile) {
            const content = fs.readFileSync(file, 'utf8');
            const localized = relative.startsWith('assets/workbench/') || localizedScripts.has(relative);
            assert(localized || !/\p{Script=Han}/u.test(content), `Use English in Skill and CLI content: ${relative}`);
            if (localized) localizedTextFiles++;
            textFiles++;
        }
        if (file.endsWith('.json')) JSON.parse(fs.readFileSync(file, 'utf8'));
        if (!file.endsWith('.md')) continue;
        for (const match of fs.readFileSync(file, 'utf8').matchAll(/\[[^\]\n]*\]\(([^)\n]+)\)/g)) {
            const target = match[1].replace(/^<|>$/g, '').split(/\s+"/)[0];
            if (/^(?:https?:|mailto:)/.test(target)) continue;
            const separator = target.indexOf('#');
            let pathname = target;
            let fragment = '';
            if (separator >= 0) {
                pathname = target.slice(0, separator);
                fragment = decodeURIComponent(target.slice(separator + 1));
            }
            let resolved = file;
            if (pathname) resolved = path.resolve(path.dirname(file), decodeURIComponent(pathname));
            assert(fs.existsSync(resolved), `Broken link in ${relative}: ${target}`);
            if (fragment && resolved.endsWith('.md')) {
                if (!anchorCache.has(resolved)) anchorCache.set(resolved, markdownAnchors(fs.readFileSync(resolved, 'utf8')));
                assert(anchorCache.get(resolved).has(fragment), `Broken anchor in ${relative}: ${target}`);
            }
            links++;
        }
    }

    const skill = fs.readFileSync(path.join(root, 'SKILL.md'), 'utf8');
    assert(skill.startsWith('---\nname: antom-channel-integration\n'));
    assert(skill.includes('license: Apache-2.0'));
    assert(skill.split('\n').length < 300, 'Keep Skill routing instructions concise');
    const noticesFile = path.join(root, 'scripts/aci-cli/THIRD-PARTY-NOTICES.md');
    assert(fs.existsSync(noticesFile), 'Retain the component license in THIRD-PARTY-NOTICES.md');
    const componentLicense = fs.readFileSync(noticesFile, 'utf8')
        .match(/^## Component license[ \t]*\r?\n([\s\S]*?)(?=^#{1,2}[ \t]+|(?![\s\S]))/m)?.[1];
    assert(componentLicense, 'Retain the component license section in THIRD-PARTY-NOTICES.md');
    assert(['Apache License', 'Version 2.0', 'END OF TERMS AND CONDITIONS'].every(marker => componentLicense.includes(marker)),
        'Retain the complete component Apache-2.0 license in THIRD-PARTY-NOTICES.md');
    assert(fs.existsSync(path.join(root, 'scripts/aci-cli/pom.xml')), 'Bundle CLI source with the Skill');
    const executable = path.join(root, 'scripts/aci-cli/aci-cli.jar');
    assert(fs.existsSync(executable) && fs.statSync(executable).isFile() && fs.statSync(executable).size > 0,
        'Bundle the executable ACI CLI JAR in the installed Skill');
    for (const name of ['common-sdk-1.5.5.jar', 'common-sdk-1.5.5.pom']) {
        const artifact = path.join(root, 'scripts/aci-cli/sdk', name);
        assert(fs.existsSync(artifact) && fs.statSync(artifact).isFile() && fs.statSync(artifact).size > 0,
            `Bundle the SDK JAR and standalone consumer POM with the CLI: ${name}`);
    }
    const resultRows = fs.readFileSync(path.join(root, 'references/result-code-catalog.md'), 'utf8')
        .split('\n').filter(line => line.trim().startsWith('|'));
    assert(resultRows.length > 0, 'Result-code tables must exist');
    for (const row of resultRows) assert.equal(row.trim().split('|').length, 4, 'Keep the two-column result-code tables');
    return {files: files.length, links, textFiles, localizedTextFiles};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    try {
        const report = checkContent();
        console.log(`PASS Skill content: ${report.files} files, ${report.links} local links/anchors, ${report.textFiles} text files (${report.localizedTextFiles} localized UI files); JSON and metadata checked`);
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}
