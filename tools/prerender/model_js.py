"""348 시안 — <variant>_mesh.json(삼각형 배열)을 시안 페이지의 3D 보기용 model.js로 줄인다(위치 int16 × 8 · 색 uint8 · 법선은 페이지가 다시 계산)."""
import base64, json, sys
import numpy as np
src, out = sys.argv[1], sys.argv[2]
M = json.load(open(src)); res = {}
for k, d in M.items():
    p = np.frombuffer(base64.b64decode(d['p']), np.float32); c = np.frombuffer(base64.b64decode(d['c']), np.float32)
    res[k] = {'p': base64.b64encode(np.round(p * 8).astype(np.int16).tobytes()).decode(), 'c': base64.b64encode(np.clip(c * 200, 0, 255).astype(np.uint8).tobytes()).decode(), 'n': int(p.size // 3)}
open(out, 'w').write('window.MODEL=' + json.dumps(res) + ';\n'); print('ok', {k: v['n'] for k, v in res.items()})
