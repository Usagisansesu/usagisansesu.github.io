// All wall times in the feed (including date-only events) use Japan time.
const Planner = (() => {
    const jst = (date = new Date()) => new Date(+date + 9*3600000).toISOString().slice(0, 16);
    const expired = (event, now) => event.at < now.slice(0, event.at.length);
    const key = (company, event) => [company.id, event.at, event.title].join('/');
    const stages = Object.freeze({
        entry:'预报名', application:'ES / 申请材料', portfolio:'作品提交',
        test:'适性测验', interview:'面试', offer:'内定', session:'说明会'
    });
    const statuses = Object.freeze({
        preparing:'准备中', applying:'应募中', waiting:'等待结果',
        passed:'已合格', offered:'已内定', rejected:'已落选', withdrawn:'已放弃'
    });
    // Preserve overdue warnings on older dated tasks. Newly created personal
    // tasks always store their explicit choice, even when the date is empty.
    function timeKind(row) {
        if (row.timeKind) return row.timeKind;
        return row.type ? (row.type==='截止' ? 'deadline' : 'normal') : 'deadline';
    }
    function timing(row, now, done) {
        if (!row.at) return {label:'',urgent:false};
        if (timeKind(row)==='normal') return {label:'日程',urgent:false};
        const late = !done && expired(row,now);
        return {label:late?'已逾期':'截止',urgent:late || (!done && row.at.startsWith(now.slice(0,10)))};
    }
    const patterns = {
        entry:/预报名|预注册|プレエントリー|マイページ登録|my\s*page\s*注册|pre[- ]?entry/i,
        application:/(?:^|[^a-z])es(?![a-z])|entry[\s-]*sheet|エントリーシート|申请材料|応募書類|履历书|履歴書/i,
        portfolio:/作品(?:集|提交|提出)|(?:提交|上传|提出).{0,5}作品|ポートフォリオ|portfolio/i,
        test:/[适適]性(?:测验|测试|检查|检査|検査|試験|テスト|測驗)|网测|笔试|筆記試験|ウェブテスト|web[\s-]*(?:テスト|test|测试)|(?:^|[^a-z])(?:spi[23]?|玉手箱|tg[- ]?web)(?![a-z])/i,
        interview:/面试|面接|interview|(?:^|[^另全方背对])[一二三四初终]面(?:$|[\s，。！、·]|通知|准备|时间|结果)/i,
        offer:/内定|内々定|(?:^|[^a-z])offer(?![a-z])/i,
        session:/说明会|説明会|セミナー/
    };
    const aliases = {
        falcom:['Falcom','法尔康','法尔控','ファルコム','日本Falcom'],
        cc2:['CC2','サイバーコネクトツー'], nintendo:['ニンテンドー'], ncube:['任天堂方块','ニンテンドーキューブ'],
        square:['スクウェア・エニックス','スクエニ','史克威尔'], bandai:['バンダイナムコスタジオ'],
        capcom:['カプコン'], sega:['セガ'], koei:['コーエーテクモ'], konami:['コナミ'],
        from:['フロムソフトウェア'], atlus:['阿特拉斯']
    };
    const compact = text => text.normalize('NFKC').toLowerCase().replace(/[\s・·._-]/g,'');
    // Use the actual employer's name, never the shared recruitment platform.
    function companyIndex(companies) {
        return companies.map(c=>{
            const names = [c.name,...(Object.hasOwn(aliases,c.id) ? aliases[c.id] : [])];
            if (/^(万代南梦宫|バンダイナムコ)/.test(c.name)) names.push('万代南梦宫','バンダイナムコ','Bandai Namco');
            if (c.alias && !c.directory && !['cc2','ncube'].includes(c.id)) names.push(c.alias);
            if (c.directory && c.alias) {
                const host = c.alias.replace(/^(?:www|recruit|ssl|i)\./,'').split('.')[0];
                if (host.length >= 4 && !/^(?:open|hrmos|games|recruit|studio|jobcan|wx113)$/.test(host)) names.push(host);
            }
            const terms = [...new Set(names.map(compact).filter(Boolean))];
            return {c,terms,patterns:terms.map(term=>{
                const body = [...term].map(char=>char.replace(/[.*+?^$()|[\]\\]/g,'\\$&')).join('[\\s・·._-]*');
                const end = /[a-z0-9]$/.test(term) ? '(?=$|[^a-z0-9]|es(?![a-z]))' : '';
                return new RegExp((/^[a-z0-9]/.test(term) ? '(?<![a-z0-9])' : '')+body+end,'giu');
            })};
        });
    }
    function search(index, query) {
        const term = compact(query);
        return index.filter(entry=>entry.terms.some(name=>name.includes(term))).map(entry=>entry.c);
    }
    function suggest(index, title) {
        const text = title.normalize('NFKC');
        const hits = [];
        for (const {c,patterns} of index) {
            for (const regex of patterns) {
                for (const match of text.matchAll(regex))
                    hits.push({id:c.id,start:match.index,end:match.index+match[0].length});
            }
        }
        // Prefer Nintendo Cube over its shorter parent name. Separate names
        // in the same title are ambiguous and never pick a company by order.
        const distinct = hits.filter(x=>!hits.some(y=>y.start<=x.start && y.end>=x.end &&
            (y.start<x.start || y.end>x.end)));
        const companies = [...new Set(distinct.map(x=>x.id))];
        const subject = text.split('');
        for (const hit of distinct) subject.fill(' ',hit.start,hit.end);
        const rest = subject.join('');
        const matches = Object.keys(patterns).filter(id=>patterns[id].test(rest));
        return {company:companies.length===1 ? companies[0] : '', stage:matches.length===1 ? matches[0] : '',
            ambiguousCompany:companies.length>1, ambiguousStage:matches.length>1};
    }
    // Saved IDs include the original deadline. Match application steps without
    // that date, keeping the role and round. Repeated events still need dates.
    function step(id) {
        const match = /^([^/]+)\/\d{4}-\d\d-\d\d(?:T\d\d:\d\d)?\/(.+)$/.exec(id);
        if (!match) return;
        const [, company, title] = match;
        const parts = title.normalize('NFKC').replace(/\s+/g,'').split('·');
        const action = parts.pop();
        const track = parts.join('·');
        if (/^(?:提交)?(?:ES|エントリーシート|(?:本批次)?申请材料)(?:与(?:课题)?作品)?$/i.test(action))
            return {company, track, stage:'application'};
        if (/^(?:确认录像面试与网测|完成适性测验|适性测验|適性検査|网测)$/.test(action))
            return {company, track, stage:'test'};
        if (/^(?:预报名|プレエントリー|查看新卒报名入口|确认新一轮报名开放情况)$/.test(action))
            return {company, track, stage:'entry'};
        if (/^(?:提交作品集?|作品提交|作品提出)$/.test(action)) return {company,track,stage:'portfolio'};
        if (/^(?:面试|面接|内定)$/.test(action)) return {company,track,stage:action==='内定'?'offer':'interview'};
    }
    function tracks(company, stage) {
        if (!company || !stage) return [];
        const labels = new Map();
        for (const event of company.events) {
            const s = step(key(company,event));
            if (s?.stage===stage && s.track) labels.set(s.track,event.title.split('·').slice(0,-1).join('·').trim());
        }
        return [...labels].map(([value,label])=>({value,label}));
    }
    function linkedStep(row) {
        if (row.link?.company && row.link.stage) return row.link;
        return step(row.id);
    }
    function directory(companies, state) {
        const known = new Set(companies.map(c=>c.id));
        return companies.concat((state.applications || []).filter(a=>!known.has(a.id) && a.status!=='hidden')
            .map(a=>({id:a.id,name:a.name,events:[]})));
    }
    // Only deliberate selections count. A date displayed by the public feed
    // alone says nothing about whether the user applied.
    function board(companies, state) {
        const all = new Map(companies.map(c=>[c.id,c.name]));
        const records = new Map((state.applications || []).map(a=>[a.id,a]));
        const tasks = new Map();
        for (const row of new Map([...state.manual,...Object.values(state.done)].map(t=>[t.id,t])).values()) {
            const id = row.company || row.link?.company;
            if (!id || state.hidden.includes(row.id)) continue;
            if (!tasks.has(id)) tasks.set(id,[]);
            tasks.get(id).push(row);
        }
        const list = [];
        for (const id of new Set([...tasks.keys(),...records.keys()])) {
            const record = records.get(id);
            if (record?.status==='hidden') continue;
            const items = tasks.get(id) || [];
            const pending = items.filter(t=>!state.done[t.id]).sort((a,b)=>(a.at||'z').localeCompare(b.at||'z'));
            const active = items.some(t=>{
                const stage = linkedStep(t)?.stage;
                return ['test','interview','offer'].includes(stage) || (stage==='application' && state.done[t.id]);
            });
            const status = record?.status || 'auto', inferred = active?'applying':'preparing';
            const next = pending[0];
            list.push({id,name:all.get(id) || record?.name || id,status,note:record?.note || '',inferred,
                current:status==='auto' ? inferred : status,
                next, total:items.length, completed:items.length-pending.length});
        }
        return list.sort((a,b)=>(a.next?.at||'z').localeCompare(b.next?.at||'z') || a.name.localeCompare(b.name,'zh'));
    }
    function matchesEvent(row, id, broad=false) {
        if (row.id === id) return true;
        if (row.link?.stage==='session' && row.link.company && row.at) {
            return id.startsWith(row.link.company+'/'+row.at.slice(0,10)) && patterns.session.test(id);
        }
        const x = linkedStep(row), y = step(id);
        return !!x && !!y && x.company===y.company && x.stage===y.stage &&
            (x.track===y.track || (broad && !!row.link && !x.track));
    }
    function sameStep(a, b) {
        return matchesEvent({id:a},b);
    }
    function upcoming(company, now) {
        if (company.closed) return [];
        return company.events.filter(event => !expired(event, now));
    }
    function tasks(companies, state, now) {
        const rows = new Map();
        const completed = Object.values(state.done);
        const saved = [...state.manual, ...completed];
        const progress = completed.map(linkedStep).filter(s=>s && ['application','test','interview','offer'].includes(s.stage));
        const recorded = id => saved.some(t => matchesEvent(t,id,true)) || state.hidden.some(old => sameStep(old,id));
        for (const company of companies) {
            if (company.closed || !company.checked) continue;
            const events = upcoming(company, now);
            const stages = progress.filter(s => s.company === company.id);
            let event = events[0];
            if (stages.length) {
                // A new announcement must not displace the matching test.
                // Leave other roles and rounds available for manual selection.
                event = events.find(e => {
                    const id = key(company,e);
                    const candidate = step(id);
                    return candidate?.stage === 'test' && stages.some(s => s.stage==='application' && s.track===candidate.track) &&
                        !stages.some(s => ['interview','offer'].includes(s.stage) && (!s.track || s.track===candidate.track)) && !recorded(id);
                }) || events.find(e => !['application','test','entry'].includes(step(key(company,e))?.stage));
            }
            // Only the nearest dated milestone is automatically placed on the desk.
            // A changed undated announcement also warrants a fresh review.
            if (event) {
                const id = key(company, event);
                if (!recorded(id)) rows.set(id, { ...event, id, company: company.id });
            } else if (!events.length && company.changed) {
                const id = company.id + '/review/' + company.revision;
                rows.set(id, { id, company: company.id, title: '核对官网的新变动' });
            }
        }
        for (const row of saved) rows.set(row.id, row);
        return [...rows.values()].filter(row => !state.hidden.includes(row.id)).sort((a,b) =>
            Number(!!state.done[a.id]) - Number(!!state.done[b.id]) ||
            (a.at || (a.company ? 'z' : '')).localeCompare(b.at || (b.company ? 'z' : '')));
    }
    return { jst, expired, key, sameStep, upcoming, tasks, stages, companyIndex, search, suggest, tracks, matchesEvent,
        directory, statuses, board, timing, timeKind, compact };
})();
if (typeof module !== 'undefined') module.exports = Planner;
