import { readFile, writeFile } from 'node:fs/promises';
import { sources } from './jobs-sources.mjs';
import { parse } from './jobs-parse.mjs';
import { createHash } from 'node:crypto';

// Only the two transfer steps in Actions have the scoped publisher credential.
const token = process.env.JOBS_FEED_PUBLISHER;
if (!/^[a-f0-9]{64}$/.test(token || '')) throw Error('Missing feed publisher');
const file = new URL('../jobs/feed.json',import.meta.url);
const settings = await readFile(new URL('../jobs/config.js',import.meta.url),'utf8');
const {url,key} = JSON.parse(settings.match(/window\.JOBS_PROJECT\s*=\s*(\{.*\})/)[1]);
if (url!=='https://negurzopqgpnqgzsivwe.supabase.co') throw Error('Unexpected project');
function check(feed) {
    const ids = new Set(feed?.companies?.map(c=>c.id));
    if (!Number.isFinite(Date.parse(feed?.checked)) || !sources.every(c=>ids.has(c.id)) ||
        ids.size!==feed.companies.length || feed.companies.some(c=>!/^https:\/\//.test(c.url) ||
        !Array.isArray(c.events))) throw Error('Incomplete snapshot');
    return feed;
}
async function request(method, body) {
    // PostgREST includes the primary key in UPDATE RETURNING even with
    // select=payload. The collector deliberately has no access to owner_id.
    const query = method==='GET' ? 'select=payload' : 'payload=not.is.null';
    const response = await fetch(url+'/rest/v1/jobs_feed?'+query,{
        method, redirect:'error', signal:AbortSignal.timeout(30000),
        headers:{apikey:key,'x-feed-publisher':token,'Content-Type':'application/json',Prefer:'return=minimal'},
        body
    });
    if (!response.ok) throw Error('Feed transfer HTTP '+response.status);
    if (method==='PATCH') return;
    const rows = await response.json();
    if (rows.length!==1) throw Error('Expected one protected feed');
    return check(rows[0].payload);
}
async function checkFalcom(payload) {
    const old = payload.companies.find(c=>c.id==='falcom');
    if (!old?.stale) return;
    try {
        // This authenticated helper only reads the two fixed official pages.
        const response = await fetch(url+'/functions/v1/jobs-falcom-check',{
            method:'POST',redirect:'error',signal:AbortSignal.timeout(26000),
            headers:{apikey:key,'x-region':'ap-northeast-1','x-feed-publisher':token}
        });
        if (!response.ok) throw Error('Regional check HTTP '+response.status);
        const {text} = await response.json();
        const data = parse('falcom',text);
        const revision = createHash('sha256').update(text).digest('hex').slice(0,16);
        if (old.revision && old.revision!==revision) old.changed = payload.checked;
        Object.assign(old,data,{revision,checked:payload.checked});
        delete old.stale;
        console.log('Regional check succeeded');
    } catch (error) {
        console.warn('Retained last verified record.',error.message.startsWith('Regional check HTTP')?error.message:'');
    }
}
if (process.argv[2]==='pull') {
    await writeFile(file,JSON.stringify(await request('GET')),{mode:0o600});
} else if (process.argv[2]==='push') {
    const payload = check(JSON.parse(await readFile(file,'utf8')));
    await checkFalcom(payload);
    await request('PATCH',JSON.stringify({payload}));
    const saved = await request('GET');
    if (saved.checked!==payload.checked) throw Error('Saved timestamp mismatch');
    console.log('Verified snapshot:',saved.companies.length,'companies');
} else throw Error('Specify pull or push');
