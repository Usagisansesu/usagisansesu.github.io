import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from './jobs-parse.mjs';
import { plain } from './jobs-fetch.mjs';
import Planner from '../jobs/planner.js';
import Notebook from '../jobs/notebook.js';

test('Ignore markup, scripts and unrelated cohorts', () => {
    const body = plain('<script>2028新卒</script><b>２０２７年</b>新卒採用');
    assert.throws(() => parse('sega',body));
    assert.throws(() => parse('nintendo','2028年度 新卒採用 選考の流れ 理工系'));
});
test('Only the announced opening date is used for Cygames', () => {
    const body = '2028年度新卒採用 次回の募集開始は2027年2月1日(月) 15:00を予定。2027年度は2026年5月29日終了';
    const [e] = parse('cygames', body).events;
    assert.equal(e.at, '2027-02-01T15:00');
    assert.equal(e.type, '开放');
});
test('Events without a time remain visible through midnight Japan time', () => {
    const [e] = parse('goodfeel','2028年卒 エントリー受付開始日 2027年 1月5日 (火)').events;
    assert.equal(e.at, '2027-01-05');
    assert.equal(Planner.expired(e,Planner.jst(new Date('2027-01-05T14:59:59Z'))),false);
    assert.equal(Planner.expired(e,Planner.jst(new Date('2027-01-05T15:00:00Z'))),true);
});
test('Preserve checked and custom items across deadlines and deduplicate manual selections', () => {
    const c = { id:'test', checked:'ok', events:[{title:'ES',at:'2027-01-01T12:00'}, {title:'test',at:'2027-02-02'}] };
    const state = {manual:[],hidden:[],done:{}};
    const [first] = Planner.tasks([c],state,'2027-01-01T11:59');
    state.done[first.id] = first;
    state.manual.push({id:'personal',title:'custom'});
    const next = () => Planner.tasks([c],state,'2027-01-01T12:01');
    const pending = next().find(t => t.title==='test');
    state.manual.push(pending);
    assert.deepEqual(next().map(t => t.title),['custom','test','ES']);
    state.hidden.push(pending.id);
    assert.deepEqual(next().map(t => t.title),['custom','ES']);
});
test('Dwango deadlines and closed positions stay separate', () => {
    const data = parse('dwango','2028年度新卒採用|(エンジニア職・デザイナー職)次回書類提出締切は【2027年1月7日(木) 23:59】 2028年度新卒採用(ビジネス職)|次回書類提出締切は【2027年1月17日(日) 23:59】');
    assert.deepEqual(data.events.map(e=>e.at),['2027-01-07T23:59','2027-01-17T23:59']);
    assert.deepEqual(Planner.upcoming({...data,closed:true},'2026-12-01T14:11'),[]);
});

test('Completed ES survives rescheduling and advances only to the matching published test', () => {
    const company = {id:'nintendo',checked:'ok',changed:'today',events:[]};
    const event = (title,day) => ({title,at:'2027-01-' + day + 'T12:00'});
    const es = event('理工类第 1 轮 · 提交 ES','06');
    const test = event('理工类第 1 轮 · 确认录像面试与网测','12');
    const state = Notebook.blank();
    const tasks = () => Planner.tasks([company], Notebook.read(state), '2026-12-22T16:00');
    company.events = [es];
    const [original] = tasks();
    state.done[original.id] = original;
    company.events = [event('管理营业第 1 轮 · 提交 ES','06'),
        event('理工类第１轮 · 提交ES','07'), event('管理营业第 1 轮 · 确认录像面试与网测','10'),
        test, event('理工类第 2 轮 · 提交 ES','28')];
    assert.deepEqual(tasks().map(t => t.title),[test.title,es.title]);
    company.events.unshift(event('面向所有岗位的说明会','05'));
    assert.deepEqual(tasks().map(t => t.title),[test.title,es.title]);
    company.events.shift();
    const [next] = tasks();
    state.done[next.id] = next;
    test.at = '2027-01-15';
    assert.deepEqual(tasks().map(t => t.at),[es.at,'2027-01-12T12:00']);
    company.events = company.events.slice(-1);
    assert.equal(tasks().length,2);
    const extra = company.events[0];
    state.manual.push({...extra,id:Planner.key(company,extra),company:company.id});
    assert.equal(tasks()[0].title,extra.title);
});

test('Personal and pinned tests survive revised deadlines, removal from source and closing', () => {
    const c = {id:'a',checked:'ok',events:[{title:'ES',at:'2027-01-10'}]};
    const state = Notebook.blank();
    const tasks = () => Planner.tasks([c],Notebook.read(state),'2027-01-01');
    const [es] = tasks();
    state.done[es.id] = es;
    const test = {title:'适性测验',at:'2027-01-13',company:c.id};
    state.manual.push({...test,id:Planner.key(c,test)}, {id:'personal',title:'确认测验邮件',at:''});
    const original = structuredClone(state);
    c.events = [{title:'提交 ES',at:'2027-01-11'}, {...test,at:'2027-01-15'}];
    const expected = ['确认测验邮件','适性测验','ES'];
    assert.deepEqual(tasks().map(t=>t.title),expected);
    assert.equal(tasks()[1].at,test.at);
    c.events = [];
    c.closed = true;
    assert.deepEqual(tasks().map(t=>t.title),expected);
    assert.deepEqual(state,original);
});

test('Dismissal follows a delayed application but leaves other companies, rounds and dated sessions alone', () => {
    const c = {id:'a',checked:'ok',events:[{title:'理工类第 1 轮 · 提交 ES',at:'2027-01-10'}]};
    const state = Notebook.blank();
    state.hidden.push(Planner.key(c,c.events[0]));
    c.events[0].at = '2027-01-15';
    const rows = Planner.tasks([c,{...c,id:'b'}],state,'2027-01-01');
    assert.deepEqual(rows.map(t=>t.company),['b']);
    assert.equal(Planner.sameStep(state.hidden[0],'a/2027-01-20/理工类第 2 轮 · 提交 ES'),false);
    assert.equal(Planner.sameStep('a/2027-01-10/说明会','a/2027-01-11/说明会'),false);
});
