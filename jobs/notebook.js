'use strict';
const Notebook = (() => {
    const planner = typeof module !== 'undefined' ? require('./planner.js') : Planner;
    const {stages,statuses} = planner;
    const blank = () => ({ stars: [], done: {}, manual: [], hidden: [], applications: [] });
    const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 512 &&
        !Object.hasOwn(Object.prototype, id);
    function read(value) {
        const invalid = () => { throw new Error('无效的手帐备份'); };
        const ids = list => {
            if (!Array.isArray(list) || !list.every(validId)) invalid();
            return [...new Set(list)];
        };
        const task = row => {
            if (!row || !validId(row.id) || typeof row.title !== 'string' || !row.title.trim() ||
                row.title.length > 256 || (row.company !== undefined && !validId(row.company)) ||
                (row.at !== undefined && (typeof row.at !== 'string' ||
                    (row.at && !/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d)?$/.test(row.at))))) invalid();
            const item = {id:row.id, title:row.title, at:row.at || '', ...(row.company && {company:row.company})};
            if (row.timeKind!==undefined && !['normal','deadline'].includes(row.timeKind)) invalid();
            if (row.timeKind || row.type) item.timeKind = planner.timeKind(row);
            // Personal tasks stay editable. Only feed items have a top-level company.
            if (row.link !== undefined) {
                if (row.company || !row.link || typeof row.link !== 'object' || Array.isArray(row.link)) invalid();
                const {company,stage,track} = row.link;
                if ((company!=='' && !validId(company)) || (stage!=='' && (typeof stage!=='string' || !Object.hasOwn(stages,stage))) ||
                    (track!=='' && (!company || !stage || !validId(track)))) invalid();
                item.link = {company,stage,track};
            }
            return item;
        };
        if (!value || !Array.isArray(value.manual) || !value.done ||
            typeof value.done !== 'object' || Array.isArray(value.done)) invalid();
        const result = { stars: ids(value.stars), hidden: ids(value.hidden), manual:value.manual.map(task), done:{}, applications:[] };
        if (value.applications!==undefined) {
            if (!Array.isArray(value.applications)) invalid();
            const used = new Set();
            for (const a of value.applications) {
                if (!a || !validId(a.id) || used.has(a.id) || typeof a.name!=='string' || !a.name.trim() ||
                    a.name.length>256 || typeof a.note!=='string' || a.note.length>500 ||
                    typeof a.status!=='string' || (!['auto','hidden'].includes(a.status) && !Object.hasOwn(statuses,a.status))) invalid();
                used.add(a.id);
                result.applications.push({id:a.id,name:a.name,status:a.status,note:a.note});
            }
        }
        for (const [id, row] of Object.entries(value.done)) {
            const checked = task(row);
            if (checked.id !== id) invalid();
            result.done[id] = checked;
        }
        return result;
    }
    // A checked task may also be in manual. Backfill both copies by ID and
    // respect even an explicitly cleared link. Never change the checked set.
    function linkLegacy(state, companies) {
        const rows = [...state.manual,...Object.values(state.done)].filter(t=>!t.company);
        const links = new Map(rows.filter(t=>t.link).map(t=>[t.id,t.link]));
        let index, count = 0;
        for (const row of rows) {
            if (row.link) continue;
            let link = links.get(row.id);
            if (!link) {
                index ??= planner.companyIndex(planner.directory(companies,state));
                const {company,stage} = planner.suggest(index,row.title);
                if (!company && !stage) continue;
                link = {company,stage,track:''};
                links.set(row.id,link);
            }
            row.link = {...link};
            count++;
        }
        return count>0;
    }
    // A one-time import only adds missing records. The destination wins on collisions.
    function merge(current, incoming) {
        const next = read(current);
        const used = new Set([...next.hidden, ...Object.keys(next.done), ...next.manual.map(t => t.id)]);
        next.stars = [...new Set([...next.stars, ...incoming.stars])];
        const known = new Set(next.applications.map(a=>a.id));
        next.applications.push(...(incoming.applications || []).filter(a=>!known.has(a.id)));
        next.manual.push(...incoming.manual.filter(t => !used.has(t.id)));
        next.hidden.push(...incoming.hidden.filter(id => !used.has(id)));
        for (const [id,row] of Object.entries(incoming.done)) if (!used.has(id)) next.done[id] = row;
        return next;
    }
    function remote(client, id) {
        const table = () => client.from('jobs_notebooks');
        return {
            async pull() {
                const {data,error} = await table().select('notebook,version').eq('owner_id',id).maybeSingle();
                if (error) throw error;
                const value = data ? read(data.notebook) : blank();
                return {value, version:data?.version || null};
            },
            async push(value, version) {
                const payload = { notebook:read(value), version:crypto.randomUUID() };
                // A stale tab must never overwrite an intervening phone or desktop update.
                const query = version
                    ? table().update(payload).eq('owner_id',id).eq('version',version)
                    : table().insert({...payload, owner_id:id});
                const { data, error } = await query.select('version').maybeSingle();
                if (error && error.code !== '23505') throw error;
                if (!data) throw Error('conflict');
                return data.version;
            }
        };
    }
    return { blank, read, merge, remote, linkLegacy };
})();
if (typeof module !== 'undefined') module.exports = Notebook;
