import { mat4, clamp, lerp } from './math3d.js';
import {
  MeshBuilder,
  createBoxMesh,
  createCylinderMesh,
  createHollowBinMesh,
  createPerforatedScoopMesh,
  createPerpendicularFilterMesh,
  createDrainageChannelMesh,
  exportSceneToSTL,
} from './geometry.js';

export const MACHINE_STATES = {
  STANDBY: 'STANDBY (Water < Min Level)',
  LOWERING: 'LOWERING SCOOP',
  SCOOPING: 'SCOOPING TRASH AT MESH',
  DRAINING: 'LIFTING & DRAINING WATER',
  ROTATING_TO_BIN: 'ROTATING TO TRASH BIN',
  POURING: 'POURING INTO COLLECTOR BIN',
  RETURNING: 'RETURNING TO CHANNEL',
};

const TRASH_TYPES = [
  { name: 'bottle', scale: [0.38, 0.16, 0.16], color: [0.22, 0.72, 0.96] },
  { name: 'can', scale: [0.24, 0.15, 0.15], color: [0.92, 0.28, 0.25] },
  { name: 'wrapper', scale: [0.34, 0.08, 0.26], color: [0.96, 0.78, 0.18] },
  { name: 'bag', scale: [0.38, 0.12, 0.30], color: [0.85, 0.90, 0.95] },
  { name: 'cup', scale: [0.20, 0.24, 0.20], color: [0.95, 0.52, 0.20] },
];

export class DrainagePhase2Simulation {
  constructor() {
    // Geometry constants
    this.channelLength = 18.0;
    this.channelWidth = 3.2;
    this.wallHeight = 2.2;
    this.meshX = 2.6;

    // Side-mounted rotating machine coordinates (+Z bank)
    this.baseX = 1.55;
    this.baseZ = 2.85;
    this.pivotY = 2.95;
    this.armLength = 3.35;

    // Trash collector bin placed at yaw = 1.85 rad, R ≈ 3.32
    this.binYaw = 1.85;
    const dumpR = 3.32;
    this.binX = this.baseX - dumpR * Math.sin(this.binYaw);
    this.binZ = this.baseZ - dumpR * Math.cos(this.binYaw);

    // Simulation parameters (controllable from UI)
    this.waterLevel = 0.58;      // 0.08 .. 1.0
    this.minWaterLevel = 0.35;   // Minimum / normal threshold to run continuously
    this.flowSpeed = 0.65;       // 0.1 .. 1.5
    this.trashRate = 0.55;       // 0.0 .. 1.5
    this.machineSpeed = 1.0;     // 0.5 .. 2.0
    this.autoMode = true;
    this.paused = false;

    // Machine kinematic state
    this.state = 'LOWERING';
    this.stateTimer = 0;
    this.yaw = 0.20;
    this.armPitch = 0.18;
    this.scoopTilt = 0.0;
    this.motorAngle = 0;

    // Telemetry
    this.simTime = 0;
    this.collectedCount = 0;
    this.cyclesCompleted = 0;
    this.trashItems = [];
    this.spawnTimer = 0.4;
    this._nextTrashId = 1;

    this._initMeshes();
    this.seedInitialTrash();
  }

  _initMeshes() {
    // Environment & channel
    this.groundMesh = createBoxMesh(38, 0.2, 28, 0, -0.4, 1.0);
    this.channelMesh = createDrainageChannelMesh(this.channelLength, this.channelWidth, this.wallHeight, 0.35);
    this.filterMesh = createPerpendicularFilterMesh(this.channelWidth, 2.15);

    // Threshold marker strips along inner walls
    this.thresholdBarMesh = createBoxMesh(this.channelLength - 0.2, 0.05, 0.04);

    // Water surface grid & translucent body
    const wb = new MeshBuilder();
    wb.addGridPlaneXZ(0, 0, 0, this.channelLength - 0.1, this.channelWidth - 0.06, 64, 16);
    this.waterSurfaceMesh = wb.build();
    this.waterBodyMesh = createBoxMesh(this.channelLength - 0.1, 1.0, this.channelWidth - 0.08);

    // Side platform & mounting pad
    this.sidePadMesh = createBoxMesh(6.2, 0.32, 3.6);
    this.pedestalBaseMesh = createCylinderMesh(0.68, 0.82, 0.45, 24);
    this.pedestalPostMesh = createCylinderMesh(0.38, 0.44, 2.25, 24);

    // Rotating turret head & gearbox
    this.turretHubMesh = createCylinderMesh(0.46, 0.46, 0.65, 24);
    this.motorBodyMesh = createCylinderMesh(0.28, 0.28, 0.72, 20, 'x');
    this.motorFanMesh = createBoxMesh(0.14, 0.42, 0.42);
    this.controlBoxMesh = createBoxMesh(0.62, 0.78, 0.42);
    this.ledMesh = createCylinderMesh(0.06, 0.06, 0.06, 16, 'z');

    // Boom arm & hydraulic cylinder
    this.boomArmMesh = createBoxMesh(0.24, 0.22, this.armLength);
    this.braceArmMesh = createBoxMesh(0.14, 0.14, 1.6);
    this.scoopMesh = createPerforatedScoopMesh(1.75, 1.15, 0.68);

    // Trash collector bin
    this.binMesh = createHollowBinMesh(1.95, 1.55, 1.85, 0.11);
    this.binPadMesh = createBoxMesh(2.25, 0.12, 2.15);

    // Ultrasonic water level sensor assembly
    this.sensorPostMesh = createCylinderMesh(0.08, 0.10, 2.75, 16);
    this.sensorArmMesh = createBoxMesh(0.12, 0.10, 1.35);
    this.sensorHeadMesh = createBoxMesh(0.34, 0.22, 0.34);
    this.sensorBeamMesh = createCylinderMesh(0.06, 0.42, 1.0, 20);

    // Trash item primitive meshes
    this.unitBoxMesh = createBoxMesh(1, 1, 1);
    this.unitCylMesh = createCylinderMesh(0.5, 0.5, 1, 14, 'x');

    // Flow indicator arrows on channel wall
    this.arrowShaftMesh = createBoxMesh(0.9, 0.08, 0.06);
  }

  getWaterSurfaceY() {
    return 0.12 + this.waterLevel * 1.72;
  }

  getMinThresholdY() {
    return 0.12 + this.minWaterLevel * 1.72;
  }

  isFlowSufficient() {
    return this.waterLevel >= this.minWaterLevel;
  }

  seedInitialTrash() {
    this.trashItems = [];
    for (let i = 0; i < 9; i++) {
      this._spawnTrash(-5.5 + i * 0.9);
    }
  }

  spawnTrashBatch(count = 6) {
    for (let i = 0; i < count; i++) {
      this._spawnTrash(-8.2 + Math.random() * 2.4);
    }
  }

  emptyBin() {
    this.trashItems = this.trashItems.filter((t) => t.zone !== 'bin');
    this.collectedCount = 0;
  }

  _spawnTrash(startX = -8.4) {
    if (this.trashItems.length > 75) return;
    const type = TRASH_TYPES[Math.floor(Math.random() * TRASH_TYPES.length)];
    const z = (Math.random() - 0.5) * (this.channelWidth - 0.95);
    this.trashItems.push({
      id: this._nextTrashId++,
      type,
      x: startX,
      y: this.getWaterSurfaceY(),
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      rotY: Math.random() * Math.PI * 2,
      rotZ: (Math.random() - 0.5) * 0.3,
      zone: 'water', // 'water' | 'scoop' | 'falling' | 'bin'
      scoopOffset: [0, 0, 0],
    });
  }

  getScoopWorldTransform() {
    // Transform hierarchy: Base(baseX, pivotY, baseZ) -> RotY(yaw) -> RotX(armPitch) -> Trans(0, 0, -armLength)
    const mBase = mat4.translation(this.baseX, this.pivotY, this.baseZ);
    const mYaw = mat4.rotationY(this.yaw);
    const mArm = mat4.rotationX(this.armPitch);
    const mTip = mat4.translation(0, 0, -this.armLength);
    // Counter-rotate armPitch partially + scoopTilt so scoop stays upright when swinging
    const mScoopRot = mat4.rotationX(-this.armPitch + this.scoopTilt);
    // Rotate scoop so its open mouth faces +X (toward mesh) when yaw ~ 0
    const mOrient = mat4.rotationY(-Math.PI / 2);

    const tipMat = mat4.multiply(mBase, mat4.multiply(mYaw, mat4.multiply(mArm, mTip)));
    const scoopMat = mat4.multiply(tipMat, mat4.multiply(mScoopRot, mOrient));
    return {
      tipPos: mat4.transformPoint(tipMat, [0, 0, 0]),
      scoopMat,
    };
  }

  step(dt) {
    if (this.paused) return;
    const clampedDt = Math.min(dt, 0.05);
    this.simTime += clampedDt;

    // 1. Spawn incoming floating trash upstream
    if (this.trashRate > 0.01) {
      this.spawnTimer -= clampedDt * this.trashRate;
      if (this.spawnTimer <= 0) {
        this._spawnTrash(-8.5);
        this.spawnTimer = 0.85 + Math.random() * 0.9;
      }
    }

    // 2. Machine cycle state machine
    this._updateMachine(clampedDt);

    // 3. Update floating, scooped, falling, and binned trash
    this._updateTrash(clampedDt);
  }

  _updateMachine(dt) {
    const canRun = this.autoMode ? this.isFlowSufficient() : true;
    const spd = this.machineSpeed;

    // If water drops below minimum threshold while idle/returning, enter STANDBY
    if (!canRun && (this.state === 'STANDBY' || this.state === 'RETURNING' || this.state === 'LOWERING')) {
      this.state = 'STANDBY';
      this.yaw = lerp(this.yaw, 0.65, 1 - Math.exp(-dt * 3.0));
      this.armPitch = lerp(this.armPitch, 0.22, 1 - Math.exp(-dt * 3.0));
      this.scoopTilt = lerp(this.scoopTilt, 0.0, 1 - Math.exp(-dt * 4.0));
      return;
    }

    if (canRun && this.state === 'STANDBY') {
      this.state = 'LOWERING';
      this.stateTimer = 0;
    }

    if (this.state !== 'STANDBY') {
      this.motorAngle += dt * 7.5 * spd;
    }

    this.stateTimer += dt * spd;
    const t = this.stateTimer;

    switch (this.state) {
      case 'LOWERING': {
        const dur = 1.0;
        const p = clamp(t / dur, 0, 1);
        const s = p * p * (3 - 2 * p);
        // Position slightly upstream of trapped trash pile
        this.yaw = lerp(this.yaw, 0.22, clamp(dt * 5.0 * spd, 0, 1));
        const targetPitch = -0.86 + (this.waterLevel - 0.35) * 0.26;
        this.armPitch = lerp(0.18, targetPitch, s);
        this.scoopTilt = lerp(0.0, -0.18, s);
        if (p >= 1) {
          this.state = 'SCOOPING';
          this.stateTimer = 0;
        }
        break;
      }

      case 'SCOOPING': {
        const dur = 1.35;
        const p = clamp(t / dur, 0, 1);
        const s = p * p * (3 - 2 * p);
        // Sweep across trapped trash toward the perpendicular mesh
        this.yaw = lerp(0.22, -0.22, s);
        const lowPitch = -0.86 + (this.waterLevel - 0.35) * 0.26;
        this.armPitch = lerp(lowPitch, lowPitch + 0.36, s);
        this.scoopTilt = lerp(-0.18, 0.32, s);
        if (p >= 1) {
          this.state = 'DRAINING';
          this.stateTimer = 0;
        }
        break;
      }

      case 'DRAINING': {
        const dur = 1.05;
        const p = clamp(t / dur, 0, 1);
        const s = p * p * (3 - 2 * p);
        const midPitch = -0.50 + (this.waterLevel - 0.35) * 0.26;
        this.armPitch = lerp(midPitch, 0.22, s);
        this.scoopTilt = lerp(0.32, 0.15, s);
        if (p >= 1) {
          this.state = 'ROTATING_TO_BIN';
          this.stateTimer = 0;
        }
        break;
      }

      case 'ROTATING_TO_BIN': {
        const dur = 1.35;
        const p = clamp(t / dur, 0, 1);
        const s = p * p * (3 - 2 * p);
        this.yaw = lerp(-0.22, this.binYaw, s);
        this.armPitch = lerp(0.22, -0.08, s);
        this.scoopTilt = lerp(0.15, 0.10, s);
        if (p >= 1) {
          this.state = 'POURING';
          this.stateTimer = 0;
        }
        break;
      }

      case 'POURING': {
        const dur = 1.05;
        const p = clamp(t / dur, 0, 1);
        // Tip the scoop forward/downward to pour trash into bin
        const tipCurve = p < 0.65 ? p / 0.65 : 1 - (p - 0.65) / 0.35;
        this.scoopTilt = lerp(0.10, -2.05, tipCurve * tipCurve * (3 - 2 * tipCurve));
        if (p >= 1) {
          this.cyclesCompleted += 1;
          this.state = 'RETURNING';
          this.stateTimer = 0;
        }
        break;
      }

      case 'RETURNING': {
        const dur = 1.15;
        const p = clamp(t / dur, 0, 1);
        const s = p * p * (3 - 2 * p);
        this.yaw = lerp(this.binYaw, 0.22, s);
        this.armPitch = lerp(-0.08, 0.18, s);
        this.scoopTilt = lerp(this.scoopTilt, 0.0, s);
        if (p >= 1) {
          this.state = canRun ? 'LOWERING' : 'STANDBY';
          this.stateTimer = 0;
        }
        break;
      }
    }
  }

  _updateTrash(dt) {
    const waterY = this.getWaterSurfaceY();
    const { tipPos, scoopMat } = this.getScoopWorldTransform();
    const halfW = this.channelWidth / 2 - 0.25;

    for (const item of this.trashItems) {
      if (item.zone === 'water') {
        // Drift downstream (+X) with water flow
        const targetVx = 0.7 + this.flowSpeed * 2.1;
        const blockedX = this.meshX - 0.36;

        if (item.x < blockedX) {
          item.x += targetVx * dt;
          if (item.x > blockedX) item.x = blockedX;
        } else {
          // Gently bob against the perpendicular filter mesh
          item.x = blockedX - 0.03 * Math.sin(this.simTime * 3.0 + item.id);
        }

        // Gentle lateral drift / spread near mesh
        item.z += Math.sin(this.simTime * 1.4 + item.id * 1.7) * 0.12 * dt;
        item.z = clamp(item.z, -halfW, halfW);
        item.y = waterY + 0.03 + Math.sin(this.simTime * 3.5 + item.id) * 0.025;

        // Check capture by perforated scoop during SCOOPING
        if (this.state === 'SCOOPING') {
          const dx = item.x - tipPos[0];
          const dy = item.y - tipPos[1];
          const dz = item.z - tipPos[2];
          if (Math.abs(dx) < 1.05 && Math.abs(dz) < 1.05 && Math.abs(dy) < 0.95) {
            item.zone = 'scoop';
            item.scoopOffset = [
              (Math.random() - 0.5) * 0.35,
              0.16 + Math.random() * 0.14,
              (Math.random() - 0.5) * 0.85,
            ];
          }
        }
      } else if (item.zone === 'scoop') {
        const p = mat4.transformPoint(scoopMat, item.scoopOffset);
        item.x = p[0];
        item.y = p[1];
        item.z = p[2];

        // Release when scoop tilts downward during POURING
        if (this.state === 'POURING' && this.scoopTilt < -0.95) {
          item.zone = 'falling';
          item.vx = (this.binX - item.x) * 1.6 + (Math.random() - 0.5) * 0.3;
          item.vy = -0.6;
          item.vz = (this.binZ - item.z) * 1.6 + (Math.random() - 0.5) * 0.3;
        }
      } else if (item.zone === 'falling') {
        item.vy -= 9.8 * dt;
        item.x += item.vx * dt;
        item.y += item.vy * dt;
        item.z += item.vz * dt;
        item.rotY += dt * 4.0;
        item.rotZ += dt * 3.0;

        // Land inside Trash Collector Bin
        const binStackHeight = Math.min(0.25 + this.collectedCount * 0.022, 1.25);
        if (item.y <= binStackHeight) {
          item.zone = 'bin';
          item.x = this.binX + (Math.random() - 0.5) * 1.15;
          item.z = this.binZ + (Math.random() - 0.5) * 1.1;
          item.y = binStackHeight;
          this.collectedCount += 1;
        }
      }
    }

    // Keep oldest binned items capped so scene stays fast
    const binned = this.trashItems.filter((t) => t.zone === 'bin');
    if (binned.length > 36) {
      const oldestId = binned[0].id;
      this.trashItems = this.trashItems.filter((t) => t.id !== oldestId);
    }
  }

  getTrappedAtMeshCount() {
    return this.trashItems.filter((t) => t.zone === 'water' && t.x >= this.meshX - 0.9).length;
  }

  /**
   * Builds the full list of 3D render items & world anchor positions for annotations.
   */
  buildRenderScene() {
    const items = [];
    const active = this.isFlowSufficient();
    const waterY = this.getWaterSurfaceY();
    const minY = this.getMinThresholdY();

    // 1. Ground plane
    items.push({
      name: 'Ground',
      mesh: this.groundMesh,
      modelMatrix: mat4.identity(),
      color: [0.10, 0.13, 0.18],
      specular: 0.05,
      grid: true,
    });

    // 2. Concrete U-Channel
    items.push({
      name: 'DrainageChannel',
      mesh: this.channelMesh,
      modelMatrix: mat4.identity(),
      color: [0.47, 0.51, 0.56],
      shininess: 14,
      specular: 0.12,
    });

    // 3. Normal / Minimum Water Threshold Marker Stripes (inside walls)
    const stripeColor = active ? [0.16, 0.85, 0.52] : [0.95, 0.62, 0.14];
    items.push({
      name: 'ThresholdStripeFar',
      mesh: this.thresholdBarMesh,
      modelMatrix: mat4.translation(0, minY, -(this.channelWidth / 2 - 0.02)),
      color: stripeColor,
      emissive: [stripeColor[0] * 0.25, stripeColor[1] * 0.25, stripeColor[2] * 0.25],
    });
    items.push({
      name: 'ThresholdStripeNear',
      mesh: this.thresholdBarMesh,
      modelMatrix: mat4.translation(0, minY, this.channelWidth / 2 - 0.02),
      color: stripeColor,
      emissive: [stripeColor[0] * 0.25, stripeColor[1] * 0.25, stripeColor[2] * 0.25],
    });

    // Flow direction indicator bars on far outer wall
    for (let i = 0; i < 3; i++) {
      const fx = -5.0 + i * 3.5 + ((this.simTime * (0.8 + this.flowSpeed)) % 3.5);
      if (fx < 6.5) {
        items.push({
          name: 'FlowMarker',
          mesh: this.arrowShaftMesh,
          modelMatrix: mat4.translation(fx, 1.35, -(this.channelWidth / 2 + 0.39)),
          color: [0.22, 0.78, 0.96],
          emissive: [0.06, 0.25, 0.35],
        });
      }
    }

    // 4. Perpendicular Filter Mesh (Bar Screen)
    items.push({
      name: 'PerpendicularFilterMesh',
      mesh: this.filterMesh,
      modelMatrix: mat4.translation(this.meshX, 0, 0),
      color: [0.76, 0.82, 0.88],
      shininess: 64,
      specular: 0.55,
    });

    // 5. Water Level Sensor Assembly (mounted on far wall upstream)
    const sensX = -1.8;
    const sensZ = -(this.channelWidth / 2 + 0.22);
    items.push({
      name: 'SensorPost',
      mesh: this.sensorPostMesh,
      modelMatrix: mat4.translation(sensX, 1.37, sensZ),
      color: [0.28, 0.33, 0.40],
      shininess: 40,
    });
    items.push({
      name: 'SensorArm',
      mesh: this.sensorArmMesh,
      modelMatrix: mat4.translation(sensX, 2.72, sensZ + 0.62),
      color: [0.35, 0.40, 0.48],
    });
    items.push({
      name: 'SensorHead',
      mesh: this.sensorHeadMesh,
      modelMatrix: mat4.translation(sensX, 2.60, sensZ + 1.15),
      color: [0.95, 0.72, 0.14],
    });
    // Sensor status LED
    const ledColor = active ? [0.15, 0.95, 0.45] : [0.98, 0.25, 0.22];
    items.push({
      name: 'SensorLED',
      mesh: this.ledMesh,
      modelMatrix: mat4.translation(sensX, 2.60, sensZ + 1.33),
      color: ledColor,
      emissive: [ledColor[0] * 0.7, ledColor[1] * 0.7, ledColor[2] * 0.7],
    });

    // Translucent sensor cone down to water surface
    const beamH = Math.max(0.2, 2.50 - waterY);
    items.push({
      name: 'SensorBeam',
      mesh: this.sensorBeamMesh,
      modelMatrix: mat4.multiply(
        mat4.translation(sensX, waterY + beamH / 2, sensZ + 1.15),
        mat4.scaling(1, beamH, 1)
      ),
      color: active ? [0.15, 0.90, 0.55] : [0.96, 0.32, 0.22],
      emissive: active ? [0.05, 0.30, 0.18] : [0.30, 0.08, 0.05],
      alpha: 0.22,
    });

    // 6. Side-Mounted Machine Platform & Pedestal
    items.push({
      name: 'SidePlatform',
      mesh: this.sidePadMesh,
      modelMatrix: mat4.translation(0.25, -0.14, 3.65),
      color: [0.36, 0.40, 0.46],
    });
    items.push({
      name: 'PedestalBase',
      mesh: this.pedestalBaseMesh,
      modelMatrix: mat4.translation(this.baseX, 0.22, this.baseZ),
      color: [0.22, 0.26, 0.32],
      shininess: 48,
    });
    items.push({
      name: 'PedestalColumn',
      mesh: this.pedestalPostMesh,
      modelMatrix: mat4.translation(this.baseX, 1.55, this.baseZ),
      color: [0.92, 0.58, 0.10],
      shininess: 54,
      specular: 0.45,
    });

    // Control Box mounted on side of pedestal
    items.push({
      name: 'ControlBox',
      mesh: this.controlBoxMesh,
      modelMatrix: mat4.translation(this.baseX + 0.65, 1.45, this.baseZ + 0.15),
      color: [0.24, 0.30, 0.38],
    });
    items.push({
      name: 'ControlLED',
      mesh: this.ledMesh,
      modelMatrix: mat4.translation(this.baseX + 0.65, 1.68, this.baseZ + 0.38),
      color: ledColor,
      emissive: [ledColor[0] * 0.85, ledColor[1] * 0.85, ledColor[2] * 0.85],
    });

    // 7. Rotating Turret Assembly
    const mTurret = mat4.multiply(
      mat4.translation(this.baseX, this.pivotY, this.baseZ),
      mat4.rotationY(this.yaw)
    );
    items.push({
      name: 'RotatingTurret',
      mesh: this.turretHubMesh,
      modelMatrix: mTurret,
      color: [0.20, 0.24, 0.30],
      shininess: 64,
      specular: 0.55,
    });

    // Drive motor housing attached to turret
    items.push({
      name: 'DriveMotor',
      mesh: this.motorBodyMesh,
      modelMatrix: mat4.multiply(mTurret, mat4.translation(0.55, 0.05, 0.12)),
      color: [0.16, 0.48, 0.78],
      shininess: 72,
      specular: 0.6,
    });
    items.push({
      name: 'MotorShaftIndicator',
      mesh: this.motorFanMesh,
      modelMatrix: mat4.multiply(
        mTurret,
        mat4.multiply(mat4.translation(0.95, 0.05, 0.12), mat4.rotationX(this.motorAngle))
      ),
      color: [0.85, 0.88, 0.92],
    });

    // Pivoting Boom Arm
    const mArmPivot = mat4.multiply(mTurret, mat4.rotationX(this.armPitch));
    items.push({
      name: 'BoomArm',
      mesh: this.boomArmMesh,
      modelMatrix: mat4.multiply(mArmPivot, mat4.translation(0, 0, -this.armLength / 2)),
      color: [0.94, 0.62, 0.12],
      shininess: 48,
      specular: 0.45,
    });

    // Upper support brace
    items.push({
      name: 'BoomBrace',
      mesh: this.braceArmMesh,
      modelMatrix: mat4.multiply(
        mArmPivot,
        mat4.multiply(mat4.translation(0, 0.24, -0.75), mat4.rotationX(0.24))
      ),
      color: [0.32, 0.36, 0.42],
    });

    // Perforated Scoop / Rake Bucket at tip
    const { scoopMat } = this.getScoopWorldTransform();
    items.push({
      name: 'PerforatedScoop',
      mesh: this.scoopMesh,
      modelMatrix: scoopMat,
      color: [0.78, 0.84, 0.90],
      shininess: 70,
      specular: 0.6,
    });

    // 8. Side Trash Collector Bin
    items.push({
      name: 'BinPad',
      mesh: this.binPadMesh,
      modelMatrix: mat4.translation(this.binX, 0.06, this.binZ),
      color: [0.28, 0.32, 0.38],
    });
    items.push({
      name: 'TrashCollectorBin',
      mesh: this.binMesh,
      modelMatrix: mat4.translation(this.binX, 0.12, this.binZ),
      color: [0.16, 0.56, 0.34],
      shininess: 28,
    });

    // 9. Trash items
    for (const t of this.trashItems) {
      const m = mat4.multiply(
        mat4.translation(t.x, t.y, t.z),
        mat4.multiply(
          mat4.rotationY(t.rotY),
          mat4.multiply(
            mat4.rotationZ(t.rotZ),
            mat4.scaling(t.type.scale[0], t.type.scale[1], t.type.scale[2])
          )
        )
      );
      const isRound = t.type.name === 'bottle' || t.type.name === 'can' || t.type.name === 'cup';
      items.push({
        name: 'TrashItem',
        mesh: isRound ? this.unitCylMesh : this.unitBoxMesh,
        modelMatrix: m,
        color: t.type.color,
        shininess: 40,
      });
    }

    // 10. Translucent Water Body (below surface)
    items.push({
      name: 'WaterBody',
      mesh: this.waterBodyMesh,
      modelMatrix: mat4.multiply(
        mat4.translation(0, waterY / 2, 0),
        mat4.scaling(1, waterY, 1)
      ),
      color: [0.04, 0.36, 0.56],
      alpha: 0.42,
      specular: 0.1,
    });

    // Animated Water Surface
    const waterSurface = {
      name: 'WaterSurface',
      mesh: this.waterSurfaceMesh,
      modelMatrix: mat4.translation(0, waterY, 0),
    };

    // 3D world positions for HTML callout pins
    const annotations = [
      { id: 'mesh', num: '1', label: 'Perpendicular Filter Mesh', pos: [this.meshX, 2.25, 0] },
      { id: 'sensor', num: '2', label: 'Water Level Sensor', pos: [sensX, 2.85, sensZ + 1.15] },
      { id: 'turret', num: '3', label: 'Side-Mounted Rotary Collector', pos: [this.baseX, 3.45, this.baseZ] },
      { id: 'scoop', num: '4', label: 'Perforated Scoop Rake', pos: mat4.transformPoint(scoopMat, [0, 0.65, 0]) },
      { id: 'bin', num: '5', label: 'Trash Collector Bin', pos: [this.binX, 1.85, this.binZ] },
      { id: 'ctrl', num: '6', label: 'Auto Control Box', pos: [this.baseX + 0.65, 2.05, this.baseZ + 0.15] },
    ];

    return { items, waterSurface, annotations };
  }

  /**
   * Exports all static/current mechanical & structural components to STL.
   */
  exportSTL() {
    const { items } = this.buildRenderScene();
    const exportable = items.filter(
      (it) =>
        it.name !== 'Ground' &&
        it.name !== 'WaterBody' &&
        it.name !== 'SensorBeam' &&
        it.name !== 'FlowMarker' &&
        it.name !== 'TrashItem'
    );
    return exportSceneToSTL(exportable, mat4.transformPoint);
  }
}
