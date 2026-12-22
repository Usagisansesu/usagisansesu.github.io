import { readFile, writeFile, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { sources } from './jobs-sources.mjs';
import { collect } from './jobs-fetch.mjs';
import { parse } from './jobs-parse.mjs';
import { discover } from './jobs-directory.mjs';

// A JS assignment also works when the user opens jobs/index.html from disk.
const json = process.argv.includes('--json');
const target = new URL(json ? '../jobs/feed.json' : '../jobs/feed.js', import.meta.url);
const prefix = 'window.JOBS_FEED = ';
const previous = await readFile(target, 'utf8').catch(error => {
    if (error.code === 'ENOENT') return json ? readFile(new URL('feed.js', target), 'utf8') : '';
    throw error;
});
const old = previous ? JSON.parse(previous.replace(/^window\.JOBS_FEED = /, '').trim().replace(/;$/, '')).companies : [];
const checked = new Date().toISOString();
const updated = new Map();
const directory = discover(old,checked);
await collect(({ id }, body) => {
    const data = parse(id, body);
    const revision = createHash('sha256').update(body).digest('hex').slice(0, 16);
    const last = old.find(row => row.id === id);
    const changed = last?.revision && last.revision !== revision ? checked : last?.changed;
    updated.set(id, { ...data, revision, checked, changed });
    console.log(id, data.events.length, 'events', data.action);
});

const companies = sources.map(source => {
    const latest = updated.get(source.id);
    if (latest) return { ...source, ...latest };
    const last = old.find(row => row.id === source.id);
    return { events: [], action: '手动核对 28 卒招聘信息', ...last, ...source, stale: true };
});
companies.push(...await directory);
const tmp = new URL(target.href + '.tmp');
const payload = JSON.stringify({ checked, companies }, null, 2)
    .replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
await writeFile(tmp, json ? payload + '\n' : prefix + payload + ';\n');
await rename(tmp, target);
console.log('Refreshed',companies.filter(c=>!c.stale).length,'/',companies.length,
    'including',companies.filter(c=>c.directory && c.cohort==='28卒' && !c.stale).length,'directory 28卒 leads');
process.exitCode = updated.size ? 0 : 1;
