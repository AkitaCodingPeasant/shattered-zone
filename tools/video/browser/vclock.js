/** 接管時間、計時器、亂數與音效：錄影時由 __vc.adv() 推進，音效離線算完再一次取出 */
(() => {
  const realNow = performance.now.bind(performance),
    RT = window.setTimeout.bind(window),
    RC = window.clearTimeout.bind(window);
  let manual = false,
    t = 0,
    timers = new Map(),
    id = 1e9;
  let s = 12345;
  Math.random = () => {
    s = (s + 0x6d2b79f5) | 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  performance.now = () => (manual ? t : realNow());
  window.setTimeout = (f, d = 0, ...a) => {
    if (!manual) return RT(f, d, ...a);
    timers.set(++id, { at: t + d, f: () => f(...a) });
    return id;
  };
  window.clearTimeout = (i) => {
    timers.has(i) ? timers.delete(i) : RC(i);
  };
  const PRE = 5,
    ctxs = [];
  const OAC = window.OfflineAudioContext;
  window.AudioContext = window.webkitAudioContext = function () {
    const c = new OAC(2, 48000 * 75, 48000);
    Object.defineProperty(c, 'currentTime', { get: () => (manual ? PRE + (t - t0) / 1000 : 0) });
    Object.defineProperty(c, 'state', { get: () => 'running' });
    c.resume = async () => {};
    ctxs.push(c);
    return c;
  };
  let t0 = 0;
  window.__vc = {
    PRE,
    seed(v) {
      s = v | 0;
    },
    take() {
      manual = true;
      t = t0 = realNow();
    },
    adv(ms) {
      t += ms;
      for (;;) {
        let n = null;
        for (const [k, v] of timers) if (v.at <= t && (!n || v.at < n[1].at)) n = [k, v];
        if (!n) break;
        timers.delete(n[0]);
        n[1].f();
      }
      for (const a of document.getAnimations()) {
        try {
          if (a.playState === 'running') {
            a.pause();
          }
          a.currentTime = (a.currentTime ?? 0) + ms;
          const e = a.effect?.getComputedTiming().endTime;
          if (e != null && a.currentTime >= e && e !== Infinity) a.finish();
        } catch {}
      }
    },
    async wav(sec) {
      if (!ctxs.length) return null;
      const b = await ctxs.at(-1).startRendering();
      const L = b.getChannelData(0),
        R = b.getChannelData(1),
        a = PRE * 48000,
        n = Math.floor(sec * 48000);
      const o = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        o[2 * i] = L[a + i] || 0;
        o[2 * i + 1] = R[a + i] || 0;
      }
      const u = new Uint8Array(o.buffer);
      let r = '';
      for (let i = 0; i < u.length; i += 32768) r += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
      return btoa(r);
    },
  };
})();
