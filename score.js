/* 配對計分規則（前端與 Apps Script 共用同一份，改這裡就好）
   後端的 Score.gs 內容必須和這個檔案一模一樣。 */
var SLOTS = ['六上午', '六下午', '六晚上', '日上午', '日下午', '日晚上'];
/* 孩子喜歡的活動、爸媽興趣：分類顯示，每人各最多選 MAX_PICK 個。
   計分時共同項目最多算 SHARE_CAP 個，避免勾很多的人分數灌水。 */
var KACT_GROUPS = [
  ['戶外踏青', '戶外 公園 爬山步道 海邊玩沙 玩水戲水 露營 野餐 騎腳踏車 農場體驗 動物園 觀察自然'],
  ['運動', '運動 游泳 滑步車 直排輪 球類 攀岩 跳舞 武術'],
  ['藝文表演', '繪本 手作 畫畫 音樂 看表演 博物館 美術館 科學館'],
  ['室內遊戲', '積木 親子館 室內遊樂場 圖書館 桌遊 拼圖 扮家家酒'],
  ['學習與生活', '科學實驗 程式機器人 英語 烘焙料理 種菜園藝 寵物動物 逛夜市']
];
var PINT_GROUPS = [
  ['戶外運動', '露營 運動 登山健行 跑步 騎單車 游泳 瑜珈 球類 釣魚'],
  ['休閒娛樂', '咖啡 桌遊 閱讀 電影 追劇 電玩 動漫 攝影 音樂 手作'],
  ['美食', '美食探店 下廚 烘焙 夜市小吃'],
  ['旅遊', '國內旅遊 出國旅行 自駕 泡溫泉'],
  ['生活', '園藝 寵物 親子教育 理財 志工']
];
function flatGroups_(g) { var out = []; g.forEach(function (x) { out = out.concat(x[1].split(' ')); }); return out; }
var KACT = flatGroups_(KACT_GROUPS);
var PINT = flatGroups_(PINT_GROUPS);
var MAX_PICK = 12;
var SHARE_CAP = 3;
function shareText_(l) { return l.slice(0, SHARE_CAP).join('、') + (l.length > SHARE_CAP ? ' 等 ' + l.length + ' 項' : ''); }
var PARTS = ['上午', '下午', '晚上'];

/* 全台 22 個縣市、368 個鄉鎮市區（依內政部行政區劃，2026-12 整理）。
   行政區有異動時改這裡，前後端一起更新。
   家庭和揪團的地區存成「縣市＋鄉鎮市區」一個字串，例如「臺中市西屯區」。 */
var AREAS = [
  ['臺北市', '中正區 大同區 中山區 松山區 大安區 萬華區 信義區 士林區 北投區 內湖區 南港區 文山區'],
  ['新北市', '板橋區 三重區 中和區 永和區 新莊區 新店區 樹林區 鶯歌區 三峽區 淡水區 汐止區 瑞芳區 土城區 蘆洲區 五股區 泰山區 林口區 深坑區 石碇區 坪林區 三芝區 石門區 八里區 平溪區 雙溪區 貢寮區 金山區 萬里區 烏來區'],
  ['基隆市', '中正區 七堵區 暖暖區 仁愛區 中山區 安樂區 信義區'],
  ['桃園市', '桃園區 中壢區 大溪區 楊梅區 蘆竹區 大園區 龜山區 八德區 龍潭區 平鎮區 新屋區 觀音區 復興區'],
  ['新竹市', '東區 北區 香山區'],
  ['新竹縣', '竹北市 竹東鎮 新埔鎮 關西鎮 湖口鄉 新豐鄉 芎林鄉 橫山鄉 北埔鄉 寶山鄉 峨眉鄉 尖石鄉 五峰鄉'],
  ['苗栗縣', '苗栗市 頭份市 苑裡鎮 通霄鎮 竹南鎮 後龍鎮 卓蘭鎮 大湖鄉 公館鄉 銅鑼鄉 南庄鄉 頭屋鄉 三義鄉 西湖鄉 造橋鄉 三灣鄉 獅潭鄉 泰安鄉'],
  ['臺中市', '中區 東區 南區 西區 北區 西屯區 南屯區 北屯區 豐原區 東勢區 大甲區 清水區 沙鹿區 梧棲區 后里區 神岡區 潭子區 大雅區 新社區 石岡區 外埔區 大安區 烏日區 大肚區 龍井區 霧峰區 太平區 大里區 和平區'],
  ['彰化縣', '彰化市 員林市 鹿港鎮 和美鎮 北斗鎮 溪湖鎮 田中鎮 二林鎮 線西鄉 伸港鄉 福興鄉 秀水鄉 花壇鄉 芬園鄉 大村鄉 埔鹽鄉 埔心鄉 永靖鄉 社頭鄉 二水鄉 田尾鄉 埤頭鄉 芳苑鄉 大城鄉 竹塘鄉 溪州鄉'],
  ['南投縣', '南投市 埔里鎮 草屯鎮 竹山鎮 集集鎮 名間鄉 鹿谷鄉 中寮鄉 魚池鄉 國姓鄉 水里鄉 信義鄉 仁愛鄉'],
  ['雲林縣', '斗六市 斗南鎮 虎尾鎮 西螺鎮 土庫鎮 北港鎮 古坑鄉 大埤鄉 莿桐鄉 林內鄉 二崙鄉 崙背鄉 麥寮鄉 東勢鄉 褒忠鄉 臺西鄉 元長鄉 四湖鄉 口湖鄉 水林鄉'],
  ['嘉義市', '東區 西區'],
  ['嘉義縣', '太保市 朴子市 布袋鎮 大林鎮 民雄鄉 溪口鄉 新港鄉 六腳鄉 東石鄉 義竹鄉 鹿草鄉 水上鄉 中埔鄉 竹崎鄉 梅山鄉 番路鄉 大埔鄉 阿里山鄉'],
  ['臺南市', '中西區 東區 南區 北區 安平區 安南區 永康區 歸仁區 新化區 左鎮區 玉井區 楠西區 南化區 仁德區 關廟區 龍崎區 官田區 麻豆區 佳里區 西港區 七股區 將軍區 學甲區 北門區 新營區 後壁區 白河區 東山區 六甲區 下營區 柳營區 鹽水區 善化區 大內區 山上區 新市區 安定區'],
  ['高雄市', '楠梓區 左營區 鼓山區 三民區 鹽埕區 前金區 新興區 苓雅區 前鎮區 旗津區 小港區 鳳山區 大寮區 鳥松區 林園區 仁武區 大樹區 大社區 岡山區 路竹區 橋頭區 梓官區 彌陀區 永安區 燕巢區 田寮區 阿蓮區 茄萣區 湖內區 旗山區 美濃區 內門區 杉林區 甲仙區 六龜區 茂林區 桃源區 那瑪夏區'],
  ['屏東縣', '屏東市 潮州鎮 東港鎮 恆春鎮 萬丹鄉 長治鄉 麟洛鄉 九如鄉 里港鄉 鹽埔鄉 高樹鄉 萬巒鄉 內埔鄉 竹田鄉 新埤鄉 枋寮鄉 新園鄉 崁頂鄉 林邊鄉 南州鄉 佳冬鄉 琉球鄉 車城鄉 滿州鄉 枋山鄉 霧臺鄉 瑪家鄉 泰武鄉 來義鄉 春日鄉 獅子鄉 牡丹鄉 三地門鄉'],
  ['宜蘭縣', '宜蘭市 頭城鎮 羅東鎮 蘇澳鎮 礁溪鄉 壯圍鄉 員山鄉 冬山鄉 五結鄉 三星鄉 大同鄉 南澳鄉'],
  ['花蓮縣', '花蓮市 鳳林鎮 玉里鎮 新城鄉 吉安鄉 壽豐鄉 光復鄉 豐濱鄉 瑞穗鄉 富里鄉 秀林鄉 萬榮鄉 卓溪鄉'],
  ['臺東縣', '臺東市 成功鎮 關山鎮 卑南鄉 大武鄉 太麻里鄉 東河鄉 長濱鄉 鹿野鄉 池上鄉 綠島鄉 延平鄉 海端鄉 達仁鄉 金峰鄉 蘭嶼鄉'],
  ['澎湖縣', '馬公市 湖西鄉 白沙鄉 西嶼鄉 望安鄉 七美鄉'],
  ['金門縣', '金城鎮 金湖鎮 金沙鎮 金寧鄉 烈嶼鄉 烏坵鄉'],
  ['連江縣', '南竿鄉 北竿鄉 莒光鄉 東引鄉']
];
var CITIES = AREAS.map(function (x) { return x[0]; });
var TOWNS = {};      // 縣市 → [鄉鎮市區]
var AREA_CITY = {};  // 「臺中市西屯區」→「臺中市」
AREAS.forEach(function (x) {
  TOWNS[x[0]] = x[1].split(' ');
  TOWNS[x[0]].forEach(function (t) { AREA_CITY[x[0] + t] = x[0]; });
});
function isArea(a) { return Object.prototype.hasOwnProperty.call(AREA_CITY, a); }
function cityOf(a) { return isArea(a) ? AREA_CITY[a] : ''; }
function townOf(a) { var c = cityOf(a); return c ? a.slice(c.length) : String(a || ''); }
function areaLabel(a) { var c = cityOf(a); return c ? c + ' ' + a.slice(c.length) : String(a || ''); }
function sameCity(a, b) { return !!cityOf(a) && cityOf(a) === cityOf(b); }

function slotLabel(s) { return (s.charAt(0) === '六' ? '週六' : '週日') + s.slice(1); }

/* a、b 為家庭資料：{dist（例如臺中市西屯區）, kids:[年齡], slots:[], acts:[], ints:[], car:bool}
   回傳 {ok:false, why} 或 {ok:true, total, parts:[[說明, 分數]], gap, ss} */
function matchScore(a, b) {
  if (!a.kids || !a.kids.length) return { ok: false, why: '你還沒填孩子年齡' };
  if (!b.kids || !b.kids.length) return { ok: false, why: '對方沒有填孩子年齡' };
  var gap = 99;
  a.kids.forEach(function (x) { b.kids.forEach(function (y) { gap = Math.min(gap, Math.abs(x - y)); }); });
  var ss = a.slots.filter(function (s) { return b.slots.indexOf(s) >= 0; });
  if (gap > 3) return { ok: false, why: '孩子年齡最近也差 ' + gap + ' 歲（超過 3 歲）' };
  if (!ss.length) return { ok: false, why: '沒有共同的週末空檔' };
  var p = [];
  if (a.dist === b.dist) p.push(['同一區', 3]);
  else if (sameCity(a.dist, b.dist)) p.push(['同縣市', 1]);
  if (gap <= 1) p.push(['孩子年齡差 ' + gap + ' 歲', 3]);
  else if (gap === 2) p.push(['孩子年齡差 2 歲', 1]);
  p.push(['共同空檔 ' + ss.map(slotLabel).join('、'), ss.length * 2]);
  var ka = a.acts.filter(function (x) { return b.acts.indexOf(x) >= 0; });
  if (ka.length) p.push(['孩子都愛' + shareText_(ka), Math.min(ka.length, SHARE_CAP) * 2]);
  var pi = a.ints.filter(function (x) { return b.ints.indexOf(x) >= 0; });
  if (pi.length) p.push(['爸媽都喜歡' + shareText_(pi), Math.min(pi.length, SHARE_CAP)]);
  if (a.car && b.car) p.push(['兩家都有車', 1]);
  var total = 0;
  p.forEach(function (x) { total += x[1]; });
  return { ok: true, total: total, parts: p, gap: gap, ss: ss };
}
