'use strict';
const $ = id => document.getElementById(id);
const h = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const storageKey = 'usagi.jobs.28.v1';
const empty = Notebook.blank;
const dateText = at => at.slice(5,10).replace('-', '/') + (at.length > 10 ? ' ' + at.slice(11,16) : '');
const fullDate = at => at.slice(0, 5).replace('-', '/') + dateText(at);
const symbols = { nintendo:'mushroom', bandai:'star', goodfeel:'flower', gamefreak:'alien', dwango:'gem', cygames:'heart', from:'alien', konami:'heart', sega:'gem', koei:'mushroom', atlus:'star', creatures:'flower', square:'gem', capcom:'star' };
const pageSize = 5;
let state, feed = window.JOBS_FEED, now, cards, rows, filter = 'all', tab = 'all', page = 1;
let toastTimer;

function warn() {
    $('warning').hidden = false;
    $('warning').textContent = '浏览器存储不可用。当前修改仅在本页有效。';
    $('storage').textContent = '未保存';
}
function load() {
    let data;
    try {
        data = Notebook.read(JSON.parse(localStorage.getItem(storageKey)) || empty());
        if (Notebook.linkLegacy(data,feed.companies)) localStorage.setItem(storageKey,JSON.stringify(data));
    } catch { warn(); }
    return data || empty();
}
function save() {
    if (window.JobsAccount?.active()) return JobsAccount.save();
    try { localStorage.setItem(storageKey, JSON.stringify(state)); }
    catch { warn(); }
    render();
}
function notice(text) {
    $('toast').textContent = text;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('toast').hidden = true, 2300);
}
function company(id) {
    return feed.companies.find(c => c.id === id);
}
function linkedCompany(id) {
    if (!id) return;
    const saved = state.applications.find(a=>a.id===id);
    return company(id) || (saved && {id,name:saved.name,events:[]});
}
function official(c, label = '') {
    return `<a class="external" href="${h(c.url)}" target="_blank" rel="noopener noreferrer" title="${h(c.name)} 招聘官网" aria-label="${h(c.name)} 招聘官网">${label}${icon('link')}</a>`;
}
function dateLabel(at) {
    return at.startsWith(now.slice(0,10)) ? '今天' + (at.length > 10 ? ' ' + at.slice(11) : '') : dateText(at);
}
function renderCards() {
    const term = $('query').value.normalize('NFKC').trim().toLowerCase();
    const cohort = $('cohort')?.value || 'all';
    cards = [];
    for (const c of feed.companies) {
        if (cohort === '28' && (c.stale || !c.checked || c.cohort === '新卒')) continue;
        if (cohort === 'other' && (c.stale || c.cohort !== '新卒')) continue;
        if (filter === 'star' && !state.stars.includes(c.id)) continue;
        const general = [c.name, c.alias, c.url, c.summary, c.action, c.headline, c.roles].join(' ').normalize('NFKC').toLowerCase().includes(term);
        const events = Planner.upcoming(c, now).filter(e =>
            (['all','star'].includes(filter) || e.type === filter) && (general || e.title.toLowerCase().includes(term)));
        if (!events.length && (!general || !['all','star'].includes(filter))) continue;
        cards.push({ c, event: events[0] });
    }
    const order = $('sort').value;
    cards.sort(({c:a,event:x},{c:b,event:y}) => {
        if (order === 'name') return a.name.localeCompare(b.name, 'zh');
        if (order === 'change' && a.changed !== b.changed) return (b.changed || '').localeCompare(a.changed || '');
        return (x?.at || 'z').localeCompare(y?.at || 'z') || Number(!!a.stale) - Number(!!b.stale) ||
            Number(a.cohort === '新卒') - Number(b.cohort === '新卒');
    });
    const pages = Math.ceil(cards.length / pageSize);
    page = Math.min(page, pages || 1);
    $('result').textContent = cards.length + ' 家';
    $('cards').innerHTML = cards.slice((page-1)*pageSize, page*pageSize).map(({c,event}) => {
        const star = state.stars.includes(c.id);
        const type = c.stale ? '待核对' : c.closed ? '已结束' : event?.type || c.cohort || (c.id === 'koei' && c.action.includes('实习') ? '实习' : '招聘简章');
        const symbol = symbols[c.id] || ['heart','gem','flower','star','alien','mushroom'][c.id.charCodeAt(c.id.length-1)%6];
        const title = event?.title || c.action;
        const updated = c.changed && Planner.jst(new Date(c.changed)).startsWith(now.slice(0,10));
        return `<article class="entry" data-id="${h(c.id)}">
          <button class="info"><span class="symbol ${symbol}">${icon(symbol)}</span>
          <span class="desc"><strong>${h(c.name)}${updated ? '<small>变动</small>' : ''}</strong><span>${h(title)}</span></span>
          <span class="timing"><span class="tag" data-type="${h(type)}">${h(type)}</span>${event ? '<time>' + h(dateLabel(event.at)) + '</time>' : ''}</span></button>
          <button class="star" aria-pressed="${star}" title="${star ? '取消关注' : '关注'}${h(c.name)}">${icon('star')}</button>
          ${official(c)}</article>`;
    }).join('') || '<p class="blank">' + (filter === 'star' ? '点亮厂商右侧的星星，在这里查看关注的厂商。' : '没有匹配的招聘信息，试试其他筛选条件。') + '</p>';
    const first = Math.max(1, Math.min(page - 1, pages - 2));
    const visible = new Set([1,first,first+1,first+2,pages]);
    $('pages').innerHTML = [...visible].filter(n=>n<=pages && n>0).map(n=>
        `<button aria-label="第 ${n} 页，共 ${pages} 页" aria-pressed="${n===page}">${n}</button>`).join('');
    $('prev').disabled = page === 1;
    $('next').disabled = page >= pages;
}
function renderTasks() {
    rows = Planner.tasks(feed.companies, state, now);
    const done = rows.filter(t => state.done[t.id]).length;
    $('progress').textContent = done + ' / ' + rows.length;
    $('fill').style.width = 100*done/(rows.length || 1) + '%';
    $('tasks').innerHTML = rows.map((t,i) => {
        const checked = !!state.done[t.id];
        if (tab !== 'all' && checked !== (tab === 'done')) return '';
        const c = t.company ? company(t.company) : linkedCompany(t.link?.company);
        const context = [c?.name,Planner.stages[t.link?.stage],t.link?.track].filter(Boolean).map(h).join(' · ');
        const pinned = t.company && !checked && state.manual.some(row => row.id === t.id);
        const latest = pinned && c?.events.find(e => Planner.sameStep(Planner.key(c,e),t.id));
        const retention = pinned ? ' · 已保留' + (latest && latest.at !== t.at ? ' · 官网改为 ' + h(fullDate(latest.at)) : '') : '';
        const timing = Planner.timing(t,now,checked);
        const when = t.at ? timing.label + ' ' + (t.at.slice(0,4) === now.slice(0,4) ? dateLabel(t.at) : fullDate(t.at)) : '未设日期';
        return `<div class="task ${checked ? 'done' : ''}" data-row="${i}">
          <input type="checkbox" aria-label="${h(c && !t.title.includes(c.name) ? c.name + ' ' + t.title : t.title)}" ${checked?'checked':''}>
          <button class="tasktext"><span>${h(t.title)}</span><span class="meta">${context ? context + ' <i></i> ' : ''}<time class="${timing.urgent ? 'urgent' : ''}">${when}</time>${retention}${c?.stale ? ' · 需核对' : ''}</span></button>
          <button class="remove" title="移除事项" aria-label="移除 ${h(t.title)}">×</button>
        </div>`;
    }).join('') || '<p class="blank">' + (tab === 'done' ? '勾选完成的事项会出现在这里。' : '目前没有待办事项。') + '</p>';
}
function render() {
    now = Planner.jst();
    const day = new Date(now.slice(0,10)).getUTCDay();
    const checked = Planner.jst(new Date(feed.checked));
    $('clock').innerHTML = icon('calendar') + now.slice(0,10).replaceAll('-', '.') + ' 周' + '日一二三四五六'[day] + ' JST';
    $('count').textContent = feed.companies.length + ' 家';
    $('sync').textContent = (checked.slice(0,10) === now.slice(0,10) ? '今日 ' + checked.slice(11) : fullDate(checked)) + ' 检查';
    renderCards();
    renderTasks();
    Board.render();
}
function mode(id, value) {
    for (const btn of $(id).children) btn.setAttribute('aria-pressed', String(btn.dataset.mode === value));
    if (id === 'filters') { filter = value; page = 1; renderCards(); }
    else { tab = value; renderTasks(); }
}
function show(title, body) {
    $('heading').textContent = title;
    $('detail').innerHTML = body;
    if (!$('popup').open) $('popup').showModal();
    $('detail').scrollTop = 0;
}
function details(c) {
    const events = Planner.upcoming(c, now);
    const review = { title:c.action, id:c.id+'/review/'+(c.revision || 'manual'), company:c.id };
    const choices = [...events.map(e => ({...e, id:Planner.key(c,e), company:c.id})), review];
    const buttons = choices.map((t,i) => {
        const saved = rows.find(row => Planner.matchesEvent(row,t.id));
        const done = saved && state.done[saved.id];
        const pinned = saved && state.manual.some(row => row.id === saved.id);
        const label = done ? '已完成' : pinned ? '已保留' : saved ? '保留事项' : '＋ 加入';
        return `<div class="choice"><span>${h(t.title)}
            <small>${t.start ? h(fullDate(t.start)) + ' 起 → ' : ''}${t.at ? h(fullDate(t.at)+' '+t.type) : '无固定时间'}</small></span>
            <button data-add="${i}" ${done || pinned ? 'disabled' : ''}>${label}</button></div>`;
    }).join('');
    show(c.name, `<div class="line"><span>${h(c.alias)}</span>${official(c,'招聘官网')}</div>
        <p>${h(c.summary)}</p>
        ${c.roles ? '<p>页面提及 · '+h(c.roles)+'</p>' : ''}
        <p class="hint">${c.checked ? '上次读取 ' + fullDate(Planner.jst(new Date(c.checked))) + ' JST' : '暂无有效快照'}${c.stale ? ' · 本次读取失败，请核对官网' : ''}
        ${c.changed ? '<br>页面最近变动 ' + fullDate(Planner.jst(new Date(c.changed))) : ''}</p>
        ${c.closed ? '<p>官网显示本届报名已结束。</p>' : ''}
        ${!events.length && c.events.length ? '<p>已收录日程均已过期，请查看官网的后续安排。</p>' : ''}
        <p class="hint">「保留事项」和「＋ 加入」都会保存这条日程，官网更新或过期后仍会留在清单中。</p>
        ${buttons}`);
    $('detail').querySelectorAll('[data-add]').forEach(btn => btn.onclick = () => {
        const t = choices[btn.dataset.add];
        state.hidden = state.hidden.filter(id => !Planner.sameStep(id,t.id));
        if (!state.manual.some(r => Planner.sameStep(r.id,t.id)) &&
            !Object.keys(state.done).some(id => Planner.sameStep(id,t.id))) state.manual.unshift(t);
        $('popup').close();
        save();
        mode('tabs','all');
    });
}

function setupSelection(t) {
    const index = Planner.companyIndex(Planner.directory(feed.companies,state));
    const title = $('title'), field = $('employer'), options = $('employers'), stage = $('stage'), track = $('track');
    let selected = t?.link?.company || '', fixedCompany = !!t?.link, fixedStage = !!t?.link;
    let previous = '', guess;
    const display = () => linkedCompany(selected)?.name || (selected ? '已移出名单的厂商' : '');
    function update() {
        const key = selected + '/' + stage.value;
        if (key !== previous) {
            const tracks = Planner.tracks(company(selected),stage.value);
            const original = t?.link;
            const keep = original?.company===selected && original.stage===stage.value ? original.track : '';
            if (keep && !tracks.some(x=>x.value===keep)) tracks.push({value:keep,label:keep});
            track.innerHTML = '<option value="">不指定岗位或批次</option>' +
                tracks.map(x=>`<option value="${h(x.value)}">${h(x.label)}</option>`).join('');
            track.value = keep;
            $('trackRow').hidden = !tracks.length;
            $('trackHint').hidden = !tracks.length || stage.value!=='application' ||
                !Planner.tracks(company(selected),'test').length;
            previous = key;
        }
        let hint = '选填，可按标题自动识别';
        if (guess?.ambiguousCompany && !fixedCompany) hint = '标题含多个厂商，请选择一家';
        else if (guess?.ambiguousStage && !fixedStage) hint = '标题含多个阶段，请选择一个';
        else if (selected && stage.value) hint = (fixedCompany || fixedStage ? '已关联' : '已自动识别') +
            (stage.value==='application' ? ' · 勾选后不再自动添加该厂商的 ES' : ' · 可手动修改');
        else if (selected || stage.value) hint = selected ? '可选填选考阶段' : '可搜索并关联厂商';
        $('matchHint').textContent = hint;
    }
    function recognize() {
        guess = Planner.suggest(index,title.value);
        if (!fixedCompany) {
            selected = guess.company;
            field.value = display();
            field.setCustomValidity('');
        }
        if (!fixedStage) stage.value = guess.stage;
        update();
    }
    function closeList() {
        options.hidden = true;
        field.setAttribute('aria-expanded','false');
    }
    function choose(id) {
        fixedCompany = true;
        selected = id;
        field.value = display();
        field.setCustomValidity('');
        closeList();
        update();
    }
    function suggestCompanies() {
        const matches = Planner.search(index,field.value);
        options.innerHTML = matches.map(c=>`<button type="button" data-company="${h(c.id)}">${h(c.name)}</button>`).join('') ||
            '<span class="hint">没有匹配的厂商，可清空后保存</span>';
        options.hidden = false;
        field.setAttribute('aria-expanded','true');
        return matches;
    }
    title.oninput = recognize;
    $('recognize').onclick = () => {
        fixedCompany = fixedStage = false;
        recognize();
    };
    stage.onchange = () => { fixedStage = true; update(); };
    field.onfocus = () => { field.select(); suggestCompanies(); };
    field.oninput = () => {
        fixedCompany = true;
        const matches = suggestCompanies();
        const exact = matches.find(c=>c.name===field.value.trim());
        selected = exact?.id || (matches.length===1 ? matches[0].id : '');
        field.setCustomValidity(!selected && field.value.trim() ? '请选择列表中的厂商，或清空此栏。' : '');
        update();
    };
    field.onkeydown = e => {
        if (e.isComposing) return;
        if (e.key==='ArrowDown') {
            e.preventDefault();
            if (options.hidden) suggestCompanies();
            options.querySelector('button')?.focus();
        } else if (e.key==='Enter' && !options.hidden) {
            e.preventDefault();
            if (selected) choose(selected);
            else options.querySelector('button')?.focus();
        }
    };
    options.onmousedown = e => { if (e.target.closest('button')) e.preventDefault(); };
    options.onclick = e => {
        const btn = e.target.closest('[data-company]');
        if (btn) choose(btn.dataset.company);
    };
    options.onkeydown = e => {
        if (e.key==='ArrowDown' || e.key==='ArrowUp') {
            e.preventDefault();
            const dst = e.key==='ArrowDown' ? e.target.nextElementSibling : e.target.previousElementSibling || field;
            dst?.focus();
        }
    };
    $('companyPicker').onfocusout = e => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        if (selected) field.value = display();
        closeList();
    };
    $('clearCompany').onclick = () => choose('');
    field.value = display();
    stage.value = t?.link?.stage || '';
    recognize();
    return () => ({company:selected,stage:stage.value,track:track.value});
}
function editor(t) {
    show(t ? '编辑事项' : '新建事项', `<form id="edit">
        <label>事项名称<input id="title" maxlength="100" placeholder="例如 任天堂 ES、CC2 适性测验" required autofocus></label>
        <div class="link-panel">
          <div class="line"><span class="hint" id="matchHint" aria-live="polite"></span><button type="button" id="recognize">重新识别</button></div>
          <div id="companyPicker">
            <label for="employer">关联公司</label>
            <div class="line"><input type="search" id="employer" autocomplete="off" placeholder="搜索公司名称或简称" aria-controls="employers" aria-expanded="false">
            <button type="button" id="clearCompany" aria-label="清除关联公司">清除</button></div>
            <div id="employers" hidden></div>
          </div>
          <label>选考阶段<select id="stage"><option value="">未指定</option>
            ${Object.entries(Planner.stages).map(([id,name])=>`<option value="${id}">${name}</option>`).join('')}
          </select></label>
          <label id="trackRow" hidden>岗位 / 批次（选填）<select id="track"></select></label>
          <small id="trackHint" class="hint" hidden>选择批次后，完成 ES 时可匹配同批次已公布的网测。</small>
        </div>
        <div class="schedule">
          <label>时间类型<select id="timeKind"><option value="normal">普通时间</option><option value="deadline">截止时间</option></select></label>
          <label>日期<input id="due" type="date" min="2020-01-01" max="2099-12-31"></label>
          <label>时刻（选填）<input id="hour" type="time"></label>
        </div>
        <p id="timeHint" class="hint"></p>
        <button class="primary">保存事项</button>
    </form>`);
    $('title').value = t?.title || '';
    $('timeKind').value = t?.at || t?.timeKind ? Planner.timeKind(t) : 'normal';
    $('due').value = t?.at?.slice(0,10) || '';
    $('hour').value = t?.at?.slice(11,16) || '';
    const updateTime = () => {
        $('due').required = !!$('hour').value || $('timeKind').value==='deadline';
        $('timeHint').textContent = $('timeKind').value==='deadline' ?
            '日本时间 · 请填写日期，未填时刻时以当天结束为限。' : '日本时间 · 普通日程不会标为逾期。';
    };
    $('timeKind').onchange = $('hour').oninput = updateTime;
    updateTime();
    const selection = setupSelection(t);
    $('title').focus();
    $('edit').onsubmit = e => {
        e.preventDefault();
        if (!$('title').value.trim()) return $('title').focus();
        const at = $('due').value + ($('hour').value ? 'T'+$('hour').value : '');
        const item = { id:t?.id || crypto.randomUUID(), title:$('title').value.trim(), at,
            timeKind:$('timeKind').value, link:selection() };
        const index = state.manual.findIndex(a => a.id === item.id);
        if (index>=0) state.manual[index] = item;
        else state.manual.unshift(item);
        if (state.done[item.id]) state.done[item.id] = item;
        save();
        mode('tabs','all');
        $('popup').close();
        if (!window.JobsAccount?.active()) notice('已保存事项');
    };
}
function sources() {
    const good = feed.companies.filter(c => !c.stale).length;
    show('数据源', `<p>最近检查 ${fullDate(Planner.jst(new Date(feed.checked)))} JST，共成功读取 ${good} / ${feed.companies.length} 家。</p>
    <p class="hint">每家默认加入最近一项日程。勾选完成厂商的 ES 后，不再自动加入该公司的其他 ES。可在厂商详情中手动加入其他批次，或保留重要日程。个人通知请以官网和邮件为准。</p>
    ${feed.companies.map(c => `<div class="choice">${official(c,h(c.name))}<span>${c.stale ? '读取失败' : '已读取'}</span></div>`).join('')}`);
}
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = icon(el.dataset.icon));
$('sources').onclick = sources;
$('close').onclick = () => $('popup').close();
$('add').onclick = () => editor();
for (const id of ['filters','tabs']) $(id).onclick = e => {
    const btn = e.target.closest('button');
    if (btn) mode(id, btn.dataset.mode);
};
$('query').oninput = $('sort').onchange = () => { page = 1; renderCards(); };
if ($('cohort')) $('cohort').onchange = $('sort').onchange;
$('prev').onclick = () => { page--; renderCards(); };
$('next').onclick = () => { page++; renderCards(); };
$('pages').onclick = e => { if (e.target.matches('button')) { page = +e.target.textContent; renderCards(); } };
$('cards').onclick = e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const c = company(btn.closest('article').dataset.id);
    if (btn.matches('.info')) return details(c);
    const starred = state.stars.includes(c.id);
    state.stars = starred ? state.stars.filter(id => id !== c.id) : [...state.stars, c.id];
    save();
    notice(starred ? '已取消关注' : '已关注 ' + c.name);
};
$('tasks').onchange = e => {
    const t = rows[e.target.closest('.task').dataset.row];
    if (e.target.checked) state.done[t.id] = t;
    else {
        delete state.done[t.id];
        if (!Planner.tasks(feed.companies, state, now).some(row => row.id === t.id)) state.manual.push(t);
    }
    save();
};
$('tasks').onclick = e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const t = rows[btn.closest('.task').dataset.row];
    if (btn.matches('.tasktext')) {
        if (!t.company) return editor(t);
        const source = company(t.company);
        if (source) return details(source);
        return show('已保存的事项', `<p>${h(t.title)}</p><p class="hint">这家公司的招聘信息已移出采集范围。你的个人记录仍然保留。</p>`);
    }
    show('移除事项', `<p>${h(t.title)}</p><button class="primary" id="remove">确认移除</button>`);
    $('remove').onclick = () => {
        delete state.done[t.id];
        if (t.company) state.hidden.push(t.id);
        state.manual = state.manual.filter(a => a.id !== t.id);
        $('popup').close();
        save();
    };
};
Board.init();
state = load();
render();
window.addEventListener('storage', e => {
    if (e.key === storageKey && !window.JobsAccount?.active()) { state = load(); render(); }
});
// A disk-backed feed can be reloaded without a server or a page refresh.
async function refresh() {
    if (document.hidden || $('popup').open) return;
    if (location.hostname === 'usagisansesu.github.io') {
        try {
            const url = 'https://raw.githubusercontent.com/Usagisansesu/usagisansesu.github.io/jobs-data/feed.json';
            const response = await fetch(url, {cache:'no-store', credentials:'omit', signal:AbortSignal.timeout(15000)});
            if (!response.ok) throw Error();
            const latest = await response.json();
            if (!Array.isArray(latest.companies) || !latest.companies.length ||
                latest.companies.some(c => !/^https:\/\//.test(c.url) || !/^[a-z0-9-]+$/.test(c.id) ||
                    !Array.isArray(c.events))) throw Error();
            if (latest.checked > feed.checked) feed = latest;
            render();
        } catch {
            $('sync').textContent = dateText(Planner.jst(new Date(feed.checked))) + ' · 使用快照';
        }
        return;
    }
    const script = document.createElement('script');
    script.src = 'feed.js?v=' + Date.now();
    script.onload = () => {
        script.remove();
        if (feed.checked !== window.JOBS_FEED.checked) { feed = window.JOBS_FEED; render(); }
    };
    script.onerror = () => { script.remove(); $('sync').textContent = '刷新失败，保留上次数据'; };
    document.head.append(script);
}
setInterval(refresh, 600000);
if (location.hostname === 'usagisansesu.github.io') refresh();
document.addEventListener('visibilitychange', refresh);
setInterval(() => {
    const next = Planner.jst();
    if (now.slice(0,10) !== next.slice(0,10) ||
        rows.some(t=>t.at && Planner.expired(t,next)!==Planner.expired(t,now)) || feed.companies.some(c => c.events.some(e =>
        Planner.expired(e,next) !== Planner.expired(e,now)))) render();
}, 30000);
