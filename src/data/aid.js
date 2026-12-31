/**
 * 奧托的支援：陣亡後輸到沒有遠程武器、也買不起時，寄一套公會備品到信箱。處理在 core/aid.js。
 *   AID_TIMES   整個存檔給幾次完整支援，用完後改給 FLOOR（不限次數，避免存檔卡死）
 *   AID_MONEY   身上的錢低於這個數才給
 *   AID、FLOOR  { title 信件標題, text 內文（{剩餘} 會換成剩下幾次）, items [[物品 id, 數量]] }
 * 送出的物品實例帶 aid: true：不能賣、不能投保，也不和一般的同種物品堆疊。
 */
export const AID_TIMES = 3;
export const AID_MONEY = 2000;

export const AID = {
  title: '公會支援',
  text: '「聽說你兩手空空地回來。公會有備品，先拿去用。\n東西不值錢，別想拿去換酒，每一件都登記過了。」\n\n完整支援還剩 {剩餘} 次。',
  items: [['militiagun', 1], ['ball', 20], ['armor_leather', 1], ['helm_leather', 1], ['bag_pouch', 1], ['kit_basic', 2]],
};
export const FLOOR = {
  title: '最後的備品',
  text: '「能給的都給過了。架子上只剩這把，弦是我自己換的。\n省著用，活著回來。」',
  items: [['handxbow', 1], ['bolt', 10]],
};
