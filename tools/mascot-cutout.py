# 从「白底 / 棋盘格底」的角色图抠出透明 PNG（主题封面素材）。
#
# 源图两种常见形态，判据不同，别混：
#   · 白底（纸色 ≥ 250）：从四边泛洪拿「近白且低饱和」的区域，靠角色自带的黑描边当墙。
#   · 棋盘格底（两档灰交替，如 194/241）：**绝不能**用「浅色 = 背景」——浅档与浅色头发撞色，
#     描边被 JPEG 压糊一处，泛洪就灌进头发内部，发梢整块消失（踩过三次）。
#     改用 24px 周期的自相关：背景区 d(x)·d(x+12) 的相关性 ≈ +365，角色内部为负值（实测
#     头发 −759 / 白衫 −1571 / 袜子 −229），因此不需要颜色阈值也不会误伤。
#
# 用法：
#   uv run --with pillow --with numpy --with scipy python tools/mascot-cutout.py <源图> <输出.png> [ch] [dpr]
#   可选 --mode=checker|white 强制指定判据（默认按四角亮度自动判别）。
import sys

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

args = [x for x in sys.argv[1:] if not x.startswith('--')]
opts = {x.split('=')[0][2:]: x.split('=')[1] for x in sys.argv[1:] if x.startswith('--') and '=' in x}
SRC, OUT = args[0], args[1]
DISPLAY_H = int(args[2]) if len(args) > 2 else 750
DPR = int(args[3]) if len(args) > 3 else 2
MODE = opts.get('mode', 'auto')


def corners(a, size=140):
    return np.concatenate([
        a[:size, :size].reshape(-1, 3), a[:size, -size:].reshape(-1, 3),
        a[-size:, :size].reshape(-1, 3), a[-size:, -size:].reshape(-1, 3),
    ])


im = Image.open(SRC).convert('RGB')
a0 = np.asarray(im).astype(np.int16)
paper = float(np.median(corners(a0).mean(axis=1)))
# 1px 画框：社交/相册另存常带一圈深边，先削掉（最多 3px）
for _ in range(3):
    edges = [a0[0, :, :], a0[-1, :, :], a0[:, 0, :], a0[:, -1, :]]
    if all(abs(float(e.mean()) - paper) < 28 for e in edges):
        break
    im = im.crop((1, 1, im.width - 1, im.height - 1))
    a0 = np.asarray(im).astype(np.int16)

a = a0
mean = a.mean(axis=2)
sat = a.max(axis=2) - a.min(axis=2)
H, W = mean.shape

# 四角颜色的极差 → 判断是不是棋盘格
cpx = corners(a)
lum = cpx.mean(axis=1)
spread = float(np.percentile(lum, 92) - np.percentile(lum, 8))
if MODE == 'auto':
    MODE = 'checker' if spread > 18 else 'white'
print(f'四角亮度极差 {spread:.0f} → 判据 {MODE}')

if MODE == 'white':
    cand = (mean >= 232) & (sat <= 26)
    seed = np.zeros_like(cand)
    seed[0, :] = cand[0, :]
    seed[-1, :] = cand[-1, :]
    seed[:, 0] = cand[:, 0]
    seed[:, -1] = cand[:, -1]
    bg = ndimage.binary_propagation(seed, mask=cand)
    bg = ndimage.binary_fill_holes(bg)
else:
    # 棋盘格：周期自相关。先估周期（24px 用 lag=半周期）
    d = mean - ndimage.uniform_filter(mean, 25)

    def shifted(x, dy, dx):
        y = np.zeros_like(x)
        y[dy:, dx:] = x[:x.shape[0] - dy, :x.shape[1] - dx]
        return y

    # 试几个 lag，取「背景区响应最大」的那个
    best = None
    for lag in (8, 10, 12, 14, 16):
        c = ndimage.uniform_filter(d * shifted(d, lag, lag), 25)
        score = float(np.median(c[:160, :160]))
        if best is None or score > best[1]:
            best = (lag, score, c)
    lag, score, corr = best
    print(f'棋盘格 lag={lag} 背景响应 {score:.0f}')
    bg = corr > max(60.0, score * 0.35)
    bg = ndimage.binary_closing(bg, structure=np.ones((7, 7)))
    bg = ndimage.binary_fill_holes(bg)

print(f'底色占比 {100 * bg.mean():.1f}%')

# 前景：非背景，只留最大连通域
alpha = ~bg
lab, n = ndimage.label(alpha)
sizes = ndimage.sum(np.ones_like(lab), lab, index=range(1, n + 1))
main = int(np.argmax(sizes)) + 1
print(f'前景 {n} 块，保留最大 {int(sizes[main - 1])} 像素')
alpha = lab == main

# 边缘：收 1px 去掉描边外的浅灰毛边，再羽化
alpha = ndimage.binary_erosion(alpha, iterations=1)
al = Image.fromarray((alpha * 255).astype(np.uint8), 'L').filter(ImageFilter.GaussianBlur(0.9))
al = al.point(lambda v: 0 if v < 45 else (255 if v > 200 else int((v - 45) * 255 / 155)))
out = Image.merge('RGBA', (im.getchannel('R'), im.getchannel('G'), im.getchannel('B'), al))
out = out.crop(out.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox())

# 缩到「显示高 × DPR」
target_h = DISPLAY_H * DPR
scale = target_h / out.height
out = out.resize((max(1, round(out.width * scale)), target_h), Image.LANCZOS)
out.save(OUT, optimize=True)

# 自检：内部不许有洞（洞 = 头发被吃掉 / 围巾被穿透）
chk = np.asarray(out.getchannel('A'))
h2, w2 = chk.shape
fg = chk > 10
holes = int((ndimage.binary_fill_holes(fg) & ~fg).sum())
print(f'内容 {out.size[0]}x{out.size[1]} 宽高比 {out.width / out.height:.3f}')
print(f'  内部空洞 {holes} 像素（1000 以下 = 只有文字/发饰镂空，正常）')
for tag, (x, y) in {'头顶': (int(w2 * .62), 2), '脸': (int(w2 * .55), int(h2 * .22)),
                    '左上': (3, 3), '右上': (w2 - 4, 3), '左下': (3, h2 - 4), '右下': (w2 - 4, h2 - 4)}.items():
    print(f'  {tag} alpha={int(chk[y, x])}')
