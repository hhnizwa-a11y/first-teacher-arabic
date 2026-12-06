"""طبقات القنديل الحي — بايثون (OpenCV).

يقرأ صورة الواجهة assets/hero.webp ويصنع:
  assets/hero-lit.webp  المشهد مضاءً كما هو، لكن بلا لهب (يرسمه المتصفح حيًّا فوقه)
  assets/hero-off.webp  المشهد والقنديل مطفأ: بلا لهب، وبلا وهج على الزجاج والنحاس والطاولة
  assets/lamp.json      موضع اللهب والفتيل ومقبض الفتيل وحدود القنديل بنقاط الصورة الأصلية
  assets/lamp-java.png  قصاصة القنديل للنسخة المكتبية (Java)

التشغيل:  python tools/lamp_layers.py
"""
import json
import os
import sys

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, 'assets')


def read(name):
    # imdecode بدل imread: OpenCV على ويندوز لا يقرأ المسارات العربية
    img = cv2.imdecode(np.fromfile(os.path.join(A, name), np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        sys.exit(f'تعذّرت قراءة {name}')
    return img


def write(name, img, *params):
    ok, buf = cv2.imencode(os.path.splitext(name)[1], img, list(params))
    if not ok:
        sys.exit(f'تعذّرت كتابة {name}')
    buf.tofile(os.path.join(A, name))


def find_flame(img):
    """يجد اللهب: أسطع بقعة دافئة داخل زجاجة القنديل (الربع الأيسر العلوي من الصورة)."""
    h, w = img.shape[:2]
    box = (0, 0, int(w * .2), int(h * .35))  # x0, y0, x1, y1
    roi = img[box[1]:box[3], box[0]:box[2]].astype(np.float32)
    b, g, r = roi[..., 0], roi[..., 1], roi[..., 2]
    lum = .114 * b + .587 * g + .299 * r
    hot = ((lum > 243) & (r > 248)).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(hot, 8)
    if n < 2:
        sys.exit('لم يُعثر على اللهب')
    i = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    x, y, bw, bh = st[i, :4]
    return {'x': int(x + box[0]), 'y': int(y + box[1]), 'w': int(bw), 'h': int(bh)}, (lab == i)


def main():
    img = read('hero.webp')
    h, w = img.shape[:2]
    flame, core = find_flame(img)
    fx, fy, fw, fh = flame['x'], flame['y'], flame['w'], flame['h']
    cx, base = fx + fw / 2, fy + fh  # مركز اللهب أفقيًّا وقاعدته عند الفتيل

    # 1) قناع اللهب: بيضاوي حول النواة يغطي اللهب وهالته المباشرة داخل الزجاج
    cy = fy + fh * .5
    m = np.zeros((h, w), np.uint8)
    cv2.ellipse(m, (int(cx), int(cy)), (int(fw * .95), int(fh * .95)), 0, 0, 360, 255, -1)
    m[int(base + 4):, :] = 0  # لا نمسّ الفتيل والحامل
    lit = cv2.inpaint(img, m, 15, cv2.INPAINT_NS)
    soft = cv2.GaussianBlur(lit, (0, 0), 5)
    mm = cv2.GaussianBlur(m.astype(np.float32) / 255, (0, 0), 6)[..., None]
    lit = (lit * (1 - mm) + soft * mm).astype(np.uint8)

    # 2) خريطة الضوء: الوهج الدافئ يتلاشى مع البعد عن اللهب، وأقوى على الأسطح اللامعة
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.hypot(xx - cx, (yy - cy) / 1.15)
    fall = np.exp(-(d / (w * .16)) ** 2)  # فوري حول القنديل
    wide = np.exp(-(d / (w * .5)) ** 2)  # إضاءة الغرفة القريبة
    f = img.astype(np.float32)
    lumf = (.114 * f[..., 0] + .587 * f[..., 1] + .299 * f[..., 2]) / 255
    warm = np.clip((f[..., 2] - f[..., 0]) / 255, 0, 1)
    shine = np.clip((lumf - .2) / .8, 0, 1) * (.35 + .65 * warm)  # النحاس والزجاج والكتب
    k = 1 - np.clip(.88 * fall * (.3 + .7 * shine) + .3 * wide, 0, .9)
    off = f * k[..., None]
    off = np.clip(off, 0, 255).astype(np.uint8)
    # داخل الزجاج المطفأ: يُرقَّع من الزجاج المعتم حوله بقناع أوسع
    big = np.zeros((h, w), np.uint8)
    cv2.ellipse(big, (int(cx), int(cy)), (int(fw * 1.25), int(fh * 1.3)), 0, 0, 360, 255, -1)
    big[int(base + 4):, :] = 0
    off = cv2.inpaint(off, big, 20, cv2.INPAINT_NS)
    sb = cv2.GaussianBlur(off, (0, 0), 6)
    bm = cv2.GaussianBlur(big.astype(np.float32) / 255, (0, 0), 8)[..., None]
    off = (off * (1 - bm) + sb * bm).astype(np.uint8)

    write('hero-lit.webp', lit, cv2.IMWRITE_WEBP_QUALITY, 86)
    write('hero-off.webp', off, cv2.IMWRITE_WEBP_QUALITY, 86)

    # 3) حدود القنديل (للنقر عليه) ومقبض الفتيل الصغير يمين الحامل
    lamp = {'x': int(cx - w * .075), 'y': 0, 'w': int(w * .15), 'h': int(h * .61)}
    knob = {'x': int(cx + 92), 'y': int(base + 62), 'r': 22}
    meta = {
        'img': {'w': w, 'h': h},
        'flame': {'cx': round(cx, 1), 'base': round(base, 1), 'w': fw, 'h': fh},
        'lamp': lamp, 'knob': knob,
    }
    with open(os.path.join(A, 'lamp.json'), 'w', encoding='utf-8', newline='') as fp:
        json.dump(meta, fp, ensure_ascii=False, indent=2)

    # 4) قصاصة النسخة المكتبية: القنديل وحده، مضاء بلا لهب
    cx0, cx1 = max(0, lamp['x'] - 20), min(w, lamp['x'] + lamp['w'] + 20)
    write('lamp-java.png', lit[0:lamp['h'] + 30, cx0:cx1])
    write('lamp-java-off.png', off[0:lamp['h'] + 30, cx0:cx1])
    meta['java'] = {'x0': cx0}
    with open(os.path.join(A, 'lamp.json'), 'w', encoding='utf-8', newline='') as fp:
        json.dump(meta, fp, ensure_ascii=False, indent=2)
    print(json.dumps(meta, ensure_ascii=False))


if __name__ == '__main__':
    main()
