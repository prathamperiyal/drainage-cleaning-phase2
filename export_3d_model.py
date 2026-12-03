"""Generates static 3D CAD mesh files (.obj, .mtl, .stl) for the Phase 2
Drainage Cleaning System so they can be viewed in Blender, Fusion 360,
macOS Preview, or VS Code 3D Viewer extensions.
"""

import math
import os
import struct


class MeshCollector:
    def __init__(self):
        self.materials = {}
        self.groups = []  # list of (name, material, triangles)

    def define_material(self, name, rgb):
        self.materials[name] = rgb

    def add_group(self, name, material):
        tris = []
        self.groups.append((name, material, tris))
        return tris

    @staticmethod
    def _transform(pt, offset=(0, 0, 0), rot_y=0.0, rot_x=0.0):
        x, y, z = pt
        # Rotate X
        if rot_x:
            cx, sx = math.cos(rot_x), math.sin(rot_x)
            y, z = y * cx - z * sx, y * sx + z * cx
        # Rotate Y
        if rot_y:
            cy, sy = math.cos(rot_y), math.sin(rot_y)
            x, z = x * cy + z * sy, -x * sy + z * cy
        return (x + offset[0], y + offset[1], z + offset[2])

    @classmethod
    def add_box(cls, tris, center, size, offset=(0, 0, 0), rot_y=0.0, rot_x=0.0):
        cx, cy, cz = center
        hx, hy, hz = size[0] / 2.0, size[1] / 2.0, size[2] / 2.0
        x0, x1 = cx - hx, cx + hx
        y0, y1 = cy - hy, cy + hy
        z0, z1 = cz - hz, cz + hz

        quads = [
            ((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)),
            ((x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)),
            ((x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)),
            ((x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)),
            ((x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)),
            ((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)),
        ]
        for q in quads:
            p0 = cls._transform(q[0], offset, rot_y, rot_x)
            p1 = cls._transform(q[1], offset, rot_y, rot_x)
            p2 = cls._transform(q[2], offset, rot_y, rot_x)
            p3 = cls._transform(q[3], offset, rot_y, rot_x)
            tris.append((p0, p1, p2))
            tris.append((p0, p2, p3))

    @classmethod
    def add_cylinder(cls, tris, center, r_top, r_bot, height, segs=24, axis='y'):
        cx, cy, cz = center
        hy = height / 2.0

        def mp(x, y, z):
            if axis == 'x':
                return (cx + y, cy + x, cz + z)
            if axis == 'z':
                return (cx + x, cy + z, cz + y)
            return (cx + x, cy + y, cz + z)

        for i in range(segs):
            a0 = (i / segs) * 2 * math.pi
            a1 = ((i + 1) / segs) * 2 * math.pi
            c0, s0 = math.cos(a0), math.sin(a0)
            c1, s1 = math.cos(a1), math.sin(a1)
            b0 = mp(c0 * r_bot, -hy, s0 * r_bot)
            b1 = mp(c1 * r_bot, -hy, s1 * r_bot)
            t0 = mp(c0 * r_top, hy, s0 * r_top)
            t1 = mp(c1 * r_top, hy, s1 * r_top)
            tris.append((b0, t0, t1))
            tris.append((b0, t1, b1))
            tris.append((mp(0, hy, 0), t1, t0))
            tris.append((mp(0, -hy, 0), b0, b1))


def build_phase2_assembly():
    mc = MeshCollector()
    mc.define_material('concrete', (0.50, 0.54, 0.59))
    mc.define_material('steel_mesh', (0.78, 0.84, 0.90))
    mc.define_material('machine_orange', (0.94, 0.60, 0.12))
    mc.define_material('machine_dark', (0.22, 0.26, 0.32))
    mc.define_material('motor_blue', (0.16, 0.48, 0.78))
    mc.define_material('bin_green', (0.16, 0.56, 0.34))
    mc.define_material('sensor_yellow', (0.95, 0.72, 0.14))

    # 1. Drainage U-Channel
    ch = mc.add_group('DrainageChannel', 'concrete')
    mc.add_box(ch, (0, -0.15, 0), (18.0, 0.30, 3.90))
    mc.add_box(ch, (0, 1.10, -1.775), (18.0, 2.20, 0.35))
    mc.add_box(ch, (0, 1.10, 1.775), (18.0, 2.20, 0.35))

    # 2. Perpendicular Filter Mesh at x = 2.6
    fm = mc.add_group('PerpendicularFilterMesh', 'steel_mesh')
    mx = 2.6
    mc.add_box(fm, (mx, 1.075, -1.55), (0.14, 2.15, 0.10))
    mc.add_box(fm, (mx, 1.075, 1.55), (0.14, 2.15, 0.10))
    mc.add_box(fm, (mx, 2.10, 0), (0.14, 0.10, 3.20))
    mc.add_box(fm, (mx, 0.05, 0), (0.14, 0.10, 3.20))
    for i in range(1, 16):
        z = -1.6 + (i / 16.0) * 3.2
        mc.add_box(fm, (mx, 1.075, z), (0.045, 2.05, 0.035))
    for j in range(1, 6):
        y = (j / 6.0) * 2.05
        mc.add_box(fm, (mx, y, 0), (0.03, 0.03, 3.10))

    # 3. Water Level Sensor Assembly
    sn = mc.add_group('WaterLevelSensor', 'sensor_yellow')
    sx, sz = -1.8, -1.82
    mc.add_cylinder(sn, (sx, 1.37, sz), 0.08, 0.10, 2.75, 16)
    mc.add_box(sn, (sx, 2.72, sz + 0.62), (0.12, 0.10, 1.35))
    mc.add_box(sn, (sx, 2.60, sz + 1.15), (0.34, 0.22, 0.34))

    # 4. Side Platform & Pedestal
    bx, by, bz = 1.55, 2.95, 2.85
    pad = mc.add_group('SideMachinePlatform', 'concrete')
    mc.add_box(pad, (0.25, -0.14, 3.65), (6.2, 0.32, 3.6))

    ped = mc.add_group('PedestalColumn', 'machine_orange')
    mc.add_cylinder(ped, (bx, 0.22, bz), 0.68, 0.82, 0.45, 24)
    mc.add_cylinder(ped, (bx, 1.55, bz), 0.38, 0.44, 2.25, 24)

    ctrl = mc.add_group('ControlBox', 'machine_dark')
    mc.add_box(ctrl, (bx + 0.65, 1.45, bz + 0.15), (0.62, 0.78, 0.42))

    # 5. Rotating Turret, Motor & Boom Arm (shown mid-lift over channel)
    turret = mc.add_group('RotatingTurret', 'machine_dark')
    mc.add_cylinder(turret, (bx, by, bz), 0.46, 0.46, 0.65, 24)

    motor = mc.add_group('DriveMotor', 'motor_blue')
    mc.add_cylinder(motor, (bx + 0.55, by + 0.05, bz + 0.12), 0.28, 0.28, 0.72, 20, 'x')

    arm = mc.add_group('BoomArm', 'machine_orange')
    arm_len = 3.35
    arm_pitch = 0.35  # tilted downward toward water
    # In local pivot frame, arm extends -Z; after rot_x(-arm_pitch), tip lowers
    mc.add_box(arm, (0, 0, -arm_len / 2.0), (0.24, 0.22, arm_len), offset=(bx, by, bz), rot_x=-arm_pitch)

    # Perforated Scoop at tip
    scoop = mc.add_group('PerforatedScoop', 'steel_mesh')
    tip_y = by - arm_len * math.sin(arm_pitch)
    tip_z = bz - arm_len * math.cos(arm_pitch)
    # Scoop bars
    mc.add_box(scoop, (0, 0.30, -0.82), (1.15, 0.60, 0.06), offset=(bx, tip_y, tip_z))
    mc.add_box(scoop, (0, 0.30, 0.82), (1.15, 0.60, 0.06), offset=(bx, tip_y, tip_z))
    for i in range(9):
        lz = -0.80 + (i / 8.0) * 1.60
        mc.add_box(scoop, (0, 0.03, lz), (1.15, 0.05, 0.05), offset=(bx, tip_y, tip_z))
        mc.add_box(scoop, (-0.55, 0.30, lz), (0.05, 0.60, 0.05), offset=(bx, tip_y, tip_z))

    # 6. Trash Collector Bin on side bank
    bin_yaw = 1.85
    dump_r = 3.32
    bin_x = bx - dump_r * math.sin(bin_yaw)
    bin_z = bz - dump_r * math.cos(bin_yaw)
    tbin = mc.add_group('TrashCollectorBin', 'bin_green')
    w, h, d, wall = 1.95, 1.55, 1.85, 0.11
    mc.add_box(tbin, (bin_x, 0.12 + wall / 2, bin_z), (w, wall, d))
    mc.add_box(tbin, (bin_x, 0.12 + h / 2, bin_z + d / 2 - wall / 2), (w, h, wall))
    mc.add_box(tbin, (bin_x, 0.12 + h / 2, bin_z - d / 2 + wall / 2), (w, h, wall))
    mc.add_box(tbin, (bin_x - w / 2 + wall / 2, 0.12 + h / 2, bin_z), (wall, h, d - wall * 2))
    mc.add_box(tbin, (bin_x + w / 2 - wall / 2, 0.12 + h / 2, bin_z), (wall, h, d - wall * 2))

    return mc


def write_obj_mtl(mc, out_dir):
    obj_path = os.path.join(out_dir, 'drainage_phase2_assembly.obj')
    mtl_path = os.path.join(out_dir, 'drainage_phase2_assembly.mtl')

    with open(mtl_path, 'w', encoding='utf-8') as f:
        for name, rgb in mc.materials.items():
            f.write(f'newmtl {name}\n')
            f.write(f'Kd {rgb[0]:.4f} {rgb[1]:.4f} {rgb[2]:.4f}\n')
            f.write('Ka 0.1500 0.1500 0.1500\n')
            f.write('Ks 0.2500 0.2500 0.2500\n')
            f.write('Ns 48.0\n\n')

    with open(obj_path, 'w', encoding='utf-8') as f:
        f.write('mtllib drainage_phase2_assembly.mtl\n')
        v_idx = 1
        for gname, mat_name, tris in mc.groups:
            f.write(f'o {gname}\n')
            f.write(f'usemtl {mat_name}\n')
            for p0, p1, p2 in tris:
                f.write(f'v {p0[0]:.5f} {p0[1]:.5f} {p0[2]:.5f}\n')
                f.write(f'v {p1[0]:.5f} {p1[1]:.5f} {p1[2]:.5f}\n')
                f.write(f'v {p2[0]:.5f} {p2[1]:.5f} {p2[2]:.5f}\n')
                f.write(f'f {v_idx} {v_idx + 1} {v_idx + 2}\n')
                v_idx += 3

    return obj_path, mtl_path


def write_binary_stl(mc, out_dir):
    stl_path = os.path.join(out_dir, 'drainage_phase2_assembly.stl')
    all_tris = [tri for _, _, tris in mc.groups for tri in tris]
    with open(stl_path, 'wb') as f:
        header = b'Phase 2 Drainage Cleaning System 3D Model'
        f.write(header.ljust(80, b'\x00'))
        f.write(struct.pack('<I', len(all_tris)))
        for p0, p1, p2 in all_tris:
            ux, uy, uz = p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]
            vx, vy, vz = p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]
            nx = uy * vz - uz * vy
            ny = uz * vx - ux * vz
            nz = ux * vy - uy * vx
            length = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
            nx, ny, nz = nx / length, ny / length, nz / length
            f.write(struct.pack(
                '<12fH',
                nx, ny, nz,
                p0[0], p0[1], p0[2],
                p1[0], p1[1], p1[2],
                p2[0], p2[1], p2[2],
                0
            ))
    return stl_path, len(all_tris)


if __name__ == '__main__':
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'models')
    os.makedirs(out, exist_ok=True)
    assembly = build_phase2_assembly()
    obj_p, mtl_p = write_obj_mtl(assembly, out)
    stl_p, count = write_binary_stl(assembly, out)
    print(f'Generated {obj_p}')
    print(f'Generated {mtl_p}')
    print(f'Generated {stl_p} ({count} triangles)')
