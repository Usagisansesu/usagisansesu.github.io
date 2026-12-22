'use strict';
const Bulletins = (() => {
    const today = () => Planner.jst().slice(0,10);
    const date = iso => iso.slice(0,10).replaceAll('-','/');
    const stamp = iso => fullDate(Planner.jst(new Date(iso)));
    const columns = 'day,finished_at,report,opened';
    const limit = 12;
    let session;

    function describe(before,after) {
        const info = [];
        if (before.cohort!==after.cohort) info.push(after.cohort==='28卒'?'官网新增 28 卒信息':'28 卒信息待重新确认');
        if (before.closed!==after.closed) info.push(after.closed?'官网显示报名结束':'官网结束标记已撤下，请核对应聘状态');
        if (before.roles!==after.roles) info.push('页面提及职种变更 · '+(after.roles||'暂未列出'));
        if (before.action!==after.action) info.push(after.action);
        if (before.url!==after.url) info.push('招聘入口已变更');
        const outstanding = [...before.events];
        for (const e of after.events) {
            const matches = x=>x.type===e.type && x.title===e.title;
            let i = outstanding.findIndex(x=>matches(x) && x.at===e.at);
            if (i<0) i = outstanding.findIndex(matches);
            const old = i>=0 ? outstanding.splice(i,1)[0] : null;
            if (!old) info.push('新增'+e.type+' · '+e.title+' · '+fullDate(e.at));
            else if (old.at!==e.at) info.push(e.title+' · '+fullDate(old.at)+' → '+fullDate(e.at));
            if ((old?.start||'')!==(e.start||'')) info.push(e.title+' · 开始时间'+(e.start?' '+fullDate(e.start):'待确认'));
        }
        for (const e of outstanding) info.push('本次未列出 · '+e.title+' · '+fullDate(e.at));
        return info.length ? info : ['招聘资料有更新，请核对官网'];
    }
    function entry(c,lines) {
        const label = /^https:\/\//.test(c.url)
            ? `<a href="${h(c.url)}" target="_blank" rel="noopener noreferrer">${h(c.name)} ↗</a>` : h(c.name);
        return `<li>${label}${lines.filter(Boolean).map(text=>'<span>'+h(text)+'</span>').join('')}</li>`;
    }
    function group(title,items) {
        return items.length ? `<section><h3>${title} · ${items.length}</h3><ul>${items.join('')}</ul></section>` : '';
    }
    function names(title,items) {
        return items.length ? `<details><summary>${title} · ${items.length} 家</summary><p>${items.map(h).join('、')}</p></details>` : '';
    }
    function reportHTML(row) {
        const r = row.report;
        const added = r.added.map(c=>entry(c,[c.cohort==='28卒'?'官网提及 28 卒':'新卒招聘 · 28 卒待确认',
            c.roles, ...c.events.map(e=>e.title+' · '+e.type+' '+fullDate(e.at))]));
        const changes = r.changed.map(c=>entry(c.after,describe(c.before,c.after)));
        const stats = [[r.total,'收录厂商'],[r.success,'读取成功'],[added.length,'新增厂商'],[changes.length,'招聘变更']];
        return `<article class="daily">
            <div class="issue">${date(row.day)}　${stamp(row.finished_at).slice(11)} 完成 · JST</div>
            <div class="dailyStats">${stats.map(([n,label])=>`<div><b>${n}</b>${label}</div>`).join('')}</div>
            <p>成功读取的厂商中，${r.confirmed} 家提及 28 卒，${r.success-r.confirmed} 家仅确认有新卒招聘。</p>
            ${!added.length && !changes.length && !r.removed.length?'<p class="quiet">本次未发现新增厂商或明确的招聘变更。</p>':''}
            ${group('新增厂商',added)}${group('招聘信息变更',changes)}
            ${names('官网文字变化，招聘变更待核实',r.recheck)}
            ${names('移出监测名单',r.removed)}
            ${names('恢复读取',r.recovered)}
            ${names('读取失败，保留上次信息',r.failed)}
            <small>与 ${stamp(r.compared)} 的采集记录对比。日期及报名条件以官网为准。</small>
        </article>`;
    }
    function display(row,back) {
        const title = row.day===today()?'今日招聘汇报':'招聘汇报';
        show(title,reportHTML(row)+`<div class="newsActions"><button id="history">${back?'返回公告栏':'查看往期公告'}</button>
            <button class="primary" id="dismissNews">知道了</button></div>`);
        $('history').onclick = back || (()=>archive());
        $('dismissNews').onclick = ()=>$('popup').close();
    }
    // An atomic false -> true update lets only one device claim today's popup.
    function claim(s,day) {
        return s.client.from('jobs_bulletins').update({opened:true}).eq('owner_id',s.id)
            .eq('day',day).eq('opened',false).select(columns).maybeSingle();
    }
    function present() {
        if (!session?.queued || document.hidden || $('popup').open || $('workspace').hidden) return;
        const row = session.queued;
        session.queued = null;
        if (row.day===today()) display(row);
    }
    async function check(checked) {
        const s = session;
        const day = today();
        if (!s || document.hidden || $('workspace').hidden || $('popup').open || s.loading) return;
        if (s.queued) return present();
        if (s.checked===checked || s.shown===day) return;
        s.loading = true;
        try {
            const {data,error} = await claim(s,day);
            if (session!==s || error) return;
            s.checked = checked;
            if (data && s.shown!==day) {
                s.queued = data;
                s.shown = day;
                present();
            }
        } catch { /* A later sync retries without interrupting the notebook. */ }
        finally { s.loading=false; }
    }
    async function archive(cursors=[]) {
        const s = session;
        if (!s || $('workspace').hidden) return;
        show('公告栏','<p id="newsLoading" role="status">正在读取公告…</p>');
        const marker = $('newsLoading');
        const active = ()=>session===s && $('popup').open && marker===$('newsLoading');
        try {
            let query = s.client.from('jobs_bulletins').select(columns).eq('owner_id',s.id);
            if (cursors.length) query = query.lt('day',cursors.at(-1));
            const {data,error} = await query.order('day',{ascending:false}).limit(limit+1);
            if (!active()) return;
            if (error) throw error;
            const rows = data.slice(0,limit);
            const items = rows.map(({day,report:r,finished_at},i)=>`<button class="issueRow" data-news="${i}">
                <span>${day===today()?'今天 · ':''}${date(day)} <small>${stamp(finished_at).slice(11)} JST</small></span>
                <span>读取 ${r.success}/${r.total} 家　新增 ${r.added.length}　变更 ${r.changed.length}</span></button>`);
            show('公告栏',(items.join('') || '<p class="blank">暂无公告。每日采集完成后会自动归档。</p>')+
                `<div class="newsActions">${cursors.length?'<button id="newer">较新公告</button>':''}
                ${data.length>limit?'<button id="older">更早公告</button>':''}</div>`);
            $('detail').querySelectorAll('[data-news]').forEach(btn=>btn.onclick=()=>{
                const row = rows[btn.dataset.news];
                if (row.day===today()) { s.shown=row.day; s.queued=null; }
                if (!row.opened) claim(s,row.day).catch(()=>{});
                display(row,()=>archive(cursors));
            });
            if ($('older')) $('older').onclick = ()=>archive([...cursors,rows.at(-1).day]);
            if ($('newer')) $('newer').onclick = ()=>archive(cursors.slice(0,-1));
        } catch {
            if (active()) show('公告栏','<p>暂时无法读取公告，请稍后重新打开。</p>');
        }
    }
    $('bulletins').onclick = ()=>archive();
    $('popup').addEventListener('close',present);
    document.addEventListener('visibilitychange',present);
    return {connect(client,id){session={client,id};},reset(){session=null;},check,reportHTML};
})();
