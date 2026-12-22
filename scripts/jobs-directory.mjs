import { get } from 'node:https';
import { lookup } from 'node:dns';
import { isIP, BlockList } from 'node:net';
import { createHash } from 'node:crypto';
import { plain } from './jobs-fetch.mjs';
import { sources } from './jobs-sources.mjs';
import { gameEmployer } from './jobs-studios.mjs';

// Directories provide leads only. All published evidence comes from employer pages.
const directories = [
    'https://shinsotsushukatsu-real.com/game-company-list/',
    'https://gamemakers.jp/company-list'
];
const leads = [
    ['NHN PlayArt','https://recruit.jobcan.jp/nhn/job_offers/2274787'],
    ['コロプラ','https://i.colopl.co.jp/recruit/graduate/'],
    ['ケーツー','https://k2-games.snar.jp/jobboard/detail.aspx?id=P5CFTVOifvs'],
    ['Aiming','https://hrmos.co/pages/aiming/jobs/2210232845074915330'],
    ['サクセス','https://recruit.jobcan.jp/success-corp/job_offers/2340391'],
    ['Yostar','https://yostar.snar.jp/'],
    ['EXNOA（DMM GAMES）','https://dmmgames.co.jp/recruit/newgrads/'],
    ['バンダイナムコエンターテインメント','https://www.bandainamcoent.co.jp/job/grad/'],
    ['アンバウンド','https://hrmos.co/pages/unbound/jobs']
];
const domain = host => host.split('.').slice(/\.(?:co|ne|or|ac)\.jp$|\.snar\.jp$/.test(host) ? -3 : -2).join('.');
const family = url => ['hrmos.co','herp.careers','recruit.jobcan.jp'].includes(url.hostname)
    ? url.hostname + url.pathname.split('/').slice(0,url.hostname === 'recruit.jobcan.jp' ? 2 : 3).join('/')
    : domain(url.hostname);
const normalized = name => name.normalize('NFKC').toLowerCase().replace(/株式会社|有限会社|[\s・.、ー\-]/g,'');
const excluded = new Set([...sources.flatMap(s => [s.name,s.alias]),
    'スクエア・エニックス','バンダイナムコスタジオ','サイバーコネクトツー','コナミ','カプコン','セガ','コーエーテクモ',
    'ドワンゴ','エヌディーキューブ','エイミング','ケーツー（K2）'].map(normalized));
const existingHosts = new Set([...sources.map(s => family(new URL(s.url))),
    'cygames.co.jp','fromsoftware.jp','creatures.co.jp','dwango.co.jp','ndcube.co.jp','k2games.jp','adglobe.co.jp','aiming-inc.com','success-corp.co.jp']);

export function publicURL(raw, base) {
    try {
        const url = new URL(raw.replaceAll('&amp;','&'), base);
        if (url.protocol === 'http:') url.protocol = 'https:';
        if (url.protocol !== 'https:' || url.port || url.username || url.password ||
            isIP(url.hostname) || !/^[a-z0-9.-]+\.(jp|com|net|org|co|games|game|studio|inc|io|careers)$/.test(url.hostname) ||
            /(?:^|\.)(?:google|facebook|x|twitter|youtube|instagram|linkedin|mynavi|rikunabi|wantedly|note|amazonaws|github|githubusercontent)\./.test(url.hostname) ||
            url.href.length > 500 || /\.(pdf|zip|png|jpg|xlsx?)$/i.test(url.pathname)) return;
        url.hash = '';
        return url;
    } catch {}
}

// Pin each request to a public address, including redirects and nested links.
const blocked = new BlockList();
for (const [address,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],
    ['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.168.0.0',16],
    ['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3]]) blocked.addSubnet(address,bits);
function publicLookup(host, options, callback) {
    lookup(host,{family:4}, (err,ip) => {
        if (err || blocked.check(ip)) return callback(err || Error('Non-public address'));
        callback(null,ip,4);
    });
}
async function page(url, redirects=2) {
    const response = await new Promise((resolve,reject) => {
        get(url,{lookup:publicLookup, family:4, agent:false, signal:AbortSignal.timeout(9000),
            headers:{'User-Agent':'GraduateJobsMonitor/1.0 (+daily public recruitment check)'}},resolve).on('error',reject);
    });
    if (response.statusCode !== 200 || !/text\/html|application\/xhtml/i.test(response.headers['content-type'] || '')) {
        response.destroy();
        const next = response.headers.location && publicURL(response.headers.location,url);
        if (redirects && next && response.statusCode >= 300 && response.statusCode < 400 && family(next) === family(url)
            && (!gameEmployer(url) || gameEmployer(next)))
            return page(next,redirects-1);
        throw Error('Page unavailable');
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response) {
        if ((size += chunk.length) > 3000000) throw Error('Page too large');
        chunks.push(chunk);
    }
    const data = Buffer.concat(chunks);
    const encoding = /charset=["']?(?:shift[_-]?jis|sjis|windows-31j)/i.test(response.headers['content-type']+data.toString('latin1',0,2048)) ? 'shift_jis' : 'utf8';
    return {url,html:new TextDecoder(encoding).decode(data)};
}
function links(html) {
    return [...html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi,'')
        .matchAll(/<a\s[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
        .map(([,href,body]) => [plain(body),href.trim()]);
}
export function directoryLinks(html) {
    const results = [];
    for (const [,cell] of html.matchAll(/<tr\b[^>]*>\s*<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)) {
        const [link] = links(cell);
        if (link && link[0].length >= 1 && link[0].length <= 60 && /^https?:\/\//.test(link[1])) results.push(link);
    }
    return results;
}
const graduate = /(?<!第二)新卒(?:採用|募集|情報|者採用|向け|エントリー|求人|選考|応募|社員)|新規学卒|新卒[・\/](?:中途|経験者)採用|新卒.{0,8}募集要項|(?:採用|募集|求人).{0,6}新卒|new\s*graduates?\b/i;
const cohort = /(?<!\d)(?:2028|28)\s*(?:年(?:度)?\s*)?(?:[349]月\s*)?(?:入社|卒|新卒)|2028年度.{0,18}採用|新卒採用.{0,5}2028/;
export function classify(body) {
    const compact = body.normalize('NFKC').replace(/\s+/g,'').replaceAll('第二新卒','');
    if (!graduate.test(compact) && !cohort.test(compact)) return;
    if (cohort.test(compact)) return '28卒';
    if (/(?:202[56]|20[12]\d)年?(?:度)?(?:新卒|卒|入社)/.test(compact) && !/2027|27卒/.test(compact)) return;
    return '新卒';
}
function nextLink(html,url,seen) {
    return links(html).flatMap(([label,href]) => {
        if (!href || href.startsWith('#')) return [];
        const next = publicURL(href,url);
        if (!next || !gameEmployer(next) || family(next) !== family(url) || seen.has(next.href)) return [];
        if (/中途|アルバイト|キャリア採用|経験者採用|第二新卒|個人情報|プライバシー|20(?:1\d|2[0-6])年/.test(label) ||
            /mid[-_]?career|[\/_-]career[\.\/]|arbeit|part[-_]?time|mid-level|recruit_mid|\/faq\//i.test(next.pathname)) return [];
        const score = cohort.test(label) ? 5 : /新卒|新規学卒|fresh|graduate/i.test(label) ? 4 :
            /新卒|grad|fresh|shinsotsu/i.test(next.pathname) ? 3 : /採用|求人|recruit|careers?/i.test(label) ? 2 :
            /recruit|career/i.test(next.pathname) ? 1 : 0;
        return score ? [{next,score}] : [];
    }).sort((a,b)=>b.score-a.score)[0]?.next;
}
async function inspect(start) {
    let url = start, best;
    const seen = new Set();
    for (let i=0; url && i<3; i++) {
        const result = await page(url).catch(()=>null);
        if (!result) break;
        const {html,url:actual} = result;
        seen.add(url.href);
        seen.add(actual.href);
        const body = plain(html);
        const status = classify(body);
        const rank = status === '28卒' ? 5 : /grad|fresh|shinsotsu|rookie/i.test(actual.pathname) ? 4 :
            /recruit|careers?/i.test(actual.href) ? 3 : 1;
        if (status && (!best || rank>best.rank)) best = {url:actual.href,status,body,rank};
        if (status === '28卒') break;
        url = nextLink(html,actual,seen);
    }
    return best;
}
export function eligibleHistory(old) {
    return old.filter(c=>{
        if (!c.directory) return false;
        const origin = publicURL(c.origin || c.url), listing = publicURL(c.url);
        return origin && listing && gameEmployer(origin) && gameEmployer(listing) && family(origin) === family(listing);
    });
}
export async function discover(old,checked) {
    const found = await Promise.all(directories.map(async link=>{
        try { return directoryLinks((await page(new URL(link))).html); }
        catch { console.warn('Directory unavailable:',link); return []; }
    }));
    const known = eligibleHistory(old);
    const byHost = new Map(), names = new Set(excluded);
    const queue = [];
    function add(name,raw,previous) {
        const url = publicURL(raw);
        const key = normalized(name);
        if (!url || !gameEmployer(url) || !key || names.has(key) || existingHosts.has(family(url)) || byHost.has(family(url))) return;
        names.add(key);
        byHost.set(family(url),name);
        const id = previous?.id || 'studio-'+createHash('sha256').update(family(url)).digest('hex').slice(0,16);
        queue.push({name,url,id,previous});
    }
    for (const [name,url] of [...leads,...found.flat()]) {
        const host = publicURL(url);
        if (host && gameEmployer(host)) add(name,url,known.find(c=>family(new URL(c.origin || c.url))===family(host)));
    }
    for (const c of known) add(c.name,c.origin || c.url,c);
    const candidates = queue.slice(0,500);
    console.log('Directory links:',found.map(list=>list.length),'Unique studios to check:',candidates.length);
    const results = [];
    await Promise.all(Array.from({length:8},async()=>{
        while (candidates.length) {
            const {id,name,url,previous} = candidates.shift();
            const hit = await inspect(url).catch(()=>null);
            if (!hit) {
                if (previous) results.push({...previous,stale:true});
                continue;
            }
            const confirmed = hit.status === '28卒';
            const roles = [['程序开发',/プログラマ|エンジニア/],['企划',/プランナ|ゲームデザイナ/],
                ['美术设计',/デザイナ|アーティスト/],['音效',/サウンド/]].filter(([,re])=>re.test(hit.body)).map(([role])=>role).join('、');
            const revision = createHash('sha256').update(hit.status+hit.url).digest('hex').slice(0,16);
            const changed = confirmed && previous?.cohort === '新卒' ? checked : previous?.changed;
            results.push({id,name,alias:url.hostname.replace(/^www\./,''),url:hit.url,origin:url.href,directory:true,
                cohort:hit.status,summary:confirmed?'官网提及 28 卒，请核对职种、投递状态和个人页面的截止时间。':'官网有新卒招聘相关内容，暂未确认 28 卒日程。请核对招聘年份和受理状态。',
                action:confirmed?'查看 28 卒招聘信息':'新卒招聘 · 28 卒待确认',events:[],roles,revision,checked,changed:confirmed?changed:undefined});
        }
    }));
    return results.sort((a,b)=>a.name.localeCompare(b.name,'ja'));
}
