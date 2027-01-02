"""短配樂：撤離成功（extract）、任務完成（quest）與藏身處設施升級（upgrade），以魯特琴撥弦為主，全部合成、不用取樣。
撤離成功加馬蹄節拍與遊戲裡的上膛聲，任務完成加手鼓，設施升級前面是敲釘與放木板的聲音。
用法：python tools/music/stingers.py [extract|quest|upgrade]，輸出到 src/assets/music/（需要 numpy、scipy、ffmpeg；extract 另需 node 與 Chrome）。
撥弦用亂數起音，改了樂譜重新輸出後要再聽一次。"""
import subprocess, sys, tempfile, wave
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools/video/music'))
import numpy as np
from numpy.fft import rfft, irfft
from scipy.signal import lfilter
from synth import SR, tt, note, noise, filt, frame

T = 4.0  # 每段幾秒
rng = np.random.default_rng(11)


def lute(m, d=3.5, soft=.5):
    """撥弦：讓一小段噪音在弦長裡來回反射；兩條弦一組，略微走音。m 是 MIDI 音高，soft 越大越悶"""
    out = 0
    for cents in (-3, 3):
        f = note(m) * 2 ** (cents / 1200); N = int(SR / f - .5); n = int(d * SR)
        e = np.zeros(n + 100); b = filt(rng.standard_normal(N), 0, 1800 + 3500 * (1 - soft)); b -= b.mean()
        b = b - np.roll(b, int(N * .18))          # 撥弦位置
        e[:N] = b / np.abs(b).max()
        g = 10 ** (-3 / (f * (2.2 + 110 / f)))
        a = np.zeros(N + 2); a[0] = 1; a[N] = a[N + 1] = -g / 2
        y = lfilter([1], a, e); q = np.arange(n) * f / (SR / (N + .5))
        out = out + np.interp(q, np.arange(len(y)), y)
    t = tt(d); out = out[:len(t)]
    return (filt(out, 70, 5000) + filt(out, 90, 380) * .7) * .5 * np.minimum(1, (d - t) / .3)  # 後半是琴身共鳴


class Mix:
    def __init__(self): n = int(SR * (T + 1)); self.dry = np.zeros((n, 2)); self.wet = np.zeros((n, 2))

    def add(self, x, t, g=1, pan=0, wet=.3):
        i = int(t * SR); x = x[:len(self.dry) - i]; a = (pan + 1) * np.pi / 4
        y = x[:, None] * g * 1.414 * np.array([np.cos(a), np.sin(a)]); self.dry[i:i + len(x)] += y; self.wet[i:i + len(x)] += y * wet

    def strum(self, notes, t, gap=.028):
        for k, m in enumerate(notes): self.add(lute(m, 2.7, .5), t + k * gap, .55 + .05 * k, -.3 + .1 * k, .35)

    def save(self, name, fade=1.2, hi=None, T=T):
        """T：長度（秒，最多 5）；hi：整段只留這個頻率（Hz）以下，讓音色變悶"""
        t = tt(4.5); n = 2 ** int(np.ceil(np.log2(len(self.dry) + len(t)))); x = self.dry.copy()
        for c in (0, 1):
            ir = filt(noise(t), 160, 3800) * np.exp(-t * 2.6) * np.minimum(1, t / .015); ir /= np.sqrt((ir ** 2).sum())
            x[:, c] += irfft(rfft(self.wet[:, c], n) * rfft(ir, n), n)[:len(x)]
        if hi: x = np.stack([filt(x[:, c], 0, hi) for c in (0, 1)], 1)
        x = x[:int(SR * T)]; k = int(fade * SR); x[-k:] *= (np.cos(np.linspace(0, np.pi, k))[:, None] + 1) / 2
        w = filt(x.mean(1), 60, 8000); x = np.tanh(x * .13 / np.sqrt((w[:int(.6 * T * SR)] ** 2).mean()))
        out = ROOT / 'src/assets/music'; out.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory() as tmp:
            wav = Path(tmp) / 'a.wav'
            with wave.open(str(wav), 'wb') as f:
                f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes((x * 32000).astype('<i2').tobytes())
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(wav), '-b:a', '160k', str(out / f'{name}.mp3')], check=True)


def hoof(r, f, d=.15):
    """馬蹄踩泥土地：踩地的悶響為主，加一點蹄殼的空心共鳴與碰擊聲。f 是共鳴的音高，r 是亂數"""
    t = tt(d); f = f * r.uniform(.97, 1.03); ph = 2 * np.pi * (f * t + f * .25 * (1 - np.exp(-t * 90)) / 90)
    x = .3 * (np.sin(ph) * np.exp(-t * 48) + .45 * np.sin(ph * 1.62) * np.exp(-t * 75) + filt(noise(t), f * .7, f * 1.6) * np.exp(-t * 60) * .9)
    x += .12 * filt(noise(t), 2200, 6500) * np.exp(-t * 220)
    x += 1.1 * (np.sin(2 * np.pi * (75 * t + 60 * (1 - np.exp(-t * 45)) / 45)) * np.exp(-t * 30) + filt(noise(t), 80, 700) * np.exp(-t * 45) * .7)
    return x * np.minimum(1, t / .001) * np.minimum(1, (d - t) / .03)


def knock(r, f, d=.22):
    """鐵鎚敲木板：木頭的悶響用窄頻噪音，加一點接觸聲與鐵釘聲。f 是木頭的音高，r 是亂數"""
    t = tt(d); f *= r.uniform(.96, 1.04)
    x = 1.2 * np.sin(2 * np.pi * (f * .5 * t + 25 * (1 - np.exp(-t * 50)) / 50)) * np.exp(-t * 32)
    for k, q, g in ((1, 38, 1.5), (2.3, 60, 1.1), (4.1, 90, .8)): x += g * filt(noise(t), f * k * .85, f * k * 1.15) * np.exp(-t * q)
    x += .5 * filt(noise(t), 1500, 5000) * np.exp(-t * 260) + .25 * filt(noise(t), 2600, 4200) * np.exp(-t * 55)
    x *= np.minimum(1, t / .0008) * np.minimum(1, (d - t) / .03); return x / np.abs(x).max()


def thud(d=.5):
    """厚木板放到定位"""
    t = tt(d); x = 1.7 * np.sin(2 * np.pi * (62 * t + 50 * (1 - np.exp(-t * 35)) / 35)) * np.exp(-t * 12)
    x += 1.6 * filt(noise(t), 90, 650) * np.exp(-t * 26) + .4 * filt(noise(t), 900, 3000) * np.exp(-t * 90)
    x *= np.minimum(1, t / .001) * np.minimum(1, (d - t) / .05); return x / np.abs(x).max()


def gun_sounds(*names):
    """遊戲裡的上膛聲（gun.mjs 輸出），一起調到最大聲的那個是 1"""
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(['node', str(ROOT / 'tools/music/gun.mjs'), tmp, *names], check=True)
        x = [np.fromfile(Path(tmp) / f'{n}.f32', '<f4').astype(float) for n in names]
    top = max(np.abs(y).max() for y in x); return [y / top for y in x]


def extract():
    """小調的 D–F–G 一路往上，1.2 秒落在明亮的 D 大調。底下是「咚－噠噠」的馬蹄（一拍 0.4 秒），2 秒起接步槍拉栓、轉輪轉一圈後扣上"""
    s = Mix(); beat = .4
    for i, (bass, mid, top) in enumerate(((38, 57, 62), (46, 58, 65), (43, 58, 67))):
        t = .01 + i * beat
        s.add(lute(bass, 2.5, .65), t, .65, -.15, .2); s.add(lute(top, 2.5, .3), t + .012, .85, .1, .3); s.add(lute(mid, 2, .55), t + .2, .45, .2, .3)
    s.strum((38, 45, 50, 57, 62, 66, 69), 1.21); s.add(lute(74, 2.1, .4), 1.8, .45, .15, .5)
    peak = np.abs(s.dry).max(); r = np.random.default_rng(5)  # 馬蹄另用一組亂數，不影響撥弦的音色
    for b in range(5):
        for off, f, g, pan in ((0, 300, 1, -.12), (.5, 430, .6, .15), (.75, 370, .75, .05)): s.add(hoof(r, f) * g * r.uniform(.92, 1.05), (b + off) * beat, 1.1, pan, .05)
    s.add(hoof(r, 255, .25), 2, 1.4, 0, .15)
    for t, x in zip((2, 2.2, 2.4, 2.8), gun_sounds('boltBack', 'boltForward', 'drumSpin', 'drumShut')): s.add(x, t, .7 * peak, .05, .06)
    s.save('extract', fade=.6)


def quest():
    """冷冷地回報一聲「完成了」：低音、小調，兩下同音之後往下落，停在沒有三度的空五度上，音色壓得很悶，不慶祝"""
    s = Mix()
    s.add(frame(58, .9), 0, .4, wet=.3)
    for t, m, g in ((.01, 50, .85), (.36, 50, .6), (.71, 53, .8), (1.06, 48, .7)): s.add(lute(m, 2, .75), t, g, .05, .25)
    s.add(lute(38, 2.2, .8), .01, .6, -.15, .2)
    for k, m in enumerate((38, 45, 50)): s.add(lute(m, 2.5, .75), 1.5 + k * .035, .8, -.15 + .1 * k, .35)
    s.add(frame(52, .9), 1.5, .5, wet=.4)
    s.save('quest', hi=650)


def upgrade():
    """敲三下釘子、木板落定，隔一拍（0.45 秒，和第三下到木板的間隔相同）撥一個明亮的 D 大調和弦"""
    s = Mix(); r = np.random.default_rng(7)
    for t, f, g in ((.02, 200, .7), (.27, 215, .85), (.5, 235, 1)): s.add(knock(r, f), t, g, -.1, .12)
    s.add(thud(), .95, 1.15, 0, .12)
    s.strum((38, 45, 50, 57, 62, 66), 1.4); s.add(lute(69, 2, .45), 1.88, .4, .15, .45)
    s.save('upgrade', fade=1, T=3.7)


if __name__ == '__main__':
    todo = {'extract': extract, 'quest': quest, 'upgrade': upgrade}
    for name in sys.argv[1:] or todo: todo[name]()
