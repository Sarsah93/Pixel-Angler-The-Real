"""348 시안 2 — 프리렌더 소품 공통(Blender bpy).

- MeshBuilder: 재질마다 메시 하나에 상자 · 깎은 상자 · 원기둥 · 다각 기둥 · 잎 송이를 모은다(면마다 색조 tint).
- finish(): 그림자 받이 · 빛 · 게임 빗각 정사영 카메라 · 재질 평면(Cycles 발광) · three.js용 삼각형 배열 · 기준점 JSON.
좌표: 1 단위 = 게임 화면 1px · X 오른쪽 · Y 북쪽(화면 위) · Z 위. 소품의 기준점(놓는 점) = 원점(바닥 앞 가운데).
"""
import array, base64, json, math, os, random
import bpy, bmesh
from mathutils import Vector

ELEV = math.atan(1 / 0.94)
LIGHT = Vector((-0.62, -0.5, 1.25)).normalized()

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene

def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

class Mat:
    """재질 — hex(sRGB) · 팔레트 램프 이름 · 잎 카드처럼 양면인가"""
    def __init__(self, name, hex_, ramp, double=False):
        self.name, self.hex, self.ramp, self.double = name, hex_, ramp, double
        r, g, b = [((hex_ >> s) & 255) / 255 for s in (16, 8, 0)]
        self.lin = (srgb_to_lin(r), srgb_to_lin(g), srgb_to_lin(b), 1)
        m = bpy.data.materials.new(name); m.diffuse_color = self.lin
        self.bmat = m

class MeshBuilder:
    def __init__(self, seed=1):
        self.parts = {}            # 재질 이름 → (Mat, bmesh, [tint …])
        self.R = random.Random(seed)
    def _bm(self, mat):
        if mat.name not in self.parts: self.parts[mat.name] = (mat, bmesh.new(), [])
        return self.parts[mat.name]
    def _face(self, mat, verts, tint=1.0):
        _, bm, tints = self._bm(mat)
        vs = [bm.verts.new(v) for v in verts]
        try:
            bm.faces.new(vs); tints.append(tint if isinstance(tint, tuple) else (tint, tint, tint))
        except ValueError: pass
    def box(self, mat, x0, y0, z0, x1, y1, z1, tint=1.0, bevel=0.0, faces='all'):
        """상자 — bevel > 0이면 윗면을 안쪽으로 줄여 모서리가 깎인 판(돌 · 기와 · 보도블록)"""
        b = bevel
        lo = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)]
        hi = [(x0 + b, y0 + b, z1), (x1 - b, y0 + b, z1), (x1 - b, y1 - b, z1), (x0 + b, y1 - b, z1)]
        F = [(hi, None)]
        sides = [(lo[0], lo[1], hi[1], hi[0]), (lo[1], lo[2], hi[2], hi[1]), (lo[2], lo[3], hi[3], hi[2]), (lo[3], lo[0], hi[0], hi[3])]
        self._face(mat, hi, tint)
        for s in sides: self._face(mat, s, tint)
        if faces == 'all': self._face(mat, list(reversed(lo)), tint)
    def quad(self, mat, pts, tint=1.0):
        self._face(mat, pts, tint)
    def prism(self, mat, poly, z0, z1, tint=1.0):
        """바닥 다각형(반시계)을 z0 → z1로 세운 기둥"""
        n = len(poly)
        self._face(mat, [(x, y, z1) for x, y in poly], tint)
        self._face(mat, [(x, y, z0) for x, y in reversed(poly)], tint)
        for i in range(n):
            a, b = poly[i], poly[(i + 1) % n]
            self._face(mat, [(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1)], tint)
    def cyl(self, mat, cx, cy, r, z0, z1, n=12, tint=1.0, r1=None):
        r1 = r if r1 is None else r1
        bot = [(cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n), z0) for i in range(n)]
        top = [(cx + r1 * math.cos(2 * math.pi * i / n), cy + r1 * math.sin(2 * math.pi * i / n), z1) for i in range(n)]
        self._face(mat, top, tint); self._face(mat, list(reversed(bot)), tint)
        for i in range(n):
            j = (i + 1) % n; self._face(mat, [bot[i], bot[j], top[j], top[i]], tint)
    def tube(self, mat, a, b, r, n=8, tint=1.0):
        """a → b 원통(가지 · 팔걸이 · 가로등 팔)"""
        a, b = Vector(a), Vector(b); d = (b - a).normalized()
        t1 = d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))).normalized(); t2 = d.cross(t1)
        ra = [a + (t1 * math.cos(2 * math.pi * i / n) + t2 * math.sin(2 * math.pi * i / n)) * r for i in range(n)]
        rb = [b + (t1 * math.cos(2 * math.pi * i / n) + t2 * math.sin(2 * math.pi * i / n)) * r for i in range(n)]
        for i in range(n):
            j = (i + 1) % n; self._face(mat, [ra[i], ra[j], rb[j], rb[i]], tint)
        self._face(mat, list(reversed(ra)), tint); self._face(mat, rb, tint)
    def blob(self, mat, c, r, sub=2, tint=1.0, squash=1.0, jitter=0.08):
        """울퉁불퉁한 공(잎 송이 속 · 돌)"""
        tmp = bmesh.new(); bmesh.ops.create_icosphere(tmp, subdivisions=sub, radius=1)
        for f in tmp.faces:
            pts = []
            for v in f.verts:
                n = v.co.normalized(); k = 1 + jitter * math.sin(n.x * 5 + c[0]) * math.sin(n.y * 4 + c[1])
                pts.append((c[0] + n.x * r * k, c[1] + n.y * r * k, c[2] + n.z * r * k * squash))
            self._face(mat, pts, tint)
        tmp.free()
    def leaves(self, mat, c, r, count, size=(3.4, 2.0), up_bias=0.55):
        """잎 카드 — 송이 겉면에 바깥을 보는 작은 잎(색조를 장마다 다르게)"""
        R = self.R
        for i in range(count):
            z = R.uniform(-up_bias, 1.0); ph = R.uniform(0, 2 * math.pi)
            n = Vector((math.sqrt(1 - z * z) * math.cos(ph), math.sqrt(1 - z * z) * math.sin(ph), z))
            p = Vector(c) + n * r * R.uniform(0.86, 1.06)
            nn = (n + Vector((R.uniform(-0.6, 0.6), R.uniform(-0.6, 0.6), R.uniform(-0.3, 0.6)))).normalized()
            t1 = nn.cross(Vector((0, 0, 1)) if abs(nn.z) < 0.9 else Vector((1, 0, 0))).normalized(); t2 = nn.cross(t1)
            rot = R.uniform(0, math.pi); a1 = t1 * math.cos(rot) + t2 * math.sin(rot); a2 = nn.cross(a1)
            L, Wd = R.uniform(0.85, 1.25) * size[0], R.uniform(0.85, 1.25) * size[1]
            g = R.uniform(0.82, 1.18); y = R.uniform(-0.08, 0.1)
            self._face(mat, [p + a1 * L * sx + a2 * Wd * sy for sx, sy in ((-0.5, 0), (0, -0.5), (0.5, 0), (0, 0.5))], (min(1.4, g + y), min(1.4, g), max(0.5, g - 0.12)))
    def build(self, sc):
        objs = []
        for name, (mat, bm, tints) in self.parts.items():
            me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
            col = me.color_attributes.new('tint', 'FLOAT_COLOR', 'CORNER')
            for fi, poly in enumerate(me.polygons):
                t = tints[fi] if fi < len(tints) else (1, 1, 1)
                for li in poly.loop_indices: col.data[li].color = (t[0], t[1], t[2], 1)
            ob = bpy.data.objects.new(name, me); ob.data.materials.append(mat.bmat); sc.collection.objects.link(ob); objs.append(ob)
        return objs

def finish(sc, out, variant, mats, ss=4, ground=False, frame=None, pad=4, shadow_catcher=True):
    """카메라 · 재질 평면 · 삼각형 배열 · 기준점. frame = (x0, x1, ymin, ymax) — 땅처럼 화면 틀을 정해 굽을 때"""
    os.makedirs(out, exist_ok=True)
    dg = bpy.context.evaluated_depsgraph_get()
    objs = [o for o in sc.objects if o.type == 'MESH']
    fwd = Vector((0, math.cos(ELEV), -math.sin(ELEV))); up = Vector((0, math.sin(ELEV), math.cos(ELEV)))
    if frame:
        x0, x1, ymin, ymax = frame
        v0, v1 = ymin * math.sin(ELEV), ymax * math.sin(ELEV)
    else:
        pts = []
        for o in objs:
            ev = o.evaluated_get(dg)
            for c in ev.bound_box: pts.append(ev.matrix_world @ Vector(c))
        if shadow_catcher: pts += [p - LIGHT * (p.z / LIGHT.z) for p in list(pts)]
        x0 = math.floor(min(p.x for p in pts) - pad); x1 = math.ceil(max(p.x for p in pts) + pad)
        vs = [p.dot(up) for p in pts]; v0, v1 = min(vs) - pad, max(vs) + pad
    W, Hv = int(x1 - x0), v1 - v0
    cam_d = bpy.data.cameras.new('Cam'); cam_d.type = 'ORTHO'; cam_d.ortho_scale = W; cam_d.sensor_fit = 'HORIZONTAL'
    cam = bpy.data.objects.new('Cam', cam_d); sc.collection.objects.link(cam); sc.camera = cam
    cen = Vector(((x0 + x1) / 2, 0, 0)) + up * ((v0 + v1) / 2)
    cam.location = cen - fwd * 600; cam.rotation_euler = fwd.to_track_quat('-Z', 'Y').to_euler(); cam_d.clip_end = 2000
    sc.render.resolution_x = W * ss; sc.render.resolution_y = int(round(Hv * ss))
    sc.render.film_transparent = True; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
    # 재질 평면(부위 지도) — Cycles 발광 1표본
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 1; sc.cycles.use_denoising = False; sc.cycles.filter_width = 0.01
    sc.view_settings.view_transform = 'Standard'
    for mt in mats:
        m = mt.bmat; m.use_nodes = True; nt = m.node_tree
        for n in list(nt.nodes): nt.nodes.remove(n)
        em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Color'].default_value = m.diffuse_color
        o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(em.outputs['Emission'], o.inputs['Surface'])
    wd = bpy.data.worlds.new('W'); sc.world = wd
    sc.render.filepath = os.path.join(out, variant + '_id.png'); bpy.ops.render.render(write_still=True)
    # three.js용 삼각형 배열(three 좌표: Y 위 · Z 남쪽)
    res = {}
    for o in objs:
        ev = o.evaluated_get(dg); me = ev.to_mesh(); me.calc_loop_triangles(); mw = ev.matrix_world
        tint = me.color_attributes.get('tint')
        for tri in me.loop_triangles:
            mname = me.materials[tri.material_index].name if me.materials else o.name
            d = res.setdefault(mname, {'p': array.array('f'), 'n': array.array('f'), 'c': array.array('f')})
            nrm = (mw.to_3x3() @ tri.normal).normalized()
            for li, vi in zip(tri.loops, tri.vertices):
                p = mw @ me.vertices[vi].co
                d['p'].extend((p.x, p.z, -p.y)); d['n'].extend((nrm.x, nrm.z, -nrm.y))
                c = tint.data[li].color if tint is not None and tint.domain == 'CORNER' else (tint.data[vi].color if tint is not None else (1, 1, 1, 1))
                d['c'].extend((c[0], c[1], c[2]))
        ev.to_mesh_clear()
    json.dump({k: {kk: base64.b64encode(vv.tobytes()).decode() for kk, vv in v.items()} for k, v in res.items()}, open(os.path.join(out, variant + '_mesh.json'), 'w'))
    meta = dict(variant=variant, ss=ss, elev=ELEV, x0=x0, v0=v0, v1=v1, W=W, Hv=Hv, res=[sc.render.resolution_x, sc.render.resolution_y],
                light=list(LIGHT), cam_center=list(cen), ground=ground, shadow=shadow_catcher,
                anchor=[(0 - x0) * ss, (v1 - 0) * ss],
                ids={m.name: list(m.lin[:3]) for m in mats},
                mats={m.name: {'hex': '#%06x' % m.hex, 'ramp': m.ramp, 'double': m.double} for m in mats})
    json.dump(meta, open(os.path.join(out, variant + '.json'), 'w'), indent=1)
    print('done', variant, meta['res'], 'x0', x0, 'v1', round(v1, 1))
    return meta
