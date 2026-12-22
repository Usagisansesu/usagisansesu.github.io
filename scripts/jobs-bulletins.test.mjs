import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import Planner from '../jobs/planner.js';

const source = readFileSync(new URL('../jobs/bulletins.js',import.meta.url),'utf8');
function issue(day) {
    return {day,finished_at:day+'T03:00:00Z',opened:false,report:{
        compared:'2026-12-21T01:30:00Z',total:2,success:1,confirmed:1,failed:['未读取'],
        added:[],changed:[],removed:[],recheck:[],recovered:[]
    }};
}
function device(history) {
    let date='2026-12-22', attempts=0;
    const elements = new Map(), events = {};
    const $ = id=>{
        if (!elements.has(id)) elements.set(id,{addEventListener(name,fn){events[name]=fn;},
            querySelectorAll(){return [];},close(){this.open=false;events.close();}});
        return elements.get(id);
    };
    const client = {from(table){
        assert.equal(table,'jobs_bulletins');
        const where={};
        return {
            update(value){assert.equal(value.opened,true);return this;},
            select(){return this;},eq(k,v){where[k]=v;return this;},
            order(){return this;},async limit(n){return {data:history.slice(0,n)};},
            async maybeSingle(){
                attempts++;
                assert.equal(where.owner_id,'owner');
                assert.equal(where.opened,false);
                const row = history.find(r=>r.day===where.day && r.opened===where.opened);
                if (row) row.opened=true;
                return {data:row};
            }
        };
    }};
    const viewed = [], document={addEventListener(name,fn){events[name]=fn;}};
    const api = vm.runInNewContext(source+'\nBulletins;',{
        $,document, Planner:{jst:d=>d?Planner.jst(d):date+'T18:00'},
        h:s=>s.replaceAll('<','&lt;'),fullDate:t=>t.replace('T',' '),
        show(title,body){viewed.push({title,body});$('popup').open=true;}
    });
    api.connect(client,'owner');
    return {api,viewed,$,document,events,attempts:()=>attempts,day:value=>date=value};
}

test('Two devices claim one popup, repeated searches do not re-open it, next JST day opens again',async()=>{
    const history=[issue('2026-12-22'),issue('2026-12-21')];
    const pc=device(history),phone=device(history);
    await Promise.all([pc.api.check('today'),phone.api.check('today')]);
    assert.equal(pc.viewed.length+phone.viewed.length,1);
    pc.$('popup').close();
    await pc.api.check('later');
    assert.equal(pc.viewed.length,1);
    const fresh=device(history);
    await fresh.api.check('later');
    assert.equal(fresh.viewed.length,0);
    assert.equal(history[1].opened,false);
    await fresh.$('bulletins').onclick();
    assert.match(fresh.viewed.at(-1).body,/2026\/12\/21/);
    history.unshift(issue('2026-12-23'));
    pc.day('2026-12-23');
    await pc.api.check('tomorrow');
    assert.equal(pc.viewed.length,2);
});

test('No premature popup, no interruption while editing, no notice crossing logout',async()=>{
    const reports=[],pc=device(reports);
    await pc.api.check('yesterday');
    assert.equal(pc.viewed.length,0);
    reports.push(issue('2026-12-22'));
    pc.document.hidden=true;
    await pc.api.check('today');
    pc.document.hidden=false;
    pc.$('popup').open=true;
    await pc.api.check('today');
    assert.equal(pc.attempts(),1);
    pc.$('popup').close();
    const pending=pc.api.check('today');
    pc.$('popup').open=true;
    await pending;
    assert.equal(pc.viewed.length,0);
    pc.$('popup').close();
    assert.equal(pc.viewed.length,1);
    const phone=device([issue('2026-12-22')]);
    const reading=phone.api.check('today');
    phone.api.reset();
    await reading;
    assert.equal(phone.viewed.length,0);
});

test('Report separates newly confirmed cohorts, new dates, reschedules, failures and text-only changes',()=>{
    const row=issue('2026-12-22'), {api}=device([]);
    const before={name:'示例',url:'https://example.com',cohort:'新卒',events:[{title:'ES',type:'截止',at:'2027-01-02'}]};
    const after={...before,cohort:'28卒',events:[{...before.events[0],at:'2027-01-08'},{type:'说明会',title:'游戏程序',at:'2027-01-10'}]};
    row.report.changed.push({before,after});
    row.report.added.push({...before,name:'<script>',url:'javascript:untrusted'});
    row.report.recheck.push('网页文字变动');
    const html=api.reportHTML(row);
    assert.match(html,/新增 28 卒/);
    assert.match(html,/2027-01-02 → 2027-01-08/);
    assert.match(html,/新增说明会/);
    assert.match(html,/网页文字变动/);
    assert.match(html,/未读取/);
    assert.doesNotMatch(html,/<script>|javascript:/);
});
