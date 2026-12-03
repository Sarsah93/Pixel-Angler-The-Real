# 347(2) — 시안판에 살아 있는 것(live.js) · 자리 데이터(live1.json) · 소품 자리표(props1.json)를 끼워 넣는다
import json, re, pathlib
root = pathlib.Path(__file__).resolve().parents[2]
art = root / 'docs/artifacts/vox346'
html = (art / 'index.html').read_text()
live = (root / 'tools/vox346/live.js').read_text().replace('/*LIVE1*/null', (art / 'scene347/live1.json').read_text())
block = '<script id="live">\n' + live + '</script>\n'
if '<script id="live">' in html:
    html = re.sub(r'<script id="live">\n.*?</script>\n', lambda m: block, html, count=1, flags=re.S)
else:
    anchor = '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>'
    assert anchor in html; html = html.replace(anchor, block + anchor, 1)
props = (art / 'scene347/props1.json').read_text()
html, n = re.subn(r'const PROPS = \[.*?\];', lambda m: 'const PROPS = ' + props + ';', html, count=1)
assert n == 1
(art / 'index.html').write_text(html)
print('ok', len(html))
