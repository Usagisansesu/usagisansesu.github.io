import { readFile, writeFile, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { sources } from './jobs-sources.mjs';
import { collect } from './jobs-fetch.mjs';
import { parse } from './jobs-parse.mjs';
import { discover } from './jobs-directory.mjs';

// The scheduled workflow restores the protected snapshot before collection.
if (!process.argv.includes('--json')) {
    console.log('Cloud-only collection is enabled. No local snapshot was written.');
    process.exit(0);
}
const target = new URL('../jobs/feed.json', import.meta.url);
const old = JSON.parse(await readFile(target,'utf8')).companies;
if (!Array.isArray(old) || !old.length) throw Error('Missing previous snapshot');
const checked = new Date().toISOString();
const updated = new Map();
const directory = discover(old,checked);
await collect(({ id }, body) => {
    const data = parse(id, body);
    const revision = createHash('sha256').update(body).digest('hex').slice(0, 16);
    const last = old.find(row => row.id === id);
    const changed = last?.revision && last.revision !== revision ? checked : last?.changed;
    updated.set(id, { ...data, revision, checked, changed });
});

const companies = sources.map(source => {
    const latest = updated.get(source.id);
    const last = old.find(row => row.id === source.id);
    if (latest) return { ...source, summary:last?.summary || '请核对官网公布的应聘条件。', ...latest };
    return { events: [], action: '手动核对 28 卒招聘信息', ...last, ...source, stale: true };
});
companies.push(...await directory);
const tmp = new URL(target.href + '.tmp');
const payload = JSON.stringify({ checked, companies }, null, 2)
    .replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
await writeFile(tmp, payload + '\n');
await rename(tmp, target);
console.log('Refreshed',companies.filter(c=>!c.stale).length,'/',companies.length,
    'including',companies.filter(c=>c.directory && c.cohort==='28卒' && !c.stale).length,'directory 28卒 leads');
process.exitCode = updated.size ? 0 : 1;
