/**
 * 每種區域事件做什麼。l 是 LocalEvents，site 是中心；生人、離場等共用零件在 this.d（RaidEvents）。
 *   variant     模擬器指定的形式，正式戰局是 {}
 *   start()     玩家走近、正式開始
 *   update(dt)  每格呼叫，回傳 true = 事件結束
 *   end()       結束時的處理
 *   actions()   互動項目（格式見 interactions.js），沒有就不寫
 *   shows(e)    要不要替玩家描出 e 的紅色輪廓；credits(e, killer) 別人打倒的 e 算不算玩家的；onKill(e, killer) 有人倒下、屍體已經放好
 *   marks()     地圖標記（格式見 ui/mapInk.js 的 event）；text()、left() 右上角的說明與剩幾秒
 */
export class LocalKind {
  constructor(l, site, variant = {}) {
    this.l = l;
    this.d = l.d;
    this.raid = l.raid;
    this.map = l.map;
    this.site = site;
    this.variant = variant;
    this.t = 0;
  }
  circle(r, pos = this.site) { return { type: 'circle', pos, r }; }
  /** 圖示與名稱，沒指定就用 LOCAL_EVENTS 的 */
  spot(pos = this.site, more = {}) { return { type: 'spot', pos, ...more }; }
}
