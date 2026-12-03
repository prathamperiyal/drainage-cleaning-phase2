/**
 * Procedural 3D triangle mesh generators + STL/OBJ exporters.
 * Every mesh produces flat/smooth triangle arrays: { positions, normals, uvs }
 * ready for WebGL2 VAO upload and direct STL/OBJ export.
 */

export class MeshBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.uvs = [];
  }

  addTriangle(p1, p2, p3, n1, n2, n3, uv1 = [0, 0], uv2 = [1, 0], uv3 = [0, 1]) {
    this.positions.push(...p1, ...p2, ...p3);
    if (!n1) {
      const ux = p2[0] - p1[0], uy = p2[1] - p1[1], uz = p2[2] - p1[2];
      const vx = p3[0] - p1[0], vy = p3[1] - p1[1], vz = p3[2] - p1[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      this.normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    } else {
      this.normals.push(...n1, ...n2, ...n3);
    }
    this.uvs.push(...uv1, ...uv2, ...uv3);
  }

  addQuad(p1, p2, p3, p4, normal = null) {
    this.addTriangle(p1, p2, p3, normal, normal, normal, [0, 0], [1, 0], [1, 1]);
    this.addTriangle(p1, p3, p4, normal, normal, normal, [0, 0], [1, 1], [0, 1]);
  }

  addBox(cx, cy, cz, sx, sy, sz) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const x0 = cx - hx, x1 = cx + hx;
    const y0 = cy - hy, y1 = cy + hy;
    const z0 = cz - hz, z1 = cz + hz;

    // +Z
    this.addQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
    // -Z
    this.addQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]);
    // +X
    this.addQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]);
    // -X
    this.addQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
    // +Y
    this.addQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]);
    // -Y
    this.addQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
  }

  addCylinder(cx, cy, cz, rTop, rBottom, height, segments = 24, axis = 'y') {
    const hy = height / 2;
    const mapCoord = (x, y, z) => {
      if (axis === 'x') return [cx + y, cy + x, cz + z];
      if (axis === 'z') return [cx + x, cy + z, cz + y];
      return [cx + x, cy + y, cz + z];
    };
    const mapNorm = (nx, ny, nz) => {
      if (axis === 'x') return [ny, nx, nz];
      if (axis === 'z') return [nx, nz, ny];
      return [nx, ny, nz];
    };

    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);

      const b0 = mapCoord(c0 * rBottom, -hy, s0 * rBottom);
      const b1 = mapCoord(c1 * rBottom, -hy, s1 * rBottom);
      const t0 = mapCoord(c0 * rTop, hy, s0 * rTop);
      const t1 = mapCoord(c1 * rTop, hy, s1 * rTop);

      const slope = (rBottom - rTop) / (height || 1);
      const n0 = mapNorm(c0, slope, s0);
      const n1 = mapNorm(c1, slope, s1);
      const len0 = Math.hypot(...n0) || 1;
      const len1 = Math.hypot(...n1) || 1;
      const sn0 = n0.map(v => v / len0);
      const sn1 = n1.map(v => v / len1);

      // Side quad (CCW outside)
      this.addTriangle(b0, t0, t1, sn0, sn0, sn1, [i / segments, 0], [i / segments, 1], [(i + 1) / segments, 1]);
      this.addTriangle(b0, t1, b1, sn0, sn1, sn1, [i / segments, 0], [(i + 1) / segments, 1], [(i + 1) / segments, 0]);

      // Top cap
      if (rTop > 0.0001) {
        const tc = mapCoord(0, hy, 0);
        const tn = mapNorm(0, 1, 0);
        this.addTriangle(tc, t1, t0, tn, tn, tn);
      }
      // Bottom cap
      if (rBottom > 0.0001) {
        const bc = mapCoord(0, -hy, 0);
        const bn = mapNorm(0, -1, 0);
        this.addTriangle(bc, b0, b1, bn, bn, bn);
      }
    }
  }

  /**
   * Builds a subdivided plane grid on XZ for animated water surface.
   */
  addGridPlaneXZ(cx, cy, cz, width, depth, segX, segZ) {
    const x0 = cx - width / 2;
    const z0 = cz - depth / 2;
    const dx = width / segX;
    const dz = depth / segZ;
    for (let ix = 0; ix < segX; ix++) {
      for (let iz = 0; iz < segZ; iz++) {
        const px0 = x0 + ix * dx;
        const px1 = px0 + dx;
        const pz0 = z0 + iz * dz;
        const pz1 = pz0 + dz;
        const u0 = ix / segX, u1 = (ix + 1) / segX;
        const v0 = iz / segZ, v1 = (iz + 1) / segZ;
        this.addTriangle(
          [px0, cy, pz0], [px0, cy, pz1], [px1, cy, pz1],
          [0, 1, 0], [0, 1, 0], [0, 1, 0],
          [u0, v0], [u0, v1], [u1, v1]
        );
        this.addTriangle(
          [px0, cy, pz0], [px1, cy, pz1], [px1, cy, pz0],
          [0, 1, 0], [0, 1, 0], [0, 1, 0],
          [u0, v0], [u1, v1], [u1, v0]
        );
      }
    }
  }

  build() {
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      uvs: new Float32Array(this.uvs),
      vertexCount: this.positions.length / 3,
    };
  }
}

export function createBoxMesh(sx = 1, sy = 1, sz = 1, cx = 0, cy = 0, cz = 0) {
  const b = new MeshBuilder();
  b.addBox(cx, cy, cz, sx, sy, sz);
  return b.build();
}

export function createCylinderMesh(rTop, rBottom, height, segments = 24, axis = 'y') {
  const b = new MeshBuilder();
  b.addCylinder(0, 0, 0, rTop, rBottom, height, segments, axis);
  return b.build();
}

/**
 * Generates an open-top hollow rectangular bin with thick walls and a rim.
 */
export function createHollowBinMesh(width, height, depth, wall = 0.1) {
  const b = new MeshBuilder();
  // Bottom slab
  b.addBox(0, wall / 2, 0, width, wall, depth);
  // Front & back walls (+Z, -Z)
  b.addBox(0, height / 2, depth / 2 - wall / 2, width, height, wall);
  b.addBox(0, height / 2, -depth / 2 + wall / 2, width, height, wall);
  // Left & right walls (-X, +X)
  b.addBox(-width / 2 + wall / 2, height / 2, 0, wall, height, depth - wall * 2);
  b.addBox(width / 2 - wall / 2, height / 2, 0, wall, height, depth - wall * 2);
  // Top rim flange
  const rim = 0.06;
  b.addBox(0, height + rim / 2, depth / 2 - wall / 2, width + 0.12, rim, wall + 0.1);
  b.addBox(0, height + rim / 2, -depth / 2 + wall / 2, width + 0.12, rim, wall + 0.1);
  b.addBox(-width / 2 + wall / 2, height + rim / 2, 0, wall + 0.1, rim, depth - wall * 2);
  b.addBox(width / 2 - wall / 2, height + rim / 2, 0, wall + 0.1, rim, depth - wall * 2);
  return b.build();
}

/**
 * Generates a perforated scoop/rake bucket: open at the front (+X or -Z depending on local frame),
 * with slotted bottom/back rake tines so water drains out while trash stays inside.
 */
export function createPerforatedScoopMesh(width = 1.6, depth = 1.15, height = 0.65) {
  const b = new MeshBuilder();
  const bar = 0.055;
  // Side cheeks
  b.addBox(0, height * 0.45, -width / 2 + bar / 2, depth, height * 0.9, bar);
  b.addBox(0, height * 0.45, width / 2 - bar / 2, depth, height * 0.9, bar);
  // Top & front lip crossbars
  b.addBox(-depth / 2 + bar / 2, height * 0.88, 0, bar, bar * 1.4, width);
  b.addBox(depth / 2 - bar / 2, bar * 0.6, 0, bar * 1.3, bar, width);
  // Perforated bottom rake tines (parallel along X so water drains through gaps)
  const tineCount = 9;
  for (let i = 0; i < tineCount; i++) {
    const z = -width / 2 + bar + (i / (tineCount - 1)) * (width - bar * 2);
    // Bottom tine
    b.addBox(0, bar * 0.5, z, depth, bar * 0.85, bar * 0.85);
    // Back vertical tine
    b.addBox(-depth / 2 + bar / 2, height * 0.45, z, bar * 0.85, height * 0.88, bar * 0.85);
  }
  // Rear mounting bracket plate
  b.addBox(-depth / 2 - 0.06, height * 0.55, 0, 0.12, height * 0.45, 0.55);
  return b.build();
}

/**
 * Generates the perpendicular drainage filter mesh / bar screen placed across the channel.
 */
export function createPerpendicularFilterMesh(channelWidth = 3.2, height = 2.15) {
  const b = new MeshBuilder();
  const frameThick = 0.1;
  // Outer steel frame
  b.addBox(0, height / 2, -channelWidth / 2 + frameThick / 2, 0.14, height, frameThick);
  b.addBox(0, height / 2, channelWidth / 2 - frameThick / 2, 0.14, height, frameThick);
  b.addBox(0, height - frameThick / 2, 0, 0.14, frameThick, channelWidth);
  b.addBox(0, frameThick / 2, 0, 0.14, frameThick, channelWidth);

  // Vertical filter bars (perpendicular to X-axis flow)
  const vCount = 17;
  for (let i = 1; i < vCount - 1; i++) {
    const z = -channelWidth / 2 + (i / (vCount - 1)) * channelWidth;
    b.addBox(0, height / 2, z, 0.045, height - frameThick, 0.035);
  }
  // Horizontal cross-wire / mesh stiffeners
  const hCount = 6;
  for (let j = 1; j < hCount; j++) {
    const y = (j / hCount) * (height - frameThick);
    b.addBox(0, y, 0, 0.03, 0.03, channelWidth - frameThick);
  }
  return b.build();
}

/**
 * Generates an open concrete U-channel drainage structure along the X-axis.
 */
export function createDrainageChannelMesh(length = 18, innerWidth = 3.2, wallHeight = 2.2, wallThick = 0.35) {
  const b = new MeshBuilder();
  const floorThick = 0.3;
  // Channel bed (top surface at y = 0)
  b.addBox(0, -floorThick / 2, 0, length, floorThick, innerWidth + wallThick * 2);
  // Far wall (-Z)
  b.addBox(0, wallHeight / 2, -(innerWidth / 2 + wallThick / 2), length, wallHeight, wallThick);
  // Near wall (+Z)
  b.addBox(0, wallHeight / 2, innerWidth / 2 + wallThick / 2, length, wallHeight, wallThick);
  // Top coping ledges
  b.addBox(0, wallHeight + 0.05, -(innerWidth / 2 + wallThick / 2), length, 0.1, wallThick + 0.16);
  b.addBox(0, wallHeight + 0.05, innerWidth / 2 + wallThick / 2, length, 0.1, wallThick + 0.16);
  return b.build();
}

/**
 * Exports an array of { mesh, modelMatrix, name } objects to an ASCII STL string
 * so the user can download the full 3D model directly from the simulator.
 */
export function exportSceneToSTL(items, transformPointFn) {
  const lines = ['solid DrainageCleaningPhase2'];
  for (const item of items) {
    const { mesh, modelMatrix } = item;
    if (!mesh || !mesh.positions) continue;
    const pos = mesh.positions;
    for (let i = 0; i < pos.length; i += 9) {
      const p1 = transformPointFn(modelMatrix, [pos[i], pos[i + 1], pos[i + 2]]);
      const p2 = transformPointFn(modelMatrix, [pos[i + 3], pos[i + 4], pos[i + 5]]);
      const p3 = transformPointFn(modelMatrix, [pos[i + 6], pos[i + 7], pos[i + 8]]);

      const ux = p2[0] - p1[0], uy = p2[1] - p1[1], uz = p2[2] - p1[2];
      const vx = p3[0] - p1[0], vy = p3[1] - p1[1], vz = p3[2] - p1[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;

      lines.push(`  facet normal ${nx.toFixed(5)} ${ny.toFixed(5)} ${nz.toFixed(5)}`);
      lines.push('    outer loop');
      lines.push(`      vertex ${p1[0].toFixed(5)} ${p1[1].toFixed(5)} ${p1[2].toFixed(5)}`);
      lines.push(`      vertex ${p2[0].toFixed(5)} ${p2[1].toFixed(5)} ${p2[2].toFixed(5)}`);
      lines.push(`      vertex ${p3[0].toFixed(5)} ${p3[1].toFixed(5)} ${p3[2].toFixed(5)}`);
      lines.push('    endloop');
      lines.push('  endfacet');
    }
  }
  lines.push('endsolid DrainageCleaningPhase2');
  return lines.join('\n');
}
