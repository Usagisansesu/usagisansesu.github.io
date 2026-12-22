// All wall times in the feed (including date-only events) use Japan time.
const Planner = (() => {
    const jst = (date = new Date()) => new Date(+date + 9*3600000).toISOString().slice(0, 16);
    const expired = (event, now) => event.at < now.slice(0, event.at.length);
    const key = (company, event) => [company.id, event.at, event.title].join('/');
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
    }
    function sameStep(a, b) {
        if (a === b) return true;
        const x = step(a), y = step(b);
        return !!x && !!y && x.company === y.company && x.track === y.track && x.stage === y.stage;
    }
    function upcoming(company, now) {
        if (company.closed) return [];
        return company.events.filter(event => !expired(event, now));
    }
    function tasks(companies, state, now) {
        const rows = new Map();
        const completed = Object.values(state.done);
        const saved = [...state.manual, ...completed];
        const progress = completed.map(t => step(t.id)).filter(Boolean);
        const recorded = id => saved.some(t => sameStep(t.id,id)) || state.hidden.some(old => sameStep(old,id));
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
                    return candidate?.stage === 'test' && stages.some(s => s.track === candidate.track) && !recorded(id);
                }) || events.find(e => !step(key(company,e)));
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
    return { jst, expired, key, sameStep, upcoming, tasks };
})();
if (typeof module !== 'undefined') module.exports = Planner;
