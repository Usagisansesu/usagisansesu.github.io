'use strict';
window.JobsAccount = ((windowSave) => {
    const projectKey = 'usagi.jobs.project';
    const project = window.JOBS_PROJECT;
    const custom = !project.url;
    if (custom) {
        try { Object.assign(project, JSON.parse(localStorage.getItem(projectKey))); } catch {}
    }
    const valid = ({url,key}) => /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) &&
        /^sb_publishable_[\w-]+$/.test(key);
    let client, user, db, version, last, pending, writing = false, reading = false, retryLinks = false;
    const main = document.querySelector('main');
    const status = text => { $('storage').textContent = text; };
    function busy(value) {
        main.inert = value;
        $('account').disabled = value;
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
    function setLocal() {
        user = db = last = pending = version = null;
        writing = reading = retryLinks = false;
        busy(false);
        warning();
        $('account').textContent = '登录同步';
        status('保存在当前浏览器');
        state = load();
        render();
    }
    async function pull(force = false) {
        if (!db || writing || reading || (!force && (document.hidden || $('popup').open))) return;
        const target = db, before = version;
        reading = true;
        try {
            const fresh = await target.pull();
            if (target !== db || writing || version !== before || (!force && $('popup').open)) return;
            if (!last || version !== fresh.version || force || retryLinks) {
                retryLinks = false;
                version = fresh.version;
                last = fresh.value;
                state = structuredClone(last);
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
            status('同步失败');
            warning('未能读取云端手帐，请检查网络和项目设置，点击「账号」重试。');
        } finally {
            if (db === target) {
                reading = false;
                if (!writing) main.inert = !last;
            }
        }
    }
    async function account(session) {
        const next = session?.user;
        if (next?.id === user?.id) return;
        $('popup').close();
        setLocal();
        if (!next) return;
        user = next;
        db = Notebook.remote(client,user.id);
        $('account').textContent = '账号';
        main.inert = true;
        status('正在读取云端…');
        await pull(true);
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
        if ($('migrate')) $('migrate').onclick = () => importData(load());
    }
    const message = '<p id="message" role="alert" class="account-msg"></p>';
    function manage() {
        if (user) {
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
        } else if (client) {
            show('登录同步', `<form id="login">
                <label>邮箱<input id="email" type="email" required autocomplete="username"></label>
                <label>手帐密码<input id="password" type="password" required autocomplete="current-password"></label>
                <p class="hint">使用手帐账号登录。当前浏览器中的个人记录不会自动上传，可在登录后选择导入。</p>
                ${message}<button class="primary">登录</button>
            </form>${controls()}`);
            $('login').onsubmit = async e => {
                e.preventDefault();
                const button = e.target.querySelector('button');
                button.disabled = true;
                $('message').textContent = '登录中…';
                try {
                    const {error} = await client.auth.signInWithPassword({
                        email:$('email').value.trim(), password:$('password').value
                    });
                    if (error) throw error;
                } catch {
                    if ($('message')) $('message').textContent = '登录失败，请检查邮箱、手帐密码和网络。';
                } finally { button.disabled = false; }
            };
        } else {
            setup();
        }
        connectControls();
        if (custom && !user && project.url) {
            const reset = document.createElement('button');
            reset.textContent = '更换项目';
            reset.onclick = () => { localStorage.removeItem(projectKey); location.reload(); };
            $('detail').querySelector('.account-actions').append(reset);
        }
    }

    function setup() {
        const configured = valid(project);
        show('同步设置', `<p>当前为本机模式。跨设备同步需要连接同一个 Supabase 项目，并使用同一个手帐账号。</p>
        ${configured ? '<p>登录组件暂不可用，请检查网络后重新加载页面。</p>' : `
            <p class="hint">项目尚未配置。项目所有者可在 Supabase 执行 <a href="setup.sql" target="_blank" rel="noopener">建表脚本</a> 并创建手帐用户。请只连接自己的项目。</p>
            <details><summary>在此设备配置项目</summary>
            <form id="project">
              <label>Project URL<input type="url" required id="url" placeholder="https://…supabase.co"></label>
              <label>Publishable key<input required id="key" placeholder="sb_publishable_…" autocomplete="off"></label>
              <button class="primary">保存并重新加载</button>
            </form></details>`}
        ${message}${controls()}`);
        if ($('project')) $('project').onsubmit = e => {
            e.preventDefault();
            const config = {url:$('url').value.trim().replace(/\/$/,''), key:$('key').value.trim()};
            if (!valid(config)) {
                $('message').textContent = '请使用项目 URL 和 sb_publishable_ 开头的公开密钥。';
                return;
            }
            localStorage.setItem(projectKey,JSON.stringify(config));
            location.reload();
        };
    }
    $('account').onclick = $('manage').onclick = manage;
    if (valid(project)) {
        const sdk = document.createElement('script');
        sdk.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.js';
        sdk.integrity = 'sha384-8iyj9fdzaHyaEbnrpV+/XO7DfQDpyCLUCXjvf8ZUSCdo2V6Tl2aFEkgp+PKsaN+p';
        sdk.crossOrigin = 'anonymous';
        sdk.onerror = () => warning('登录组件加载失败，当前仅使用本机清单。请检查网络并刷新页面。');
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
    }
    setInterval(() => pull(), 20000);
    document.addEventListener('visibilitychange', () => pull());
    window.addEventListener('online', () => pull());
    return { active: () => !!user, save };
})(save);
