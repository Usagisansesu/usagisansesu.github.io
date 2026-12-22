'use strict';
const Notebook = (() => {
    const stages = (typeof module !== 'undefined' ? require('./planner.js') : Planner).stages;
    const blank = () => ({ stars: [], done: {}, manual: [], hidden: [] });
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
        const result = { stars: ids(value.stars), hidden: ids(value.hidden), manual:value.manual.map(task), done:{} };
        for (const [id, row] of Object.entries(value.done)) {
            const checked = task(row);
            if (checked.id !== id) invalid();
            result.done[id] = checked;
        }
        return result;
    }
    // A one-time import only adds missing records. The destination wins on collisions.
    function merge(current, incoming) {
        const next = read(current);
        const used = new Set([...next.hidden, ...Object.keys(next.done), ...next.manual.map(t => t.id)]);
        next.stars = [...new Set([...next.stars, ...incoming.stars])];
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
    return { blank, read, merge, remote };
})();
if (typeof module !== 'undefined') module.exports = Notebook;
