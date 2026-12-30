"""配樂用的合成樂器與混音。全部用 numpy 算出來，不用任何取樣，沒有授權問題。
樂器函式回傳一段單聲道波形；用 Score.add() 放到時間軸上，最後 render() 加殘響輸出 wav。音高是 MIDI 編號（62＝D4）。"""
import sys, wave
import numpy as np
from numpy.fft import irfft, rfft

SR = 48000
rng = np.random.default_rng(3)
tt = lambda d: np.arange(int(d * SR)) / SR
note = lambda m: 440 * 2 ** ((m - 69) / 12)
noise = lambda t: rng.standard_normal(len(t))


def filt(x, lo=0, hi=24000, s=1.5):
    n = len(x) + 4096; X = rfft(x, n); f = np.fft.rfftfreq(n, 1 / SR) + 1e-9
    H = 1 / np.sqrt(1 + (f / hi) ** (4 * s))
    if lo: H = H / np.sqrt(1 + (lo / f) ** (4 * s))
    return irfft(X * H, n)[:len(x)]


def env(d, a, rel): t = tt(d); return np.minimum(1, t / a) * np.minimum(1, (d - t) / rel)


# ---------- 旋律與和聲樂器：(音高, 秒數) ----------
def strings(m, d, a=.25, rel=.4, hi=2600):
    t = tt(d); f = note(m); x = 0
    for k in range(5):
        ph = rng.random() * 6.28; vib = .0025 * np.sin(2 * np.pi * (5 + .3 * k) * t + ph)
        x = x + 2 * ((np.cumsum(f * (1 + (k - 2) * .0028) * (1 + vib)) / SR + rng.random()) % 1) - 1
    return filt(x / 5, 60, hi) * env(d, a, rel)


def brass(m, d, a=.05):
    t = tt(d); f = note(m); x = 0; b = np.minimum(1, t / .12) * np.exp(-t * .5)
    for h in range(1, 13): x = x + np.sin(2 * np.pi * f * h * t + .2 * h) / h * np.minimum(1, b * (1.9 - h * .11)).clip(0)
    return np.tanh(x * 1.1) * env(d, a, min(.35, d * .4))


def pluck(m, d=1.3, br=1.0):
    t = tt(d); f = note(m)
    x = sum(np.sin(2 * np.pi * f * h * (1 + .0002 * h * h) * t) * np.sin(np.pi * h * .21) / h * np.exp(-t * (2.2 + h * 1.1 / br)) for h in range(1, 11))
    return x * np.minimum(1, t / .002) * np.minimum(1, (d - t) / .08)


def flute(m, d):
    t = tt(d); v = .004 * np.sin(2 * np.pi * 5.2 * t) * np.minimum(1, t / .35); p = 2 * np.pi * np.cumsum(note(m) * (1 + v)) / SR
    return (np.sin(p) + .28 * np.sin(2 * p) + .1 * np.sin(3 * p) + .05 * filt(noise(t), 1500, 6000)) * env(d, .05, min(.15, d * .4))


def stac(m, d=.2):
    """短促弦樂，做固定音型用"""
    t = tt(d); f = note(m)
    return filt((2 * ((f * t) % 1) - 1) + (2 * ((f * 1.004 * t + .3) % 1) - 1), 120, 3200) * np.exp(-t * 13) * np.minimum(1, t / .004) * .5


# ---------- 打擊與轉場 ----------
def taiko(f=62, d=.9):
    t = tt(d); x = np.sin(2 * np.pi * (f * t + f * .9 * (1 - np.exp(-t * 28)) / 28)) * np.exp(-t * 5.5)
    return np.tanh((x * 1.4 + filt(noise(t), 80, 1400) * np.exp(-t * 38) * .9) * 1.3)


def frame(f=95, d=.45): t = tt(d); return np.sin(2 * np.pi * (f * t + f * .3 * (1 - np.exp(-t * 40)) / 40)) * np.exp(-t * 11) + filt(noise(t), 300, 2500) * np.exp(-t * 55) * .35
def snare(d=.22): t = tt(d); return filt(noise(t), 900, 7000) * np.exp(-t * 20) * .8 + np.sin(2 * np.pi * 190 * t) * np.exp(-t * 30) * .6
def shaker(d=.09): t = tt(d); return filt(noise(t), 4500, 10000) * np.sin(np.pi * t / d) ** 2
def anvil(d=.8): t = tt(d); return sum(np.sin(2 * np.pi * f * t) * np.exp(-t * k) for f, k in ((1230, 9), (1874, 12), (2710, 15), (3950, 20))) * .3


def boom(d=2.6):
    t = tt(d); x = np.sin(2 * np.pi * (34 * t + 40 * (1 - np.exp(-t * 9)) / 9)) * np.exp(-t * 1.7)
    return np.tanh(x * 2 + filt(noise(t), 40, 900) * np.exp(-t * 9) * 1.2)


def riser(d):
    t = tt(d); k = t / d; x = noise(t); y = np.zeros(len(t))
    for i, (lo, hi) in enumerate(((150, 500), (500, 1500), (1500, 4500), (4500, 11000))): y += filt(x, lo, hi) * np.clip(k * 4 - i * .75, 0, 1)
    return y * k ** 2.2 * .6 + np.sin(2 * np.pi * np.cumsum(90 * 2 ** (k * 2.2)) / SR) * k ** 2 * .25


# ---------- 音階 ----------
MINOR, MAJOR = [0, 2, 3, 5, 7, 8, 10], [0, 2, 4, 5, 7, 9, 11]


def degree(key, d, mode=MINOR): d -= 1; return key + 12 * (d // 7) + mode[d % 7]


def triad(key, d, mode=MINOR):
    n = [degree(key, d + q, mode) for q in (0, 2, 4)]
    if mode is MINOR and d == 5: n[1] += 1   # 小調的五級用大三和弦，回主音才有力
    if mode is MAJOR and d == 7: n = [degree(key, q, mode) for q in (5, 7, 9)]
    return n


class Score:
    def __init__(self, seconds):
        self.T = seconds; n = int(SR * (seconds + 3)); self.dry = np.zeros((n, 2)); self.wet = np.zeros((n, 2))

    def add(self, x, t, g=1, pan=0, wet=.2):
        """放一段波形：t 秒、音量、左右（-1～1）、殘響量"""
        i = int(t * SR); x = x[:max(0, len(self.dry) - i)]; a = (pan + 1) * np.pi / 4
        y = x[:, None] * g * 1.414 * np.array([np.cos(a), np.sin(a)]); self.dry[i:i + len(x)] += y; self.wet[i:i + len(x)] += y * wet

    def pad(self, notes, t, d, g, a=.3, rel=.5, hi=1800):
        for k, m in enumerate(notes): self.add(strings(m, d + rel * .6, a, rel, hi), t, g, (k / max(1, len(notes) - 1) - .5) * .9, .45)

    def low(self, m, t, d, g=.24): self.add(strings(m, d, .03, .12, 650), t, g)

    def render(self, path, peak_at, levels, stops=()):
        """peak_at：最大聲的時間範圍，用來定基準；levels：[(秒, 音量倍率)]；stops：[(起, 迄)] 全部靜音"""
        t = tt(2.4); n = 2 ** int(np.ceil(np.log2(len(self.dry) + len(t))))
        for c in (0, 1):
            ir = filt(noise(t), 150, 5200) * np.exp(-t * 2.9); ir /= np.sqrt((ir ** 2).sum())
            self.dry[:, c] += irfft(rfft(self.wet[:, c], n) * rfft(ir, n), n)[:len(self.dry)] * .9
        x = self.dry[:int(SR * self.T)]; q = np.arange(len(x)) / SR
        x = x / np.percentile(np.abs(x[int(peak_at[0] * SR):int(peak_at[1] * SR)]), 99.7)
        x *= np.interp(q, *zip(*levels))[:, None]
        for a, b in stops: x *= np.interp(q, [0, a - .03, a + .09, b - .03, b - .005, self.T], [1, 1, .02, .01, 1, 1])[:, None]
        x = np.tanh(x * 1.1) * .92; k = int(.7 * SR); x[-k:] *= np.linspace(1, 0, k)[:, None]
        with wave.open(str(path), 'wb') as w:
            w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x * 30000).astype('<i2').tobytes())


def output(): return sys.argv[1] if len(sys.argv) > 1 else sys.exit('用法：python <樂譜>.py 輸出.wav')
