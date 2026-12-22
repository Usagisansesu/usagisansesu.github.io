import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from './jobs-parse.mjs';
import { plain } from './jobs-fetch.mjs';
import Planner from '../jobs/planner.js';
import Notebook from '../jobs/notebook.js';

test('Falcom accepts graduates but does not imply a dated 2028 application', () => {
    const text = '選考プロセス 応募作品 新卒採用 成績証明書 積極採用中 ゲームプログラマー CGデザイナー';
    const result = parse('falcom',text);
    assert.equal(result.cohort,'新卒');
    assert.deepEqual(result.events,[]);
    assert.match(result.roles,/★ ゲームプログラマー/);
    assert.equal(parse('falcom',text+' 2028年3月卒業見込み').cohort,'28卒');
    assert.throws(()=>parse('falcom','新卒採用'));
    const index = Planner.companyIndex([{id:'falcom',name:'日本ファルコム',alias:'Nihon Falcom'}]);
    for (const name of ['Falcom','法尔康','ファルコム','日本ファルコム'])
        assert.equal(Planner.suggest(index,name+' ES').company,'falcom');
});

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

test('Recognize aliases and stages without guessing between employers or stages', () => {
    const index = Planner.companyIndex([
        {id:'nintendo',name:'任天堂',alias:'Nintendo'},
        {id:'ncube',name:'Nintendo Cube',alias:'ニンテンドーキューブ 任天堂'},
        {id:'cc2',name:'CyberConnect2'}, {id:'cygames',name:'Cygames'},
        {id:'bandai',name:'万代南梦宫工作室'}, {id:'ent',name:'バンダイナムコエンターテインメント'}
    ]);
    const suggest = title => Planner.suggest(index,title);
    for (const [title,company,stage] of [
        ['提交任天堂的ＥＳ','nintendo','application'], ['cc2ES','cc2','application'],
        ['サイバーコネクトツー エントリーシート','cc2','application'],
        ['Cyber Connect 2 适性测验','cc2','test'], ['CC2 適性検査','cc2','test'],
        ['Nintendo Cube SPI3','ncube','test'], ['ニンテンドーキューブ 面接','ncube','interview'],
        ['Nintendo pre-entry','nintendo','entry'], ['任天堂 作品集','nintendo','portfolio'],
        ['CC2 内々定','cc2','offer'], ['Cygames','cygames',''], ['整理 notes','',''],
        ['万代南梦宫工作室 説明会','bandai','session']
    ]) assert.deepEqual(suggest(title),{company,stage,ambiguousCompany:false,ambiguousStage:false},title);
    for (const title of ['CC2 和任天堂 ES','Nintendo Cube 和 Nintendo ES','万代南梦宫 ES']) {
        assert.equal(suggest(title).ambiguousCompany,true,title);
        assert.equal(suggest(title).company,'');
    }
    assert.equal(suggest('任天堂 ES 和面试').stage,'');
    assert.equal(suggest('任天堂 ES 和面试').ambiguousStage,true);
    assert.deepEqual(Planner.search(index,'ＣＣ２').map(c=>c.id),['cc2']);
});

test('Manual ES blocks duplicates across reschedules and protects personal next steps', () => {
    const c = {id:'nintendo',checked:'ok',events:[
        {title:'理工类第 1 轮 · 提交 ES',at:'2027-01-07'},
        {title:'管理营业第 1 轮 · 确认录像面试与网测',at:'2027-01-10'},
        {title:'理工类第１轮 · 确认录像面试与网测',at:'2027-01-12'}
    ]};
    const state = Notebook.blank();
    const tasks = () => Planner.tasks([c],Notebook.read(state),'2027-01-01');
    const item = {id:'mine',title:'任天堂 ES',at:'2027-01-05'};
    state.manual.push(item);
    assert.equal(tasks().length,2); // no retroactive inference
    item.link = {company:c.id,stage:'application',track:''};
    assert.deepEqual(tasks(),[item]);
    state.done.mine = item;
    c.events[0].at = '2027-01-09';
    assert.deepEqual(tasks(),[item]); // no guessed test round
    assert.equal(Planner.tasks([{...c,id:'other'}],state,'2027-01-01').length,2);
    const [track] = Planner.tracks(c,'application');
    assert.equal(track.label,'理工类第 1 轮');
    item.link.track = track.value;
    assert.equal(Planner.matchesEvent(item,Planner.key(c,c.events[0])),true);
    assert.deepEqual(tasks().map(t=>t.title),[c.events[2].title,item.title]);
    const next = {id:'next',title:'按邮件完成适性测验',at:'2027-01-11',link:{company:c.id,stage:'test',track:''}};
    state.manual.push(next);
    c.events[2].at = '2027-01-16';
    assert.deepEqual(tasks(),[next,item]);
    state.done.next = next;
    assert.deepEqual(tasks(),[item,next]);
    c.events = [];
    assert.deepEqual(tasks(),[item,next]);
});

test('Manual sessions can only suppress the same company and day', () => {
    const row = {id:'my-event',title:'线上说明会',at:'2027-01-10',link:{company:'a',stage:'session',track:''}};
    assert.ok(Planner.matchesEvent(row,'a/2027-01-10T12:00/美术说明会'));
    assert.ok(!Planner.matchesEvent(row,'a/2027-01-11/美术说明会'));
    assert.ok(!Planner.matchesEvent(row,'b/2027-01-10/美术说明会'));
});

test('Backfill both copies of legacy tasks, preserving checks and explicit choices', () => {
    const companies = [{id:'nintendo',name:'任天堂',checked:'ok',events:[{at:'2027-04-01',title:'提交 ES'}]},
        {id:'cc2',name:'CyberConnect2',events:[]}];
    const checked = {id:'old',title:'任天堂 ＥＳ',at:'2027-01-01'};
    const cleared = {id:'clear',title:'CC2 面接',at:'',link:{company:'',stage:'',track:''}};
    const saved = {id:'pin',title:'任天堂 ES',at:'',company:'nintendo'};
    const state = Notebook.read({stars:['cc2'],hidden:['hidden'],manual:[
        checked, {id:'next',title:'任天堂 适性测验',at:'2027-01-23'},cleared,saved,
        {id:'ambiguous',title:'任天堂 和 CC2 二面'}, {id:'unknown',title:'整理日历'}
    ],done:{old:checked,extra:{id:'extra',title:'CC2 作品集'}}});
    assert.ok(Notebook.linkLegacy(state,companies));
    assert.deepEqual(Object.keys(state.done),['old','extra']);
    assert.deepEqual(state.done.old,{...checked,link:{company:'nintendo',stage:'application',track:''}});
    assert.deepEqual(state.manual[0],state.done.old);
    assert.equal(state.manual[1].link.stage,'test');
    assert.deepEqual(state.manual[2],cleared);
    assert.deepEqual(state.manual[3],saved);
    assert.deepEqual(state.manual[4].link,{company:'',stage:'interview',track:''});
    assert.equal(state.manual[5].link,undefined);
    assert.equal(state.done.extra.link.stage,'portfolio');
    const snapshot = structuredClone(state);
    assert.equal(Notebook.linkLegacy(state,companies),false);
    assert.deepEqual(state,snapshot);
    const rows = Planner.tasks(companies,state,'2026-12-22');
    assert.ok(!rows.some(t=>t.title==='提交 ES'));
    assert.equal(rows.find(t=>t.id==='next').at,'2027-01-23');
});

test('Normal appointments stay neutral and JST deadlines expire after the chosen minute or day', () => {
    const old = {at:'2027-01-25'}, due = {at:'2027-01-25T15:40',timeKind:'deadline'};
    assert.deepEqual(Planner.timing({...due,timeKind:'normal'},'2027-02-01',false),{label:'日程',urgent:false});
    assert.deepEqual(Planner.timing(due,'2027-01-25T15:40',false),{label:'截止',urgent:true});
    assert.equal(Planner.timing(due,'2027-01-25T15:41',false).label,'已逾期');
    assert.equal(Planner.timing(old,'2027-01-25T23:59',false).label,'截止');
    assert.equal(Planner.timing(old,'2027-01-26T00:00',false).label,'已逾期');
    assert.deepEqual(Planner.timing(due,'2027-01-26',true),{label:'截止',urgent:false});
    assert.equal(Planner.timeKind({type:'说明会'}),'normal');
    assert.equal(Planner.timeKind({type:'截止'}),'deadline');
});

test('Application board counts only personal records and honors explicit results and removals', () => {
    const companies = [{id:'nintendo',name:'任天堂',checked:'ok',events:[{title:'ES',at:'2027-01-01'}]}];
    const state = Notebook.blank();
    state.stars.push('nintendo');
    assert.equal(Planner.tasks(companies,state,'2026-12-22').length,1);
    const board = () => Planner.board(companies,Notebook.read(state));
    assert.deepEqual(board(),[]);
    const item = {id:'mine',title:'任天堂 ES',at:'2027-01-01',link:{company:'nintendo',stage:'application',track:''}};
    state.manual.push(item);
    assert.equal(board()[0].current,'preparing');
    state.done.mine = item;
    assert.equal(board()[0].current,'applying');
    assert.equal(board()[0].total,1);
    assert.equal(board()[0].completed,1);
    const record = {id:'nintendo',name:'任天堂',status:'passed',note:'笔试已合格'};
    state.applications.push(record,{id:'custom-a',name:'星月游戏',status:'waiting',note:'下周联络'});
    state.manual.push({id:'check',company:'nintendo',at:'2027-01-20',title:'确认邮件'});
    assert.equal(board()[0].current,'passed');
    assert.equal(board()[0].next.id,'check');
    assert.equal(board()[0].total,2);
    const index = Planner.companyIndex(Planner.directory(companies,state));
    assert.equal(Planner.suggest(index,'星月游戏 ES').company,'custom-a');
    record.status = 'rejected';
    assert.equal(board()[0].current,'rejected');
    record.status = 'hidden';
    assert.deepEqual(board().map(a=>a.id),['custom-a']);
    assert.equal(state.done.mine.title,item.title);
    assert.equal(Notebook.read(state).manual.length,2);
});
