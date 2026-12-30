"""Day 11 預告的配樂，59.5 秒：劇情先激昂 → 玩法緩和 → 蓄力、靜音 → Boss 最高潮。
整首同一段旋律、同一個調（D 小調、120 BPM），靠樂器一層層疊加推進。做新影片時複製這份，改時間與疊加順序。"""
import numpy as np
from synth import *

T = 59.5; B = .5; K = 62   # 總長、一拍幾秒、主音 D4
S = Score(T)
# 主旋律：(第幾拍, 幾拍長, 音階第幾級)。一句 8 拍，A 句收回主音，B 句往上推
A1 = [(0, 1, 1), (1, 1.5, 5), (2.5, .5, 4), (3, .5, 3), (3.5, .5, 2)]
A = A1 + [(4, 1.5, 3), (5.5, .5, 2), (6, 2, 1)]
BB = [(0, 1, 1), (1, 1.5, 5), (2.5, .5, 6), (3, .5, 5), (3.5, .5, 4), (4, 1.5, 5), (5.5, .5, 4), (6, 1, 3), (7, 1, 2)]
HA = [(0, 2.5, 1), (2.5, 1.5, 7), (4, 2, 6), (6, 2, 1)]; HB = [(0, 2, 1), (2, 2, 4), (4, 2, 3), (6, 1, 6), (7, 1, 5)]   # 和弦
PHRASES = [(.5, A, HA), (4.5, BB, HB)] + [(t, *((A, HA) if (t - 12.5) % 8 == 0 else (BB, HB))) for t in np.arange(12.5, 36, 4)]
PHRASES += [(36.5, A, HA), (40.5, A, HA), (44.5, BB, HB), (48.5, A, HA), (52.5, BB, HB)]
STOPS = [(9.0, 9.5), (40.0, 40.5)]


def clip(a, e):
    """靜音前收掉，靜音中不發聲"""
    for x, y in STOPS:
        if a < x < e: e = x
        if x <= a < y: return None
    return (a, e - a) if e - a > .05 else None


def sing(fn, ranges, key, g, pan, wet):
    """用某個樂器唱主旋律，只唱 ranges 裡的時間"""
    for t, ev, _ in PHRASES:
        for b, l, d in ev:
            a = t + b * B; c = clip(a, a + l * B)
            if c and any(x <= a + 1e-6 < y for x, y in ranges): S.add(fn(degree(key, d), c[1]), a, g, pan, wet)


def harmony(x, y):
    for t, _, H in PHRASES:
        for b, l, d in H:
            a = max(t + b * B, x); e = min(t + (b + l) * B, y); c = clip(a, e) if e > a else None
            if c: yield a, c[1], d


def root(d): r = degree(K - 24, d); return r - 12 if r > 47 else r


def bass(x, y, g):
    for a, l, d in harmony(x, y): S.low(root(d), a, l + .05, g)


def pulse(x, y, g):
    """低音八分音，推進感"""
    for a, l, d in harmony(x, y):
        for q in range(int(l / .25 + .01)): S.add(stac(root(d) + 12, .2), a + q * .25, g * (1.25 if q % 2 == 0 else .8), 0, .15)


def chords(x, y, g):
    for a, l, d in harmony(x, y): S.pad([m - 12 if m > K + 5 else m for m in triad(K - 12, d)], a, l, g, .04, .18, 2000)


def ostinato(fn, x, y, step, g):
    for a, l, d in harmony(x, y):
        c = sorted(triad(K, d))
        for q in range(int(l / step + .01)): S.add(fn(c[(0, 2, 1, 2)[q % 4]]), a + q * step, g * (1.3 if q % 4 == 0 else .9), .4 * (-1) ** q, .2)


def groove(fn, x, y, pattern, g, pan=0, wet=.25, start=1):
    """2 秒一輪的鼓型，pattern 是 {第幾個十六分音: 力度}；start 小於 1 時從小聲漸強"""
    for a in np.arange(x, y - 1e-6, .125):
        v = pattern.get(int(round((a - .5) / .125)) % 16, 0)
        if v and clip(a, a + .1): S.add(fn(), a, g * v * (start + (1 - start) * (a - x) / (y - x)), pan, wet)


WAR = {0: 1, 4: .55, 6: .7, 8: .9, 12: .6, 14: .75}; BACK = {4: 1, 12: 1}; LIGHT = {0: 1, 6: .55, 8: .75, 14: .45}
EIGHTH = {k: 1 if k % 4 == 0 else .6 for k in range(0, 16, 2)}; ROLL = {k: 1 for k in range(16)}
lute = lambda m, d: pluck(m, max(1.4, d + .6), 1.7)
violin = lambda m, d: strings(m, d + .07, .03, .12, 3200)
fl = lambda m, d: flute(m, d + .04)
horn = lambda m, d: brass(m, d + .04, .03)
short = lambda m: stac(m, .18)
drum = lambda f: lambda: taiko(f)

# 重擊只放在真正的轉折
for t, g in ((0, .9), (5.35, .9), (40.5, 1.0), (48.5, .7), (56.5, 1.1)): S.add(boom(), t, g, 0, .4)
for t in (0, 40.5, 56.5): S.add(anvil(), t, .13, .2, .5)
# 一、劇情：先激昂。4.5–5.35 隊長說話時收住，5.35 齊射全部砸下來
story = [(.5, 4.5), (5.35, 9)]
sing(horn, story, K, .25, -.1, .35); sing(horn, story, K - 12, .2, .15, .35); sing(violin, [(.5, 9)], K + 12, .13, .25, .4)
bass(.5, 9, .24); chords(.5, 9, .055); ostinato(short, .5, 4.5, .25, .09); ostinato(short, 5.5, 9, .125, .075)
groove(drum(56), .5, 4.5, WAR, .6); groove(drum(56), 5.5, 9, WAR, .68)
# 只剩撥弦把旋律開頭彈一遍
for b, l, d in A1: S.add(lute(degree(K, d), l * B), 9.5 + b * B, .42, 0, .6)
# 二、玩法：緩和但有推進，長笛、小提琴慢慢加入
sing(lute, [(12.5, 40)], K, .36, -.1, .35); sing(fl, [(16.5, 20.5), (24.5, 40)], K + 12, .085, .25, .45); sing(violin, [(28.5, 40)], K, .13, -.3, .4)
S.low(38, 11.5, 1.0, .15); bass(12.5, 36.5, .15); bass(36.5, 40, .2); pulse(12.5, 40, .12)
ostinato(lambda m: pluck(m, .6, 1.2), 12.5, 40, .25, .075); chords(20.5, 36.5, .028); chords(36.5, 40, .045)
groove(lambda: frame(92), 11.5, 40, LIGHT, .36); groove(shaker, 16.5, 40, EIGHTH, .045, -.35)
# 蓄力
sing(horn, [(36.5, 40)], K - 12, .15, .1, .35)
groove(drum(56), 36.5, 38.5, WAR, .4, start=.5); groove(drum(60), 38.5, 40, ROLL, .36, start=.35); S.add(riser(2.0), 38.0, .32, 0, .2)
# 三、Boss：最高潮，每 4 秒多一層
boss = [(40.5, 56.5)]
sing(horn, boss, K, .30, -.12, .35); sing(horn, boss, K - 12, .26, .15, .35); sing(violin, boss, K + 12, .17, .25, .4)
bass(40.5, 56.5, .28); chords(40.5, 56.5, .07); pulse(40.5, 56.5, .2); ostinato(short, 40.5, 56.5, .125, .085); groove(drum(54), 40.5, 56.5, WAR, .8)
groove(snare, 44.5, 56.5, BACK, .32, .1); sing(horn, [(48.5, 56.5)], K + 12, .10, 0, .45); sing(violin, [(52.5, 56.5)], K + 24, .07, -.2, .5)
groove(drum(60), 55.5, 56.5, ROLL, .4, start=.5)
# 收尾
for fn, k, g in ((horn, K, .28), (horn, K - 12, .26), (violin, K + 12, .16), (lute, K, .3)): S.add(fn(k, 1.5), 56.5, g, 0, .6)
S.pad((50, 57, 62, 65), 56.5, 1.4, .07, .03, .6, 2200); S.low(38, 56.5, 1.8, .28)

S.render(output(), (40.5, 56), [(0, .84), (8.9, .92), (9.5, 1.2), (11.5, 1.15), (12.5, 1), (36.5, 1), (40, 1.1), (40.5, .98), (52.5, 1.35), (T, 1.35)], STOPS)
