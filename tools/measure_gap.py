"""量「窗口右沿 ↔ 角色左轮廓」的逐行最小空档（CSS px），判据与技能 references/preview-cover.md 一致。

用法：python measure_gap.py <text层.png> <mascot层.png> <desk层.png>
三层都是同一机位 1440×810 @DPR2 的渲染结果。
"""
import sys

import numpy as np
from PIL import Image

text = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(np.int16)
masc = np.asarray(Image.open(sys.argv[2]).convert('RGB')).astype(np.int16)
desk = np.asarray(Image.open(sys.argv[3]).convert('RGB')).astype(np.int16)
DPR = 2

# 文字层：与 desk 差分 → 窗口 ink（含投影）
t_ink = (np.abs(text - desk).max(axis=2) > 26)
# 角色层：与 desk 差分 → 角色 ink（含 drop-shadow）
m_ink = (np.abs(masc - desk).max(axis=2) > 26)
# 去掉 drop-shadow：影子颜色偏蓝底，判据是「与 desk 差 > 26」会连影子一起算。
# 影子在角色右下，所以左轮廓测量不受影响（左轮廓处是角色本体）。

rows = np.where(m_ink.any(axis=1))[0]
print(f'角色 ink 行范围 {rows.min()}..{rows.max()} (CSS y {rows.min()/DPR:.0f}..{rows.max()/DPR:.0f})')
cols = np.where(m_ink.any(axis=0))[0]
print(f'角色 ink 列范围 {cols.min()}..{cols.max()} (CSS x {cols.min()/DPR:.0f}..{cols.max()/DPR:.0f})')
print(f'角色可见高 {(rows.max()-rows.min()+1)/DPR:.1f} CSS px，可见宽 {(cols.max()-cols.min()+1)/DPR:.1f}')

tc = np.where(t_ink.any(axis=0))[0]
tr = np.where(t_ink.any(axis=1))[0]
print(f'窗口 ink 列 {tc.min()}..{tc.max()} (CSS x {tc.min()/DPR:.0f}..{tc.max()/DPR:.0f})，'
      f'行 {tr.min()}..{tr.max()} (CSS y {tr.min()/DPR:.0f}..{tr.max()/DPR:.0f})')

# 逐行：角色最左 ink x − 窗口最右 ink x（只统计两者该行都有 ink 的行）
gaps = []
for y in rows:
    mx = np.where(m_ink[y])[0]
    tx = np.where(t_ink[y])[0]
    if mx.size == 0 or tx.size == 0:
        continue
    gaps.append((float(tx.max()), float(mx.min()), y))
best = min(gaps, key=lambda g: g[1] - g[0])
print(f'最小空档 {(best[1]-best[0])/DPR:.1f} CSS px（y={best[2]/DPR:.0f}）')
# 顶部/底部对齐参考
print(f'角色头顶 CSS y {rows.min()/DPR:.0f}，窗口顶 CSS y {tr.min()/DPR:.0f}，'
      f'差 {(rows.min()-tr.min())/DPR:.0f}')
