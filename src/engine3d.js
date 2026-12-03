import { vec3, mat4, clamp, lerp } from './math3d.js';

const SOLID_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUV;

uniform mat4 uModel;
uniform mat4 uViewProj;
uniform mat3 uNormalMat;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUV;

void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorldPos = world.xyz;
  vNormal = normalize(uNormalMat * aNormal);
  vUV = aUV;
  gl_Position = uViewProj * world;
}`;

const SOLID_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUV;

uniform vec3 uColor;
uniform vec3 uEmissive;
uniform float uAlpha;
uniform float uShininess;
uniform float uSpecular;
uniform vec3 uCameraPos;
uniform vec3 uSunDir;
uniform float uGrid;

out vec4 fragColor;

void main() {
  vec3 N = normalize(vNormal);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(uCameraPos - vWorldPos);
  vec3 H = normalize(L + V);

  float diff = max(dot(N, L), 0.0);
  float fill = max(dot(N, normalize(vec3(-0.6, 0.5, -0.4))), 0.0) * 0.28;
  float hemi = 0.5 + 0.5 * N.y;
  vec3 ambient = mix(vec3(0.14, 0.17, 0.22), vec3(0.32, 0.37, 0.44), hemi);

  float spec = pow(max(dot(N, H), 0.0), uShininess) * uSpecular;

  vec3 base = uColor;
  if (uGrid > 0.5) {
    vec2 g = abs(fract(vWorldPos.xz * 0.5 - 0.5) - 0.5) / fwidth(vWorldPos.xz * 0.5);
    float line = min(g.x, g.y);
    float gridMask = 1.0 - min(line, 1.0);
    base = mix(base, vec3(0.20, 0.27, 0.36), gridMask * 0.45);
  }

  vec3 lit = base * (ambient + diff * 0.85 + fill) + vec3(1.0, 0.98, 0.94) * spec + uEmissive;

  // Subtle distance fog blending into background
  float dist = length(uCameraPos - vWorldPos);
  float fog = clamp((dist - 22.0) / 38.0, 0.0, 1.0);
  vec3 bg = vec3(0.055, 0.078, 0.115);
  lit = mix(lit, bg, fog);

  fragColor = vec4(lit, uAlpha);
}`;

const WATER_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUV;

uniform mat4 uModel;
uniform mat4 uViewProj;
uniform float uTime;
uniform float uFlowSpeed;

out vec3 vWorldPos;
out vec2 vUV;
out float vWave;

void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  float flow = uTime * (1.2 + uFlowSpeed * 2.2);
  float w1 = sin(world.x * 1.4 - flow + world.z * 0.9) * 0.028;
  float w2 = cos(world.x * 2.6 - flow * 1.35 - world.z * 1.7) * 0.016;
  world.y += w1 + w2;
  vWave = w1 + w2;
  vWorldPos = world.xyz;
  vUV = aUV;
  gl_Position = uViewProj * world;
}`;

const WATER_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec2 vUV;
in float vWave;

uniform float uTime;
uniform float uFlowSpeed;
uniform float uMeshX;
uniform vec3 uCameraPos;
uniform vec3 uSunDir;

out vec4 fragColor;

void main() {
  float flow = uTime * (1.4 + uFlowSpeed * 2.4);
  float dx = cos(vWorldPos.x * 1.4 - flow + vWorldPos.z * 0.9) * 0.045
           - sin(vWorldPos.x * 2.6 - flow * 1.35 - vWorldPos.z * 1.7) * 0.04;
  float dz = cos(vWorldPos.x * 1.4 - flow + vWorldPos.z * 0.9) * 0.03
           + sin(vWorldPos.x * 2.6 - flow * 1.35 - vWorldPos.z * 1.7) * 0.03;

  vec3 N = normalize(vec3(-dx, 1.0, -dz));
  vec3 V = normalize(uCameraPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 H = normalize(L + V);

  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  float spec = pow(max(dot(N, H), 0.0), 96.0) * 0.85;

  // Flowing streak lines along X
  float streak = sin(vWorldPos.z * 7.5 + sin(vWorldPos.x * 0.8 - flow) * 1.2) * 0.5 + 0.5;
  float streamMask = smoothstep(0.68, 0.98, streak) * (0.35 + 0.45 * uFlowSpeed);

  // Subtle turbulence foam right at the perpendicular filter mesh
  float distToMesh = abs(vWorldPos.x - uMeshX);
  float meshFoam = exp(-distToMesh * 3.2) * (0.25 + 0.25 * sin(vWorldPos.z * 9.0 + flow * 2.0));

  vec3 deepColor = vec3(0.04, 0.34, 0.52);
  vec3 shallowColor = vec3(0.11, 0.62, 0.78);
  vec3 col = mix(deepColor, shallowColor, clamp(fresnel * 0.75 + vWave * 6.0 + 0.25, 0.0, 1.0));
  col += vec3(0.75, 0.93, 1.0) * (streamMask * 0.16 + max(meshFoam, 0.0) * 0.45);
  col += vec3(1.0, 0.98, 0.92) * spec;

  float alpha = clamp(0.68 + fresnel * 0.24 + max(meshFoam, 0.0) * 0.25, 0.62, 0.92);
  fragColor = vec4(col, alpha);
}`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error('Shader compile error: ' + info);
  }
  return shader;
}

function createProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error('Program link error: ' + gl.getProgramInfoLog(prog));
  }
  return prog;
}

export class OrbitCamera {
  constructor(canvas) {
    this.canvas = canvas;
    this.azimuth = 0.78;
    this.elevation = 0.54;
    this.distance = 15.5;
    this.target = vec3.create(1.0, 1.1, 0.8);

    this.desiredAzimuth = this.azimuth;
    this.desiredElevation = this.elevation;
    this.desiredDistance = this.distance;
    this.desiredTarget = vec3.create(1.0, 1.1, 0.8);

    this.fov = (44 * Math.PI) / 180;
    this.near = 0.1;
    this.far = 120;

    this._dragging = false;
    this._panning = false;
    this._lastX = 0;
    this._lastY = 0;
    this._bindEvents();
  }

  _bindEvents() {
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.canvas.addEventListener('pointerdown', (e) => {
      this._dragging = true;
      this._panning = e.button === 2 || e.shiftKey;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
      this.canvas.setPointerCapture(e.pointerId);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this._dragging) return;
      const dx = e.clientX - this._lastX;
      const dy = e.clientY - this._lastY;
      this._lastX = e.clientX;
      this._lastY = e.clientY;

      if (this._panning) {
        const panScale = this.desiredDistance * 0.0014;
        const right = vec3.create(Math.cos(this.azimuth), 0, -Math.sin(this.azimuth));
        const forward = vec3.create(Math.sin(this.azimuth), 0, Math.cos(this.azimuth));
        this.desiredTarget = vec3.add(
          this.desiredTarget,
          vec3.add(vec3.scale(right, -dx * panScale), vec3.scale(forward, -dy * panScale))
        );
      } else {
        this.desiredAzimuth -= dx * 0.0065;
        this.desiredElevation = clamp(this.desiredElevation + dy * 0.006, 0.12, 1.48);
      }
    });

    const endDrag = (e) => {
      this._dragging = false;
      this._panning = false;
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch (_) {}
    };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = Math.exp(e.deltaY * 0.0011);
        this.desiredDistance = clamp(this.desiredDistance * factor, 4.5, 34);
      },
      { passive: false }
    );
  }

  setPreset(azimuth, elevation, distance, target) {
    this.desiredAzimuth = azimuth;
    this.desiredElevation = elevation;
    this.desiredDistance = distance;
    this.desiredTarget = vec3.create(target[0], target[1], target[2]);
  }

  update(dt) {
    const t = 1 - Math.exp(-dt * 9.5);
    this.azimuth = lerp(this.azimuth, this.desiredAzimuth, t);
    this.elevation = lerp(this.elevation, this.desiredElevation, t);
    this.distance = lerp(this.distance, this.desiredDistance, t);
    this.target = vec3.lerp(this.target, this.desiredTarget, t);
  }

  getEyePosition() {
    const cosEl = Math.cos(this.elevation);
    return vec3.create(
      this.target[0] + this.distance * cosEl * Math.sin(this.azimuth),
      this.target[1] + this.distance * Math.sin(this.elevation),
      this.target[2] + this.distance * cosEl * Math.cos(this.azimuth)
    );
  }

  getViewProj(aspect) {
    const eye = this.getEyePosition();
    const view = mat4.lookAt(eye, this.target, vec3.create(0, 1, 0));
    const proj = mat4.perspective(this.fov, aspect, this.near, this.far);
    return { eye, viewProj: mat4.multiply(proj, view) };
  }
}

export class Renderer3D {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!gl) {
      throw new Error('WebGL2 is not supported in this browser.');
    }
    this.gl = gl;
    this.solidProg = createProgram(gl, SOLID_VS, SOLID_FS);
    this.waterProg = createProgram(gl, WATER_VS, WATER_FS);
    this.camera = new OrbitCamera(canvas);
    this.sunDir = vec3.normalize(vec3.create(0.55, 0.85, 0.45));
    this._vaoCache = new WeakMap();

    this._solidUniforms = this._getUniforms(this.solidProg, [
      'uModel', 'uViewProj', 'uNormalMat', 'uColor', 'uEmissive',
      'uAlpha', 'uShininess', 'uSpecular', 'uCameraPos', 'uSunDir', 'uGrid',
    ]);
    this._waterUniforms = this._getUniforms(this.waterProg, [
      'uModel', 'uViewProj', 'uTime', 'uFlowSpeed', 'uMeshX', 'uCameraPos', 'uSunDir',
    ]);
  }

  _getUniforms(prog, names) {
    const map = {};
    for (const n of names) {
      map[n] = this.gl.getUniformLocation(prog, n);
    }
    return map;
  }

  _getVAO(mesh) {
    if (this._vaoCache.has(mesh)) return this._vaoCache.get(mesh);
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const normBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    const uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

    gl.bindVertexArray(null);
    const entry = { vao, count: mesh.vertexCount };
    this._vaoCache.set(mesh, entry);
    return entry;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width * dpr));
    const h = Math.max(1, Math.floor(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
    return { width: rect.width, height: rect.height, aspect: w / h };
  }

  render(drawList, waterItem, simTime, flowSpeed, meshX) {
    const gl = this.gl;
    const { aspect } = this.resize();
    const { eye, viewProj } = this.camera.getViewProj(aspect);

    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0.055, 0.078, 0.115, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 1. Opaque pass
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.useProgram(this.solidProg);
    const su = this._solidUniforms;
    gl.uniformMatrix4fv(su.uViewProj, false, viewProj);
    gl.uniform3fv(su.uCameraPos, eye);
    gl.uniform3fv(su.uSunDir, this.sunDir);

    const transparentItems = [];
    for (const item of drawList) {
      const alpha = item.alpha ?? 1.0;
      if (alpha < 0.999) {
        transparentItems.push(item);
        continue;
      }
      this._drawSolidItem(item, su);
    }

    // 2. Transparent water pass
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);

    if (waterItem && waterItem.visible !== false) {
      gl.useProgram(this.waterProg);
      const wu = this._waterUniforms;
      const { vao, count } = this._getVAO(waterItem.mesh);
      gl.bindVertexArray(vao);
      gl.uniformMatrix4fv(wu.uModel, false, waterItem.modelMatrix);
      gl.uniformMatrix4fv(wu.uViewProj, false, viewProj);
      gl.uniform1f(wu.uTime, simTime);
      gl.uniform1f(wu.uFlowSpeed, flowSpeed);
      gl.uniform1f(wu.uMeshX, meshX);
      gl.uniform3fv(wu.uCameraPos, eye);
      gl.uniform3fv(wu.uSunDir, this.sunDir);
      gl.drawArrays(gl.TRIANGLES, 0, count);
      gl.bindVertexArray(null);
    }

    // 3. Other transparent items (e.g. sensor beam cone, water column)
    if (transparentItems.length > 0) {
      gl.useProgram(this.solidProg);
      gl.uniformMatrix4fv(su.uViewProj, false, viewProj);
      gl.uniform3fv(su.uCameraPos, eye);
      gl.uniform3fv(su.uSunDir, this.sunDir);
      for (const item of transparentItems) {
        this._drawSolidItem(item, su);
      }
    }

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    return viewProj;
  }

  _drawSolidItem(item, su) {
    const gl = this.gl;
    const { vao, count } = this._getVAO(item.mesh);
    gl.bindVertexArray(vao);
    gl.uniformMatrix4fv(su.uModel, false, item.modelMatrix);
    gl.uniformMatrix3fv(su.uNormalMat, false, mat4.normalMatrix3(item.modelMatrix));
    gl.uniform3fv(su.uColor, item.color || [0.7, 0.7, 0.7]);
    gl.uniform3fv(su.uEmissive, item.emissive || [0, 0, 0]);
    gl.uniform1f(su.uAlpha, item.alpha ?? 1.0);
    gl.uniform1f(su.uShininess, item.shininess ?? 32.0);
    gl.uniform1f(su.uSpecular, item.specular ?? 0.25);
    gl.uniform1f(su.uGrid, item.grid ? 1.0 : 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, count);
    gl.bindVertexArray(null);
  }
}
