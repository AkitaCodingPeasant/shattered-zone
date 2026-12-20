/**
 * 立繪：所有人物圖片放在 src/assets/portraits/<種類>/<id>.<png|webp|jpg>，例如
 *   src/assets/portraits/traders/grocer.png   雜貨商人（id 跟 data/traders.js 的商人 id 一樣）
 *   src/assets/portraits/traders/_default.png 這個種類還沒有專屬圖片時用的預設圖
 * 放進資料夾就會自動被找到（Vite 打包），程式裡不要另外寫死路徑，一律用 portraitURL() 取。
 */
const FILES = import.meta.glob('../assets/portraits/*/*.{png,webp,jpg}', { eager: true, query: '?url', import: 'default' });

const BY_KEY = {};
for (const [path, url] of Object.entries(FILES)) {
  const m = /portraits\/([^/]+)\/([^/]+)\.\w+$/.exec(path);
  if (m) BY_KEY[`${m[1]}/${m[2]}`] = url;
}

/** 立繪網址：kind 種類（'traders'）、id；沒有專屬圖片就用同種類的 _default，再沒有回傳 null */
export function portraitURL(kind, id) {
  return BY_KEY[`${kind}/${id}`] || BY_KEY[`${kind}/_default`] || null;
}
