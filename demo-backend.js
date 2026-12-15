/* 示範模式用的假後端：回傳格式和 Apps Script 後端一樣，資料只存在這台裝置的瀏覽器。
   正式模式（config.js 填好 LIFF_ID 和 API_URL）不會用到這個檔案的資料。 */
var DemoBackend = (function () {
  var KEY = 'famjoin.demo.v3';
  var FAMS = [
    { pid: 'f1', nick: '跳跳媽', fam: '跳跳家', dist: '臺中市西屯區', kids: [4], slots: ['六下午', '日上午'], acts: ['公園', '戶外', '運動'], ints: ['咖啡', '運動'], car: true, intro: '週末常在秋紅谷放電，歡迎一起野餐。', lineId: 'demo_tiaotiao' },
    { pid: 'f2', nick: '熊爸', fam: '小熊家', dist: '臺中市南屯區', kids: [3, 6], slots: ['六下午', '日下午'], acts: ['積木', '繪本', '公園'], ints: ['桌遊', '閱讀'], car: true, intro: '兩兄妹超愛樂高，大人喜歡桌遊。', lineId: 'demo_bear' },
    { pid: 'f3', nick: '米粒媽', fam: '米粒家', dist: '臺中市北區', kids: [2], slots: ['六上午', '日上午'], acts: ['繪本', '手作'], ints: ['咖啡', '閱讀'], car: false, intro: '常去圖書館說故事時間，沒有車，騎車或搭公車。', lineId: 'demo_mili' },
    { pid: 'f4', nick: '布爸', fam: '阿布家', dist: '臺中市西屯區', kids: [5, 7], slots: ['日上午', '日下午'], acts: ['運動', '戶外', '積木'], ints: ['露營', '運動'], car: true, intro: '每個月露營一次，想找固定露營夥伴。', lineId: 'demo_abu' },
    { pid: 'f5', nick: '豆媽', fam: '豆豆家', dist: '臺中市大雅區', kids: [4, 5], slots: ['六下午', '日下午'], acts: ['手作', '公園', '戶外'], ints: ['露營', '咖啡'], car: true, intro: '雙寶差一歲，喜歡手作課跟親子農場。', lineId: 'demo_dou' },
    { pid: 'f6', nick: '橘爸', fam: '橘子家', dist: '臺中市北屯區', kids: [6], slots: ['六上午', '六下午'], acts: ['運動', '戶外'], ints: ['露營', '桌遊'], car: true, intro: '獨生子想找玩伴，週六常去大坑步道。', lineId: 'demo_orange' },
    { pid: 'f7', nick: '葉媽', fam: '小葉家', dist: '臺中市南區', kids: [1, 3], slots: ['日上午'], acts: ['繪本', '公園'], ints: ['閱讀'], car: false, intro: '老二剛會走，想找節奏慢一點的家庭。', lineId: 'demo_leaf' },
    { pid: 'f8', nick: '星爸', fam: '星星家', dist: '臺中市太平區', kids: [3], slots: ['六晚上', '日晚上'], acts: ['公園'], ints: ['咖啡'], car: true, intro: '平日晚下班，週末晚上才有空。', lineId: 'demo_star' },
    { pid: 'f9', nick: '雲媽', fam: '雲朵家', dist: '臺中市西區', kids: [10, 12], slots: ['六下午', '日下午'], acts: ['運動', '手作'], ints: ['桌遊'], car: false, intro: '兩個國小高年級，喜歡羽球。', lineId: 'demo_cloud' },
    { pid: 'f10', nick: '麻糬爸', fam: '麻糬家', dist: '臺中市烏日區', kids: [2, 4], slots: ['日下午'], acts: ['戶外', '積木'], ints: ['露營'], car: true, intro: '住高鐵站附近，假日常往戶外跑。', lineId: 'demo_mochi' },
    { pid: 'f11', nick: '小魚媽', fam: '小魚家', dist: '臺北市大安區', kids: [4], slots: ['六下午', '日上午'], acts: ['繪本', '公園'], ints: ['咖啡', '閱讀'], car: false, intro: '常去大安森林公園，搭捷運出門。', lineId: 'demo_fish' },
    { pid: 'f12', nick: '阿山爸', fam: '阿山家', dist: '新北市板橋區', kids: [3, 5], slots: ['六下午', '日下午'], acts: ['戶外', '積木'], ints: ['露營', '桌遊'], car: true, intro: '週末常往近郊步道跑，想找露營夥伴。', lineId: 'demo_mountain' },
    { pid: 'f13', nick: '浪浪媽', fam: '浪花家', dist: '高雄市鼓山區', kids: [5], slots: ['日上午', '日下午'], acts: ['戶外', '運動'], ints: ['咖啡'], car: true, intro: '住西子灣附近，週日常去海邊散步。', lineId: 'demo_wave' }
  ];
  var LIKE_BACK = { f3: 1, f4: 1, f6: 1, f10: 1 };   // 示範：這幾家會馬上回按想認識
  var REASONS = ['詢問孩子的個資或照片', '不當言語或騷擾', '推銷、拉保險或傳直銷', '假冒身分', '其他'];

  function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function weekends(n) {
    var out = [], d = new Date(); d.setHours(0, 0, 0, 0);
    for (var i = 0; out.length < n && i < 40; i++) { var x = new Date(d); x.setDate(d.getDate() + i); if (x.getDay() === 6 || x.getDay() === 0) out.push(x); }
    return out;
  }
  function fresh() {
    var w = weekends(4);
    return {
      me: null,
      likes: [['f2', 'me'], ['f5', 'me']],
      matches: [],
      blocks: [], reports: [],
      events: [
        { eid: 'e1', dist: '臺中市西屯區', hostPid: 'f1', title: '秋紅谷野餐放電', place: '秋紅谷景觀生態公園', date: ymd(w[0]), part: '下午', time: '14:00–16:30', min: 3, max: 6, need: 4, note: '各自帶野餐墊，有沙坑請帶玩沙工具。', groupUrl: '', status: 'open' },
        { eid: 'e2', dist: '臺中市北區', hostPid: 'f4', title: '科博館恐龍廳半日', place: '國立自然科學博物館', date: ymd(w[1]), part: '上午', time: '09:30–12:00', min: 4, max: 8, need: 3, note: '門口集合，門票各自購買。', groupUrl: '', status: 'open' },
        { eid: 'e3', dist: '臺中市西屯區', hostPid: 'f3', title: '滑步車練習團', place: '豐樂雕塑公園', date: ymd(w[2]), part: '上午', time: '09:00–11:00', min: 2, max: 5, need: 5, note: '請幫孩子戴安全帽。', groupUrl: '', status: 'open' },
        { eid: 'e5', dist: '臺北市大安區', hostPid: 'f11', title: '大安森林公園說故事', place: '大安森林公園', date: ymd(w[1]), part: '上午', time: '09:30–11:30', min: 3, max: 6, need: 4, note: '帶一本繪本來交換。', groupUrl: '', status: 'open' },
        { eid: 'e4', dist: '臺中市西區', hostPid: 'f5', title: '審計新村手作市集', place: '審計新村', date: ymd(w[3]), part: '下午', time: '14:00–17:00', min: 4, max: 9, need: 3, note: '市集人多，大人請隨時牽好孩子。', groupUrl: '', status: 'open' }
      ],
      joins: [['e1', 'f2'], ['e3', 'f7'], ['e3', 'f10'], ['e4', 'f6']]
    };
  }
  var S;
  try { S = JSON.parse(localStorage.getItem(KEY)) || fresh(); } catch (e) { S = fresh(); }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  function err(code, message) { var e = new Error(message); e.code = code; throw e; }
  function fam(pid) { return FAMS.filter(function (f) { return f.pid === pid; })[0]; }
  function pub(f) { return { pid: f.pid, nick: f.nick, fam: f.fam, dist: f.dist, kids: f.kids, slots: f.slots, acts: f.acts, ints: f.ints, car: f.car, intro: f.intro }; }
  function blocked(pid) { return S.blocks.indexOf(pid) >= 0; }
  function liked(a, b) { return S.likes.some(function (l) { return l[0] === a && l[1] === b; }); }
  function matched(pid) { return S.matches.some(function (m) { return m.pid === pid; }); }

  function bootstrap() {
    if (!S.me) return { registered: false };
    var today = ymd(new Date());
    var me = Object.assign({ pid: 'me' }, S.me);
    return {
      registered: true, me: me,
      families: FAMS.filter(function (f) { return !blocked(f.pid); }).map(pub),
      sent: S.likes.filter(function (l) { return l[0] === 'me' && !matched(l[1]) && !blocked(l[1]); }).map(function (l) { return l[1]; }),
      received: S.likes.filter(function (l) { return l[1] === 'me' && !matched(l[0]) && !blocked(l[0]) && !liked('me', l[0]); }).map(function (l) { return pub(fam(l[0])); }),
      matches: S.matches.filter(function (m) { return !blocked(m.pid); }).map(function (m) { var f = fam(m.pid); var p = pub(f); p.lineId = f.lineId; p.at = m.at; return p; }),
      events: S.events.filter(function (e) { return e.status === 'open' && e.date >= today && !blocked(e.hostPid); }).map(function (e) {
        var mine = e.hostPid === 'me';
        var host = mine ? { pid: 'me', fam: S.me.fam, kids: S.me.kids } : (function (f) { return { pid: f.pid, fam: f.fam, kids: f.kids }; })(fam(e.hostPid));
        var members = S.joins.filter(function (j) { return j[0] === e.eid; }).map(function (j) {
          if (j[1] === 'me') return { pid: 'me', fam: S.me.fam, kids: S.me.kids };
          var f = fam(j[1]); return { pid: f.pid, fam: f.fam, kids: f.kids };
        });
        var joined = members.some(function (m) { return m.pid === 'me'; });
        return { eid: e.eid, dist: e.dist, title: e.title, place: e.place, date: e.date, part: e.part, time: e.time, min: e.min, max: e.max, need: e.need, note: e.note,
          host: host, members: members, mine: mine, joined: joined, groupUrl: (mine || joined) ? e.groupUrl : '' };
      }).sort(function (a, b) { return a.date < b.date ? -1 : 1; }),
      blocked: S.blocks.map(function (p) { return { pid: p, fam: fam(p).fam }; }),
      reports: S.reports.slice().reverse()
    };
  }

  var A = {
    bootstrap: function () {},
    saveProfile: function (d) {
      if (!S.me && d.consent !== true) err('BAD', '請先勾選同意事項');
      if (!isArea(d.dist)) err('BAD', '請選住的縣市和鄉鎮市區');
      if (!d.kids || !d.kids.length) err('BAD', '至少填一個孩子的年齡');
      if (!d.slots || !d.slots.length) err('BAD', '至少勾一個週末空檔');
      if (!/^[A-Za-z0-9._\-]{2,30}$/.test(String(d.lineId || '').replace(/^@/, ''))) err('BAD', 'LINE ID 格式不對（英數字、點、底線、減號）');
      S.me = { nick: d.nick, fam: d.fam, dist: d.dist, kids: d.kids, slots: d.slots, acts: d.acts, ints: d.ints, car: !!d.car, intro: d.intro, lineId: String(d.lineId).replace(/^@/, ''), pushOptIn: d.pushOptIn !== false };
      return { saved: true };
    },
    like: function (d) {
      if (liked('me', d.pid) || matched(d.pid)) return {};
      S.likes.push(['me', d.pid]);
      if (LIKE_BACK[d.pid] && !liked(d.pid, 'me')) S.likes.push([d.pid, 'me']);
      if (liked(d.pid, 'me')) { S.matches.push({ pid: d.pid, at: new Date().toISOString().slice(0, 19) }); return { matched: true }; }
      return { matched: false };
    },
    unlike: function (d) { S.likes = S.likes.filter(function (l) { return !(l[0] === 'me' && l[1] === d.pid); }); return {}; },
    block: function (d) {
      if (!blocked(d.pid)) S.blocks.push(d.pid);
      S.joins = S.joins.filter(function (j) {
        var e = S.events.filter(function (x) { return x.eid === j[0]; })[0]; if (!e) return true;
        return !((j[1] === 'me' && e.hostPid === d.pid) || (j[1] === d.pid && e.hostPid === 'me'));
      });
      return {};
    },
    unblock: function (d) { S.blocks = S.blocks.filter(function (p) { return p !== d.pid; }); return {}; },
    report: function (d) {
      S.reports.push({ fam: fam(d.pid).fam, reason: REASONS.indexOf(d.reason) >= 0 ? d.reason : '其他', at: new Date().toLocaleString('zh-TW', { hour12: false }) });
      if (d.alsoBlock) A.block(d);
      return {};
    },
    createEvent: function (d) {
      if (!(d.min <= d.max)) err('BAD', '孩子年齡範圍不對');
      if (!isArea(d.dist)) err('BAD', '請選揪團的縣市和鄉鎮市區');
      if (!String(d.place || '').trim()) err('BAD', '請填地點');
      S.events.push({ eid: 'm' + Date.now(), dist: d.dist, hostPid: 'me', title: d.title || '週末親子出遊', place: d.place, date: d.date, part: d.part, time: d.time, min: d.min, max: d.max, need: d.need, note: d.note, groupUrl: d.groupUrl || '', status: 'open' });
      // 示範：模擬後端「通知附近適合的家庭」，回傳通知了幾家
      var n = FAMS.filter(function (f) { return sameCity(f.dist, d.dist) && f.kids.some(function (k) { return k >= d.min && k <= d.max; }); }).length;
      return { notified: Math.min(n, 15) };
    },
    joinEvent: function (d) {
      var e = S.events.filter(function (x) { return x.eid === d.eid; })[0];
      var n = S.joins.filter(function (j) { return j[0] === d.eid; }).length;
      if (n + 1 >= e.need) err('FULL', '這個揪團已經額滿');
      S.joins.push([d.eid, 'me']); return {};
    },
    leaveEvent: function (d) { S.joins = S.joins.filter(function (j) { return !(j[0] === d.eid && j[1] === 'me'); }); return {}; },
    cancelEvent: function (d) { S.events.forEach(function (e) { if (e.eid === d.eid && e.hostPid === 'me') e.status = 'cancelled'; }); return {}; },
    deleteMe: function () { S = fresh(); return { deleted: true }; }
  };

  return {
    handle: function (action, data) {
      return new Promise(function (resolve, reject) {
        setTimeout(function () {
          try {
            if (!A[action]) err('BAD', '不支援的動作');
            var extra = A[action](data || {}) || {};
            save();
            var out = bootstrap();
            Object.keys(extra).forEach(function (k) { out[k] = extra[k]; });
            out.ok = true;
            resolve(out);
          } catch (e) { reject(e); }
        }, 250);
      });
    },
    reset: function () { S = fresh(); save(); }
  };
})();
