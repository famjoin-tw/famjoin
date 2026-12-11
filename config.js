/* 上線設定：只要改這個檔案。這裡都是可以公開的值，不要放 Channel secret 或 access token。
   LIFF_ID 或 API_URL 還沒填的時候，網站會自動用「示範模式」（假資料、只存在這台手機）。 */
window.APP_CONFIG = {
  LIFF_ID: '2013136603-m4GFxS1Z',        // LINE Developers > LINE Login 頻道 > LIFF 頁籤的 LIFF ID，例如 2001234567-AbCdEfGh
  API_URL: 'https://script.google.com/macros/s/AKfycby-tofeR2Jh8-HO9Ihug7CMCM918tl9JU98Bf0NpanHwooPBHkK2WSD-G50DXO8r8NEzw/exec',        // Apps Script 部署成「網頁應用程式」後的網址，結尾是 /exec
  OA_BASIC_ID: '@914sqmbx'     // 官方帳號的基本 ID，例如 @123abcde（用來提醒家長加好友才收得到通知）
};
