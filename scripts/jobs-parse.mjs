// Accept dates only within a known 28卒 section. An unlabeled date can be a
// publication day, start date, test window or even a graduation requirement.
const pad = n => String(n).padStart(2, '0');
const stamp = /(?:(20\d\d)年)?\s*(\d{1,2})月\s*(\d{1,2})日\s*(?:\([月火水木金土日]\))?\s*(?:(\d\d?):(\d\d))?/g;
function dates(text, inferYear = false) {
    const result = [];
    for (const [, y, m, d, h, min] of text.matchAll(stamp)) {
        if (!y && !inferYear) continue;
        const year = y || (+m >= 10 ? 2026 : 2027);
        const date = year + '-' + pad(m) + '-' + pad(d);
        const time = h ? 'T' + pad(h) + ':' + min : '';
        if (!/^202[67]$/.test(year) || new Date(date + time + (time ? 'Z' : '')).toISOString().slice(0, 10) !== date)
            throw Error('Unexpected date ' + date);
        result.push(date + time);
    }
    return result;
}

function nintendo(body, add) {
    const headings = ['理工系', 'デザイン系', 'サウンド系', '制作企画系', '管理営業系', 'STEP 3 試験'];
    const segments = [];
    let start = body.indexOf(headings[0]);
    for (const heading of headings.slice(1)) {
        const end = body.indexOf(heading, start + 1);
        if (start < 0 || end < 0) throw Error('Missing section ' + heading);
        // Nintendo publishes duplicate desktop and mobile tables.
        const section = body.slice(start, end);
        const [, desktop] = section.split('エントリーシート');
        segments.push(dates(desktop || ''));
        start = end;
    }
    if (segments.some((values, i) => values.length !== [20, 6, 2, 6, 8][i]))
        throw Error('Application tables changed');
    const [tech, art, audio, plan, sales] = segments;
    function rounds(values, labels, tests) {
        const stride = tests ? 4 : 2;
        labels.forEach((label, i) => {
            const j = stride * i;
            add(values[j + 1], '截止', label + ' · 提交 ES', values[j]);
            if (tests) add(values[j + 3], '截止', label + ' · 确认录像面试与网测', values[j + 2]);
        });
    }
    rounds(tech, ['理工类第 1 轮', '理工类第 2 轮', '理工类第 3 轮', '理工类第 4 轮（含游戏开发）', '理工类第 4 轮（含硬件开发）'], true);
    rounds(plan, ['制作企划第 1 轮', '制作企划第 2 轮', '制作企划第 3 轮'], false);
    rounds(sales, ['管理营业第 1 轮', '管理营业第 2 轮'], true);
    ['硬件设计', '美术设计', '软件设计'].forEach((role, i) =>
        add(art[i*2+1], '截止', role + ' · 提交 ES 与作品', art[i*2]));
    add(audio[1], '截止', '声音制作 · 提交 ES 与课题作品', audio[0]);
}

export function parse(id, body) {
    if (id==='falcom') {
        if (!/新卒採用/.test(body) || !/応募作品/.test(body) || !/選考プロセス/.test(body) || !/ゲームプログラマー/.test(body))
            throw Error('Falcom recruitment layout changed');
        const confirmed = /(?:2028\s*年(?:度)?\s*(?:新卒|卒|[34]月卒業)|28卒)/.test(body);
        const roles = ['ゲームデザイナー','ゲームプログラマー','CGデザイナー','サウンドクリエイター','ITエンジニア','企画デザイン','営業・ライセンス','バックオフィス']
            .filter(name=>body.includes(name)).map(name=>(new RegExp('積極採用中\\s*'+name).test(body)?'★ ':'')+name);
        const closed = /(?:新卒採用|新卒募集).{0,20}(?:受付終了|募集終了|受付を終了|募集を終了)/.test(body);
        return {cohort:confirmed?'28卒':'新卒',closed,events:[],roles:roles.join('、'),
            action:closed?'新卒招聘已结束':confirmed?'核对 28 卒应聘要求':'新卒招聘 · 28 卒日期待确认'};
    }
    if (!/(?:2028\s*年?(?:度)?\s*(?:新卒|卒|募集|[34]月)|28卒)/.test(body))
        throw Error('No confirmed 2028 cohort');
    const events = [];
    function add(at, type, title, start) {
        if (!at || (start && start > at)) throw Error('Check schedule');
        events.push({ at, type, title, ...(start && { start }) });
    }
    let action = '查看 28 卒招聘简章';
    switch (id) {
        case 'ganbarion': {
            const section = body.split('2028年卒新卒採用について')[1]?.split('2027年卒新卒採用について')[0];
            const match = section?.match(/応募受付締切は\s*(2027年\d+月\d+日)/);
            if (!match) throw Error('Ganbarion deadline missing');
            add(dates(match[1])[0],'截止','早期招聘 · 提交申请材料');
            break;
        }
        case 'ncube': {
            for (const [,role,period] of body.matchAll(/(ゲーム開発プログラマー|ゲームプランナー|3Dエフェクトデザイナー)[^■]{0,42}?応募期間\s*:\s*(20\d\d年\d+月\d+日\s*[~〜]\s*20\d\d年\d+月\d+日)/g)) {
                const [start,at] = dates(period);
                const label = {'ゲーム開発プログラマー':'游戏程序','ゲームプランナー':'游戏企划','3Dエフェクトデザイナー':'3D 特效设计'}[role];
                add(at,'截止',label+' · 提交申请材料',start);
            }
            if (!events.length) throw Error('Nintendo Cube schedule missing');
            break;
        }
        case 'cc2': {
            const section = body.match(/2028年3月卒業見込みの学生の方(.{1,500}?)(?=2027年3月卒業見込み|既卒者|説明会・セミナー|$)/)?.[1];
            if (!section) throw Error('CC2 graduation section missing');
            for (const [,round,date] of section.matchAll(/([一二三四五1-5]次|最終)募集締切\s*[:：]?\s*(20\d\d年\s*\d+月\s*\d+日(?:\s*\(.\))?(?:\s*\d+:\d+)?)/g)) {
                add(dates(date)[0], '截止', round + '募集 · 提交申请材料');
            }
            if (!events.length && !/受付終了|募集を終了|随時|通年/.test(section)) throw Error('CC2 deadline changed');
            action = '查看各职种的申请材料与作品要求';
            break;
        }
        case 'nintendo':
            nintendo(body, add);
            break;
        case 'bandai':
            for (const [, date, line] of body.matchAll(/・(\d+\/\d+)\([月火水木金土日]\)募集職種オンライン説明会 (.{1,55}?)編/g)) {
                const [m, d] = date.split('/');
                const title = line.includes('エンジニア') ? '企划与工程师线上说明会' : '美术、动画与音效线上说明会';
                add(dates(m + '月' + d + '日', true)[0], '说明会', title);
            }
            action = '确认职种与报名课题';
            break;
        case 'gamefreak':
            for (const [, role, date] of body.matchAll(/・([^・]{1,18}?)説明会[^・]{0,70}?(\d+月\d+日\(.?\)\s*\d+:\d+)/g)) {
                const roleName = role.includes('プログラマ') ? '程序员' : role.includes('プランナー') ? '企划' : role;
                add(dates(date, true)[0], '说明会', roleName + '说明会 · 提前登记');
            }
            action = '登记新卒信息并确认选考方式';
            break;
        case 'dwango':
            for (const [, role, date] of body.matchAll(/2028年度新卒採用\|?\(([^)]+)\)\|?次回書類提出締切は【([^】]+)】/g)) {
                const label = role === 'エンジニア職・デザイナー職' ? '工程师与设计岗' : role === 'ビジネス職' ? '商务岗' : role;
                add(dates(date)[0], '截止', label + ' · 提交申请材料');
            }
            break;
        case 'creatures': {
            const section = body.match(/募集職種と応募受付期間(.+?)(?:〆切|締切)/)?.[1];
            if (section) {
                const [start, at] = dates(section);
                add(at, '截止', '提交本批次申请材料', start);
            }
            break;
        }
        case 'cygames': {
            const next = body.match(/次回の募集開始は(.{1,40}?)を予定/)?.[1];
            if (next) add(dates(next)[0], '开放', '确认新一轮报名开放情况');
            break;
        }
        case 'goodfeel': {
            const next = body.match(/エントリー受付開始日(.{1,38})/)?.[1];
            if (next) add(dates(next)[0], '开放', '查看新卒报名入口');
            break;
        }
        case 'koei':
            if (/2028新卒インターン/.test(body) && !/2028新卒採用/.test(body))
                action = '核对 28 卒实习入口';
            break;
        case 'sega': action = '确认 2028 届 My Page 入口'; break;
        case 'from': action = '查看分职种选考要求'; break;
        case 'square': action = '选定一个志愿职种'; break;
    }
    const closed = /2028年?度?新卒採用.{0,15}(?:募集|受付)を終了/.test(body);
    const headline = body.match(/(?:2028(?:年度|年)?\s*(?:新卒|募集|卒)|28卒)[^。!\s|】「(]{0,22}/)?.[0]?.trim() || '';
    const roles = [
        ['程序开发', /プログラマ|ゲーム開発|エンジニア|理工系/],
        ['企划', /プランナ|企画|ゲームデザイナー/],
        ['美术设计', /デザイン系|デザイナー職|アーティスト|アニメーター/],
        ['音效', /サウンド/],
        ['商务', /ビジネス職|営業系/]
    ].filter(([,pattern]) => pattern.test(body)).map(([label]) => label).join('、');
    return { action, headline, roles, closed, events: events.sort((a,b) => a.at.localeCompare(b.at)) };
}
