"""ألواح نسخ سطح المكتب (Java) — بايثون.

Java لا تقرأ webp، فيحوّل هذا السكربت ألواح الموقع إلى PNG بإحداثيات الصورة نفسها
(القصّ من الزاوية العليا اليسرى، فلا تتغير نقاط pen.json و coffee.json):
  assets/java/profile-plate.png   رأس «الملف الشخصي» بلا القلم (من t-profile-nopen.webp)
  assets/java/circles-plate.png   رأس «حلقات النقاش» بلا الدلّة (من t-circles-plate.webp)

التشغيل:  python tools/java_plates.py   (بعد pen_layers.py و coffee_layers.py)
"""
import os
import sys

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, 'assets')
OUT = os.path.join(A, 'java')
CROP_W = 900  # يكفي للقلم والورقة وللدلّة والفناجين

PLATES = {'t-profile-nopen.webp': 'profile-plate.png', 't-circles-plate.webp': 'circles-plate.png'}


def main():
    os.makedirs(OUT, exist_ok=True)
    for src, dst in PLATES.items():
        img = cv2.imdecode(np.fromfile(os.path.join(A, src), np.uint8), cv2.IMREAD_COLOR)
        if img is None:
            sys.exit(f'تعذّرت قراءة {src} — شغّل pen_layers.py و coffee_layers.py أولًا')
        ok, buf = cv2.imencode('.png', img[:, :CROP_W])
        if not ok:
            sys.exit(f'تعذّرت كتابة {dst}')
        buf.tofile(os.path.join(OUT, dst))
        print(dst, img[:, :CROP_W].shape[1::-1])


if __name__ == '__main__':
    main()
