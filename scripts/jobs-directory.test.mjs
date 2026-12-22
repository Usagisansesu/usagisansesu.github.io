import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, directoryLinks, publicURL, eligibleHistory } from './jobs-directory.mjs';
import { gameEmployer } from './jobs-studios.mjs';
import { sources } from './jobs-sources.mjs';
import { plain } from './jobs-fetch.mjs';
import { parse } from './jobs-parse.mjs';

test('CC2 uses only the 2028 application deadline, excluding events and internships',()=>{
    const body = plain('2028年卒向け 2028年3月卒業見込みの学生の方 【一次募集締切：2027年3月14日(日)】 2027年3月卒業見込みの学生の方 通年 2027年1月15日 インターン');
    assert.deepEqual(parse('cc2',body).events,[{at:'2027-03-14',type:'截止',title:'一次募集 · 提交申请材料'}]);
    assert.throws(()=>parse('cc2','2028年卒 会社説明会 2027年1月15日'));
});
test('Separate the Ganbarion cohorts and Nintendo Cube job families',()=>{
    const body = '2028年卒新卒採用について 応募受付締切は 2027年2月14日 2027年卒新卒採用について 応募受付締切は2026年12月31日';
    assert.deepEqual(parse('ganbarion',body).events.map(e=>e.at),['2027-02-14']);
    const cube = plain('2028年度新卒採用 ■ゲームプランナー（企画） 応募期間：2026年12月1日～2027年4月30日 ■3Dエフェクトデザイナー 応募期間：2026年12月1日～2027年5月31日');
    assert.deepEqual(parse('ncube',cube).events.map(e=>e.at),['2027-04-30','2027-05-31']);
});
test('Discovery extracts only first-column employer links and requires evidence',()=>{
    const directory = '<tr><th><a href="https://studio.co.jp/">組</a></th><td><a href="https://other.com/">掲載</a></td></tr>';
    assert.deepEqual(directoryLinks(directory),[['組','https://studio.co.jp/']]);
    assert.equal(classify('第二新卒歓迎 中途採用'),undefined);
    assert.equal(classify('2027年度新卒採用 募集要項'),'新卒');
    assert.equal(classify('２０２８年３月卒業予定者'),'28卒');
    assert.equal(classify('28卒 ゲームプランナー'),'28卒');
    assert.equal(classify('2026年12月28日 新卒採用ページ'),'新卒');
    assert.equal(classify('中途募集 2028年春 リリース予定'),undefined);
});
test('Only normal public HTTPS links are eligible',()=>{
    for(const raw of ['file:///tmp/f','http://127.0.0.1','https://localhost','https://studio.jp:8443/','https://x@studio.jp','javascript:void(0)','https://studio.jp/a.zip'])
        assert.equal(publicURL(raw),undefined);
    assert.equal(publicURL('/new/#list','https://studio.jp').href,'https://studio.jp/new/');
});

test('Only game employers can qualify, even when a generalist announces a 28卒 role',()=>{
    assert.equal(classify('2028年度新卒採用 ゲームプログラマー'),'28卒');
    const accepts = raw => gameEmployer(new URL(raw));
    for (const raw of ['https://student.dena.com/','https://www.donuts.ne.jp/recruit/',
        'https://www.cri.co.jp/','https://www.cyberagent.co.jp/','https://aktsk.jp/',
        'https://other.example.com/','https://www.d4a.co.jp/','https://dwango.snar.jp/'])
        assert.equal(accepts(raw),false,raw);
    assert.equal(accepts('https://games.aktsk.jp/recruit/'),true);
    assert.equal(accepts('https://www.level5.co.jp/recruit/'),true);
    assert.ok(sources.some(c=>c.id==='cc2'));
    assert.ok(!sources.some(c=>c.id==='dwango'));
});
test('Shared job boards and stale snapshots cannot restore unrelated companies',()=>{
    const studio = 'https://hrmos.co/pages/aiming/jobs/123';
    const other = 'https://hrmos.co/pages/aiming-new/jobs/123';
    const listings = [studio,other,'https://www.cri.co.jp/','https://recruit.jobcan.jp/nhn/job_offers/999']
        .map(url=>({directory:true,url,stale:true}));
    listings.push({directory:true,origin:studio,url:other},{directory:true,origin:other,url:studio});
    assert.deepEqual(eligibleHistory(listings),[listings[0]]);
    assert.ok(gameEmployer(new URL('https://recruit.jobcan.jp/nhn/job_offers/2274787')));
});
