#!/usr/bin/env python3
"""
@file gen.py
@description 345 준비 — 캐스팅 · 낚시 시점 · 낚시 화면 그림 · 스프라이트 쌓기 예시 그림(SVG).

사용자 지시(2026-12-02): 기다림 창 모양과 1인칭 그림 방향은 「예시 그림 보고 정하기」 ·
스프라이트 쌓기는 탑다운 필드에도(움직이는 차 · 운항하는 배) · 1인칭 동적 요소(낚싯대 · 찌)도 3D 픽셀로.

  python3.13 tools/cast_mock_345/gen.py docs/mockups/cast_view_345.svg

모든 그림은 코드로 찍은 도트(사각형)다. 글자는 시스템 글꼴(예시 그림이라 글꼴 파일을 싣지 않는다).
스프라이트 쌓기 칸은 실제 알고리즘(단면 회전 → 한 단씩 위로 겹치기)으로 찍는다.
"""
import math
import sys

W = 1280
OUT = []
FONT = "Galmuri11, 'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif"

# 335 UI 토큰(ui/UiTheme.ts)
C = dict(base='#1e2229', raised='#252a34', inset='#14171d', edge='#0c0e12', hi='#3a4250',
         brass='#e5a93b', brassMid='#c9973f', brassDark='#7a5a22', brassLight='#f6d58a',
         ink='#e8e2d4', mute='#9aa3b2', page='#11141a')


def rect(x, y, w, h, fill, extra=''):
    OUT.append(f'<rect x="{x:.0f}" y="{y:.0f}" width="{w:.0f}" height="{h:.0f}" fill="{fill}" {extra}/>')


def text(x, y, s, size=14, fill=C['ink'], weight='normal', anchor='start'):
    s = s.replace('&', '&amp;').replace('<', '&lt;')
    OUT.append(f'<text x="{x}" y="{y}" font-family="{FONT}" font-size="{size}" font-weight="{weight}" '
               f'fill="{fill}" text-anchor="{anchor}">{s}</text>')


class Pix:
    """도트 그리기 — 칸 크기 p(px) · 원점 (ox, oy)"""

    def __init__(self, ox, oy, p):
        self.ox, self.oy, self.p = ox, oy, p

    def px(self, x, y, col, w=1, h=1):
        rect(self.ox + x * self.p, self.oy + y * self.p, w * self.p, h * self.p, col)

    def fill(self, cols, rows, fn):
        """칸마다 색을 정해 한 줄에서 같은 색이 이어지면 한 사각형으로 — 사각형 수를 줄인다"""
        for r in range(rows):
            c = 0
            while c < cols:
                col = fn(c, r)
                e = c + 1
                while e < cols and fn(e, r) == col:
                    e += 1
                if col:
                    self.px(c, r, col, e - c, 1)
                c = e

    def hline(self, x0, x1, y, col):
        self.px(min(x0, x1), y, col, abs(x1 - x0) + 1, 1)


def panel(x, y, w, h, title):
    """창 틀 — 남색 바탕 + 황동 제목 띠(342 규격)"""
    rect(x - 2, y - 2, w + 4, h + 4, C['edge'])
    rect(x, y, w, h, C['base'])
    rect(x, y, w, 2, C['hi'])
    rect(x, y, 4, 22, C['brass'])
    text(x + 12, y + 16, title, 13, C['brassLight'], 'bold')


def mini_window(x, y, w, h, title, alert=False):
    """화면 고정 작은 창(기다림 창) — 테두리 · 제목 한 줄"""
    rect(x - 2, y - 2, w + 4, h + 4, C['brass'] if alert else C['edge'])
    rect(x, y, w, h, C['inset'])
    rect(x, y, w, 14, C['raised'])
    rect(x, y, 3, 14, C['brass'])
    text(x + 7, y + 11, title, 10, C['brassLight'])


# ── 장면 조각들 ─────────────────────────────────────────────

def topdown_scene(x, y, w, h, seed=0):
    """탑다운 방파제 + 바다 — 아래 30%가 상판 · 피복, 위는 바다"""
    p = 4
    g = Pix(x, y, p)
    cols, rows = w // p, h // p
    sea_rows = int(rows * 0.62)

    def col_at(c, r):
        if r < sea_rows:
            n = (c * 7 + r * 13 + seed) % 23
            if (r + c // 5) % 9 == 0 and n % 3 == 0:
                return '#4f93c9'
            return '#2c6aa5' if n else '#3b7fba'
        if r < sea_rows + 4:
            return ['#8d8f93', '#a1a3a6', '#77797d'][(c + r) % 3]
        return '#b9b4a7' if (c + r) % 7 else '#a9a397'
    g.fill(cols, rows, col_at)
    return g, cols, rows, sea_rows


def person(g, cx, cy):
    """탑다운 사람(뒷모습) — 머리 · 몸 · 들고 있는 대"""
    g.px(cx - 1, cy - 5, '#3a2a1d', 3, 2)
    g.px(cx - 2, cy - 3, '#2f5e8c', 5, 4)
    g.px(cx - 2, cy + 1, '#1d2a3a', 2, 2)
    g.px(cx + 1, cy + 1, '#1d2a3a', 2, 2)
    for i in range(10):
        g.px(cx + 2 + i // 3, cy - 4 - i, '#2a2018')


def float_top(g, x, y):
    """탑다운 찌 — 빨간 머리 + 파문"""
    g.px(x - 2, y, '#dfe9f3', 5, 1)
    g.px(x, y - 2, '#dfe9f3', 1, 5)
    g.px(x, y, '#e0453a')


def side_float(g, x, y, sink=0, s=1):
    """옆에서 본 찌(스프라이트 쌓기 느낌 — 빛 · 그늘 두 단)"""
    y = y + sink
    g.px(x, y - 6 * s, '#f3e8d0', 1 * s, 2 * s)        # 안테나
    g.px(x - 1 * s, y - 4 * s, '#e0453a', 3 * s, 3 * s)  # 빨간 머리
    g.px(x - 1 * s, y - 4 * s, '#f07a6a', 1 * s, 3 * s)
    g.px(x - 1 * s, y - 1 * s, '#f6f0e2', 3 * s, 2 * s)  # 흰 몸
    g.px(x + 1 * s, y - 1 * s, '#c8bfa9', 1 * s, 2 * s)


def water_side(g, cols, rows, surf):
    """옆에서 본 수면 — 위 하늘(짙은 남색), 아래 물(층)"""
    def col_at(c, r):
        if r < surf:
            return '#1a2740' if r < surf // 2 else '#22334f'
        if r == surf:
            return '#7fb6dd' if c % 4 else '#a8d2ee'
        d = r - surf
        return '#2a6296' if d < 3 else ('#235582' if d < 7 else '#1c4670')
    g.fill(cols, rows, col_at)


# ── A. 기다림 창 세 가지 ────────────────────────────────────

def section_a(y0):
    text(20, y0, 'A. 기다릴 때 — 탑다운에 남고 찌 · 초릿대를 작은 창으로 본다', 20, C['brassLight'], 'bold')
    text(20, y0 + 24, '셋 중 하나를 고릅니다. 입질이 오면 창 테두리가 황동색으로 깜빡이고, 창이나 [F]를 누르면 1인칭 싸움으로 들어갑니다.', 13, C['mute'])
    opts = [
        ('A1 · 조법 따라 한 창 (추천)', 'float1'),
        ('A2 · 찌 창 + 초릿대 창 둘 다', 'float2'),
        ('A3 · 창 없이 필드 위 확대 말풍선', 'bubble'),
    ]
    py = y0 + 44
    for i, (title, kind) in enumerate(opts):
        px = 20 + i * 420
        panel(px, py, 400, 300, title)
        g, cols, rows, sea = topdown_scene(px + 4, py + 26, 392, 270, seed=i * 5)
        person(g, cols // 2, rows - 10)
        fx, fy = cols // 2 + 6, (sea - 8 if kind == 'bubble' else sea - 26)
        float_top(g, fx, fy)
        for k in range(26):   # 줄
            g.px(cols // 2 + 5 + (k * 1) // 26, rows - 14 - k * (rows - 14 - fy) // 26, '#d8d3c4')
        if kind in ('float1', 'float2'):
            wx, wy = px + 14, py + 36
            mini_window(wx, wy, 132, 92, '찌', alert=(i == 0))
            wg = Pix(wx, wy + 14, 4)
            water_side(wg, 33, 19, 9)
            side_float(wg, 16, 10, sink=1)
            text(wx + 66, wy + 108, '입질 → 테두리 깜빡', 10, C['mute'], anchor='middle')
        if kind == 'float2':
            wx2, wy2 = px + 158, py + 36
            mini_window(wx2, wy2, 132, 92, '초릿대')
            rg = Pix(wx2, wy2 + 14, 4)
            rg.fill(33, 19, lambda c, r: '#1a2740' if r < 12 else '#22334f')
            for k in range(26):   # 휘어지는 초릿대
                bend = (k * k) // 70
                rg.px(4 + k, 15 - k // 3 + bend // 3, '#2a2018')
                rg.px(4 + k, 16 - k // 3 + bend // 3, '#4a3826')
            rg.px(30, 11, '#e0453a')
            for k in range(6):
                rg.px(30, 12 + k, '#d8d3c4')
        if kind == 'bubble':
            bx, by = px + 4 + (fx - 20) * 4, py + 40
            rect(bx - 2, by - 2, 164, 84, C['edge'])
            rect(bx, by, 160, 80, '#f5ecd6')
            for k in range(5):   # 꼬리 — 아래 찌를 가리킨다
                rect(bx + 74 + k * 2, by + 80 + k * 4, 12 - k * 2, 4, '#f5ecd6')
            bg = Pix(bx + 4, by + 4, 4)
            water_side(bg, 38, 18, 9)
            side_float(bg, 19, 10)
    return py + 330


def section_a2(y0):
    text(20, y0, 'A4. 거치대 — 대마다 작은 초릿대 창이 한 줄 (결정됨)', 20, C['brassLight'], 'bold')
    text(20, y0 + 24, '걸어 다녀도 보입니다. 입질 온 대의 창이 흔들리고, 그 대 앞에서 [F]를 누르면 1인칭 싸움. 배 · 갯바위도 같은 규칙입니다.', 13, C['mute'])
    py = y0 + 44
    panel(20, py, 1240, 230, '원투 거치대 세 대')
    g, cols, rows, sea = topdown_scene(24, py + 26, 1232, 200, seed=3)
    for n, cx in enumerate((60, 110, 160)):
        g.px(cx - 1, rows - 14, '#5a5f66', 3, 3)       # 삼발이
        for k in range(16):
            g.px(cx + k // 6, rows - 15 - k, '#2a2018')
        for k in range(30):
            g.px(cx + 2 + k // 10, rows - 30 - k * 2 // 3, '#d8d3c4')
        text(24 + cx * 4, py + 26 + (rows - 8) * 4, str(n + 1), 13, C['brassLight'], 'bold', 'middle')
    person(g, 215, rows - 10)
    for n in range(3):
        wx, wy = 860 + n * 128, py + 34
        alert = n == 1
        mini_window(wx, wy, 116, 86, f'거치대 {n + 1}', alert)
        rg = Pix(wx, wy + 14, 4)
        rg.fill(29, 18, lambda c, r: '#1a2740' if r < 11 else '#22334f')
        bend = 6 if alert else 1
        for k in range(24):
            rg.px(3 + k, 14 - k // 3 + (k * k * bend) // 900, '#2a2018')
        rg.px(26, 7 + bend, '#e0453a')
        if alert:
            text(wx + 58, wy + 104, '까딱 · 까딱', 11, C['brass'], 'bold', 'middle')
    return py + 260


# ── B. 1인칭 그림 방향 ─────────────────────────────────────

def fp_base(g, cols, rows, horizon, sky=('#16233a', '#1d2d48', '#26395a'), sea=('#2a6296', '#235582', '#1c4670')):
    def col_at(c, r):
        if r < horizon:
            if (r * 7 + c * 3) % 97 == 0 and r < horizon // 2:
                return '#c9d6e8'
            return sky[r * 3 // horizon]
        d = r - horizon
        if (c + d * 3) % (9 + d // 3) == 0:
            return '#3d7db4'
        return sea[0 if d < 6 else (1 if d < 16 else 2)]
    g.fill(cols, rows, col_at)


def rod_thick(g, x0, y0, x1, y1, tension=0.0):
    """두께 있는 도트 선 — 마디마다 빛 · 몸 · 그늘 세 단(3D 픽셀 느낌)"""
    n = max(abs(x1 - x0), abs(y1 - y0))
    for i in range(n + 1):
        t = i / n
        bend = math.sin(t * math.pi) * tension
        x = round(x0 + (x1 - x0) * t)
        y = round(y0 + (y1 - y0) * t + bend)
        thick = 3 if t < 0.35 else (2 if t < 0.75 else 1)
        g.px(x, y - 1, '#6a5238', 1, 1)
        g.px(x, y, '#3a2a1d', 1, thick)
        g.px(x, y + thick, '#1c140d', 1, 1)
    return x1, round(y1)


def hands_reel(g, x, y):
    g.px(x, y, '#2b2f36', 10, 6)          # 릴 몸
    g.px(x + 1, y + 1, '#4a5260', 4, 2)
    g.px(x + 10, y + 2, '#8c939e', 4, 2)  # 핸들
    g.px(x - 6, y + 4, '#c9946b', 7, 5)   # 손
    g.px(x - 6, y + 4, '#e0b08a', 7, 1)
    g.px(x + 12, y + 4, '#c9946b', 6, 5)


def section_b(y0):
    text(20, y0, 'B. 1인칭 싸움 화면 — 그림 방향 셋 (같은 도트 규격 · 남색 + 황동 창)', 20, C['brassLight'], 'bold')
    text(20, y0 + 24, '셋 모두 찌 · 루어 · 튀는 물고기 = 스프라이트 쌓기, 낚싯대 · 줄 = 마디마다 빛 · 그늘이 있는 두께 있는 도트 선, 손 · 릴 = 각도별 도트입니다.', 13, C['mute'])
    py = y0 + 44
    titles = ['B1 · 같은 도트 규격으로 다시', 'B2 · 그 자리 풍경까지(속초 방파제)', 'B3 · 물속을 주인공으로']
    for i, t in enumerate(titles):
        px = 20 + i * 420
        panel(px, py, 400, 320, t)
        p = 4
        cols, rows = 98, 72
        g = Pix(px + 4, py + 26, p)
        horizon = 28 if i < 2 else 16
        fp_base(g, cols, rows, horizon)
        if i == 1:
            for c in range(cols):   # 설악산 능선
                hgt = int(6 + 4 * math.sin(c / 7) + 3 * math.sin(c / 3.1))
                for r in range(horizon - hgt, horizon):
                    g.px(c, r, '#2c3c55' if r > horizon - hgt + 1 else '#4a5d7a')
            for r in range(10, horizon + 6):   # 빨간 등대
                g.px(10, r, '#c8463c', 3, 1)
                if r % 4 == 0:
                    g.px(10, r, '#f2ece0', 3, 1)
            g.px(9, 9, '#3a3f47', 5, 1)
            for k in range(7):   # 앞쪽 테트라포드
                tx, ty = 2 + k * 7, rows - 8 - (k % 2) * 3
                g.px(tx, ty, '#8d8f93', 5, 3)
                g.px(tx + 1, ty - 2, '#a6a8ac', 3, 2)
                g.px(tx, ty + 3, '#6c6e72', 5, 1)
        if i == 2:
            for r in range(horizon + 1, rows):   # 물속 단면
                d = r - horizon
                g.px(0, r, '#1f5a8a' if d < 15 else ('#184a74' if d < 35 else '#123a5c'), cols, 1)
            for c in range(cols):   # 바닥 · 바위
                hb = rows - 6 - int(3 * math.sin(c / 5) + 2 * math.sin(c / 2.3))
                for r in range(hb, rows):
                    g.px(c, r, '#5b5240' if r > hb else '#7a6d52')
            for k in range(6):   # 해초
                sx = 8 + k * 15
                for r in range(10):
                    g.px(sx + (r // 3) % 2, rows - 8 - r, '#2f7a4a')
            for k in range(9):   # 무리
                fx, fy = 50 + (k * 7) % 22, 38 + (k * 5) % 12
                g.px(fx, fy, '#9fb6c8', 3, 1)
                g.px(fx + 3, fy, '#c6d6e2')
            for k in range(20):   # 밑밥 띠
                g.px(30 + (k * 3) % 14, horizon + 3 + k, '#d9b38c')
            for r in range(horizon, rows - 12):   # 채비 줄
                g.px(46, r, '#d8d3c4')
            g.px(45, rows - 13, '#5a5f66', 3, 2)   # 봉돌
        # 찌(스프라이트 쌓기) · 낚싯대(두께 있는 도트 선)
        fxx = 44
        fyy = horizon + 2 if i == 2 else horizon + 14
        side_float(g, fxx, fyy, s=2)
        tipx, tipy = rod_thick(g, cols - 6, rows - 4, 60, 14 if i < 2 else 6, tension=3.0)
        for k in range(1, 40):   # 줄
            t = k / 40
            g.px(round(tipx + (fxx - tipx) * t), round(tipy + (fyy - 12 - tipy) * t + math.sin(t * math.pi) * 3), '#e6e1d3')
        hands_reel(g, cols - 18, rows - 10)
        # 게이지(창 규격)
        rect(px + 14, py + 40, 110, 12, C['edge'])
        rect(px + 15, py + 41, 70, 10, '#52b788')
        rect(px + 15, py + 41, 108, 2, C['hi'])
        text(px + 130, py + 50, '텐션', 10, C['mute'])
    return py + 350


# ── C. 스프라이트 쌓기 ──────────────────────────────────────

def boat_slices():
    """작은 어선 단면 10장(아래 → 위) — 각 칸 16 × 8"""
    S = []
    def blank():
        return [[None] * 16 for _ in range(8)]
    hull_cols = ['#3a5a7a', '#45698c', '#4f78a0', '#e8e2d4', '#e8e2d4', '#e8e2d4']
    for k in range(6):   # 선체(위로 갈수록 넓게)
        s = blank()
        inset = max(0, 3 - k)
        for y in range(1 + (k == 0), 7 - (k == 0)):
            for x in range(1 + inset, 15 - (inset // 2)):
                nose = x > 12 and abs(y - 3.5) > (15 - x) * 1.2
                if not nose:
                    s[y][x] = hull_cols[k] if not (k >= 3 and (y in (1, 6) or x in (1 + inset,))) else '#c43c32'
        S.append(s)
    for k in range(3):   # 조타실
        s = blank()
        for y in range(2, 6):
            for x in range(4, 9):
                s[y][x] = '#f2ece0' if k < 2 else '#5d8fb8'
        if k == 1:
            s[2][8] = s[3][8] = '#7fb6dd'
        S.append(s)
    s = blank()   # 지붕 · 안테나
    for y in range(2, 6):
        for x in range(3, 10):
            s[y][x] = '#c43c32'
    s[3][5] = '#2b2f36'
    S.append(s)
    return S


def car_slices():
    S = []
    def blank():
        return [[None] * 14 for _ in range(8)]
    for k in range(5):
        s = blank()
        for y in range(1, 7):
            for x in range(1, 13):
                if k == 0:
                    if (x in (2, 3, 10, 11)) and y in (1, 6):
                        s[y][x] = '#1a1c20'
                    continue
                if k >= 3 and not (3 <= x <= 9):
                    continue
                if k == 3:
                    s[y][x] = '#7fb6dd' if x in (3, 9) else '#2f6db0'
                elif k == 4:
                    s[y][x] = '#2f6db0'
                else:
                    s[y][x] = '#3c82c8' if k == 1 else '#2f6db0'
        S.append(s)
    return S


def draw_stack(cx, cy, slices, ang_deg, p=3, lift=1):
    """단면을 돌려 한 단씩 위로 겹쳐 그린다 — 실제 스프라이트 쌓기"""
    a = math.radians(ang_deg)
    ca, sa = math.cos(a), math.sin(a)
    h, w = len(slices[0]), len(slices[0][0])
    R = int(math.hypot(w, h) / 2) + 1
    for i, s in enumerate(slices):
        for oy in range(-R, R + 1):
            for ox in range(-R, R + 1):
                sx = ox * ca + oy * sa + w / 2
                sy = -ox * sa + oy * ca + h / 2
                ix, iy = int(math.floor(sx)), int(math.floor(sy))
                if 0 <= ix < w and 0 <= iy < h and s[iy][ix]:
                    rect(cx + ox * p, cy + oy * p - i * lift * p, p, p, s[iy][ix])


def section_c(y0):
    text(20, y0, 'C. 스프라이트 쌓기 — 가로 단면을 위로 겹쳐 어느 각도로 돌아도 입체', 20, C['brassLight'], 'bold')
    text(20, y0 + 24, '왼쪽 = 단면 그림(아래 → 위). 오른쪽 = 같은 단면을 돌려 겹친 결과(코드로 계산). 각도마다 미리 구워 두면 화면에 수백 대가 있어도 가볍습니다.', 13, C['mute'])
    py = y0 + 44
    panel(20, py, 1240, 210, '운항하는 배 — 단면 10장')
    sl = boat_slices()
    for i, s in enumerate(sl):
        g = Pix(40 + i * 40, py + 40, 2)
        for y, row in enumerate(s):
            for x, col in enumerate(row):
                if col:
                    g.px(x, y, col)
        text(40 + i * 40 + 16, py + 70, str(i + 1), 10, C['mute'], anchor='middle')
    rect(470, py + 28, 780, 172, '#2c6aa5')
    for k, ang in enumerate((0, 35, 80, 135, 200, 290)):
        cx = 530 + k * 125
        for w in range(6):   # 배 뒤 물결
            rect(cx - 20 - w * 6, py + 150 + (w % 2) * 4, 10, 3, '#4f93c9')
        draw_stack(cx, py + 140, sl, ang, p=3, lift=1)
        text(cx, py + 192, f'{ang}°', 11, C['ink'], anchor='middle')
    py2 = py + 236
    panel(20, py2, 1240, 180, '움직이는 차 — 단면 5장 · 길 따라 아무 각도')
    cs = car_slices()
    for i, s in enumerate(cs):
        g = Pix(40 + i * 40, py2 + 40, 2)
        for y, row in enumerate(s):
            for x, col in enumerate(row):
                if col:
                    g.px(x, y, col)
    rect(300, py2 + 28, 950, 144, '#3b3f46')
    for k in range(18):
        rect(310 + k * 52, py2 + 98, 26, 4, '#e9c46a')
    for k, ang in enumerate((0, 20, 45, 70, 90, 135, 180)):
        draw_stack(360 + k * 130, py2 + 110, cs, ang, p=3, lift=1)
        text(360 + k * 130, py2 + 160, f'{ang}°', 11, C['ink'], anchor='middle')
    return py2 + 200


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else 'cast_view_345.svg'
    rect(0, 0, W, 2000, C['page'])
    text(20, 36, '345 예시 — 기다림 창 · 1인칭 그림 방향 · 스프라이트 쌓기', 26, C['brass'], 'bold')
    text(20, 60, '모두 코드로 찍은 예시 도트입니다. 실제 게임 화면의 크기 · 색은 335 UI 토큰을 따릅니다.', 13, C['mute'])
    y = section_a(100)
    y = section_a2(y + 10)
    y = section_b(y + 10)
    y = section_c(y + 10)
    H = y + 30
    OUT[0] = f'<rect x="0" y="0" width="{W}" height="{H}" fill="{C["page"]}"/>'
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" '
           f'shape-rendering="crispEdges">\n' + '\n'.join(OUT) + '\n</svg>\n')
    with open(out, 'w', encoding='utf-8') as f:
        f.write(svg)
    print(f'{out} — {W}×{H} · 사각형 {len(OUT)}')


if __name__ == '__main__':
    main()
