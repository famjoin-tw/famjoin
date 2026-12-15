/* 揪親子家庭交友：前端主程式
   正式模式：LINE 登入（LIFF）→ 把 ID token 送到 Apps Script 後端驗證 → 資料存在 Google 試算表。
   示範模式：config.js 沒填 LIFF_ID / API_URL，或網址加 ?demo=1，資料只存在這台裝置。 */
(function () {
  var CFG = window.APP_CONFIG || {};
  var DEMO = /[?&]demo=1/.test(location.search) || !CFG.LIFF_ID || !CFG.API_URL;
  var COLORS = ['#f25a24', '#17855a', '#2f6fd6', '#b8487a', '#8a5a2b', '#6a4fc2', '#0f8a8a', '#c2541b', '#4f7a1f', '#a33a3a'];
  var REASONS = ['詢問孩子的個資或照片', '不當言語或騷擾', '推銷、拉保險或傳直銷', '假冒身分', '其他'];

  var D = null;            // 後端回傳的全部資料
  var friend = true;       // 是否已加官方帳號好友
  var scope = 'city', evf = 'city', draftKids = null, lastLoad = 0;
  var focusEid = '';       // 從 LINE 通知點進來要標出的揪團

  var $ = function (s) { return document.querySelector(s); };
  var view = $('#view');
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(t) { var e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(function () { e.classList.remove('on'); }, 2600); }
  function colorFor(pid) { var h = 0; String(pid).split('').forEach(function (c) { h = (h * 31 + c.charCodeAt(0)) >>> 0; }); return COLORS[h % COLORS.length]; }
  function avatar(f, color) { return '<div class="av" style="background:' + (color || colorFor(f.pid)) + '" aria-hidden="true">' + esc((f.fam || f.nick || '家').charAt(0)) + '</div>'; }
  function ageTxt(a) { return a < 1 ? '未滿 1 歲' : a + ' 歲'; }
  function kidsTxt(k) { return k && k.length ? k.slice().sort(function (a, b) { return a - b; }).map(ageTxt).join('、') : '未填'; }
  function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function parseYmd(s) { var p = String(s).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function weekends(n) { var out = [], d = new Date(); d.setHours(0, 0, 0, 0); for (var i = 0; out.length < n && i < 70; i++) { var x = new Date(d); x.setDate(d.getDate() + i); if (x.getDay() === 6 || x.getDay() === 0) out.push(x); } return out; }
  function dayName(d) { return '週' + '日一二三四五六'.charAt(d.getDay()); }

  /* ---------- 跟後端溝通 ---------- */

  function loadScript(src) { return new Promise(function (ok, bad) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { bad(new Error('LINE 元件載入失敗，請檢查網路')); }; document.head.appendChild(s); }); }

  function relogin() {
    var last = Number(sessionStorage.getItem('relogin') || 0);
    if (Date.now() - last < 60000) throw new Error('登入沒有成功，請關掉頁面再從 LINE 重新打開');
    sessionStorage.setItem('relogin', String(Date.now()));
    if (liff.isInClient()) location.reload();
    else { liff.logout(); liff.login({ redirectUri: location.href }); }
  }

  function idToken() {
    var dec = liff.getDecodedIDToken();
    if (!dec || dec.exp * 1000 < Date.now() + 30000) { relogin(); throw new Error('正在重新登入…'); }
    return liff.getIDToken();
  }

  function remote(action, data) {
    return fetch(CFG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },   // 用 text/plain 才不會被瀏覽器擋（Apps Script 不支援預檢請求）
      body: JSON.stringify({ action: action, idToken: idToken(), data: data || {} })
    }).then(function (res) {
      if (!res.ok) throw new Error('連不上伺服器（' + res.status + '）');
      return res.json();
    }).then(function (j) {
      if (!j.ok) {
        if (j.error === 'AUTH') relogin();
        var e = new Error(j.message || '發生錯誤'); e.code = j.error; throw e;
      }
      return j;
    });
  }

  function call(action, data) {
    $('#busy').classList.add('on');
    var p = DEMO ? DemoBackend.handle(action, data) : remote(action, data);
    return p.then(function (r) { D = r; lastLoad = Date.now(); return r; })
      .catch(function (e) { toast(e.message || '發生錯誤，請再試一次'); throw e; })
      .finally(function () { $('#busy').classList.remove('on'); });
  }

  /* 送出動作、更新畫面；失敗時畫面維持原樣 */
  function act(action, data, okMsg) {
    return call(action, data).then(function (r) { closeSheet(); render(); if (okMsg) toast(typeof okMsg === 'function' ? okMsg(r) : okMsg); return r; }, function () {});
  }

  /* ---------- 狀態判斷 ---------- */

  function famByPid(pid) {
    var all = D.families.concat(D.matches, D.received);
    return all.filter(function (f) { return f.pid === pid; })[0] || null;
  }
  function stateOf(pid) {
    if (D.matches.some(function (m) { return m.pid === pid; })) return 'matched';
    if (D.received.some(function (m) { return m.pid === pid; })) return 'received';
    if (D.sent.indexOf(pid) >= 0) return 'sent';
    return '';
  }
  /* 週末的揪團要對得上空檔；平日揪團沒有空檔可比，只看地區和年齡（和後端通知規則一致） */
  function forMe(e) {
    var wd = parseYmd(e.date).getDay();
    var slotOk = wd === 6 ? D.me.slots.indexOf('六' + e.part) >= 0 : wd === 0 ? D.me.slots.indexOf('日' + e.part) >= 0 : true;
    return sameCity(D.me.dist, e.dist) && slotOk && D.me.kids.some(function (k) { return k >= e.min && k <= e.max; });
  }

  /* ---------- 分享到 LINE（邀請朋友，網站才長得大） ---------- */
  function appLink(q) {
    var base = CFG.LIFF_ID ? 'https://liff.line.me/' + CFG.LIFF_ID : location.origin + location.pathname;
    return base + (q ? '?' + q : '');
  }
  function shareLine(text) {
    var url = 'https://line.me/R/share?text=' + encodeURIComponent(text);
    if (!DEMO && window.liff && liff.isInClient && liff.isInClient()) liff.openWindow({ url: url, external: false });
    else window.open(url, '_blank', 'noopener');
  }
  function shareEvent(eid) {
    var e = D.events.filter(function (x) { return x.eid === eid; })[0]; if (!e) return;
    var d = parseYmd(e.date), left = Math.max(0, e.need - 1 - e.members.length);
    shareLine('一起去放電嗎？\n「' + e.title + '」\n📍 ' + areaLabel(e.dist) + '・' + e.place + '\n🗓 ' + (d.getMonth() + 1) + '/' + d.getDate() + '（' + dayName(d).slice(1) + '）' + e.part + ' ' + e.time +
      '\n👧 適合 ' + e.min + '～' + e.max + ' 歲' + (left ? '，還缺 ' + left + ' 組家庭' : '') + '\n用「揪親子」報名：' + appLink('go=events&eid=' + encodeURIComponent(eid)));
  }
  function shareApp() {
    shareLine('我在用「揪親子」找週末一起出門的家庭：依孩子年齡、空檔和住的區域配對，雙方都同意才交換 LINE。一起來吧！\n' + appLink(''));
  }

  /* ---------- 畫面 ---------- */

  function setTabs(v) {
    document.querySelectorAll('#tabs a').forEach(function (a) { a.classList.toggle('on', a.dataset.v === v); });
    var n = D && D.registered && D.received ? D.received.length : 0;
    var b = $('#badge'); b.hidden = !n; b.textContent = n;
  }

  function render() {
    if (!D) return;
    if (D.suspended) { setTabs(''); view.innerHTML = '<div class="wrap"><div class="empty">你的帳號目前暫停使用。如果覺得有誤，請到官方帳號留言。</div></div>'; return; }
    var v = (location.hash || '#match').slice(1);
    if (!D.registered) v = v === 'safety' ? 'safety' : 'me';
    var R = { match: vMatch, events: vEvents, friends: vFriends, me: vMe, safety: vSafety };
    var fn = R[v] || vMatch;
    setTabs(fn === vMatch ? 'match' : v);
    view.innerHTML = fn();
    if (BIND[v]) BIND[v]();
    if (v === 'events' && focusEid) {
      var el = document.getElementById('ev-' + focusEid);
      if (el) setTimeout(function () { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 50);
      focusEid = '';
    }
  }

  var HERO = '<svg viewBox="0 0 400 210" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><circle cx="320" cy="58" r="30" fill="#ffd23f"/><path d="M0 170 Q100 120 210 150 T400 140 V210 H0z" fill="#2e9d5b"/><path d="M0 190 Q140 160 260 182 T400 176 V210 H0z" fill="#17855a"/><rect x="58" y="96" width="10" height="70" fill="#7a4a24"/><circle cx="63" cy="88" r="30" fill="#1f9a62"/><circle cx="50" cy="100" r="18" fill="#2fb070"/><path d="M250 112 h40 v6 h-36 l50 52 h-10 z" fill="#ffd23f"/><rect x="286" y="112" width="6" height="60" fill="#fff"/><rect x="250" y="112" width="6" height="60" fill="#fff"/>' +
    [[120, 1, '#fff'], [142, .7, '#ffd23f'], [168, 1, '#1f1a16'], [188, .65, '#fff'], [330, 1, '#fff'], [352, .7, '#1f1a16']].map(function (a) { return '<g transform="translate(' + a[0] + ' ' + (176 - 60 * a[1]) + ') scale(' + a[1] + ')"><circle cx="0" cy="0" r="10" fill="' + a[2] + '"/><rect x="-11" y="14" width="22" height="34" rx="10" fill="' + a[2] + '"/><rect x="-8" y="44" width="6" height="16" fill="' + a[2] + '"/><rect x="2" y="44" width="6" height="16" fill="' + a[2] + '"/></g>'; }).join('') + '</svg>';

  function likeButton(pid, small) {
    var st = stateOf(pid), c = small ? ' sm' : '';
    if (st === 'matched') return '<a class="btn grn' + c + '" href="#friends">已配對・看聯絡方式</a>';
    if (st === 'sent') return '<button class="btn' + c + '" disabled>已送出想認識</button>';
    if (st === 'received') return '<button class="btn grn' + c + '" data-like="' + esc(pid) + '">對方也想認識你，答應</button>';
    return '<button class="btn' + c + '" data-like="' + esc(pid) + '">想認識</button>';
  }

  function card(f, r) {
    return '<article class="card"><div class="fam">' + avatar(f) + '<div><div class="nm">' + esc(f.fam) + '</div><div class="meta">' + esc(areaLabel(f.dist)) + '・孩子 ' + esc(kidsTxt(f.kids)) + '</div></div><div class="score"><b>' + r.total + '</b><span>契合分</span></div></div>' +
      '<div class="meter"><i style="width:' + Math.min(100, r.total / 30 * 100) + '%"></i></div>' +
      '<div class="why">' + r.parts.slice(0, 4).map(function (p) { return '<span>' + esc(p[0]) + ' <b>+' + p[1] + '</b></span>'; }).join('') + '</div>' +
      '<p class="meta">' + esc(f.intro) + '</p>' +
      '<div class="row">' + likeButton(f.pid, true) + '<button class="btn ghost sm" data-detail="' + esc(f.pid) + '">看詳細</button></div></article>';
  }

  function banners() {
    var out = '';
    if (DEMO) out += '<p class="note">示範模式：家庭都是虛構的，資料只存在這台裝置的瀏覽器。</p>';
    if (!DEMO && !friend && CFG.OA_BASIC_ID) out += '<div class="banner">加入官方帳號好友，才收得到「有人想認識你」、附近新揪團和每週推薦的通知。<a href="https://line.me/R/ti/p/' + encodeURIComponent(CFG.OA_BASIC_ID) + '">加好友</a></div>';
    if (D.received.length) out += '<div class="banner">有 ' + D.received.length + ' 個家庭想認識你們。<a href="#friends">去看看</a></div>';
    return out;
  }
  function inviteBox() {
    return '<div class="banner invite">身邊有差不多年紀孩子的朋友嗎？家庭越多，配對越準。<button class="lnk" data-shareapp>用 LINE 邀請朋友</button></div>';
  }

  /* 縣市＋鄉鎮市區兩層選單（id 前綴 pre） */
  function areaPicker(pre, value, label) {
    var c = cityOf(value);
    return '<div class="two"><label class="l">' + label + '縣市<select id="' + pre + '-city"><option value="">請選縣市</option>' + CITIES.map(function (x) { return '<option ' + (x === c ? 'selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label>' +
      '<label class="l">鄉鎮市區<select id="' + pre + '-town">' + townOpts(c, townOf(value)) + '</select></label></div>';
  }
  function townOpts(c, t) {
    if (!c) return '<option value="">先選縣市</option>';
    return '<option value="">請選鄉鎮市區</option>' + TOWNS[c].map(function (x) { return '<option ' + (x === t ? 'selected' : '') + '>' + x + '</option>'; }).join('');
  }
  function bindArea(pre) { var c = $('#' + pre + '-city'); if (c) c.onchange = function () { $('#' + pre + '-town').innerHTML = townOpts(c.value, ''); }; }
  function areaVal(pre) { var c = $('#' + pre + '-city').value, t = $('#' + pre + '-town').value; return c && t ? c + t : ''; }

  /* 配對頁的範圍：city 同縣市（預設）、dist 同一區，或其他縣市的名稱 */
  function inScope(f) {
    var me = D.me;
    if (scope === 'all') return true;
    if (scope === 'dist') return f.dist === me.dist;
    if (scope === 'city') return sameCity(me.dist, f.dist);
    return cityOf(f.dist) === scope;
  }

  function vMatch() {
    var me = D.me;
    if (scope !== 'city' && scope !== 'dist' && scope !== 'all' && CITIES.indexOf(scope) < 0) scope = 'city';
    var res = D.families.filter(inScope).map(function (f) { return { f: f, r: matchScore(me, f) }; });
    var myCity = cityOf(me.dist) || '同縣市', scopeName = scope === 'dist' ? areaLabel(me.dist) : scope === 'city' ? myCity : scope === 'all' ? '全台灣' : scope;
    var ok = res.filter(function (x) { return x.r.ok; }).sort(function (a, b) { return b.r.total - a.r.total; });
    var no = res.filter(function (x) { return !x.r.ok; });
    var evs = D.events.filter(function (e) { return !e.mine && forMe(e); }).slice(0, 2);
    return '<section class="hero"><div class="wrap"><div><h1>這個週末，跟誰一起出門放電？</h1><p>依孩子年齡、週末空檔、住的區域和興趣，幫你排出最合拍的家庭，並說明為什麼。</p><div class="mine">' + avatar(me, '#1f1a16') + '<span><b>' + esc(me.fam) + '</b>・' + esc(areaLabel(me.dist)) + '・孩子 ' + esc(kidsTxt(me.kids)) + '</span><a href="#me">編輯</a></div></div><div class="fig">' + HERO + '</div></div></section>' +
      '<div class="wrap">' + banners() +
      '<section class="sec"><div class="sechead"><h2>' + esc(scopeName) + '最合拍的 ' + ok.length + ' 個家庭</h2><span class="sp"></span><div class="chips"><button class="chip ' + (scope === 'city' ? 'on' : '') + '" data-scope="city">' + esc(myCity) + '</button><button class="chip ' + (scope === 'dist' ? 'on' : '') + '" data-scope="dist">只看同一區</button><button class="chip ' + (scope === 'all' ? 'on' : '') + '" data-scope="all">全台灣（不限地區）</button>' +
        '<select class="chip' + (scope !== 'city' && scope !== 'dist' && scope !== 'all' ? ' on' : '') + '" id="scopeSel" aria-label="看其他縣市的家庭"><option value="">看其他縣市</option>' + CITIES.filter(function (c) { return c !== cityOf(me.dist); }).map(function (c) { return '<option ' + (c === scope ? 'selected' : '') + '>' + c + '</option>'; }).join('') + '</select></div></div>' +
      (ok.length ? '<div class="grid">' + ok.map(function (x) { return card(x.f, x.r); }).join('') + '</div>' : '<div class="empty">' + (res.length ? '沒有符合的家庭，試著放寬條件或多勾幾個空檔時段。' : esc(scopeName) + '目前還沒有其他家庭加入，邀請朋友一起來吧！' + (scope === 'all' ? '' : '也可以看看其他縣市或全台灣。')) + '</div>') +
      inviteBox() +
      (no.length ? '<details class="ex"><summary>有 ' + no.length + ' 個家庭暫不推薦（看原因）</summary><ul>' + no.map(function (x) { return '<li><b>' + esc(x.f.fam) + '</b>：' + esc(x.r.why) + '</li>'; }).join('') + '</ul></details>' : '') + '</section>' +
      (evs.length ? '<section class="sec"><div class="sechead"><h2>你有空的揪團</h2><span class="sp"></span><a href="#events">看全部揪團</a></div><div class="grid">' + evs.map(evCard).join('') + '</div></section>' : '') + '</div>';
  }

  function detail(pid) {
    var f = famByPid(pid); if (!f) return;
    var r = matchScore(D.me, f);
    $('#panel').innerHTML = '<div class="fam">' + avatar(f) + '<div><h3>' + esc(f.fam) + '</h3><div class="meta">家長暱稱 ' + esc(f.nick) + '・' + esc(areaLabel(f.dist)) + '</div></div><div class="score">' + (r.ok ? '<b>' + r.total + '</b><span>契合分</span>' : '') + '</div></div>' +
      '<p style="margin:14px 0">' + esc(f.intro) + '</p>' +
      '<table class="tb"><tr><td>孩子年齡</td><td>' + esc(kidsTxt(f.kids)) + '</td></tr><tr><td>週末空檔</td><td>' + esc(f.slots.map(slotLabel).join('、')) + '</td></tr><tr><td>孩子喜歡</td><td>' + esc(f.acts.join('、') || '未填') + '</td></tr><tr><td>爸媽興趣</td><td>' + esc(f.ints.join('、') || '未填') + '</td></tr><tr><td>有車</td><td>' + (f.car ? '有' : '沒有') + '</td></tr></table>' +
      '<h3 style="margin:18px 0 8px">分數怎麼來</h3>' + (r.ok ? '<table class="tb">' + r.parts.map(function (p) { return '<tr><td>' + esc(p[0]) + '</td><td>+' + p[1] + '</td></tr>'; }).join('') + '<tr><th>合計</th><th style="text-align:right">' + r.total + '</th></tr></table>' : '<p class="meta">' + esc(r.why) + '，所以暫不推薦。</p>') +
      '<p class="note">孩子的名字與照片不會公開。雙方都按「想認識」才會互相看到 LINE ID。</p>' +
      '<div class="row">' + likeButton(pid) + '<button class="btn ghost" data-report="' + esc(pid) + '">檢舉</button><button class="btn ghost" data-block="' + esc(pid) + '">封鎖</button><button class="btn ghost" data-close>關閉</button></div>';
    openSheet();
  }

  function openSheet() { $('#sheet').classList.add('on'); var b = $('#panel').querySelector('button,input,select'); if (b) b.focus(); }
  function closeSheet() { $('#sheet').classList.remove('on'); }

  function like(pid) {
    act('like', { pid: pid }, function (r) { return r.matched ? '配對成功！到「認識」看對方的 LINE ID' : '已送出，對方也按想認識就會配對'; })
      .then(function (r) { if (r && r.matched) location.hash = '#friends'; });
  }

  function block(pid) { act('block', { pid: pid }, '已封鎖，對方不會再出現在你的配對和揪團裡'); }

  function reportForm(pid) {
    var opts = D.families.concat(D.matches, D.received).filter(function (f, i, a) { return a.findIndex(function (x) { return x.pid === f.pid; }) === i; });
    if (!opts.length) { toast('目前沒有可以檢舉的家庭'); return; }
    $('#panel').innerHTML = '<h3>檢舉家庭</h3><form class="f" id="rf" style="margin-top:14px"><label class="l">對象<select id="r-who">' + opts.map(function (f) { return '<option value="' + esc(f.pid) + '" ' + (f.pid === pid ? 'selected' : '') + '>' + esc(f.fam) + '</option>'; }).join('') + '</select></label>' +
      '<label class="l">原因<select id="r-why">' + REASONS.map(function (x) { return '<option>' + x + '</option>'; }).join('') + '</select></label>' +
      '<label class="l">補充說明<textarea id="r-note" maxlength="300" placeholder="發生了什麼事？（選填）"></textarea></label>' +
      '<label class="check"><input type="checkbox" id="r-block" checked>同時封鎖這個家庭</label>' +
      '<div class="row"><button class="btn" type="submit">送出檢舉</button><button class="btn ghost" type="button" data-close>取消</button></div><p class="note">檢舉會由管理者人工查看。同一個家庭被 3 個不同家庭檢舉，會先自動隱藏。</p></form>';
    openSheet();
    $('#rf').onsubmit = function (e) {
      e.preventDefault();
      act('report', { pid: $('#r-who').value, reason: $('#r-why').value, note: $('#r-note').value, alsoBlock: $('#r-block').checked }, '已收到檢舉，謝謝你');
    };
  }

  function evCard(e) {
    var d = parseYmd(e.date), n = 1 + e.members.length, left = Math.max(0, e.need - n);
    var seats = Array.from({ length: Math.max(e.need, n) }, function (_, i) { return i < n ? (e.mine && i === 0) || (e.joined && i === n - 1) ? '<i class="me"></i>' : '<i class="f"></i>' : '<i></i>'; }).join('');
    var who = [e.host].concat(e.members).map(function (m) { return esc(m.fam) + '（' + esc(kidsTxt(m.kids)) + '）'; }).join('、');
    var btn = e.mine ? '<span class="meta">你是發起人</span><button class="btn ghost sm" data-cancelev="' + esc(e.eid) + '">取消揪團</button>'
      : e.joined ? '<button class="btn ghost sm" data-leave="' + esc(e.eid) + '">取消報名</button>'
      : '<button class="btn sm" data-join="' + esc(e.eid) + '" ' + (left ? '' : 'disabled') + '>我們要參加</button>';
    var share = '<button class="btn ghost sm" data-shareev="' + esc(e.eid) + '">分享到 LINE</button>';
    return '<article class="card ev' + (e.eid === focusEid ? ' hl' : '') + '" id="ev-' + esc(e.eid) + '"><div class="date"><b>' + (d.getMonth() + 1) + '/' + d.getDate() + '</b><span>' + dayName(d) + esc(e.part) + '</span></div><div style="display:grid;gap:6px"><div class="row"><h3>' + esc(e.title) + '</h3>' + (forMe(e) ? '<span class="tag">適合你家</span>' : '') + '</div>' +
      '<div class="meta">' + esc(areaLabel(e.dist)) + '・' + esc(e.place) + '・' + esc(e.time) + '・孩子 ' + e.min + '–' + e.max + ' 歲</div>' +
      '<div class="seats" aria-label="已有 ' + n + ' 組，共 ' + e.need + ' 組">' + seats + '</div>' +
      '<div class="meta">' + (left ? '已有 ' + n + ' 組，<b style="color:var(--or)">還缺 ' + left + ' 組</b>' : '已額滿') + '</div>' +
      '<div class="meta">參加：' + who + '</div>' +
      (e.note ? '<p class="meta">' + esc(e.note) + '</p>' : '') +
      (e.groupUrl ? '<a class="btn grn sm" href="' + esc(e.groupUrl) + '" target="_blank" rel="noopener">加入揪團 LINE 群組</a>' : '') +
      '<div class="row">' + btn + share + '</div></div></article>';
  }

  function vEvents() {
    var l = D.events;
    if (focusEid && !l.some(function (e) { return e.eid === focusEid; })) { focusEid = ''; toast('這個揪團已經結束或取消了'); }
    if (focusEid) evf = 'all';
    if (evf === 'city') l = l.filter(function (e) { return sameCity(D.me.dist, e.dist) || e.mine || e.joined; });
    if (evf === 'me') l = l.filter(forMe);
    if (evf === 'joined') l = l.filter(function (e) { return e.joined || e.mine; });
    return '<div class="wrap"><section class="sec"><div class="sechead"><h1 style="font-size:32px">揪團活動</h1><span class="sp"></span><button class="btn" id="newev">發起揪團</button></div>' +
      '<div class="chips" style="margin-bottom:14px">' + [['city', cityOf(D.me.dist) || '同縣市'], ['me', '我有空也適齡'], ['joined', '我參加的'], ['all', '全台']].map(function (x) { return '<button class="chip ' + (evf === x[0] ? 'on' : '') + '" data-evf="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      (l.length ? '<div class="grid">' + l.map(evCard).join('') + '</div>' : '<div class="empty">目前沒有符合的揪團，要不要自己發起一個？</div>') +
      '<p class="note">揪團請選公開場所。只顯示家庭名稱和孩子年齡；LINE 群組連結只有報名的家庭看得到。</p></section></div>';
  }

  function newEvent() {
    var me = D.me, minD = new Date(), maxD = new Date(), firstWe = weekends(1)[0] || new Date(); minD.setHours(0, 0, 0, 0); maxD.setHours(0, 0, 0, 0); maxD.setDate(maxD.getDate() + 180);
    $('#panel').innerHTML = '<h3>發起揪團</h3><form class="f" id="ef" style="margin-top:14px"><label class="l">活動名稱<input type="text" id="e-title" maxlength="30" required placeholder="例如：週六去公園，缺兩組家庭"></label>' +
      areaPicker('e', me.dist, '在哪個') +
      '<label class="l">地點（請選公園、圖書館、博物館這類公開場所）<input type="text" id="e-place" maxlength="30" required placeholder="例如：秋紅谷景觀生態公園"></label>' +
      '<div class="two"><label class="l">日期（可選未來 6 個月內）<input type="date" id="e-day" required min="' + ymd(minD) + '" max="' + ymd(maxD) + '" value="' + ymd(firstWe) + '"></label>' +
      '<label class="l">時段<select id="e-part"><option>上午</option><option selected>下午</option><option>晚上</option></select></label></div>' +
      '<div class="two"><label class="l">時間<input type="text" id="e-time" maxlength="20" value="14:00–16:00"></label><label class="l">總共幾組家庭（含你）<input type="number" id="e-need" min="2" max="10" value="3"></label></div>' +
      '<div class="two"><label class="l">孩子最小幾歲<input type="number" id="e-min" min="0" max="12" value="' + Math.min.apply(null, me.kids) + '"></label><label class="l">孩子最大幾歲<input type="number" id="e-max" min="0" max="12" value="' + Math.min(12, Math.max.apply(null, me.kids) + 1) + '"></label></div>' +
      '<label class="l">備註<textarea id="e-note" maxlength="120" placeholder="集合點、要帶什麼"></textarea></label>' +
      '<label class="l">揪團 LINE 群組邀請連結（選填）<input type="url" id="e-group" maxlength="200" placeholder="https://line.me/ti/g/..."><small>只有報名的家庭看得到。</small></label>' +
      '<div class="row"><button class="btn" type="submit">發布揪團</button><button class="btn ghost" type="button" data-close>取消</button></div></form>';
    openSheet();
    bindArea('e');
    $('#ef').onsubmit = function (e) {
      e.preventDefault();
      var mn = +$('#e-min').value, mx = +$('#e-max').value, area = areaVal('e');
      if (!area) { toast('請選揪團的縣市和鄉鎮市區'); return; }
      if (!$('#e-place').value.trim()) { toast('請填地點'); return; }
      if (!$('#e-day').value || $('#e-day').value < ymd(minD) || $('#e-day').value > ymd(maxD)) { toast('請選今天起 6 個月內的日期'); return; }
      if (mx < mn) { toast('孩子年齡範圍不對，最大要大於等於最小'); return; }
      act('createEvent', { title: $('#e-title').value.trim(), dist: area, place: $('#e-place').value.trim(), date: $('#e-day').value, part: $('#e-part').value, time: $('#e-time').value, need: Math.max(2, +$('#e-need').value || 3), min: mn, max: mx, note: $('#e-note').value, groupUrl: $('#e-group').value.trim() }, function (r) { return r.notified ? '揪團已發布，已通知附近 ' + r.notified + ' 個適合的家庭' : '揪團已發布，記得分享到 LINE 揪朋友'; })
        .then(function (r) { if (r) { evf = sameCity(area, D.me.dist) ? 'city' : 'all'; location.hash = '#events'; } });
    };
  }

  function vFriends() {
    var rec = D.received, mat = D.matches;
    var sent = D.sent.map(famByPid).filter(Boolean);
    function mini(f, buttons) {
      return '<article class="card"><div class="fam">' + avatar(f) + '<div><div class="nm">' + esc(f.fam) + '</div><div class="meta">' + esc(areaLabel(f.dist)) + '・孩子 ' + esc(kidsTxt(f.kids)) + '</div></div></div>' + buttons + '</article>';
    }
    return '<div class="wrap"><section class="sec"><h1 style="font-size:32px;margin-bottom:6px">認識</h1><p class="meta">雙方都按「想認識」才算配對成功，配對後才看得到對方的 LINE ID。</p></section>' +
      '<section class="sec"><h2 style="margin-bottom:12px">想認識你們的家庭（' + rec.length + '）</h2>' +
      (rec.length ? '<div class="grid">' + rec.map(function (f) { return mini(f, '<p class="meta">' + esc(f.intro) + '</p><div class="row"><button class="btn grn sm" data-like="' + esc(f.pid) + '">答應，交換 LINE ID</button><button class="btn ghost sm" data-detail="' + esc(f.pid) + '">看詳細</button><button class="btn ghost sm" data-block="' + esc(f.pid) + '">不要，封鎖</button></div>'); }).join('') + '</div>' : '<p class="meta">目前沒有。</p>') + '</section>' +
      '<section class="sec"><h2 style="margin-bottom:12px">已配對（' + mat.length + '）</h2>' +
      (mat.length ? '<div class="grid">' + mat.map(function (f) {
        var id = f.lineId || '';
        return mini(f, '<div class="contact"><span class="meta">LINE ID</span><code>' + esc(id || '對方沒有填') + '</code>' + (id ? '<button class="btn ghost sm" data-copy="' + esc(id) + '">複製</button><a class="btn grn sm" href="https://line.me/R/ti/p/~' + encodeURIComponent(id) + '">加好友</a>' : '') + '</div><p class="meta">第一次見面請約在公開場所。如果加不到，可能是對方關閉了「允許利用 ID 加入好友」，請改用 LINE 搜尋 ID。</p><div class="row"><button class="btn ghost sm" data-report="' + esc(f.pid) + '">檢舉</button><button class="btn ghost sm" data-block="' + esc(f.pid) + '">封鎖</button></div>');
      }).join('') + '</div>' : '<p class="meta">還沒有。到「配對」找合拍的家庭按想認識吧。</p>') + '</section>' +
      '<section class="sec"><h2 style="margin-bottom:12px">等對方回覆（' + sent.length + '）</h2>' +
      (sent.length ? '<div class="grid">' + sent.map(function (f) { return mini(f, '<div class="row"><button class="btn ghost sm" data-unlike="' + esc(f.pid) + '">收回想認識</button></div>'); }).join('') + '</div>' : '<p class="meta">目前沒有。</p>') + '</section></div>';
  }

  function msSum(l) { return l.length ? '已選 ' + l.length + ' 個：' + l.slice(0, 4).join('、') + (l.length > 4 ? '…' : '') : '點這裡選擇'; }

  function vMe() {
    var reg = D.registered;
    var m = reg ? D.me : { nick: '', fam: '', dist: '', kids: [3], slots: [], acts: [], ints: [], car: false, intro: '', lineId: '', pushOptIn: true };
    if (draftKids) m = Object.assign({}, m, draftKids);
    function ck(name, list, sel, lab) { return list.map(function (x) { return '<label><input type="checkbox" name="' + name + '" value="' + x + '" ' + (sel.indexOf(x) >= 0 ? 'checked' : '') + '>' + (lab ? lab(x) : x) + '</label>'; }).join(''); }
    function msel(name, groups, sel, legend, ph) {
      return '<fieldset><legend>' + legend + '（最多 ' + MAX_PICK + ' 個）</legend><details class="ms" data-ms="' + name + '"><summary>' + msSum(sel) + '</summary><div class="msb">' +
        '<input type="search" data-msq="' + name + '" placeholder="搜尋，' + ph + '" aria-label="搜尋' + legend + '">' +
        groups.map(function (g) { return '<div class="msg"><h4>' + g[0] + '</h4><div class="opts">' + ck(name, g[1].split(' '), sel) + '</div></div>'; }).join('') +
        '</div></details></fieldset>';
    }
    function ageOpts(v) { return Array.from({ length: 13 }, function (_, i) { return '<option value="' + i + '" ' + (i === v ? 'selected' : '') + '>' + ageTxt(i) + '</option>'; }).join(''); }
    return '<div class="wrap"><section class="sec"><h1 style="font-size:32px">' + (reg ? '我的家庭' : '建立家庭檔案') + '</h1><p class="meta" style="margin:6px 0 18px">' + (reg ? '' : '第一次使用，先介紹一下你們家。') + '配對以整個家庭為單位。不需要也請不要填孩子的名字或照片。</p>' +
      '<form class="f" id="pf"><div class="two"><label class="l">家長暱稱<input type="text" id="p-nick" maxlength="12" value="' + esc(m.nick) + '" required placeholder="例如：島爸"></label><label class="l">家庭名稱<input type="text" id="p-fam" maxlength="12" value="' + esc(m.fam) + '" required placeholder="例如：小島家"></label></div>' +
      areaPicker('p', m.dist, '住在哪個') +
      '<fieldset><legend>孩子年齡（只填年齡）</legend><div class="kids">' + m.kids.map(function (k, i) { return '<span class="kid">孩子 ' + (i + 1) + '<select data-k="' + i + '" aria-label="孩子 ' + (i + 1) + ' 年齡">' + ageOpts(k) + '</select><button type="button" data-rmk="' + i + '" aria-label="移除孩子 ' + (i + 1) + '">×</button></span>'; }).join('') + (m.kids.length < 5 ? '<button type="button" class="btn ghost sm" id="addk">加一個孩子</button>' : '') + '</div></fieldset>' +
      '<fieldset><legend>週末有空的時段</legend><div class="opts">' + ck('slot', SLOTS, m.slots, slotLabel) + '</div></fieldset>' +
      msel('act', KACT_GROUPS, m.acts, '孩子喜歡的活動', '例如：游泳') +
      msel('int', PINT_GROUPS, m.ints, '爸媽的興趣', '例如：露營') +
      '<label class="check"><input type="checkbox" id="p-car" ' + (m.car ? 'checked' : '') + '>我們有車，可以去比較遠的地方</label>' +
      '<label class="l">簡單介紹<textarea id="p-intro" maxlength="80" placeholder="例如：週末常去公園，想找年齡相近的玩伴">' + esc(m.intro) + '</textarea></label>' +
      '<label class="l">你的 LINE ID<input type="text" id="p-line" maxlength="30" value="' + esc(m.lineId) + '" required autocomplete="off" placeholder="LINE 設定 > 個人檔案 > ID"><small>只有雙方都按「想認識」配對成功後，對方才看得到。請確認 LINE 隱私設定有開「允許利用 ID 加入好友」。</small></label>' +
      '<label class="check"><input type="checkbox" id="p-push" ' + (m.pushOptIn ? 'checked' : '') + '>用 LINE 通知我：有人想認識我、配對成功、附近適合的新揪團、揪團前一天提醒、每週推薦合拍家庭</label>' +
      (reg ? '' : '<div class="consent"><label class="check"><input type="checkbox" id="p-consent" required><span><b>我同意以下事項</b><ul><li>我是孩子的家長或監護人。</li><li>平台只保存孩子的年齡，不收孩子的名字和照片。</li><li>雙方都按「想認識」後，平台會把我的 LINE ID 給對方家庭。</li><li>我已讀過「安全」頁的見面約定，並可隨時刪除我的資料。</li></ul></span></label></div>') +
      '<div class="row"><button class="btn" type="submit">' + (reg ? '儲存並重新配對' : '建立並開始配對') + '</button>' + (reg ? '<button class="btn ghost" type="button" id="delme">刪除我的資料</button>' : '') + (DEMO ? '<button class="btn ghost" type="button" id="reset">重設示範資料</button>' : '') + '</div></form></section></div>';
  }

  function vSafety() {
    var reg = D.registered;
    var bl = reg ? D.blocked : [], reps = reg ? D.reports : [];
    return '<div class="wrap"><section class="sec"><h1 style="font-size:32px;margin-bottom:16px">安全中心</h1><div class="safe">' +
      '<div class="card"><h2>見面前後的約定</h2><ol class="rules"><li>孩子的名字、照片、學校、住址都不公開，平台也不會要求填寫。</li><li>第一次見面一定約在公園、博物館這類人多的公開場所，不去對方家裡。</li><li>每個大人照顧好自己的孩子，不把孩子單獨交給剛認識的家庭。</li><li>LINE ID 只在雙方都按「想認識」後才交換。</li><li>有人一直問孩子的事、推銷東西或讓你不舒服，直接檢舉並封鎖。</li><li>出發前把時間、地點告訴另一半或家人。</li></ol></div>' +
      '<div style="display:grid;gap:16px;align-content:start">' +
      '<div class="card"><h2>緊急時</h2><div class="tel"><div><b>110</b><span>報案</span></div><div><b>119</b><span>救護、火警</span></div><div><b>113</b><span>保護專線</span></div></div></div>' +
      (reg ? '<div class="card"><h2>檢舉與封鎖</h2><button class="btn" data-report="">檢舉一個家庭</button>' +
        '<h3 style="margin-top:8px">已封鎖 ' + bl.length + ' 個家庭</h3>' + (bl.length ? bl.map(function (f) { return '<div class="row" style="justify-content:space-between"><span>' + esc(f.fam) + '</span><button class="btn ghost sm" data-unblock="' + esc(f.pid) + '">解除封鎖</button></div>'; }).join('') : '<p class="meta">目前沒有。</p>') +
        (reps.length ? '<h3 style="margin-top:8px">我的檢舉紀錄</h3><table class="tb">' + reps.map(function (r) { return '<tr><td>' + esc(r.fam) + '：' + esc(r.reason) + '</td><td>' + esc(String(r.at).replace('T', ' ').slice(0, 16)) + '</td></tr>'; }).join('') + '</table>' : '') + '</div>' : '') +
      '</div></div></section></div>';
  }

  var BIND = {
    events: function () { $('#newev').onclick = newEvent; },
    me: function () {
      function read() {
        var g = function (n) { return Array.from(document.querySelectorAll('input[name=' + n + ']:checked')).map(function (x) { return x.value; }); };
        return {
          nick: $('#p-nick').value.trim(), fam: $('#p-fam').value.trim(), dist: areaVal('p'),
          kids: Array.from(document.querySelectorAll('[data-k]')).map(function (x) { return +x.value; }),
          slots: g('slot'), acts: g('act'), ints: g('int'), car: $('#p-car').checked, intro: $('#p-intro').value,
          lineId: $('#p-line').value.trim().replace(/^@/, ''), pushOptIn: $('#p-push').checked,
          consent: $('#p-consent') ? $('#p-consent').checked : undefined
        };
      }
      $('#pf').onsubmit = function (e) {
        e.preventDefault();
        var p = read();
        if (!p.dist) { toast('請選住的縣市和鄉鎮市區'); return; }
        if (!p.kids.length) { toast('至少加一個孩子的年齡才能配對'); return; }
        if (!p.slots.length) { toast('至少勾一個週末空檔'); return; }
        if (!/^[A-Za-z0-9._\-]{2,30}$/.test(p.lineId)) { toast('LINE ID 只能有英數字、點、底線、減號'); return; }
        var first = !D.registered;
        call('saveProfile', p).then(function () { draftKids = null; location.hash = '#match'; render(); toast(first ? '建立完成，來看看合拍的家庭' : '已儲存，配對結果已更新'); }, function () {});
      };
      bindArea('p');
      var a = $('#addk'); if (a) a.onclick = function () { draftKids = read(); draftKids.kids.push(3); render(); };
      document.querySelectorAll('[data-rmk]').forEach(function (b) { b.onclick = function () { draftKids = read(); draftKids.kids.splice(+b.dataset.rmk, 1); render(); }; });
      var del = $('#delme');
      if (del) del.onclick = function () {
        if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = '再按一次，確定刪除全部資料'; del.classList.add('danger'); return; }
        call('deleteMe').then(function () { location.hash = '#me'; render(); toast('你的資料已刪除'); }, function () {});
      };
      var rs = $('#reset');
      if (rs) rs.onclick = function () { DemoBackend.reset(); DemoBackend.handle('bootstrap').then(function (r) { D = r; draftKids = null; render(); toast('已重設示範資料'); }); };
    }
  };

  document.addEventListener('click', function (e) {
    var t = e.target.closest('button,a'); if (!t) return; var d = t.dataset;
    if (d.scope) { scope = d.scope; render(); }
    else if (d.like) like(d.like);
    else if (d.unlike) act('unlike', { pid: d.unlike }, '已收回');
    else if (d.detail) detail(d.detail);
    else if ('close' in d) closeSheet();
    else if (d.block) block(d.block);
    else if ('report' in d) reportForm(d.report);
    else if (d.unblock) act('unblock', { pid: d.unblock }, '已解除封鎖');
    else if (d.evf) { evf = d.evf; render(); }
    else if (d.join) act('joinEvent', { eid: d.join }, '已報名，發起人會收到通知');
    else if (d.leave) act('leaveEvent', { eid: d.leave }, '已取消報名');
    else if (d.cancelev) {
      if (!t.dataset.sure) { t.dataset.sure = 1; t.textContent = '再按一次確定取消'; return; }
      act('cancelEvent', { eid: d.cancelev }, '揪團已取消，已報名的家庭會收到通知');
    }
    else if (d.shareev) shareEvent(d.shareev);
    else if ('shareapp' in d) shareApp();
    else if (d.copy) { (navigator.clipboard ? navigator.clipboard.writeText(d.copy) : Promise.reject()).then(function () { toast('已複製 LINE ID'); }, function () { toast('請長按 LINE ID 自己複製'); }); }
  });
  document.addEventListener('change', function (e) {
    if (e.target.id === 'scopeSel' && e.target.value) { scope = e.target.value; render(); return; }
    var n = e.target.name;
    if (n === 'act' || n === 'int') {
      var on = Array.from(document.querySelectorAll('input[name=' + n + ']:checked')).map(function (x) { return x.value; });
      if (on.length > MAX_PICK) { e.target.checked = false; on.splice(on.indexOf(e.target.value), 1); toast('最多選 ' + MAX_PICK + ' 個'); }
      var s = document.querySelector('[data-ms="' + n + '"] summary');
      if (s) s.textContent = msSum(on);
    }
  });
  document.addEventListener('input', function (e) {
    var n = e.target.getAttribute && e.target.getAttribute('data-msq');
    if (!n) return;
    var q = e.target.value.trim();
    document.querySelectorAll('[data-ms="' + n + '"] .msg').forEach(function (g) {
      var any = false;
      g.querySelectorAll('label').forEach(function (l) { var hit = !q || l.textContent.indexOf(q) >= 0; l.hidden = !hit; if (hit) any = true; });
      g.hidden = !any;
    });
  });
  $('#sheet').addEventListener('click', function (e) { if (e.target.id === 'sheet') closeSheet(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(); });
  /* 別的家庭的動作不會即時推到畫面上：切換頁面或回到畫面時，超過 1 分鐘就重抓一次 */
  function refreshIfStale() { if (D && D.registered && Date.now() - lastLoad > 60000) call('bootstrap').then(render, function () {}); }
  addEventListener('hashchange', function () { draftKids = null; render(); scrollTo(0, 0); refreshIfStale(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) refreshIfStale(); });

  /* ---------- 啟動 ---------- */

  function fail(msg) { view.innerHTML = '<div class="wrap"><div class="empty">' + esc(msg) + '<br><br><button class="btn" onclick="location.reload()">重新載入</button></div></div>'; }

  /* 從 LINE 通知或分享連結點進來：?go=events&eid=… / ?go=friends
     LIFF 會把查詢字串包在 liff.state 裡，兩種都讀 */
  function readGo() {
    var q = new URLSearchParams(location.search), st = q.get('liff.state');
    if (st) { var i = st.indexOf('?'); if (i >= 0) q = new URLSearchParams(st.slice(i + 1)); }
    var go = q.get('go'), eid = q.get('eid') || '';
    if (['match', 'events', 'friends', 'me', 'safety'].indexOf(go) < 0) return;
    if (/^[A-Za-z0-9]{1,40}$/.test(eid)) focusEid = eid;
    history.replaceState(null, '', location.pathname + '#' + go);
  }

  function start() {
    readGo();
    if (DEMO) {
      $('#modeTag').hidden = false;
      return DemoBackend.handle('bootstrap').then(function (r) { D = r; render(); });
    }
    return loadScript('https://static.line-scdn.net/liff/edge/2/sdk.js')
      .then(function () { return liff.init({ liffId: CFG.LIFF_ID }); })
      .then(function () {
        if (!liff.isLoggedIn()) { liff.login({ redirectUri: location.href }); return null; }
        var fr = liff.getFriendship ? liff.getFriendship().then(function (f) { friend = !!f.friendFlag; }, function () {}) : null;
        return Promise.all([remote('bootstrap'), fr]);
      })
      .then(function (r) { if (!r) return; sessionStorage.removeItem('relogin'); D = r[0]; render(); });
  }
  start().catch(function (e) { fail(e.message || '載入失敗'); });
})();
