import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from './jobs-parse.mjs';
import { plain } from './jobs-fetch.mjs';
import Planner from '../jobs/planner.js';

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
