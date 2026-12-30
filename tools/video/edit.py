"""剪接：讀專案檔，把鏡頭、字卡、遊戲音效與配樂合成影片。平常由 node tools/video.mjs cut 呼叫。
用法：python edit.py 專案.json 成品.mp4 [--draft]。格式見 docs/video.md。"""
import json, os, re, shutil, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np

HERE = Path(__file__).parent
WORK = Path(os.environ.get('VIDEO_WORK', HERE.parents[1] / '.video'))
SR, FPS, W, H = 48000, 60, 1080, 1920
LUFS, PEAK, LIMIT_MB = -14.0, 0.63, 50
# 調色：遊戲畫面在手機上偏暗，各種場景各提亮一些
LOOKS = {
    'none': '', 'soft': 'eq=gamma=1.12:contrast=1.05:saturation=1.1', 'action': 'eq=gamma=1.13:contrast=1.07:saturation=1.18',
    'air': 'eq=gamma=1.18:contrast=1.1:saturation=1.22', 'dark': 'eq=gamma=1.42:contrast=1.08:saturation=1.15',
    'play': 'eq=gamma=1.28:contrast=1.06:saturation=1.15', 'ai': 'eq=gamma=1.15:contrast=1.04:saturation=1.1',
    'ui': 'eq=gamma=1.12:contrast=1.04:saturation=1.08,scale=848:1256,pad=1080:1920:116:450:color=0x0b0d0b',
}


def run(cmd):
    r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True, encoding='utf8', errors='replace')
    if r.returncode: sys.exit(f'{cmd[0]} 失敗：\n{r.stderr[-3000:]}')
    return r.stderr


def cells(n):
    """分割畫面的位置：兩欄，單數時最後一格佔滿整列"""
    h = H // ((n + 1) // 2)
    return [(i % 2 * W // 2, i // 2 * h, W if n % 2 and i == n - 1 else W // 2, h) for i in range(n)]


def parts(c):
    """一段畫面用到的鏡頭：[(名稱, 起點秒)]"""
    return [(s['shot'], s.get('from', 0)) for s in c['split']] if 'split' in c else [(c['shot'], c.get('from', 0))] if 'shot' in c else []


def segment(p, i, caps, out, codec, draft):
    """輸出第 i 段畫面，疊上這段時間內的字卡。濾鏡裡的 t 是整部影片的時間"""
    c = p['clips'][i]; at = c['at']; k = round(c['end'] * FPS) - round(at * FPS); sec = k / FPS; inp, f, n = [], [], 0

    def add(*a):
        nonlocal n
        inp.extend(a); n += 1
        return n - 1
    trim = lambda t: f'trim=start_frame={round(t * FPS)},setpts=PTS-STARTPTS,trim=end_frame={k},tpad=stop={k}:stop_mode=clone,trim=end_frame={k},setpts=N/{FPS}/TB'
    look = LOOKS.get(c.get('look', 'none'), c.get('look')); tail = [look] if look else []
    if c.get('flash'): tail.append('fade=in:0:9:color=white')
    if c.get('fadeOut'): tail.append(f"fade=out:st={sec - c['fadeOut']:.4f}:d={c['fadeOut']}")
    tail = ','.join(tail + ['format=yuv420p', 'setsar=1', f'fps={FPS}', f'setpts=PTS+{at}/TB'])
    src = parts(c)
    if not src: f.append(f"[{add('-f', 'lavfi', '-t', sec, '-i', f'color=black:s={W}x{H}:r={FPS}')}:v]{tail}[b0]")
    elif len(src) == 1: f.append(f"[{add('-i', WORK / 'shots' / f'{src[0][0]}.mp4')}:v]{trim(src[0][1])},{tail}[b0]")
    else:
        # 第一格擴成整張畫布當底，不要用 color 產生底色：多個來源同時結束時 FFmpeg 會卡住並吃光記憶體
        for q, ((name, t), (x, y, w, h)) in enumerate(zip(src, cells(len(src)))):
            j = add('-i', WORK / 'shots' / f'{name}.mp4'); st = q * .125   # 每格晚 1/8 秒跳出來
            f.append(f'[{j}:v]{trim(t)},scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos,crop={w}:{h},fade=in:st={st}:d=0.12:color=white' + (f',pad={W}:{H}:{x}:{y}:color=0x0b0d0b[s1]' if q == 0 else f'[c{q}]'))
            if q: f.append(f"[s{q}][c{q}]overlay={x}:{y}:enable='gte(t,{st})'[s{q + 1}]")
        f.append(f'[s{len(src)}]{tail}[b0]')
    b = 0
    for q, cap in enumerate(p.get('captions', [])):
        a, e = cap['at'], cap['end']; d = e - a
        if e <= at + 1e-6 or a >= c['end'] - 1e-6: continue
        img = lambda z, dur=d: add('-loop', 1, '-framerate', FPS, '-t', f'{dur:.4f}', '-i', caps / f'{q}_{z}.png')

        def over(j, fx='', pos='0:0'):
            nonlocal b
            f.append(f"[{j}:v]format=rgba,{fx}setpts=PTS+{a}/TB[k{b}];[b{b}][k{b}]overlay={pos}:eof_action=repeat:enable='between(t,{a},{e - .001:.4f})'[b{b + 1}]"); b += 1
        if cap['type'] == 'invert':
            lut = ':'.join(f"{ch}='clip((val-128)*1.5+178,0,255)'" for ch in 'rgb')
            f.append(f"[b{b}]split[x{b}][y{b}];[y{b}]negate,format=gbrp,lutrgb={lut}[n{b}];[{img(0, sec)}:v]format=rgba,alphaextract,setpts=PTS+{at}/TB[m{b}]")
            f.append(f"[n{b}][m{b}]alphamerge[i{b}];[x{b}][i{b}]overlay=0:0:enable='between(t,{a},{e - .001:.4f})'[b{b + 1}]"); b += 1
        elif cap['type'] == 'title':   # 兩半從左右滑入
            over(img(0))
            for z, side in ((1, 92), (2, -92)): over(img(z), 'fade=in:st=0:d=0.15:alpha=1,', f"x='{side}*pow(1-min(1,(t-{a})/0.4),3)':y=0")
        elif cap.get('still', cap['type'] in ('split', 'band', 'count')): over(img(0))   # 直接出現
        else:   # 淡入並往上滑一點
            z = .12 if d < 1.3 else .22
            over(img(0), f'fade=in:st=0:d={z}:alpha=1,fade=out:st={d - .12:.3f}:d=0.12:alpha=1,', f"x=0:y='18*pow(1-min(1,(t-{a})/0.3),3)'")
    f.append(f"[b{b}]setpts=PTS-{at}/TB{',scale=540:960' if draft else ''}[out]")
    # 不用 B 幀：各段直接相接時，B 幀會讓時間戳記逐段錯開
    run(['ffmpeg', '-v', 'error', '-y', *inp, '-filter_complex', ';'.join(f), '-map', '[out]', '-frames:v', k, '-r', FPS, *codec, '-bf', 0, '-video_track_timescale', 60000, '-pix_fmt', 'yuv420p', '-color_range', 'tv', out])


def click(up):
    """介面畫面沒有滑鼠聲，照鏡頭記下的點擊時間補上"""
    t = np.arange(int(.05 * SR)) / SR
    x = (np.sin(2 * np.pi * (1500 if up else 950) * t) * .5 + np.random.default_rng(1).standard_normal(len(t)) * .35) * np.exp(-t * (130 if up else 85))
    return np.stack([x, x], 1) * (.10 if up else .26)


def music(p, n):
    """配樂可以是 .py（執行後輸出 wav）或任何 ffmpeg 讀得懂的音檔；相對路徑先找 tools/video/music/，再找 .video/music/"""
    m = p.get('music')
    if not m: return np.zeros((n, 2))
    src = next((q for q in (Path(m['file']), HERE / 'music' / m['file'], WORK / 'music' / m['file']) if q.exists()), None)
    if not src: sys.exit(f"找不到配樂 {m['file']}")
    if src.suffix == '.py':
        out = WORK / 'music' / (src.stem + '.wav')
        if not out.exists() or out.stat().st_mtime < max(src.stat().st_mtime, (HERE / 'music/synth.py').stat().st_mtime): run([sys.executable, src, out])
        src = out
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(m.get('from', 0)), '-i', str(src), '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, '<f4').reshape(-1, 2)[:n]
    return np.pad(x, ((0, n - len(x)), (0, 0))) * m.get('volume', .8)


def audio(p, out):
    n = int(p['duration'] * SR); g = np.zeros((n, 2)); clicks = {True: click(True), False: click(False)}
    for c in p['clips']:
        src, vol, i, sec = parts(c), c.get('volume', 0), int(c['at'] * SR), c['end'] - c['at']
        for q, (name, t) in enumerate(src):
            f32, tail, skip = WORK / 'shots' / f'{name}.f32', int(.25 * SR), int(q * .125 * SR)
            if vol and f32.exists():
                x = np.fromfile(f32, '<f4').reshape(-1, 2)[int(t * SR):int((t + sec) * SR) + tail].copy()
                if len(x) > tail:
                    x[:skip] = 0; r = int(.004 * SR); x[skip:skip + r] *= np.linspace(0, 1, r)[:, None]; x[-tail:] *= np.linspace(1, 0, tail)[:, None]
                    x = x[:n - i]; pk = np.percentile(np.abs(x), 99.9) + 1e-6
                    g[i:i + len(x)] += x * vol * min(3.5, .55 / pk) / len(src) ** .5   # 每段音效拉到差不多大聲
            log = WORK / 'shots' / f'{name}.json'
            if c.get('clicks') and log.exists():
                d = json.loads(log.read_text('utf8'))
                for kind, at in re.findall(r'"(down|up) ([\d.]+)"', json.dumps(d['notes'])):
                    k = float(at) - d['from'] - t
                    if 0 <= k < sec - .05:
                        s = clicks[kind == 'up']; j = i + int(k * SR); s = s[:n - j]; g[j:j + len(s)] += s
    # 音效響的時候配樂讓一點
    w = SR // 2; a = np.cumsum(np.concatenate([np.zeros(w // 2 + 1), np.abs(g).max(1), np.zeros(w // 2)])); level = (a[w:] - a[:-w])[:n] / w
    x = music(p, n) * (1 - .22 * np.clip(level / .08, 0, 1))[:, None] + g
    (np.tanh(x * 1.15) * .92).astype('<f4').tofile(out)


def loud(path, *fmt):
    """（整體響度 LUFS, 真實峰值 dBFS）"""
    s = run(['ffmpeg', '-hide_banner', '-nostats', *fmt, '-i', path, '-vn', '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'])
    return float(re.findall(r'I:\s+(-?[\d.]+) LUFS', s)[-1]), float(re.findall(r'Peak:\s+(-?[\d.]+|-inf) dBFS', s)[-1])


def check(p):
    t = 0
    for i, c in enumerate(p['clips']):
        if abs(c['at'] - t) > .5 / FPS: sys.exit(f"第 {i + 1} 段從 {c['at']} 秒開始，但前一段在 {t} 秒結束")
        t = c['end']
    if abs(t - p['duration']) > .5 / FPS: sys.exit(f"最後一段在 {t} 秒結束，和 duration {p['duration']} 不同")
    miss = sorted({s for c in p['clips'] for s, _ in parts(c) if not (WORK / 'shots' / f'{s}.mp4').exists()})
    if miss: sys.exit(f"缺少鏡頭：{'、'.join(miss)}。先執行 node tools/video.mjs footage <專案>")


def compress(out):
    """用 wkt 壓到 50MB 以下（說明見 docs/video.md）。重新編碼可能讓聲音峰值超過 0，那時換上另外編好的聲音"""
    if out.stat().st_size < LIMIT_MB * 1e6: return print(f'{out.name} 已小於 {LIMIT_MB}MB，不另外壓縮')
    wkt = shutil.which('wkt')
    if not wkt: return print('找不到 wkt，沒有做壓縮版')
    small = out.with_name(out.stem + '_compressed.mp4')
    run([wkt, '--no-tui', 'compress', out, '--max-size', f'{LIMIT_MB}MB', '--force'])
    if loud(small)[1] > -1:
        tmp = small.with_suffix('.tmp.mp4')
        run(['ffmpeg', '-v', 'error', '-y', '-i', small, '-i', out, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-af', 'volume=-0.5dB', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', tmp]); tmp.replace(small)
    report(small)


def report(path):
    i, peak = loud(path); print(f'{path}（{path.stat().st_size / 1e6:.1f} MB，{i} LUFS，峰值 {peak} dBFS）' + ('　注意：峰值超過 0，可能破音' if peak > 0 else ''))


def main():
    file, out, draft = Path(sys.argv[1]), Path(sys.argv[2]), '--draft' in sys.argv
    p = json.loads(file.read_text('utf8')); check(p); out.parent.mkdir(parents=True, exist_ok=True)
    if out.exists() and out.parent != WORK / 'out': sys.exit(f'{out} 已存在，換個檔名')
    mix = WORK / 'out' / f'{file.stem}.f32'; raw = ['-f', 'f32le', '-ar', SR, '-ac', 2]; audio(p, mix)
    gain = LUFS - loud(mix, *raw)[0]
    nv = not draft and subprocess.run('ffmpeg -v error -f lavfi -i color=s=256x256:d=0.1 -c:v h264_nvenc -f null -', shell=True, capture_output=True).returncode == 0
    codec = ['-c:v', 'h264_nvenc', '-preset', 'p6', '-rc', 'vbr', '-cq', 18, '-b:v', '14M', '-maxrate', '24M', '-bufsize', '40M'] if nv else ['-c:v', 'libx264', '-preset', 'ultrafast' if draft else 'medium', '-crf', 26 if draft else 17]
    tmp = WORK / 'out' / f'{file.stem}_parts'; tmp.mkdir(exist_ok=True); caps = WORK / 'captions' / file.stem; n = len(p['clips'])
    with ThreadPoolExecutor(3) as pool: list(pool.map(lambda i: segment(p, i, caps, tmp / f'{i:03}.mp4', codec, draft), range(n)))
    (tmp / 'list.txt').write_text(''.join(f"file '{i:03}.mp4'\n" for i in range(n)), 'utf8')
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', 0, '-i', tmp / 'list.txt', *raw, '-i', mix, '-map', '0:v', '-map', '1:a', '-c:v', 'copy',
         '-af', f'volume={gain:.2f}dB,aresample=192000,alimiter=limit={PEAK}:level=false:attack=2:release=80', '-ar', SR,
         '-c:a', 'aac', '-b:a', '256k', '-t', p['duration'], '-movflags', '+faststart', out])
    shutil.rmtree(tmp); mix.unlink()
    report(out)
    if not draft: compress(out)


main()
