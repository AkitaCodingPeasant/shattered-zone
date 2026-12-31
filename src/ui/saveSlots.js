import { SLOTS, slotInfo, slotBackup, restoreSlot, deleteSlot, currentSlot, openingSeen, exportSlot, readSaveFile, importSlot } from '../core/save.js';
import { mapInfo } from '../data/map.js';
import { fmt } from '../core/util.js';

const $ = (id) => document.getElementById(id);
const when = (t) => new Date(t).toLocaleString('zh-TW', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function slotHTML(n) {
  const info = slotInfo(n);
  // 走完過一次新手關才能跳過
  const skip = openingSeen() ? `<button data-open="${n}" data-skip>跳過開場</button>` : '';
  const load = `<button data-import="${n}">匯入</button>`;
  if (!info) return `<div class="save-slot"><div><b>存檔 ${n}</b><span>空的</span></div><button data-open="${n}">新遊戲</button>${skip}${load}</div>`;
  const remove = `<button data-delete="${n}" class="danger">刪除</button>`;
  if (info.broken) {
    const backup = slotBackup(n);
    const note = backup ? `可以還原到${backup.savedAt ? ` ${when(backup.savedAt)} ` : '上次'}的備份` : '原本的資料還在，沒有被改動';
    return `<div class="save-slot"><div><b>存檔 ${n}</b><span>無法讀取，${note}</span></div>${backup ? `<button data-restore="${n}" class="primary">還原備份</button>` : ''}${load}${remove}</div>`;
  }
  if (info.opening) return `<div class="save-slot ${n === currentSlot() ? 'on' : ''}"><div><b>存檔 ${n}</b><span>${info.mode}｜還沒離開城外</span></div>
    <button data-open="${n}" class="primary">從頭開始</button>${skip}${load}${remove}</div>`;
  const { raids = 0, extracted = 0, deaths = 0 } = info.stats;
  const maps = info.maps.length > 1 ? `已開放 ${info.maps.length} 張地圖` : info.maps.map((id) => mapInfo(id).name).join('');
  const detail = [`出擊 ${raids}｜撤離 ${extracted}｜陣亡 ${deaths}`, maps].filter(Boolean).join('｜');
  return `<div class="save-slot ${n === currentSlot() ? 'on' : ''}">
    <div><b>${info.name ?? `存檔 ${n}`}<em>$${fmt(info.money)}</em></b><span>${info.name ? `存檔 ${n}｜` : ''}${info.mode}｜${detail}</span>${info.savedAt ? `<span>上次遊玩 ${when(info.savedAt)}</span>` : ''}</div>
    <button data-open="${n}" class="primary">繼續</button><button data-export="${n}">匯出</button>${load}${remove}</div>`;
}

export function renderSaveSlots() { $('save-list').innerHTML = SLOTS.map(slotHTML).join(''); }

/** 把存檔 n 下載成檔案 */
function download(n) {
  const { name, text } = exportSlot(n);
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** 選檔案匯入到存檔 n，成功後呼叫 done。原本有存檔就先確認 */
function upload(n, done) {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
  input.onchange = async () => {
    const { save, error } = readSaveFile(await input.files[0].text());
    if (error) { alert(error); return; }
    const old = slotInfo(n), who = save.name ? `「${save.name}」` : '';
    if (old && !confirm(`要用檔案裡的存檔${who}${save.savedAt ? `（${when(save.savedAt)}）` : ''}取代存檔 ${n}${old.name ? `「${old.name}」${old.savedAt ? `（${when(old.savedAt)}）` : ''}` : ''}？原本的內容會消失，無法復原。`)) return;
    if (!importSlot(n, save)) { alert('瀏覽器的儲存空間不足，沒有匯入。'); return; }
    done();
  };
  input.click();
}

/** 選存檔畫面。onOpen(n, skip 跳過新手關, 按鈕) 進入存檔、onChange(n) 刪除、還原或匯入之後、onBack 回主選單 */
export function bindSaveSlots({ onOpen, onChange, onBack }) {
  $('save-list').addEventListener('click', (e) => {
    const button = e.target.closest('button');
    const { open, delete: remove, skip, restore, export: save, import: load } = button?.dataset ?? {};
    if (open) onOpen(+open, skip != null, button);
    else if (save) download(+save);
    else if (load) upload(+load, () => { onChange(+load); renderSaveSlots(); });
    else if (restore) {
      restoreSlot(+restore);
      onChange(+restore);
      renderSaveSlots();
    } else if (remove && confirm(`確定要刪除存檔 ${remove}${slotInfo(+remove)?.name ? `「${slotInfo(+remove).name}」` : ''}？裡面的裝備、金錢與進度都會消失，無法復原。`)) {
      deleteSlot(+remove);
      onChange(+remove);
      renderSaveSlots();
    }
  });
  $('btn-saves-back').addEventListener('click', onBack);
}
