import { test } from 'node:test';
import assert from 'node:assert/strict';
import Notebook from '../jobs/notebook.js';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

test('Private desk stays locked for visitors and other users, opens for owner and clears on logout',async()=>{
    let event, id, count=0;
    const nodes = new Map();
    const $ = key=>{
        if (!nodes.has(key)) nodes.set(key,{style:{},value:'',children:[],addEventListener(){},close(){this.open=false;},
            replaceChildren(){this.innerHTML='';this.textContent='';}});
        return nodes.get(key);
    };
    const company = {id:'falcom',name:'日本ファルコム',url:'https://www.falcom.co.jp/recruit/process/',events:[],summary:'test'};
    const privateFeed = {checked:'2026-12-22T07:00:00Z',companies:[company]};
    const saved = Notebook.blank();
    saved.manual.push({id:'task',title:'private title',at:'',link:{company:'falcom',stage:'',track:''}});
    const api = {
        auth:{onAuthStateChange(fn){event=fn;},getUser:async()=>({data:{user:{id}}})},
        from(table){
            return {select(){return this;},eq(){return this;},async maybeSingle(){
                if (table==='jobs_feed') return {data:id==='owner'?{payload:privateFeed}:null};
                count++;
                return {data:{notebook:saved,version:'one'}};
            }};
        }
    };
    const env = vm.createContext({URL,structuredClone,setInterval(){},setTimeout:fn=>fn(),
        window:{addEventListener(){},JOBS_PROJECT:{url:'https://mock.supabase.co',key:'sb_publishable_mock'},
            supabase:{createClient:()=>api}},
        document:{getElementById:$,querySelector:$,querySelectorAll:()=>[],addEventListener(){},
            createElement:()=>({}),head:{append:script=>script.onload()}}});
    for(const file of ['planner','icons','notebook','board','desk','bulletins','account'])
        vm.runInContext(readFileSync(new URL('../jobs/'+file+'.js',import.meta.url),'utf8'),env);
    const sign = async value=>{
        id = value;
        event(id?'SIGNED_IN':'SIGNED_OUT',id?{user:{id}}:null);
        await new Promise(resolve=>setImmediate(resolve));
    };
    await sign(null);
    assert.ok($('workspace').hidden);
    await sign('other');
    assert.ok($('workspace').hidden);
    assert.equal(count,0);
    await sign('owner');
    assert.equal(count,1);
    assert.ok(!$('workspace').hidden && !$('account').disabled);
    assert.match($('cards').innerHTML,/日本ファルコム/);
    assert.match($('tasks').innerHTML,/private title/);
    await sign(null);
    assert.ok($('workspace').hidden);
    for (const key of ['tasks','cards','companyRows','detail']) assert.equal($(key).innerHTML,'');
});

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

test('Concurrent devices backfill legacy links without overwriting a new outcome, note or check', async () => {
    const api = client();
    const laptop = Notebook.remote(api,'owner'), phone = Notebook.remote(api,'owner');
    const companies = [{id:'cc2',name:'CyberConnect2',events:[]}];
    const old = {id:'es',at:'2027-02-05',title:'CC2 ES'};
    await laptop.push({...Notebook.blank(),manual:[old]},null);
    const stale = await laptop.pull(), current = await phone.pull();
    current.value.done.es = old;
    current.value.manual.push({id:'appt',title:'面试',timeKind:'normal',at:'2027-03-01T14:35'});
    current.value.applications.push({id:'cc2',name:'CyberConnect2',status:'passed',note:'等待面试'});
    await phone.push(current.value,current.version);
    Notebook.linkLegacy(stale.value,companies);
    await assert.rejects(laptop.push(stale.value,stale.version),/conflict/);
    const fresh = await laptop.pull();
    assert.ok(Notebook.linkLegacy(fresh.value,companies));
    await laptop.push(fresh.value,fresh.version);
    const synced = (await phone.pull()).value;
    assert.equal(synced.done.es.link.company,'cc2');
    assert.deepEqual(synced.done.es,synced.manual[0]);
    assert.equal(synced.manual[1].timeKind,'normal');
    assert.equal(synced.manual[1].at,'2027-03-01T14:35');
    assert.deepEqual(synced.applications,current.value.applications);
    assert.deepEqual(Notebook.merge(Notebook.blank(),JSON.parse(JSON.stringify(synced))),synced);
    const backup = structuredClone(synced);
    backup.applications[0].status='rejected';
    assert.deepEqual(Notebook.merge(synced,backup),synced);
    backup.applications[0].status='invalid';
    assert.throws(()=>Notebook.read(backup));
    assert.throws(()=>Notebook.read({...Notebook.blank(),manual:[{...old,timeKind:'bad'}]}));
});
