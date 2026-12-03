"""348 시안 — 넓은잎 가로수(느티나무형) 3D 모형 · 게임 빗각 정사영 렌더.

1 블렌더 단위 = 게임 화면 1px(가로). 좌표: X 오른쪽 · Y 북쪽(화면 위 · 뒤) · Z 위.
게임 투영 = 화면 u = x · v = (남쪽 깊이) − 0.94 z. 정사영 카메라를 e = atan(1/0.94) 내려다보게 두고,
렌더한 그림을 세로로 1/sin e 늘리면(pixelize.py) 같은 투영이 된다(.agents/PRERENDER_ART_SPEC.md §2).

부위는 따로 이름 붙인 오브젝트다(벌목 대비) — Trunk(줄기 · 뿌리) · Branches · Leaf_00 … · 그루터기 · 통나무도 같은 모형에서.

실행(bpy 모듈 파이썬):
  python tree_broadleaf.py --out <폴더> [--seed 7] [--variant full|stump|log] [--ss 4] [--samples 64]
내보내는 것: <variant>_lit.png(Cycles · 그림자 받이 포함) · <variant>_id.png(재질 색 평면) · <variant>.glb(three.js용) · <variant>.json(기준점)
"""
import argparse, json, math, os, random, sys

import bpy
import bmesh
from mathutils import Vector, Matrix, Euler
from bpy_extras.object_utils import world_to_camera_view

ap = argparse.ArgumentParser()
ap.add_argument('--out', required=True)
ap.add_argument('--seed', type=int, default=7)
ap.add_argument('--variant', default='full')
ap.add_argument('--ss', type=int, default=4)
ap.add_argument('--samples', type=int, default=64)
ap.add_argument('--scale', type=float, default=1.536)       # 큰 나무가 캐릭터(56px)의 약 3배(348 사용자 결정 — 2.5 → 3)
args = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])
os.makedirs(args.out, exist_ok=True)
R = random.Random(args.seed)
ELEV = math.atan(1 / 0.94)                       # 46.77° — 깊이 sin e : 높이 cos e = 1 : 0.94
LIGHT = Vector((-0.62, -0.5, 1.25)).normalized()  # prop.mjs LIGHT 방위(왼쪽 · 앞) · 높이는 더 높게(그림자가 짧게 — 약 58°)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

# ── 재질 ──
def mat_bark():
    m = bpy.data.materials.new('Bark'); m.use_nodes = True; m.diffuse_color = (0.42, 0.29, 0.19, 1)
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = 0.85
    tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.0, 1.0, 0.25)
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 0.9; nz.inputs['Detail'].default_value = 6
    ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].color = (0.07, 0.045, 0.03, 1); ramp.color_ramp.elements[1].color = (0.19, 0.12, 0.07, 1)
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.5
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], nz.inputs['Vector'])
    nt.links.new(nz.outputs['Fac'], ramp.inputs['Fac']); nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    nt.links.new(nz.outputs['Fac'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    return m
def mat_leaf(name, base, flat):
    m = bpy.data.materials.new(name); m.use_nodes = True; m.diffuse_color = flat
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = 0.7
    at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'tint'
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1.0
    mx.inputs['A'].default_value = base
    nt.links.new(at.outputs['Color'], mx.inputs['B']); nt.links.new(mx.outputs['Result'], b.inputs['Base Color'])
    # 잎은 빛이 조금 비친다(뒤에서 빛을 받으면 밝아지는 맛)
    if 'Subsurface Weight' in b.inputs: b.inputs['Subsurface Weight'].default_value = 0.0
    return m
M_BARK = mat_bark()
M_LEAF = mat_leaf('Leaf', (0.13, 0.32, 0.09, 1), (0.31, 0.60, 0.24, 1))
M_INNER = mat_leaf('LeafInner', (0.04, 0.10, 0.035, 1), (0.16, 0.33, 0.12, 1))

def link(obj):
    sc.collection.objects.link(obj); return obj

# ── 가지 뼈대(곡선) ──
def spline_pts(p0, d, length, n, r0, r1, bend):
    pts = []; p = Vector(p0); d = Vector(d).normalized()
    for i in range(n + 1):
        t = i / n; pts.append((p.copy(), r0 + (r1 - r0) * t))
        d = (d + Vector((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-0.3, 0.6))) * bend).normalized()
        p = p + d * (length / n)
    return pts
def curve_obj(name, splines, mat):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 1.0; cu.bevel_resolution = 4; cu.use_fill_caps = True
    for pts in splines:
        sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
        for i, (p, r) in enumerate(pts): sp.points[i].co = (p.x, p.y, p.z, 1); sp.points[i].radius = r
    ob = bpy.data.objects.new(name, cu); ob.data.materials.append(mat); return link(ob)

S = args.scale
TRUNK_H = 40 * S
trunk_pts = spline_pts((0, 0, -1), (0.05, 0.03, 1), TRUNK_H + 1, 10, 4.6 * S, 2.6 * S, 0.06)
roots = []
for k in range(5):                                         # 뿌리 — 땅 위로 살짝 드러나 퍼진다
    a = k * 2 * math.pi / 5 + R.uniform(-0.3, 0.3)
    roots.append(spline_pts((0, 0, 2.2 * S), (math.cos(a), math.sin(a), -0.55), 9 * S, 5, 2.2 * S, 0.6 * S, 0.12))
main, tips = [], []
top = trunk_pts[-1][0]
NB = 5
for k in range(NB):
    a = k * 2 * math.pi / NB + R.uniform(-0.35, 0.35)
    z0 = TRUNK_H * R.uniform(0.72, 0.98)
    base = Vector((trunk_pts[0][0].x, trunk_pts[0][0].y, 0)).lerp(top, z0 / TRUNK_H); base.z = z0
    el = R.uniform(0.75, 1.05)
    d = Vector((math.cos(a) * math.cos(el), math.sin(a) * math.cos(el), math.sin(el)))
    br = spline_pts(base, d, R.uniform(20, 26) * S, 6, 2.0 * S, 0.9 * S, 0.12); main.append(br)
    tips.append(br[-1][0])
    for j in range(2):                                     # 잔가지
        bi = R.randint(2, 5); p, rr = br[bi]
        a2 = a + R.uniform(-1.1, 1.1); el2 = R.uniform(0.5, 1.2)
        d2 = Vector((math.cos(a2) * math.cos(el2), math.sin(a2) * math.cos(el2), math.sin(el2)))
        sb = spline_pts(p, d2, R.uniform(9, 14) * S, 4, rr * 0.7, 0.5 * S, 0.15); main.append(sb); tips.append(sb[-1][0])
tips.append(top + Vector((0, 0, 6 * S)))

# ── 잎 송이 — 안쪽 덩어리(짙은 공) + 겉면 잎 카드(바깥을 보는 작은 잎) ──
def leaf_clump(name, c, r, n_leaf):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=r * 0.82)
    for v in bm.verts:                                     # 울퉁불퉁하게
        n = v.co.normalized(); v.co = n * r * 0.82 * (1 + 0.12 * math.sin(n.x * 5 + c.x) * math.sin(n.y * 4 + c.y) + R.uniform(-0.05, 0.05))
    me = bpy.data.meshes.new(name + '_in'); bm.to_mesh(me); bm.free()
    inner = bpy.data.objects.new(name + '_in', me); inner.location = c; inner.data.materials.append(M_INNER)
    col = me.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT')
    for i in range(len(me.vertices)): col.data[i].color = (1, 1, 1, 1)
    link(inner)
    # 잎 카드
    bm = bmesh.new(); tint = []
    for i in range(n_leaf):
        z = R.uniform(-0.55, 1.0); ph = R.uniform(0, 2 * math.pi)        # 위쪽에 더 많이
        n = Vector((math.sqrt(1 - z * z) * math.cos(ph), math.sqrt(1 - z * z) * math.sin(ph), z))
        p = n * r * R.uniform(0.86, 1.06)
        nn = (n + Vector((R.uniform(-0.6, 0.6), R.uniform(-0.6, 0.6), R.uniform(-0.3, 0.6)))).normalized()
        t1 = nn.cross(Vector((0, 0, 1)) if abs(nn.z) < 0.9 else Vector((1, 0, 0))).normalized(); t2 = nn.cross(t1)
        rot = R.uniform(0, math.pi); a1 = t1 * math.cos(rot) + t2 * math.sin(rot); a2 = nn.cross(a1)
        L, Wd = R.uniform(3.4, 4.6) * S, R.uniform(1.9, 2.6) * S
        vs = [bm.verts.new(p + a1 * L * sx + a2 * Wd * sy) for sx, sy in ((-0.5, 0), (0, -0.5), (0.5, 0), (0, 0.5))]
        bm.faces.new(vs)
        g = R.uniform(0.82, 1.18); y = R.uniform(-0.08, 0.1)
        tint.append((min(1.4, g + y), min(1.4, g), max(0.5, g - 0.12), 1))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    col = me.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT')
    for fi, f in enumerate(me.polygons):
        for vi in f.vertices: col.data[vi].color = tint[fi]
    ob = bpy.data.objects.new(name, me); ob.location = c; ob.data.materials.append(M_LEAF)
    return link(ob)

leaves = []
if args.variant == 'full':
    # 느티나무형 둥근 갓 — 가지 끝 송이 + 갓 겉면(타원체)에 고르게 + 속 채움
    centers = [(tp + Vector((0, 0, 2 * S)), R.uniform(8.5, 10.5) * S) for tp in tips]
    cz = TRUNK_H + 20 * S; RX, RY, RZ = 30 * S, 26 * S, 19 * S
    n_s = 22
    for k in range(n_s):
        zz = 1 - 1.6 * (k + 0.5) / n_s                         # 위쪽부터 아래로(아래 반은 덜)
        if zz < -0.55: continue
        ph = k * 2.39996; rr = math.sqrt(max(0, 1 - zz * zz))
        c = Vector((rr * math.cos(ph) * RX, rr * math.sin(ph) * RY, cz + zz * RZ)) * 1
        c = c * R.uniform(0.82, 0.95); c.z = cz + zz * RZ * R.uniform(0.85, 1.0)
        centers.append((c, R.uniform(8.0, 11.5) * S))
    for k in range(5): centers.append((Vector((R.uniform(-12, 12) * S, R.uniform(-10, 10) * S, cz + R.uniform(-6, 6) * S)), 12 * S))
    for i, (c, r) in enumerate(centers):
        leaves.append(leaf_clump('Leaf_%02d' % i, c, r, int(r * r * 3.2)))
    curve_obj('Trunk', [trunk_pts] + roots, M_BARK)
    curve_obj('Branches', main, M_BARK)
elif args.variant == 'stump':
    cut = 7 * S
    stump = [(p, r) for p, r in trunk_pts if p.z <= cut]
    stump.append((Vector((trunk_pts[0][0].x, trunk_pts[0][0].y, cut)), stump[-1][1]))
    curve_obj('Trunk', [stump] + roots, M_BARK)
elif args.variant == 'log':
    # 쓰러진 통나무 — 줄기를 눕히고(동쪽으로) 큰 가지 밑동 몇 개
    pts = [(Vector((p.z * 0.98, p.y * 0.3, r)), r) for p, r in trunk_pts if p.z >= 7 * S]
    stubs = []
    for br in main[:NB * 3:3]:
        q = [(Vector((p.z * 0.98, p.y * 0.6, max(rr, p.x * 0.25 + 3))), rr) for p, rr in br[:3]]
        stubs.append(q)
    curve_obj('Trunk', [pts] + stubs, M_BARK)

# 나이테(통나무 · 그루터기 단면) — 밝은 원판
if args.variant in ('stump', 'log'):
    m = bpy.data.materials.new('Cut'); m.use_nodes = True; m.diffuse_color = (0.78, 0.63, 0.42, 1)
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    wv = nt.nodes.new('ShaderNodeTexWave'); wv.wave_type = 'RINGS'; wv.inputs['Scale'].default_value = 1.4
    rp = nt.nodes.new('ShaderNodeValToRGB'); rp.color_ramp.elements[0].color = (0.55, 0.38, 0.22, 1); rp.color_ramp.elements[1].color = (0.82, 0.68, 0.46, 1)
    nt.links.new(wv.outputs['Fac'], rp.inputs['Fac']); nt.links.new(rp.outputs['Color'], b.inputs['Base Color'])
    if args.variant == 'stump':
        c0 = Vector((trunk_pts[0][0].x, trunk_pts[0][0].y, 7 * S + 0.05)); rr = 3.9 * S
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=rr * 1.02, depth=0.2, location=c0)
    else:
        rr = trunk_pts[1][1]; c0 = Vector((7 * S * 0.98 - 0.1, 0, rr))
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=rr * 1.02, depth=0.2, location=c0, rotation=(0, math.pi / 2, 0))
    cut_ob = bpy.context.active_object; cut_ob.name = 'CutFace'; cut_ob.data.materials.append(m)

# ── 그림자 받이(바닥) ──
bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, 0))
ground = bpy.context.active_object; ground.name = 'Ground'; ground.is_shadow_catcher = True

# ── 빛 ──
sun_d = bpy.data.lights.new('Sun', 'SUN'); sun_d.energy = 3.2; sun_d.angle = math.radians(6)
sun = bpy.data.objects.new('Sun', sun_d); link(sun)
sun.rotation_euler = (-LIGHT).to_track_quat('-Z', 'Y').to_euler()
wd = bpy.data.worlds.new('W'); sc.world = wd; wd.use_nodes = True
bg = wd.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (0.62, 0.72, 0.86, 1); bg.inputs['Strength'].default_value = 0.45

# ── 카메라 — 정사영 · 수평에서 46.77° 내려다봄(남쪽에서 북쪽으로) ──
objs = [o for o in sc.objects if o.type in ('MESH', 'CURVE') and o.name != 'Ground']
dg = bpy.context.evaluated_depsgraph_get()
pts = []
for o in objs:
    ev = o.evaluated_get(dg)
    for c in ev.bound_box: pts.append(ev.matrix_world @ Vector(c))
fwd = Vector((0, math.cos(ELEV), -math.sin(ELEV)))          # 보는 방향
up = Vector((0, math.sin(ELEV), math.cos(ELEV)))            # 화면 위
pts += [p - LIGHT * (p.z / LIGHT.z) for p in list(pts)]   # 그림자가 땅에 닿는 자리도 틀 안에
xs = [p.x for p in pts]; vs = [p.dot(up) for p in pts]
pad = 6 * S
x0, x1 = math.floor(min(xs) - pad), math.ceil(max(xs) + pad)
v0, v1 = min(vs) - pad, max(vs) + pad
W = int(x1 - x0)
cam_d = bpy.data.cameras.new('Cam'); cam_d.type = 'ORTHO'; cam_d.ortho_scale = W
cam = bpy.data.objects.new('Cam', cam_d); link(cam); sc.camera = cam
cen = Vector(((x0 + x1) / 2, 0, 0)) + up * ((v0 + v1) / 2)
cam.location = cen - fwd * 400
cam.rotation_euler = fwd.to_track_quat('-Z', 'Y').to_euler()
Hv = v1 - v0
sc.render.resolution_x = W * args.ss
sc.render.resolution_y = int(round(Hv * args.ss))
cam_d.sensor_fit = 'HORIZONTAL'
sc.render.film_transparent = True
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'

# 기준점 — 줄기 밑동(0, 0, 0)이 그림의 어디인가(렌더 픽셀)
co = world_to_camera_view(sc, cam, Vector((trunk_pts[0][0].x, trunk_pts[0][0].y, 0)))
anchor = ((trunk_pts[0][0].x - x0) * args.ss, (v1 - Vector((trunk_pts[0][0].x, trunk_pts[0][0].y, 0)).dot(up)) * args.ss)   # 렌더 픽셀

# ── 1) Cycles 렌더(빛 · 그림자) ──
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'; sc.cycles.samples = args.samples
try: sc.cycles.use_denoising = True
except Exception: pass
sc.view_settings.view_transform = 'Standard'
sc.render.filepath = os.path.join(args.out, args.variant + '_lit.png')
bpy.ops.render.render(write_still=True)

# ── 1b) 송이 덩어리 빛(손그림 규칙용) — 잎 카드를 숨기고 속 덩어리를 겉까지 키워 잎 송이 하나하나의 부피 명암만 ──
if leaves:
    for o in sc.objects:
        if o.name.startswith('Leaf_') and not o.name.endswith('_in'): o.hide_render = True
        if o.name.endswith('_in'): o.scale = (1.2, 1.2, 1.2); o.material_slots[0].material = M_LEAF
    sc.render.filepath = os.path.join(args.out, args.variant + '_clump.png')
    bpy.ops.render.render(write_still=True)
    for o in sc.objects:
        if o.name.startswith('Leaf_') and not o.name.endswith('_in'): o.hide_render = False
        if o.name.endswith('_in'): o.scale = (1, 1, 1); o.material_slots[0].material = M_INNER

# ── 2) 재질 색 평면(부위 지도) — 손그림 규칙 방식용 ──
ground.hide_render = True
# 워크벤치는 GPU가 있어야 해서 — Cycles로 재질마다 평면 발광(빛 · 그림자 없음 · 거르기 없음)
for m in bpy.data.materials:
    nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Color'].default_value = m.diffuse_color; em.inputs['Strength'].default_value = 1
    out = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
sc.cycles.samples = 1; sc.cycles.use_denoising = False; sc.cycles.filter_width = 0.01
bg.inputs['Strength'].default_value = 0
sc.render.filepath = os.path.join(args.out, args.variant + '_id.png')
bpy.ops.render.render(write_still=True)

# ── 3) three.js용 내보내기 — 삼각형 배열(위치 · 법선 · 잎 색조 · 재질) · three 좌표(Y 위 · Z 남쪽) ──
import base64, array
out = {}
for o in sc.objects:
    if o.type not in ('MESH', 'CURVE') or o.name == 'Ground': continue
    ev = o.evaluated_get(dg); me = ev.to_mesh(); me.calc_loop_triangles()
    mw = ev.matrix_world; nm = mw.to_3x3().inverted().transposed()
    tint = me.color_attributes.get('tint') if hasattr(me, 'color_attributes') else None
    for tri in me.loop_triangles:
        mname = me.materials[tri.material_index].name if me.materials else 'Bark'
        d = out.setdefault(mname, {'p': array.array('f'), 'n': array.array('f'), 'c': array.array('f')})
        for li, vi in zip(tri.loops, tri.vertices):
            p = mw @ me.vertices[vi].co; n = (nm @ (me.corner_normals[li].vector if hasattr(me, 'corner_normals') else tri.normal)).normalized()
            d['p'].extend((p.x, p.z, -p.y)); d['n'].extend((n.x, n.z, -n.y))
            c = tint.data[vi].color if tint is not None and tint.domain == 'POINT' else (1, 1, 1, 1)
            d['c'].extend((c[0], c[1], c[2]))
    ev.to_mesh_clear()
json.dump({k: {kk: base64.b64encode(vv.tobytes()).decode() for kk, vv in v.items()} for k, v in out.items()}, open(os.path.join(args.out, args.variant + '_mesh.json'), 'w'))
meta = dict(variant=args.variant, ss=args.ss, elev=ELEV, x0=x0, v0=v0, v1=v1, W=W, Hv=Hv, anchor=anchor,
            res=[sc.render.resolution_x, sc.render.resolution_y], light=list(LIGHT), cam_center=list(cen),
            ids={'Bark': [0.42, 0.29, 0.19], 'Leaf': [0.31, 0.60, 0.24], 'LeafInner': [0.16, 0.33, 0.12], 'Cut': [0.78, 0.63, 0.42]})
json.dump(meta, open(os.path.join(args.out, args.variant + '.json'), 'w'), indent=1)
print('done', args.variant, meta['res'], 'anchor', [round(a, 1) for a in anchor])
