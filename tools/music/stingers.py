"""短配樂：撤離成功（extract）與任務完成（quest），魯特琴撥弦加手鼓，全部合成、不用取樣。
用法：python tools/music/stingers.py，輸出到 src/assets/music/（需要 numpy、scipy、ffmpeg）。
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

    def save(self, name, fade=1.2, hi=None):
        """hi：整段只留這個頻率（Hz）以下，讓音色變悶"""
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


def extract():
    """小調的 D–F–G 一路往上，1.2 秒落在明亮的 D 大調"""
    s = Mix()
    s.add(frame(70, .8), 0, .6, wet=.3)
    for i, (bass, mid, top) in enumerate(((38, 57, 62), (46, 58, 65), (43, 58, 67))):
        t = .01 + i * .4
        s.add(lute(bass, 2.5, .65), t, .65, -.15, .2); s.add(lute(top, 2.5, .3), t + .012, .85, .1, .3); s.add(lute(mid, 2, .55), t + .2, .45, .2, .3)
    s.strum((38, 45, 50, 57, 62, 66, 69), 1.21)
    s.add(frame(65, .8), 1.2, .45, wet=.4); s.add(lute(74, 2.1, .4), 1.8, .45, .15, .5)
    s.save('extract')


def quest():
    """冷冷地回報一聲「完成了」：低音、小調，兩下同音之後往下落，停在沒有三度的空五度上，音色壓得很悶，不慶祝"""
    s = Mix()
    s.add(frame(58, .9), 0, .4, wet=.3)
    for t, m, g in ((.01, 50, .85), (.36, 50, .6), (.71, 53, .8), (1.06, 48, .7)): s.add(lute(m, 2, .75), t, g, .05, .25)
    s.add(lute(38, 2.2, .8), .01, .6, -.15, .2)
    for k, m in enumerate((38, 45, 50)): s.add(lute(m, 2.5, .75), 1.5 + k * .035, .8, -.15 + .1 * k, .35)
    s.add(frame(52, .9), 1.5, .5, wet=.4)
    s.save('quest', hi=650)


if __name__ == '__main__':
    todo = {'extract': extract, 'quest': quest}
    for name in sys.argv[1:] or todo: todo[name]()
