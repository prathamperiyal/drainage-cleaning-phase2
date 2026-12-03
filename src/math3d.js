/**
 * Lightweight 3D vector and column-major 4x4 matrix math utilities for WebGL2.
 */

export const vec3 = {
  create(x = 0, y = 0, z = 0) {
    return new Float32Array([x, y, z]);
  },
  add(a, b) {
    return new Float32Array([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
  },
  sub(a, b) {
    return new Float32Array([a[0] - b[0], a[1] - b[1], a[2] - b[2]]);
  },
  scale(a, s) {
    return new Float32Array([a[0] * s, a[1] * s, a[2] * s]);
  },
  dot(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  },
  cross(a, b) {
    return new Float32Array([
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ]);
  },
  length(a) {
    return Math.hypot(a[0], a[1], a[2]);
  },
  normalize(a) {
    const len = Math.hypot(a[0], a[1], a[2]) || 1;
    return new Float32Array([a[0] / len, a[1] / len, a[2] / len]);
  },
  lerp(a, b, t) {
    return new Float32Array([
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ]);
  },
};

export const mat4 = {
  identity() {
    const out = new Float32Array(16);
    out[0] = 1;
    out[5] = 1;
    out[10] = 1;
    out[15] = 1;
    return out;
  },

  multiply(a, b) {
    const out = new Float32Array(16);
    for (let col = 0; col < 4; col++) {
      const b0 = b[col * 4];
      const b1 = b[col * 4 + 1];
      const b2 = b[col * 4 + 2];
      const b3 = b[col * 4 + 3];
      out[col * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
      out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
      out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  },

  translation(x, y, z) {
    const out = mat4.identity();
    out[12] = x;
    out[13] = y;
    out[14] = z;
    return out;
  },

  scaling(x, y, z) {
    const out = new Float32Array(16);
    out[0] = x;
    out[5] = y;
    out[10] = z;
    out[15] = 1;
    return out;
  },

  rotationX(rad) {
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const out = mat4.identity();
    out[5] = c;
    out[6] = s;
    out[9] = -s;
    out[10] = c;
    return out;
  },

  rotationY(rad) {
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const out = mat4.identity();
    out[0] = c;
    out[2] = -s;
    out[8] = s;
    out[10] = c;
    return out;
  },

  rotationZ(rad) {
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const out = mat4.identity();
    out[0] = c;
    out[1] = s;
    out[4] = -s;
    out[5] = c;
    return out;
  },

  perspective(fovRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovRad / 2);
    const nf = 1 / (near - far);
    const out = new Float32Array(16);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1;
    out[14] = 2 * far * near * nf;
    return out;
  },

  lookAt(eye, target, up) {
    const zAxis = vec3.normalize(vec3.sub(eye, target));
    const xAxis = vec3.normalize(vec3.cross(up, zAxis));
    const yAxis = vec3.cross(zAxis, xAxis);

    const out = new Float32Array(16);
    out[0] = xAxis[0];
    out[1] = yAxis[0];
    out[2] = zAxis[0];
    out[3] = 0;

    out[4] = xAxis[1];
    out[5] = yAxis[1];
    out[6] = zAxis[1];
    out[7] = 0;

    out[8] = xAxis[2];
    out[9] = yAxis[2];
    out[10] = zAxis[2];
    out[11] = 0;

    out[12] = -vec3.dot(xAxis, eye);
    out[13] = -vec3.dot(yAxis, eye);
    out[14] = -vec3.dot(zAxis, eye);
    out[15] = 1;
    return out;
  },

  /**
   * Computes upper-left 3x3 inverse-transpose matrix for normal transformation.
   */
  normalMatrix3(m) {
    const a00 = m[0], a01 = m[1], a02 = m[2];
    const a10 = m[4], a11 = m[5], a12 = m[6];
    const a20 = m[8], a21 = m[9], a22 = m[10];

    const b01 = a22 * a11 - a12 * a21;
    const b11 = -a22 * a10 + a12 * a20;
    const b21 = a21 * a10 - a11 * a20;

    let det = a00 * b01 + a01 * b11 + a02 * b21;
    if (Math.abs(det) < 1e-8) {
      return new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    }
    det = 1.0 / det;

    // Transpose of inverse = cofactor matrix / det in column-major order
    return new Float32Array([
      b01 * det,
      b11 * det,
      b21 * det,
      (-a22 * a01 + a02 * a21) * det,
      (a22 * a00 - a02 * a20) * det,
      (-a21 * a00 + a01 * a20) * det,
      (a12 * a01 - a02 * a11) * det,
      (-a12 * a00 + a02 * a10) * det,
      (a11 * a00 - a01 * a10) * det,
    ]);
  },

  transformPoint(m, p) {
    const x = p[0], y = p[1], z = p[2];
    const w = m[3] * x + m[7] * y + m[11] * z + m[15] || 1;
    return [
      (m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
      (m[1] * x + m[5] * y + m[9] * z + m[13]) / w,
      (m[2] * x + m[6] * y + m[10] * z + m[14]) / w,
    ];
  },

  projectToScreen(worldPos, viewProj, width, height) {
    const x = worldPos[0], y = worldPos[1], z = worldPos[2];
    const cx = viewProj[0] * x + viewProj[4] * y + viewProj[8] * z + viewProj[12];
    const cy = viewProj[1] * x + viewProj[5] * y + viewProj[9] * z + viewProj[13];
    const cz = viewProj[2] * x + viewProj[6] * y + viewProj[10] * z + viewProj[14];
    const cw = viewProj[3] * x + viewProj[7] * y + viewProj[11] * z + viewProj[15];
    if (cw <= 0.01) return { visible: false, x: 0, y: 0, z: 0 };
    const ndcX = cx / cw;
    const ndcY = cy / cw;
    const ndcZ = cz / cw;
    return {
      visible: ndcZ >= -1 && ndcZ <= 1,
      x: (ndcX * 0.5 + 0.5) * width,
      y: (1 - (ndcY * 0.5 + 0.5)) * height,
      z: ndcZ,
    };
  },
};

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}
