"""القهوة الحية — بايثون (OpenCV).

يقرأ رأس تبويب «حلقات النقاش» assets/t-circles.webp ويصنع:
  assets/t-circles-plate.webp  الرأس وقد رُقّع ما خلف الدلّة (يظهر حين تميل)
  assets/dallah.png            الدلّة وحدها بشفافية، لتميل وتصبّ
  assets/coffee.json           موضع الدلّة ومحور ميلها وطرف بزبوزها، وفوهة الفنجان تحتها

التشغيل:  python tools/coffee_layers.py
"""
import json
import os
import sys

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, 'assets')

DALLAH_BOX = (248, 0, 516, 326)   # x0, y0, x1, y1 حول الدلّة كلها (المقبض والبزبوز)
PIVOT = (392, 314)                 # أسفل الدلّة من الأمام: تميل عليه
SPOUT = (507, 149)                 # طرف البزبوز
CUP = {'cx': 510.5, 'cy': 207, 'rx': 42, 'ry': 22.5,           # فوهة الفنجان الداخلية
       'empty': {'cy': 223, 'rx': 29, 'ry': 14},                # سطح القهوة وهي قليلة
       'full': {'cy': 211, 'rx': 39.5, 'ry': 20.5}}             # وهي ملء ثلثي الفنجان (العادة العُمانية)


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


def dallah_mask(img):
    x0, y0, x1, y1 = DALLAH_BOX
    m = np.full(img.shape[:2], cv2.GC_BGD, np.uint8)
    m[y0:y1, x0:x1] = cv2.GC_PR_BGD
    # يقينًا من الدلّة: الجسم والعنق والغطاء والبزبوز
    cv2.ellipse(m, (387, 248), (52, 58), 0, 0, 360, cv2.GC_FGD, -1)          # البطن
    cv2.rectangle(m, (362, 150), (402, 205), cv2.GC_FGD, -1)                    # العنق
    cv2.ellipse(m, (362, 128), (40, 28), 0, 0, 360, cv2.GC_FGD, -1)            # الغطاء
    cv2.line(m, (348, 18), (352, 95), cv2.GC_FGD, 8)                            # القمة
    cv2.line(m, (420, 136), (500, 146), cv2.GC_FGD, 5)                          # البزبوز
    cv2.polylines(m, [np.array([(300, 137), (271, 140), (263, 150), (266, 168), (290, 200), (318, 232)], np.int32)], False, cv2.GC_FGD, 5)  # المقبض
    # يقينًا من الخلفية: الفناجين المجاورة والصينية بعيدًا عن الدلّة
    cv2.ellipse(m, (510, 210), (52, 34), 0, 0, 360, cv2.GC_BGD, -1)
    cv2.ellipse(m, (243, 296), (52, 44), 0, 0, 360, cv2.GC_BGD, -1)
    # حافة الصينية خلف الدلّة: داخل حلقة المقبض، ويساره، وتحت البزبوز
    cv2.fillPoly(m, [np.array([(288, 156), (311, 156), (313, 210), (303, 211), (284, 179)], np.int32)], cv2.GC_BGD)
    cv2.fillPoly(m, [np.array([(245, 192), (276, 196), (298, 214), (303, 238), (288, 252), (245, 252)], np.int32)], cv2.GC_BGD)
    cv2.fillPoly(m, [np.array([(428, 154), (516, 154), (516, 206), (446, 206), (432, 180)], np.int32)], cv2.GC_BGD)
    bg, fg = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    cv2.grabCut(img, m, None, bg, fg, 8, cv2.GC_INIT_WITH_MASK)
    a = np.where((m == cv2.GC_FGD) | (m == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    # أكبر مكوّن متصل فقط، بلا ثقوب
    n, lab, st, _ = cv2.connectedComponentsWithStats(a, 8)
    if n > 1:
        a = np.where(lab == 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA])), 255, 0).astype(np.uint8)
    a = cv2.morphologyEx(a, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    return cv2.GaussianBlur(a, (0, 0), .7)


def main():
    img = read('t-circles.webp')
    H, W = img.shape[:2]
    alpha = dallah_mask(img)

    # الخلفية: ما خلف الدلّة يُرقّع (لا يظهر منه إلا شريط رفيع حين تميل)
    hole = cv2.dilate((alpha > 8).astype(np.uint8) * 255, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    plate = cv2.inpaint(img, hole, 9, cv2.INPAINT_TELEA)
    write('t-circles-plate.webp', plate, cv2.IMWRITE_WEBP_QUALITY, 88)

    ys, xs = np.nonzero(alpha > 4)
    x0, y0, x1, y1 = int(xs.min()) - 2, int(ys.min()) - 2, int(xs.max()) + 3, int(ys.max()) + 3
    sprite = np.dstack([img, alpha])[y0:y1, x0:x1]
    write('dallah.png', sprite)

    meta = {
        'img': {'w': W, 'h': H},
        'dallah': {'x': x0, 'y': y0, 'w': x1 - x0, 'h': y1 - y0},
        'pivot': PIVOT, 'spout': SPOUT, 'tilt': 5, 'cup': CUP,
        'coffee': '#b98a3e',  # قهوة عُمانية بالهيل والزعفران: ذهبية فاتحة
    }
    with open(os.path.join(A, 'coffee.json'), 'w', encoding='utf-8', newline='') as fp:
        json.dump(meta, fp, ensure_ascii=False, indent=2)
    print(json.dumps(meta['dallah']), 'alpha px', int((alpha > 128).sum()))


if __name__ == '__main__':
    main()
