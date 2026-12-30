import { SHIP_GRID } from '../config.js';
import { Grid } from './grid.js';
import { stashOrMail } from './save.js';

/**
 * 託運：從轉移撤離點直接前往下一張地圖前，交給車夫運回倉庫的物品。
 * 存在 save.shipment（帶 x、y 的格子物品），只在託運畫面開著時存在；出發、改回倉庫或中途關掉遊戲都會送進倉庫。
 */
class ShipGrid extends Grid {
  constructor(save) {
    // 背包要清空才能託運，鐵匣不能託運（同背包內部的規則）
    super(...SHIP_GRID, save.shipment ||= [], { emptyPacksOnly: true });
    this.save = save;
  }

  /** 託運格不會變大：拆配件退下來的彈藥放不下時直接進倉庫，倉庫也滿了就寄到信箱 */
  addGrow(it) {
    if (this.add(it) > 0) stashOrMail(this.save, [it], SHIP_LETTER);
    return 0;
  }
}

const SHIP_LETTER = { title: '託運的東西放不下', text: '倉庫滿了，車夫把放不下的東西留在這裡。整理出空位後再來領。' };

export const shipGrid = (save) => new ShipGrid(save);

/** 託運的物品送進倉庫；回傳件數 */
export function deliverShipment(save) {
  const items = save.shipment ?? [];
  delete save.shipment;
  stashOrMail(save, items, SHIP_LETTER);
  return items.length;
}
