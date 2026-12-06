"""القلم الكاتب — بايثون (OpenCV + Pillow).

يقرأ رأس تبويب «البيانات الشخصية والمهنية» assets/t-profile.webp ويصنع:
  assets/t-profile-nopen.webp  الرأس بلا القلم (يرسمه المتصفح حيًّا)
  assets/pen-barrel.png        جسم القلم أفقيًّا: الحلقة الذهبية عند x=0 والطرف عند اليمين
  assets/pen-cap.png           غطاء القلم أفقيًّا: الحلقة عند x=0 والمشبك عند اليمين
  assets/pen-ink.png           «هدى» بخط النسخ مائلة مع الورقة، بحبر أزرق داكن
  assets/pen.json              مواضع القلم والغطاء، ومسار الكتابة ونصف عرض الخط عند كل نقطة

التشغيل:  python tools/pen_layers.py
"""
import json
import math
import os
import sys

import arabic_reshaper
import cv2
import numpy as np
from bidi.algorithm import get_display
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, 'assets')
WORD = 'هدى'
FONT = 'C:/Windows/Fonts/DTNASKH0.TTF'  # DecoType Naskh

# نقاط القلم في الصورة الأصلية (1800×580): طرف الجسم، الحلقة الذهبية، طرف الغطاء
P_END, P_BAND, P_CAP = (570, 520), (685, 392), (771, 311)
HALF_W = 17  # نصف عرض القلم
# الورقة: مركز الكتابة وميلها (حافتها السفلى من (280,410) إلى (735,245))
TEXT_C, TEXT_ANGLE, TEXT_W = (452, 222), -19.9, 250
INK = (24, 36, 74)  # أزرق حبر داكن


def read(name):
    img = cv2.imdecode(np.fromfile(os.path.join(A, name), np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        sys.exit(f'تعذّرت قراءة {name}')
    return img


def write(name, img, *params):
    ok, buf = cv2.imencode(os.path.splitext(name)[1], img, list(params))
    if not ok:
        sys.exit(f'تعذّرت كتابة {name}')
    buf.tofile(os.path.join(A, name))


def bar(shape, p, q, half):
    """قناع شريط بين نقطتين بعرض 2×half وطرفين مستديرين."""
    m = np.zeros(shape[:2], np.uint8)
    cv2.line(m, tuple(map(int, p)), tuple(map(int, q)), 255, int(half * 2), cv2.LINE_AA)
    return m


def pen_mask(img):
    """يفصل القلم عن الخشب بـ GrabCut حول محوره."""
    m = np.full(img.shape[:2], cv2.GC_BGD, np.uint8)
    m[bar(img.shape, P_END, P_CAP, HALF_W + 14) > 0] = cv2.GC_PR_BGD
    m[bar(img.shape, P_END, P_CAP, HALF_W + 2) > 0] = cv2.GC_PR_FGD
    m[bar(img.shape, P_END, P_CAP, HALF_W - 7) > 0] = cv2.GC_FGD
    bg, fg = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    cv2.grabCut(img, m, None, bg, fg, 6, cv2.GC_INIT_WITH_MASK)
    a = np.where((m == cv2.GC_FGD) | (m == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    # نحصره في الشريط ونملأ الثقوب ونليّن الحافة
    a &= bar(img.shape, P_END, P_CAP, HALF_W + 3)
    a = cv2.morphologyEx(a, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
    a = cv2.erode(a, np.ones((3, 3), np.uint8))  # لا هالة خشب حول القلم
    return cv2.GaussianBlur(a, (0, 0), .8)


def remove_pen(img, alpha):
    """يرقّع موضع القلم وظله بخشب مجاور منقول أفقيًّا على اتجاه العروق، بحافة متدرجة."""
    hole = cv2.dilate((alpha > 20).astype(np.uint8) * 255, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13)))
    # الظل يقع يمين القلم وأسفله
    shadow = bar(img.shape, (P_END[0] + 16, P_END[1] + 6), (P_CAP[0] + 16, P_CAP[1] + 6), HALF_W + 9)
    # والظل نفسه: ما أعتم من الخشب حوله بوضوح داخل شريط يمين القلم
    lum = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)
    ref = cv2.medianBlur(lum.astype(np.uint8), 41).astype(np.float32)
    zone = bar(img.shape, (P_END[0] + 24, P_END[1] + 6), (P_CAP[0] + 24, P_CAP[1] + 6), HALF_W + 26)
    dark = ((lum < ref * .86) & (zone > 0)).astype(np.uint8) * 255
    dark = cv2.morphologyEx(dark, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11)))
    hole = cv2.bitwise_or(hole, cv2.bitwise_or(shadow, dark))
    hole = cv2.dilate(hole, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
    hole[:, :int(P_END[0] - 40)] = 0  # لا نمسّ الحافظة الجلدية
    ys, xs = np.nonzero(hole)
    dx = 150
    src = np.roll(img, -dx, axis=1).astype(np.float32)
    # موازنة الإضاءة: متوسط الخشب حول الثقب مقابل متوسط المصدر
    ring = cv2.dilate(hole, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31))) & ~hole
    gain = (img[ring > 0].astype(np.float32).mean(0) + 1) / (src[ring > 0].mean(0) + 1)
    src *= gain
    w = cv2.GaussianBlur(hole.astype(np.float32) / 255, (0, 0), 5)
    w = np.clip(w * 1.6, 0, 1)[..., None]
    return np.clip(img * (1 - w) + src * w, 0, 255).astype(np.uint8)


def straighten(img, alpha, p, q, pad=4):
    """يقصّ جزء القلم بين p وq ويديره أفقيًّا: p عند x=pad، وq عند اليمين."""
    ang = math.degrees(math.atan2(q[1] - p[1], q[0] - p[0]))
    L = math.hypot(q[0] - p[0], q[1] - p[1])
    M = cv2.getRotationMatrix2D(p, ang, 1.0)
    M[0, 2] += pad - p[0]
    M[1, 2] += HALF_W + pad - p[1]
    W, H = int(L + pad * 2 + 6), int(HALF_W * 2 + pad * 2)
    bgra = np.dstack([img, alpha])
    out = cv2.warpAffine(bgra, M, (W, H), flags=cv2.INTER_CUBIC, borderValue=(0, 0, 0, 0))
    # لا يتسرّب جزء القلم الآخر من خلف الحلقة
    out[:, :max(0, pad - 2), 3] = 0
    return out, {'w': W, 'h': H, 'ax': pad, 'ay': HALF_W + pad, 'len': round(L, 1), 'angle': round(ang, 2)}


def zhang_suen(b):
    """ترقيق الحروف إلى خط وسطها (Zhang–Suen)."""
    img = (b > 0).astype(np.uint8)
    changed = True
    while changed:
        changed = False
        for step in (0, 1):
            p = np.pad(img, 1)
            P2, P3, P4, P5 = p[:-2, 1:-1], p[:-2, 2:], p[1:-1, 2:], p[2:, 2:]
            P6, P7, P8, P9 = p[2:, 1:-1], p[2:, :-2], p[1:-1, :-2], p[:-2, :-2]
            nb = [P2, P3, P4, P5, P6, P7, P8, P9]
            B = sum(nb)
            seq = nb + [P2]
            Acnt = sum(((seq[i] == 0) & (seq[i + 1] == 1)).astype(np.uint8) for i in range(8))
            if step == 0:
                c = (P2 * P4 * P6 == 0) & (P4 * P6 * P8 == 0)
            else:
                c = (P2 * P4 * P8 == 0) & (P2 * P6 * P8 == 0)
            rm = (img == 1) & (B >= 2) & (B <= 6) & (Acnt == 1) & c
            if rm.any():
                img[rm] = 0
                changed = True
    return img


def trace(sk, dist):
    """يرتّب نقاط الهيكل في جرّات قلم: يبدأ من أقصى اليمين (اتجاه العربية) ويمشي على الجيران."""
    pts = set(zip(*np.nonzero(sk)))
    N8 = [(-1, 0), (-1, 1), (0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1)]
    deg = {q: sum((q[0] + a, q[1] + b) in pts for a, b in N8) for q in pts}
    strokes = []
    while pts:
        ends = [q for q in pts if deg[q] <= 1] or list(pts)
        cur = max(ends, key=lambda q: (q[1], -q[0]))  # أقصى اليمين ثم الأعلى
        path, d = [cur], None
        pts.discard(cur)
        while True:
            nbrs = [(cur[0] + a, cur[1] + b) for a, b in N8 if (cur[0] + a, cur[1] + b) in pts]
            if not nbrs:
                break
            if d is None:
                nxt = min(nbrs, key=lambda q: (q[1] - cur[1]))  # أول خطوة نحو اليسار
            else:
                nxt = max(nbrs, key=lambda q: ((q[0] - cur[0]) * d[0] + (q[1] - cur[1]) * d[1]) / math.hypot(q[0] - cur[0], q[1] - cur[1]))
            d = (nxt[0] - cur[0], nxt[1] - cur[1])
            pts.discard(nxt)
            path.append(nxt)
            cur = nxt
        if len(path) >= 6:
            strokes.append(path)
    # نصل الجرّات المتجاورة (نهاية قريبة من بداية) لتقليل رفع القلم
    out = []
    for s in strokes:
        pts_xy = [(c, r, float(dist[r, c])) for r, c in s]
        if out and math.hypot(out[-1][-1][0] - pts_xy[0][0], out[-1][-1][1] - pts_xy[0][1]) < 4:
            out[-1].extend(pts_xy)
        else:
            out.append(pts_xy)
    return out


def resample(stroke, step=2.5):
    res, acc = [stroke[0]], 0.0
    for a, b in zip(stroke, stroke[1:]):
        seg = math.hypot(b[0] - a[0], b[1] - a[1])
        acc += seg
        if acc >= step:
            res.append(b)
            acc = 0.0
    if res[-1] is not stroke[-1]:
        res.append(stroke[-1])
    # تنعيم بسيط يزيل تعرّج الهيكل
    sm = []
    for i in range(len(res)):
        w = res[max(0, i - 2):i + 3]
        sm.append((sum(p[0] for p in w) / len(w), sum(p[1] for p in w) / len(w), max(p[2] for p in w)))
    return sm


def ink_word():
    """«هدى» مشكّلة الحروف، مقاسة على عرض TEXT_W، مع هيكلها ومسارها."""
    text = get_display(arabic_reshaper.reshape(WORD))
    font = ImageFont.truetype(FONT, 300)
    box = font.getbbox(text)
    pad = 30
    im = Image.new('L', (box[2] - box[0] + pad * 2, box[3] - box[1] + pad * 2), 0)
    ImageDraw.Draw(im).text((pad - box[0], pad - box[1]), text, font=font, fill=255)
    k = TEXT_W / (box[2] - box[0])
    im = im.resize((max(1, int(im.width * k)), max(1, int(im.height * k))), Image.LANCZOS)
    m = np.array(im)
    binm = (m > 110).astype(np.uint8) * 255
    dist = cv2.distanceTransform(binm, cv2.DIST_L2, 3)
    strokes = [resample(s) for s in trace(zhang_suen(binm), dist)]
    return m, strokes


def main():
    img = read('t-profile.webp')
    H, W = img.shape[:2]
    alpha = pen_mask(img)
    write('t-profile-nopen.webp', remove_pen(img, alpha), cv2.IMWRITE_WEBP_QUALITY, 88)

    # جسم القلم والغطاء: يُقصّان أفقيًّا من الحلقة الذهبية
    barrel, bmeta = straighten(img, alpha, P_BAND, P_END)
    cap, cmeta = straighten(img, alpha, P_BAND, P_CAP)
    write('pen-barrel.png', barrel)
    write('pen-cap.png', cap)

    # الحبر: الكلمة تُدار مع الورقة وتوضع في وسطها
    m, strokes = ink_word()
    h, w = m.shape
    th = math.radians(TEXT_ANGLE)
    R = cv2.getRotationMatrix2D((w / 2, h / 2), -TEXT_ANGLE, 1.0)
    cos, sin = abs(R[0, 0]), abs(R[0, 1])
    nw, nh = int(h * sin + w * cos) + 4, int(h * cos + w * sin) + 4
    R[0, 2] += nw / 2 - w / 2
    R[1, 2] += nh / 2 - h / 2
    rot = cv2.warpAffine(m, R, (nw, nh), flags=cv2.INTER_CUBIC)
    ox, oy = int(TEXT_C[0] - nw / 2), int(TEXT_C[1] - nh / 2)
    ink = np.zeros((nh, nw, 4), np.uint8)
    ink[..., 0], ink[..., 1], ink[..., 2] = INK[2], INK[1], INK[0]
    ink[..., 3] = (rot.astype(np.float32) * .93).astype(np.uint8)
    write('pen-ink.png', ink)

    def tf(x, y):
        X, Y = R[0, 0] * x + R[0, 1] * y + R[0, 2], R[1, 0] * x + R[1, 1] * y + R[1, 2]
        return round(X + ox, 1), round(Y + oy, 1)

    path = [[[*tf(x, y), round(r + .8, 2)] for x, y, r in s] for s in strokes]
    meta = {
        'img': {'w': W, 'h': H},
        'pen': {'end': P_END, 'band': P_BAND, 'cap': P_CAP, 'half': HALF_W},
        'barrel': bmeta, 'capSprite': cmeta,
        'ink': {'x': ox, 'y': oy, 'w': nw, 'h': nh, 'color': '#%02x%02x%02x' % INK},
        'paper': {'angle': TEXT_ANGLE, 'poly': [[188, 150], [600, 0], [735, 245], [280, 410]]},
        'strokes': path,
    }
    with open(os.path.join(A, 'pen.json'), 'w', encoding='utf-8', newline='') as fp:
        json.dump(meta, fp, ensure_ascii=False, separators=(',', ':'))
    print('strokes', len(path), [len(s) for s in path], 'ink', meta['ink'])


if __name__ == '__main__':
    main()
