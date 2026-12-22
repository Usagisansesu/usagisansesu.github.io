import { test } from 'node:test';
import assert from 'node:assert/strict';
import Notebook from '../jobs/notebook.js';

// In-memory test double for Supabase's filtered insert/update/select operations.
function client() {
    const rows = new Map();
    return {
        from(table) {
            assert.equal(table, 'jobs_notebooks');
            const where = {};
            let insert, update;
            return {
                select() { return this; },
                insert(data) { insert = data; return this; },
                update(data) { update = data; return this; },
                eq(key, value) { where[key] = value; return this; },
                async maybeSingle() {
                    const id = insert?.owner_id || where.owner_id;
                    assert.ok(id);
                    const row = rows.get(id);
                    if (insert) {
                        if (row) return { error:{code:'23505'} };
                        rows.set(id,insert);
                    }
                    if (update) {
                        if (!row || row.version !== where.version) return { data:null };
                        rows.set(id,{...row,...update});
                    }
                    return { data:structuredClone(rows.get(id)) };
                }
            };
        }
    };
}
test('Separate accounts, concurrent first save, phone checkmark and stale overwrite', async () => {
    const api = client();
    const pc = Notebook.remote(api,'owner'), phone = Notebook.remote(api,'owner');
    const item = { id:'sample', title:'适性测验', at:'2027-01-02',
        link:{company:'nintendo',stage:'test',track:'理工类第1轮'} };
    const initial = await pc.pull();
    initial.value.manual.push(item);
    const revision = await pc.push(initial.value, initial.version);
    await assert.rejects(phone.push(Notebook.blank(),null), /conflict/);
    const mobile = await phone.pull();
    assert.deepEqual(mobile.value.manual,[item]);
    mobile.value.done[item.id] = item;
    mobile.value.stars.push('nintendo');
    await phone.push(mobile.value, mobile.version);
    await assert.rejects(pc.push(initial.value,revision), /conflict/);
    assert.deepEqual((await pc.pull()).value,mobile.value);
    assert.deepEqual((await Notebook.remote(api,'other').pull()).value,Notebook.blank());
});
test('Import preserves cloud edits, completed items and dismissals and is repeatable', () => {
    const cloud = Notebook.blank(), disk = Notebook.blank();
    const item = {id:'one', title:'phone', at:''};
    cloud.manual.push(item);
    cloud.hidden.push('dismissed');
    disk.manual.push({...item,title:'old'}, {...item,id:'dismissed'});
    disk.done.two = {...item,id:'two'};
    disk.stars.push('sega');
    const next = Notebook.merge(cloud,disk);
    assert.deepEqual(next.manual,[item]);
    assert.deepEqual(next.done,disk.done);
    assert.deepEqual(Notebook.merge(next,disk),next);
});
test('Reject malformed or unsafe imports', () => {
    const example = Notebook.blank();
    example.manual.push({title:'oops',id:'__proto__'});
    assert.throws(()=>Notebook.read(example));
    example.manual[0] = {title:'oops',id:'safe',at:'<img>'};
    assert.throws(()=>Notebook.read(example));
    for (const link of [null, {company:'a',stage:'unknown',track:''},
        {company:'',stage:'test',track:'1'}, {company:'a',stage:'constructor',track:''}]) {
        example.manual[0] = {title:'oops',id:'safe',link};
        assert.throws(()=>Notebook.read(example));
    }
    assert.throws(()=>Notebook.read({}));
});
