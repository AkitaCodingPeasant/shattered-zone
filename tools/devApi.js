/**
 * 開發伺服器的 JSON API：把 routes（'POST /路徑': async (body, query) => 結果）接到 Vite。
 * 只在 npm run dev 時存在。成功回傳 { ok: true, ...結果 }，丟出的錯誤回傳 { ok: false, error }。
 */
export function devApi(name, routes) {
  return {
    name,
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, 'http://x');
        const route = routes[`${req.method} ${url.pathname}`];
        if (!route) return next();
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const body = Buffer.concat(chunks).toString('utf8'); // 整包合併後再解碼，中文字才不會被切壞
        res.setHeader('Content-Type', 'application/json');
        try {
          const out = await route(body ? JSON.parse(body) : {}, url.searchParams);
          res.end(JSON.stringify({ ok: true, ...out }));
        } catch (e) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: e.message }));
        }
      });
    },
  };
}
