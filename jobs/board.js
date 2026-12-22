'use strict';
const Board = (() => {
    let filter = 'all', list = [];
    const statuses = Planner.statuses;
    const options = (status,inferred) => Object.entries({auto:'自动' + (inferred?' · '+statuses[inferred]:''),...statuses})
        .map(([key,label])=>`<option value="${key}" ${key===status?'selected':''}>${label}</option>`).join('');

    function render() {
        list = Planner.board(feed.companies,state);
        if (!list.some(a=>a.current===filter)) filter = 'all';
        const counts = Object.entries({all:'全部',...statuses}).map(([key,label])=>{
            const n = key==='all' ? list.length : list.filter(a=>a.current===key).length;
            if (!n && key!=='all') return '';
            return `<button data-filter="${key}" aria-pressed="${filter===key}">${label} ${n}</button>`;
        });
        $('counts').innerHTML = counts.join('');
        const query = Planner.compact($('boardQuery').value);
        const found = query && new Set(Planner.search(Planner.companyIndex(Planner.directory(feed.companies,state)),query).map(c=>c.id));
        $('companyRows').innerHTML = list.map((a,i)=>{
            if (filter!=='all' && a.current!==filter) return '';
            if (query && !found.has(a.id) && !Planner.compact(a.name+a.note).includes(query)) return '';
            const next = a.next;
            const timing = next && Planner.timing(next,now,false);
            const date = next?.at ? `<time class="${timing.urgent?'urgent':''}">${timing.label} ${h(fullDate(next.at))}</time>` : '';
            const info = next ? h(next.title) : a.total ? '关联事项已完成' : '暂无关联事项';
            return `<div class="companyRow" data-index="${i}">
                <div class="companyName">${icon('case')}<span>${h(a.name)}</span></div>
                <select aria-label="${h(a.name)} 的应募状态" data-status="${a.current}">${options(a.status,a.inferred)}</select>
                <div class="companyInfo"><span>${a.total?`已完成 ${a.completed}/${a.total} · `:''}${info} ${date}</span>
                ${a.note?`<span class="boardNote">${h(a.note)}</span>`:''}</div>
                <button aria-label="编辑 ${h(a.name)} 的应募进度">编辑</button>
            </div>`;
        }).join('') || `<p class="blank">${list.length?'没有符合条件的公司。':'还没有应募记录，可以先添加感兴趣的公司。'}</p>`;
    }
    function put({id,name,status,note}) {
        const item = {id,name,status,note};
        const i = state.applications.findIndex(a=>a.id===id);
        if (i===-1) state.applications.push(item);
        else state.applications[i] = item;
        save();
    }
    function edit(a) {
        show(a?'编辑应募进度':'添加公司',`<form id="companyForm">
            ${a ? `<p class="companyName">${icon('case')}${h(a.name)}</p>` :
            `<label>公司名称<input id="companyName" maxlength="100" required autofocus autocomplete="off" placeholder="搜索公司，或直接输入新名称"></label>
            <div id="nameResults"></div>`}
            <label>应募状态<select id="resultStatus">${options(a?.status || 'preparing',a?.inferred)}</select></label>
            <label>备注（选填）<textarea id="companyNote" rows="3" maxlength="500" placeholder="例如 二面结束，等待邮件通知"></textarea></label>
            <p class="hint">选「自动」时，完成 ES、添加网测或面试后显示应募中。手动选择的状态始终保留。</p>
            <div class="line">${a?'<button id="hideCompany" type="button">从进度中移除</button>':''}<button class="primary">保存进度</button></div>
        </form>`);
        $('companyNote').value = a?.note || '';
        const field = $('companyName');
        let resolve;
        if (!a) {
            const index = Planner.companyIndex(Planner.directory(feed.companies,state));
            resolve = () => {
                const name = field.value.trim();
                const key = Planner.compact(name);
                const matches = index.filter(e=>e.terms.includes(key));
                const match = matches.find(e=>Planner.compact(e.c.name)===key) || (matches.length===1 && matches[0]);
                const hidden = state.applications.find(r=>Planner.compact(r.name)===key);
                return match?.c || hidden || {name};
            };
            field.oninput = () => {
                field.setCustomValidity('');
                const matches = Planner.search(index,field.value).slice(0,6);
                $('nameResults').innerHTML = matches.map((c,i)=>`<button type="button" data-pick="${i}">${h(c.name)}</button>`).join('');
                $('nameResults').onclick = e=>{
                    const btn = e.target.closest('[data-pick]');
                    if (!btn) return;
                    field.value = matches[btn.dataset.pick].name;
                    field.setCustomValidity('');
                    $('nameResults').innerHTML = '';
                };
            };
            field.focus();
        } else {
            $('hideCompany').onclick = () => {
                show('移除应募记录',`<p>从进度中移除「${h(a.name)}」？关联待办和完成记录会保留。重新添加公司后可再次显示。</p>
                    <button class="primary" id="confirmHide">确认移除</button>`);
                $('confirmHide').onclick = () => {
                    $('popup').close();
                    put({...a,status:'hidden'});
                };
            };
        }
        $('companyForm').onsubmit = e=>{
            e.preventDefault();
            const record = a || resolve();
            if (!record.name || (!a && list.some(x=>x.id===record.id))) {
                field.setCustomValidity(record.name?'公司已在应募进度中，请直接编辑该记录。':'请输入公司名称。');
                return field.reportValidity();
            }
            const old = state.applications.find(x=>x.id===record.id);
            const item = {id:record.id || 'custom-'+crypto.randomUUID(),name:record.name,
                status:$('resultStatus').value,note:$('companyNote').value.trim() || (!a && old?.note) || ''};
            $('popup').close();
            $('boardQuery').value = '';
            filter = 'all';
            put(item);
        };
    }
    function init() {
        $('addCompany').onclick = ()=>edit();
        $('counts').onclick = e=>{
            const btn = e.target.closest('button');
            if (btn) { filter = btn.dataset.filter; render(); }
        };
        $('boardQuery').oninput = render;
        $('companyRows').onchange = e=>{
            const a = list[e.target.closest('.companyRow').dataset.index];
            filter = 'all';
            put({...a,status:e.target.value});
        };
        $('companyRows').onclick = e=>{
            const btn = e.target.closest('button');
            if (btn) edit(list[btn.closest('.companyRow').dataset.index]);
        };
    }
    function reset() {
        list = [];
        filter = 'all';
    }
    return {init,render,reset};
})();
