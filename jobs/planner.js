// All wall times in the feed (including date-only events) use Japan time.
const Planner = (() => {
    const jst = (date = new Date()) => new Date(+date + 9*3600000).toISOString().slice(0, 16);
    const expired = (event, now) => event.at < now.slice(0, event.at.length);
    const key = (company, event) => [company.id, event.at, event.title].join('/');
    function upcoming(company, now) {
        if (company.closed) return [];
        return company.events.filter(event => !expired(event, now));
    }
    function tasks(companies, state, now) {
        const rows = new Map();
        for (const company of companies) {
            if (company.closed || !company.checked) continue;
            const event = upcoming(company, now)[0];
            // Only the nearest dated milestone is automatically placed on the desk.
            // A changed undated announcement also warrants a fresh review.
            if (event) {
                const id = key(company, event);
                rows.set(id, { ...event, id, company: company.id });
            } else if (company.changed) {
                const id = company.id + '/review/' + company.revision;
                rows.set(id, { id, company: company.id, title: '核对官网的新变动' });
            }
        }
        for (const row of [...state.manual, ...Object.values(state.done)]) rows.set(row.id, row);
        return [...rows.values()].filter(row => !state.hidden.includes(row.id)).sort((a,b) =>
            Number(!!state.done[a.id]) - Number(!!state.done[b.id]) ||
            (a.at || (a.company ? 'z' : '')).localeCompare(b.at || (b.company ? 'z' : '')));
    }
    return { jst, expired, key, upcoming, tasks };
})();
if (typeof module !== 'undefined') module.exports = Planner;
