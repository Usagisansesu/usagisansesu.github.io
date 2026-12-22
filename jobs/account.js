'use strict';
window.JobsAccount = ((windowSave) => {
    const project = window.JOBS_PROJECT || {};
    let generation = 0, feedRead = 0;
    const valid = ({url,key}) => /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) &&
        /^sb_publishable_[\w-]+$/.test(key);
    let client, user, db, version, last, pending, writing = false, reading = false, retryLinks = false;
    const main = document.querySelector('main');
    const status = text => { $('storage').textContent = text; };
    function busy(value) {
        main.inert = value;
        $('account').disabled = value;
        $('bulletins').disabled = value;
        $('sources').disabled = value;
    }
    function warning(text = '') {
        $('warning').textContent = text;
        $('warning').hidden = !text;
    }
    function backup(data) {
        const blob = new Blob([JSON.stringify(Notebook.read(data), null, 2)], {type:'application/json'});
        const a = document.createElement('a');
        a.download = 'jobs-' + now.slice(0,10) + '.json';
        a.href = URL.createObjectURL(blob);
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
    function gate(text, mode='wait') {
        $('workspace').hidden = true;
        $('gate').hidden = false;
        $('gateStatus').textContent = text;
        $('login').hidden = mode!=='login';
        $('gateActions').hidden = mode!=='retry';
        $('switchAccount').hidden = !client;
    }
    function lock() {
        generation++;
        $('popup').close();
        user = db = last = pending = version = state = feed = now = null;
        cards = rows = [];
        writing = reading = retryLinks = false;
        busy(true);
        warning();
        for (const id of ['tasks','cards','companyRows','counts','detail','heading','clock','progress','sync','count','pages','result','toast']) $(id).replaceChildren();
        $('query').value = $('boardQuery').value = $('password').value = $('email').value = '';
        $('toast').hidden = true;
        Board.reset();
        Bulletins.reset();
        gate('仅手帐所有者可登录。','login');
    }
    async function readFeed(id) {
        const {data,error} = await client.from('jobs_feed').select('payload').eq('owner_id',id).maybeSingle();
        if (error) throw error;
        if (!data) return null;
        const result = data.payload;
        if (!Number.isFinite(Date.parse(result?.checked)) || !result.companies?.length ||
            result.companies.some(c=>!/^https:\/\//.test(c.url) || !/^[a-z0-9-]+$/.test(c.id) ||
                !Array.isArray(c.events))) throw Error('Invalid feed');
        return result;
    }
    async function pull(force = false) {
        if (!db || writing || reading || (!force && (document.hidden || $('popup').open))) return;
        const target = db, before = version;
        reading = true;
        try {
            if (!feed || Date.now()-feedRead>=600000 || force) {
                const freshFeed = await readFeed(user.id);
                if (db!==target || writing || before!==version) return;
                if (!freshFeed) {
                    lock();
                    gate('此账号没有访问权限。','retry');
                    return;
                }
                feed = freshFeed;
                feedRead = Date.now();
                if (last && !$('popup').open) render();
            }
            const fresh = await target.pull();
            if (target !== db || writing || version !== before || (!force && $('popup').open)) return;
            if (!last || version !== fresh.version || force || retryLinks) {
                retryLinks = false;
                version = fresh.version;
                last = fresh.value;
                state = structuredClone(last);
                $('workspace').hidden = false;
                $('gate').hidden = true;
                if (Notebook.linkLegacy(state,feed.companies)) {
                    await save(true);
                    return;
                }
                render();
            }
            status('已同步 · ' + Planner.jst().slice(11));
            if (!pending) warning();
        } catch {
            if (db !== target || writing) return;
            if (!last) gate('无法读取私人手帐，请检查网络后重试。','retry');
            status('同步失败');
            warning('未能读取云端手帐，请检查网络和项目设置，点击「账号」重试。');
        } finally {
            if (db === target) {
                reading = false;
                if (!writing) busy(!last);
                if (last && feed && !writing) Bulletins.check(feed.checked);
            }
        }
    }
    async function account(session) {
        const id = session?.user?.id;
        if (user && id===user.id && last) return;
        lock();
        if (!id) return;
        gate('正在核对访问权限…');
        const run = generation;
        try {
            const {data,error} = await client.auth.getUser();
            if (generation!==run) return;
            if (error || !data.user || id!==data.user.id) throw Error('Invalid user');
            user = data.user;
            db = Notebook.remote(client,user.id);
            Bulletins.connect(client,user.id);
            $('account').textContent = '账号';
            await pull(true);
        } catch {
            if (generation===run) gate('暂时无法验证账号，请重新连接或切换账号。','retry');
        }
    }
    async function save(automatic = false) {
        if (!db || !last || writing) return;
        const target = db, candidate = structuredClone(state);
        writing = true;
        busy(true);
        status('正在保存…');
        render();
        try {
            const revision = await target.push(candidate, version);
            if (target !== db) return;
            last = candidate;
            version = revision;
            status('已同步 · ' + Planner.jst().slice(11));
            if (!pending) warning();
        } catch (err) {
            if (target !== db) return;
            if (automatic) {
                // Retry against a fresh version, never against the stale copy.
                retryLinks = true;
                status('关联待同步');
                warning('旧事项的关联暂未保存，稍后会重新读取云端并重试。');
                return;
            }
            pending = candidate;
            state = structuredClone(last);
            render();
            status('修改未保存');
            const reason = err.message === 'conflict' ? '另一台设备已修改清单。' : '写入失败，请检查网络。';
            warning(reason + '本次修改未保存，请在账号中下载未保存的副本或重新编辑。');
        } finally {
            if (db === target) {
                writing = false;
                busy(false);
                if (pending === candidate) await pull(true);
            }
        }
    }
    function importData(data) {
        const incoming = Notebook.read(data);
        const count = incoming.manual.length + Object.keys(incoming.done).length + incoming.hidden.length + incoming.stars.length + incoming.applications.length;
        show('确认导入', `<p>共 ${count} 条记录，包含个人事项、勾选、隐藏、关注和应募进度。只补充缺少的记录，重名的自建事项可能有不同编号。</p>
            <p>导入到 ${user ? h(user.email) : '当前浏览器'}。</p>
            <button id="confirm-import" class="primary">确认合并</button>`);
        $('confirm-import').onclick = () => {
            state = Notebook.merge(state, incoming);
            Notebook.linkLegacy(state,feed.companies);
            $('popup').close();
            windowSave();
        };
    }
    function controls() {
        return `<div class="account-actions"><button id="export">导出备份</button>
            <button id="import">导入备份</button><input id="file" type="file" accept=".json" hidden>
            ${user ? '<button id="migrate">导入本机清单</button>' : ''}</div>`;
    }
    function connectControls() {
        if (!$('export')) return;
        $('export').onclick = () => backup(state);
        $('import').onclick = () => $('file').click();
        const owner = user;
        $('file').onchange = async e => {
            const file = e.target.files[0];
            if (!file) return;
            try {
                if (file.size > 1024*1024) throw Error();
                const data = JSON.parse(await file.text());
                if (user === owner && $('file')) importData(data);
            } catch { if ($('message')) $('message').textContent = '请选择手帐导出的 JSON 文件（最大 1 MB）。'; }
        };
        if ($('migrate')) $('migrate').onclick = () => {
            try { importData(load()); } catch { $('message').textContent = '无法读取旧版本机清单。'; }
        };
    }
    const message = '<p id="message" role="alert" class="account-msg"></p>';
    function manage() {
        if (user && last) {
            show('账号与同步', `<p>${h(user.email)}</p>
                <p class="hint">手机与电脑登录同一账号即可同步。切回页面时自动检查更新，打开页面期间每 20 秒检查一次。</p>
                ${pending ? '<p>上次修改未保存。刷新或退出前可下载副本。</p><button id="pending">下载未保存的副本</button>' : ''}
                ${last ? controls() : ''}${message}
                <div class="account-actions"><button id="retry" class="primary">立即同步</button><button id="logout">本机退出</button></div>`);
            $('retry').onclick = () => { $('popup').close(); pull(true); };
            if (pending) $('pending').onclick = () => backup(pending);
            $('logout').onclick = async () => {
                const {error} = await client.auth.signOut({scope:'local'});
                if (error && $('message')) $('message').textContent = '未能退出，请检查网络后重试。';
            };
            connectControls();
        }
    }
    $('account').onclick = $('manage').onclick = manage;
    $('retryGate').onclick = () => location.reload();
    $('switchAccount').onclick = async () => {
        const {error} = await client.auth.signOut({scope:'local'});
        if (!error) lock();
        else gate('暂时无法退出，请检查网络。','retry');
    };
    $('login').onsubmit = async e => {
        e.preventDefault();
        const submit = e.target.querySelector('button');
        submit.disabled = true;
        $('gateStatus').textContent = '正在登录…';
        try {
            const {error} = await client.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});
            if (error) throw error;
        } catch { gate('登录失败，请核对邮箱、密码或网络。','login'); }
        finally { $('password').value = ''; submit.disabled = false; }
    };
    if (valid(project)) {
        const sdk = document.createElement('script');
        sdk.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.js';
        sdk.integrity = 'sha384-8iyj9fdzaHyaEbnrpV+/XO7DfQDpyCLUCXjvf8ZUSCdo2V6Tl2aFEkgp+PKsaN+p';
        sdk.crossOrigin = 'anonymous';
        sdk.onerror = () => gate('登录组件加载失败，请检查网络后重试。','retry');
        sdk.onload = () => {
            client = window.supabase.createClient(project.url, project.key, {
                auth:{detectSessionInUrl:false, storageKey:'usagi.jobs.auth.' + new URL(project.url).hostname}
            });
            client.auth.onAuthStateChange((event,session) => {
                if (['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT'].includes(event))
                    setTimeout(() => account(session),0);
            });
        };
        document.head.append(sdk);
    } else gate('登录服务暂不可用。','retry');
    window.addEventListener('pagehide',()=>{ $('workspace').hidden=true; });
    window.addEventListener('pageshow',e=>{ if (e.persisted) location.reload(); });
    setInterval(() => pull(), 20000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { feedRead=0; pull(); } });
    window.addEventListener('online', () => pull());
    return { active: () => !!user, save };
})(save);
