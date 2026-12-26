import * as THREE from 'three';
import { createPBRMapsFromCanvas } from './shaders.js';

export const MOB_DEFS = [
  // Passive Mobs (10)
  { key: 'cow', name: 'Cow', hostile: false, hp: 10, speed: 2.2, primary: '#5c402c', secondary: '#e8e4dc', eye: '#181818', shape: 'quad', scale: 1.0, rough: 0.85 },
  { key: 'pig', name: 'Pig', hostile: false, hp: 10, speed: 2.4, primary: '#f0a6a6', secondary: '#d98484', eye: '#1c1c1c', shape: 'quad', scale: 0.82, rough: 0.78 },
  { key: 'sheep', name: 'Sheep', hostile: false, hp: 8, speed: 2.3, primary: '#f0f0eb', secondary: '#ccbba8', eye: '#222222', shape: 'quad', scale: 0.92, rough: 0.96 },
  { key: 'chicken', name: 'Chicken', hostile: false, hp: 4, speed: 2.9, primary: '#f8f8f5', secondary: '#e39e2d', eye: '#111111', shape: 'bird', scale: 0.55, rough: 0.88 },
  { key: 'horse', name: 'Horse', hostile: false, hp: 18, speed: 3.8, primary: '#8c5a32', secondary: '#3b2414', eye: '#141414', shape: 'quad', scale: 1.28, rough: 0.72 },
  { key: 'wolf', name: 'Wolf', hostile: false, hp: 10, speed: 3.4, primary: '#c9c6be', secondary: '#6e6a62', eye: '#1e1e1e', shape: 'quad', scale: 0.74, rough: 0.88 },
  { key: 'rabbit', name: 'Rabbit', hostile: false, hp: 4, speed: 3.6, primary: '#c7a987', secondary: '#efe5d8', eye: '#381e1e', shape: 'hopper', scale: 0.48, rough: 0.9 },
  { key: 'fox', name: 'Fox', hostile: false, hp: 8, speed: 3.7, primary: '#e06b26', secondary: '#f5efe6', eye: '#1c2416', shape: 'quad', scale: 0.68, rough: 0.86 },
  { key: 'villager', name: 'Villager', hostile: false, hp: 16, speed: 2.1, primary: '#7a4d30', secondary: '#d6a485', eye: '#2a7a3e', shape: 'biped', scale: 1.0, rough: 0.84 },
  { key: 'iron_golem', name: 'Iron Golem', hostile: false, hp: 45, speed: 1.8, primary: '#d2d7de', secondary: '#4d7a40', eye: '#ff5233', eyeGlow: 1.8, shape: 'golem', scale: 1.42, rough: 0.28, metal: 0.78 },

  // Hostile Mobs (10)
  { key: 'zombie', name: 'Zombie', hostile: true, hp: 16, speed: 2.7, primary: '#497d42', secondary: '#2f6587', eye: '#101810', shape: 'biped', scale: 1.0, rough: 0.82 },
  { key: 'skeleton', name: 'Skeleton', hostile: true, hp: 14, speed: 2.8, primary: '#dedcd2', secondary: '#a6a399', eye: '#191919', shape: 'slim', scale: 1.0, rough: 0.68 },
  { key: 'creeper', name: 'Creeper', hostile: true, hp: 14, speed: 2.7, primary: '#3fa839', secondary: '#246620', eye: '#0c0c0c', shape: 'creeper', scale: 1.0, rough: 0.84, explosive: true },
  { key: 'spider', name: 'Spider', hostile: true, hp: 12, speed: 3.6, primary: '#2b252b', secondary: '#453b45', eye: '#ff1f2d', eyeGlow: 2.4, shape: 'spider', scale: 0.92, rough: 0.62 },
  { key: 'enderman', name: 'Enderman', hostile: true, hp: 24, speed: 3.5, primary: '#141218', secondary: '#262130', eye: '#d94dff', eyeGlow: 2.8, shape: 'tall', scale: 1.35, rough: 0.55 },
  { key: 'slime', name: 'Slime', hostile: true, hp: 10, speed: 2.4, primary: '#63d957', secondary: '#369c2c', eye: '#11290e', shape: 'slime', scale: 0.9, rough: 0.12, translucent: true },
  { key: 'wither_skeleton', name: 'Wither Skeleton', hostile: true, hp: 20, speed: 3.1, primary: '#222226', secondary: '#3d3d45', eye: '#ff5b2e', eyeGlow: 2.0, shape: 'tall', scale: 1.18, rough: 0.5, metal: 0.25 },
  { key: 'phantom', name: 'Phantom', hostile: true, hp: 12, speed: 4.4, primary: '#394f7a', secondary: '#22314f', eye: '#4aff68', eyeGlow: 2.6, shape: 'flyer', scale: 1.0, rough: 0.62, flying: true },
  { key: 'pillager', name: 'Pillager', hostile: true, hp: 16, speed: 3.0, primary: '#565b63', secondary: '#8c949e', eye: '#214232', shape: 'biped', scale: 1.0, rough: 0.78 },
  { key: 'blaze', name: 'Blaze', hostile: true, hp: 18, speed: 3.1, primary: '#ff9514', secondary: '#ffe45e', eye: '#ffffff', eyeGlow: 3.0, shape: 'blaze', scale: 1.05, rough: 0.3, emissive: '#ff6e00', emissiveInt: 1.7, flying: true },
];

export const MOB_BY_KEY = Object.fromEntries(MOB_DEFS.map((m) => [m.key, m]));

const SIMULATION_DISTANCE = 14; // Mobs farther than 14 blocks pause AI/physics to prevent lag

function createMobPBRMaterial(hexColor, accentHex, opts = {}) {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d');
  ctx.fillStyle = hexColor;
  ctx.fillRect(0, 0, 32, 32);

  for (let y = 0; y < 32; y += 2) {
    for (let x = 0; x < 32; x += 2) {
      const r = Math.random();
      if (r > 0.74) {
        ctx.fillStyle = accentHex;
        ctx.globalAlpha = 0.28;
        ctx.fillRect(x, y, 2, 2);
      } else if (r < 0.22) {
        ctx.fillStyle = '#000000';
        ctx.globalAlpha = 0.12;
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  ctx.globalAlpha = 1.0;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;

  const baseRough = opts.rough ?? 0.8;
  const { normalMap, roughnessMap } = createPBRMapsFromCanvas(c, opts.metal ? 1.1 : 1.8, baseRough);

  return new THREE.MeshStandardMaterial({
    map: tex,
    normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap,
    roughness: baseRough,
    metalness: opts.metal ?? 0.05,
    transparent: !!opts.translucent,
    opacity: opts.translucent ? 0.72 : 1.0,
    emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: opts.emissiveInt ?? 0.0,
  });
}

function createSpawnEggIcon(def) {
  const c = document.createElement('canvas');
  c.width = 36;
  c.height = 36;
  const ctx = c.getContext('2d');

  ctx.save();
  ctx.translate(18, 19);
  ctx.beginPath();
  ctx.ellipse(0, 0, 11, 14, 0, 0, Math.PI * 2);
  ctx.fillStyle = def.primary;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = def.hostile ? '#ff5964' : '#38e89e';
  ctx.stroke();

  ctx.fillStyle = def.secondary;
  ctx.beginPath();
  ctx.arc(-4, -4, 3, 0, Math.PI * 2);
  ctx.arc(4, 3, 3.5, 0, Math.PI * 2);
  ctx.arc(-2, 7, 2.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = def.eye;
  ctx.fillRect(-5, -1, 3, 2);
  ctx.fillRect(2, -1, 3, 2);
  ctx.restore();

  return c.toDataURL();
}

export class MobSystem {
  constructor(scene, world, physics, audio) {
    this.scene = scene;
    this.world = world;
    this.physics = physics;
    this.audio = audio;
    this.mobs = [];
    this.spawnTimer = 0;

    this.icons = new Map();
    this.materialCache = new Map();
    for (const def of MOB_DEFS) {
      this.icons.set(def.key, createSpawnEggIcon(def));
      this.materialCache.set(def.key, {
        body: createMobPBRMaterial(def.primary, def.secondary, def),
        accent: createMobPBRMaterial(def.secondary, def.primary, def),
        eye: new THREE.MeshStandardMaterial({
          color: def.eye,
          emissive: def.eyeGlow ? new THREE.Color(def.eye) : new THREE.Color(0x000000),
          emissiveIntensity: def.eyeGlow || 0,
          roughness: 0.2,
        }),
      });
    }
  }

  getSpawnEggIcon(key) {
    return this.icons.get(key) || '';
  }

  buildMobMesh(def) {
    const root = new THREE.Group();
    const cached = this.materialCache.get(def.key);
    const bodyMat = cached.body.clone();
    const accentMat = cached.accent.clone();
    const eyeMat = cached.eye;

    const limbs = [];
    const addPart = (w, h, d, mat, x, y, z, isLimb = false, parent = root) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      if (isLimb) limbs.push(m);
      return m;
    };

    const headGroup = new THREE.Group();
    root.add(headGroup);

    if (def.shape === 'quad' || def.shape === 'hopper') {
      addPart(0.7, 0.55, 1.1, bodyMat, 0, 0.72, 0);
      headGroup.position.set(0, 0.92, 0.62);
      addPart(0.48, 0.45, 0.48, accentMat, 0, 0, 0.1, false, headGroup);
      addPart(0.08, 0.08, 0.05, eyeMat, -0.12, 0.05, 0.35, false, headGroup);
      addPart(0.08, 0.08, 0.05, eyeMat, 0.12, 0.05, 0.35, false, headGroup);
      if (def.key === 'rabbit') {
        addPart(0.1, 0.36, 0.08, bodyMat, -0.12, 0.35, 0.05, false, headGroup);
        addPart(0.1, 0.36, 0.08, bodyMat, 0.12, 0.35, 0.05, false, headGroup);
      }
      addPart(0.2, 0.5, 0.2, accentMat, -0.22, 0.25, 0.36, true);
      addPart(0.2, 0.5, 0.2, accentMat, 0.22, 0.25, 0.36, true);
      addPart(0.2, 0.5, 0.2, accentMat, -0.22, 0.25, -0.36, true);
      addPart(0.2, 0.5, 0.2, accentMat, 0.22, 0.25, -0.36, true);
    } else if (def.shape === 'bird') {
      addPart(0.55, 0.45, 0.68, bodyMat, 0, 0.55, 0);
      headGroup.position.set(0, 0.86, 0.35);
      addPart(0.32, 0.36, 0.32, bodyMat, 0, 0, 0, false, headGroup);
      addPart(0.16, 0.09, 0.2, accentMat, 0, -0.02, 0.22, false, headGroup);
      addPart(0.06, 0.06, 0.04, eyeMat, -0.1, 0.05, 0.16, false, headGroup);
      addPart(0.06, 0.06, 0.04, eyeMat, 0.1, 0.05, 0.16, false, headGroup);
      addPart(0.1, 0.35, 0.1, accentMat, -0.14, 0.18, 0, true);
      addPart(0.1, 0.35, 0.1, accentMat, 0.14, 0.18, 0, true);
    } else if (def.shape === 'spider') {
      addPart(0.75, 0.4, 0.9, bodyMat, 0, 0.42, -0.25);
      headGroup.position.set(0, 0.45, 0.42);
      addPart(0.52, 0.42, 0.48, accentMat, 0, 0, 0, false, headGroup);
      for (const ex of [-0.14, -0.05, 0.05, 0.14]) {
        addPart(0.07, 0.07, 0.05, eyeMat, ex, 0.05, 0.24, false, headGroup);
      }
      for (let i = 0; i < 4; i++) {
        const z = -0.35 + i * 0.24;
        const l1 = addPart(0.62, 0.1, 0.1, accentMat, -0.58, 0.28, z, true);
        l1.rotation.z = 0.35;
        const l2 = addPart(0.62, 0.1, 0.1, accentMat, 0.58, 0.28, z, true);
        l2.rotation.z = -0.35;
      }
    } else if (def.shape === 'slime') {
      addPart(0.95, 0.95, 0.95, bodyMat, 0, 0.48, 0);
      addPart(0.58, 0.58, 0.58, accentMat, 0, 0.48, 0);
      headGroup.position.set(0, 0.55, 0.46);
      addPart(0.16, 0.16, 0.05, eyeMat, -0.2, 0.06, 0.02, false, headGroup);
      addPart(0.16, 0.16, 0.05, eyeMat, 0.2, 0.06, 0.02, false, headGroup);
    } else if (def.shape === 'flyer') {
      addPart(0.5, 0.22, 0.95, bodyMat, 0, 0.5, 0);
      headGroup.position.set(0, 0.52, 0.56);
      addPart(0.4, 0.25, 0.38, accentMat, 0, 0, 0, false, headGroup);
      addPart(0.1, 0.08, 0.05, eyeMat, -0.1, 0.02, 0.2, false, headGroup);
      addPart(0.1, 0.08, 0.05, eyeMat, 0.1, 0.02, 0.2, false, headGroup);
      addPart(0.95, 0.08, 0.55, accentMat, -0.7, 0.52, 0, true);
      addPart(0.95, 0.08, 0.55, accentMat, 0.7, 0.52, 0, true);
    } else if (def.shape === 'blaze') {
      headGroup.position.set(0, 1.35, 0);
      addPart(0.52, 0.52, 0.52, bodyMat, 0, 0, 0, false, headGroup);
      addPart(0.1, 0.09, 0.05, eyeMat, -0.13, 0.04, 0.27, false, headGroup);
      addPart(0.1, 0.09, 0.05, eyeMat, 0.13, 0.04, 0.27, false, headGroup);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        addPart(0.12, 0.65, 0.12, accentMat, Math.cos(a) * 0.55, 0.8 + (i % 2) * 0.28, Math.sin(a) * 0.55, true);
      }
      const glowLight = new THREE.PointLight(0xff8418, 2.2, 8);
      glowLight.position.set(0, 1.1, 0);
      root.add(glowLight);
    } else if (def.shape === 'creeper') {
      addPart(0.52, 0.9, 0.36, bodyMat, 0, 0.9, 0);
      headGroup.position.set(0, 1.6, 0);
      addPart(0.56, 0.56, 0.56, bodyMat, 0, 0, 0, false, headGroup);
      addPart(0.12, 0.12, 0.05, eyeMat, -0.13, 0.06, 0.29, false, headGroup);
      addPart(0.12, 0.12, 0.05, eyeMat, 0.13, 0.06, 0.29, false, headGroup);
      addPart(0.18, 0.14, 0.05, eyeMat, 0, -0.1, 0.29, false, headGroup);
      addPart(0.22, 0.45, 0.22, accentMat, -0.16, 0.22, 0.2, true);
      addPart(0.22, 0.45, 0.22, accentMat, 0.16, 0.22, 0.2, true);
      addPart(0.22, 0.45, 0.22, accentMat, -0.16, 0.22, -0.2, true);
      addPart(0.22, 0.45, 0.22, accentMat, 0.16, 0.22, -0.2, true);
    } else {
      const isTall = def.shape === 'tall';
      const isGolem = def.shape === 'golem';
      const legH = isTall ? 1.15 : isGolem ? 0.9 : 0.72;
      const legW = def.shape === 'slim' || isTall ? 0.18 : isGolem ? 0.34 : 0.24;
      const torsoH = isGolem ? 0.95 : 0.72;
      const torsoW = isGolem ? 0.95 : 0.52;

      addPart(torsoW, torsoH, isGolem ? 0.52 : 0.32, accentMat, 0, legH + torsoH * 0.5, 0);
      headGroup.position.set(0, legH + torsoH + 0.28, 0);
      addPart(0.5, 0.52, 0.5, bodyMat, 0, 0, 0, false, headGroup);
      addPart(0.11, 0.08, 0.05, eyeMat, -0.12, 0.05, 0.26, false, headGroup);
      addPart(0.11, 0.08, 0.05, eyeMat, 0.12, 0.05, 0.26, false, headGroup);

      addPart(legW, legH, legW, accentMat, -torsoW * 0.28, legH * 0.5, 0, true);
      addPart(legW, legH, legW, accentMat, torsoW * 0.28, legH * 0.5, 0, true);
      const armH = isGolem ? 1.15 : isTall ? 1.0 : 0.68;
      const armL = addPart(legW, armH, legW, bodyMat, -(torsoW * 0.5 + legW * 0.6), legH + torsoH - armH * 0.45, 0, true);
      const armR = addPart(legW, armH, legW, bodyMat, torsoW * 0.5 + legW * 0.6, legH + torsoH - armH * 0.45, 0, true);
      if (def.key === 'zombie') {
        armL.rotation.x = -1.25;
        armR.rotation.x = -1.25;
      }
    }

    root.scale.setScalar(def.scale);
    return { root, headGroup, limbs, bodyMat, accentMat };
  }

  spawnMob(mobKey, x, y, z) {
    const def = MOB_BY_KEY[mobKey];
    if (!def || this.mobs.length >= 28) return null;

    const { root, headGroup, limbs, bodyMat, accentMat } = this.buildMobMesh(def);
    root.position.set(x, y, z);

    const mob = {
      id: Math.random().toString(36).slice(2),
      key: def.key,
      def,
      mesh: root,
      headGroup,
      limbs,
      bodyMat,
      accentMat,
      pos: root.position,
      vel: new THREE.Vector3(),
      yaw: Math.random() * Math.PI * 2,
      hp: def.hp,
      aiTimer: 1 + Math.random() * 3,
      walkPhase: Math.random() * 10,
      fleeTimer: 0,
      hurtTimer: 0,
      fuseTimer: 0,
      soundTimer: 4 + Math.random() * 10,
      dead: false,
      deathTimer: 0,
      baseEmissive: bodyMat.emissive.clone(),
      baseEmissiveInt: bodyMat.emissiveIntensity,
      cachedGroundY: y,
      lastGx: Math.floor(x),
      lastGz: Math.floor(z),
    };

    root.traverse((child) => {
      if (child.isMesh) child.userData.mob = mob;
    });

    this.scene.add(root);
    this.mobs.push(mob);
    return mob;
  }

  spawnInitialMobs() {
    const starterList = [
      'cow', 'cow', 'pig', 'sheep', 'sheep', 'chicken',
      'horse', 'wolf', 'rabbit', 'fox', 'villager', 'iron_golem',
    ];
    for (const key of starterList) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 5 + Math.random() * 12;
      const x = Math.round(Math.cos(angle) * dist);
      const z = Math.round(Math.sin(angle) * dist);
      const y = this.world.getSurfaceHeight(x, z);
      if (y > this.world.waterLevel + 0.5) {
        this.spawnMob(key, x + 0.5, y + 0.1, z + 0.5);
      }
    }
  }

  hitMob(mob, damage, knockbackVec) {
    if (!mob || mob.dead) return;
    mob.hp -= damage;
    mob.hurtTimer = 0.28;
    mob.vel.add(knockbackVec);
    mob.vel.y = Math.max(mob.vel.y, 5.2);
    if (!mob.def.hostile) mob.fleeTimer = 5.0;

    this.audio.playMobSound(mob.key, 'hurt');

    if (mob.hp <= 0) {
      mob.dead = true;
      mob.deathTimer = 1.05;
      mob.vel.addScaledVector(knockbackVec, 0.8);
      mob.vel.y = Math.max(mob.vel.y, 7.5);
    }
  }

  applyExplosionImpulse(origin, radius, force) {
    for (const mob of this.mobs) {
      const dir = mob.pos.clone().sub(origin);
      const dist = dir.length();
      if (dist < radius && dist > 0.01) {
        const falloff = 1 - dist / radius;
        dir.normalize().multiplyScalar(force * falloff);
        dir.y += force * 0.65 * falloff;
        this.hitMob(mob, Math.ceil(22 * falloff), dir);
      }
    }
  }

  getRaycastTargets() {
    const targets = [];
    for (const m of this.mobs) {
      if (!m.dead && m.mesh.visible) targets.push(m.mesh);
    }
    return targets;
  }

  update(dt, playerPos, timeOfDay, mobSpawningMode) {
    const isNight = timeOfDay < 5.5 || timeOfDay > 19.2;

    if (mobSpawningMode === 'on' && isNight) {
      this.spawnTimer += dt;
      if (this.spawnTimer > 6.5 && this.mobs.length < 22) {
        this.spawnTimer = 0;
        const hostiles = MOB_DEFS.filter((m) => m.hostile);
        const pick = hostiles[Math.floor(Math.random() * hostiles.length)];
        const a = Math.random() * Math.PI * 2;
        const dist = 8 + Math.random() * 6;
        const sx = Math.round(playerPos.x + Math.cos(a) * dist);
        const sz = Math.round(playerPos.z + Math.sin(a) * dist);
        if (this.world.isInActiveChunk(sx, sz)) {
          const sy = this.world.getSurfaceHeight(sx, sz);
          if (sy > this.world.waterLevel) {
            this.spawnMob(pick.key, sx + 0.5, sy + (pick.flying ? 4.5 : 0.2), sz + 0.5);
          }
        }
      }
    }

    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const mob = this.mobs[i];

      // 1. Only render mobs inside the 10 active chunks!
      const inChunk = this.world.isInActiveChunk
        ? this.world.isInActiveChunk(mob.pos.x, mob.pos.z)
        : true;
      mob.mesh.visible = inChunk;
      if (!inChunk) continue;

      const toPlayer = new THREE.Vector3().subVectors(playerPos, mob.pos);
      const horizDist = Math.hypot(toPlayer.x, toPlayer.z);

      // 2. Simulation Distance Check (freeze AI/physics outside 14 blocks!)
      if (horizDist > SIMULATION_DISTANCE && !mob.dead) {
        continue;
      }

      if (mob.dead) {
        mob.deathTimer -= dt;
        mob.vel.y -= 22 * dt;
        mob.pos.addScaledVector(mob.vel, dt);
        mob.mesh.rotation.z = THREE.MathUtils.lerp(mob.mesh.rotation.z, Math.PI * 0.5, dt * 8);
        mob.mesh.rotation.x += dt * 3.5;
        const groundY = this.world.getSurfaceHeight(Math.floor(mob.pos.x), Math.floor(mob.pos.z));
        if (mob.pos.y < groundY) {
          mob.pos.y = groundY;
          mob.vel.set(0, 0, 0);
        }
        if (mob.deathTimer <= 0) {
          this.scene.remove(mob.mesh);
          this.mobs.splice(i, 1);
        }
        continue;
      }

      if (mob.hurtTimer > 0) {
        mob.hurtTimer -= dt;
        mob.bodyMat.emissive.setHex(0xff2222);
        mob.bodyMat.emissiveIntensity = 1.4;
      } else if (mob.fuseTimer <= 0) {
        mob.bodyMat.emissive.copy(mob.baseEmissive);
        mob.bodyMat.emissiveIntensity = mob.baseEmissiveInt;
      }

      let moveSpeed = 0;

      mob.soundTimer -= dt;
      if (mob.soundTimer <= 0 && horizDist < 12) {
        mob.soundTimer = 6 + Math.random() * 10;
        this.audio.playMobSound(mob.key, 'idle');
      }

      if (mob.def.hostile && mobSpawningMode === 'on' && horizDist < 13) {
        mob.yaw = Math.atan2(toPlayer.x, toPlayer.z);
        moveSpeed = mob.def.speed;

        if (mob.def.explosive && horizDist < 3.4) {
          if (mob.fuseTimer === 0) this.audio.playMobSound('creeper', 'hiss');
          mob.fuseTimer += dt;
          moveSpeed = 0.4;
          const pulse = 0.5 + 0.5 * Math.sin(mob.fuseTimer * 28);
          mob.bodyMat.emissive.setHex(0xffffff);
          mob.bodyMat.emissiveIntensity = 0.8 + pulse * 2.6;
          mob.mesh.scale.setScalar(mob.def.scale * (1 + mob.fuseTimer * 0.22));

          if (mob.fuseTimer >= 1.35) {
            const ex = mob.pos.x, ey = mob.pos.y + 0.8, ez = mob.pos.z;
            this.scene.remove(mob.mesh);
            this.mobs.splice(i, 1);
            this.physics.triggerExplosion(this.world, this, ex, ey, ez, 4.2, 22);
            continue;
          }
        } else {
          mob.fuseTimer = Math.max(0, mob.fuseTimer - dt);
          mob.mesh.scale.setScalar(mob.def.scale);
        }
      } else if (mob.fleeTimer > 0) {
        mob.fleeTimer -= dt;
        mob.yaw = Math.atan2(-toPlayer.x, -toPlayer.z);
        moveSpeed = mob.def.speed * 1.5;
      } else {
        mob.aiTimer -= dt;
        if (mob.aiTimer <= 0) {
          mob.aiTimer = 1.8 + Math.random() * 3.2;
          mob.yaw += (Math.random() - 0.5) * 2.4;
          mob._wandering = Math.random() > 0.35;
        }
        moveSpeed = mob._wandering ? mob.def.speed * 0.65 : 0;
      }

      const dirX = Math.sin(mob.yaw);
      const dirZ = Math.cos(mob.yaw);
      mob.vel.x = THREE.MathUtils.lerp(mob.vel.x, dirX * moveSpeed, dt * 5);
      mob.vel.z = THREE.MathUtils.lerp(mob.vel.z, dirZ * moveSpeed, dt * 5);

      // Cached surface height check (only scans when mob steps onto a new block!)
      const gx = Math.floor(mob.pos.x);
      const gz = Math.floor(mob.pos.z);
      if (gx !== mob.lastGx || gz !== mob.lastGz) {
        mob.lastGx = gx;
        mob.lastGz = gz;
        mob.cachedGroundY = this.world.getSurfaceHeight(gx, gz);
      }
      const groundY = mob.cachedGroundY;

      if (mob.def.flying) {
        const targetAlt = Math.max(groundY + 3.2, playerPos.y + 1.2) + Math.sin(mob.walkPhase * 1.5) * 0.8;
        mob.vel.y = THREE.MathUtils.lerp(mob.vel.y, (targetAlt - mob.pos.y) * 2.2, dt * 3);
      } else {
        mob.vel.y -= 24 * dt;
        if (mob.pos.y < this.world.waterLevel - 0.2) mob.vel.y += 32 * dt;
      }

      const nextX = mob.pos.x + mob.vel.x * dt;
      const nextZ = mob.pos.z + mob.vel.z * dt;
      const ngx = Math.floor(nextX);
      const ngz = Math.floor(nextZ);
      const nextGround = (ngx === gx && ngz === gz) ? groundY : this.world.getSurfaceHeight(ngx, ngz);

      if (!mob.def.flying && mob.pos.y <= groundY + 0.15) {
        if (nextGround > groundY + 0.5 && nextGround <= groundY + 1.6) {
          mob.vel.y = 7.4;
        } else if ((mob.def.shape === 'slime' || mob.def.shape === 'hopper') && moveSpeed > 0.2) {
          mob.vel.y = 6.8;
        }
      }

      const limit = this.world.halfSize - 2;
      mob.pos.x = THREE.MathUtils.clamp(nextX, -limit, limit);
      mob.pos.z = THREE.MathUtils.clamp(nextZ, -limit, limit);
      mob.pos.y += mob.vel.y * dt;

      if (!mob.def.flying && mob.pos.y < nextGround) {
        mob.pos.y = nextGround;
        const belowBlock = this.world.getBlock(Math.floor(mob.pos.x), Math.floor(nextGround) - 1, Math.floor(mob.pos.z));
        if (belowBlock === 36) {
          this.hitMob(mob, 4 * dt * 5, new THREE.Vector3(0, 4, 0));
        } else if (belowBlock === 47) {
          mob.vel.y = 11.5;
          this.audio.playBounce();
        } else {
          mob.vel.y = 0;
        }
      }

      mob.mesh.rotation.y = mob.yaw;
      mob.walkPhase += dt * (moveSpeed * 2.8 + 1.2);

      if (mob.def.shape === 'blaze') {
        mob.limbs.forEach((rod, idx) => {
          const a = mob.walkPhase * 1.1 + (idx / mob.limbs.length) * Math.PI * 2;
          rod.position.x = Math.cos(a) * 0.55;
          rod.position.z = Math.sin(a) * 0.55;
        });
      } else if (mob.def.shape === 'flyer') {
        const flap = Math.sin(mob.walkPhase * 2.4) * 0.45;
        if (mob.limbs[0]) mob.limbs[0].rotation.z = flap;
        if (mob.limbs[1]) mob.limbs[1].rotation.z = -flap;
      } else {
        const swing = moveSpeed > 0.15 ? Math.sin(mob.walkPhase) * 0.65 : 0;
        mob.limbs.forEach((limb, idx) => {
          limb.rotation.x = idx % 2 === 0 ? swing : -swing;
        });
      }

      if (horizDist < 9 && mob.headGroup) {
        const localLook = Math.atan2(toPlayer.x, toPlayer.z) - mob.yaw;
        mob.headGroup.rotation.y = THREE.MathUtils.clamp(localLook, -0.7, 0.7);
      }
    }
  }

  clearAll() {
    for (const m of this.mobs) this.scene.remove(m.mesh);
    this.mobs = [];
  }
}
