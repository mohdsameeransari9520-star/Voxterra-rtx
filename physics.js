import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export class PhysicsSystem {
  constructor(scene, blockSystem, audio) {
    this.scene = scene;
    this.blockSystem = blockSystem;
    this.audio = audio;

    this.detail = 'deep'; // 'deep' | 'light'
    this.cannonWorld = new CANNON.World({
      gravity: new CANNON.Vec3(0, -24, 0),
    });
    this.cannonWorld.broadphase = new CANNON.SAPBroadphase(this.cannonWorld);
    this.cannonWorld.allowSleep = true;

    this.defaultMat = new CANNON.Material('voxel');
    const contactMat = new CANNON.ContactMaterial(this.defaultMat, this.defaultMat, {
      friction: 0.48,
      restitution: 0.24,
    });
    this.cannonWorld.addContactMaterial(contactMat);

    // Base floor safety plane
    const floorBody = new CANNON.Body({ mass: 0, material: this.defaultMat });
    floorBody.addShape(new CANNON.Plane());
    floorBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    floorBody.position.set(0, 0, 0);
    this.cannonWorld.addBody(floorBody);

    this.dynamicBodies = []; // { mesh, body, def, life, maxLife, settleOnRest, worldRef }
    this.particles = [];     // { mesh, vel, life, maxLife, gravity, emissive }
    this.pendingTNT = [];    // { x, y, z, fuse, world, mobSystem }

    this.shakeIntensity = 0;
    this.hitStopTimer = 0;

    this.shardGeo = new THREE.OctahedronGeometry(0.16, 0);
    this.particleGeo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
  }

  setDetail(mode) {
    this.detail = mode;
  }

  getActiveDebrisCount() {
    return this.dynamicBodies.length + this.particles.length;
  }

  getHitStopScale() {
    return this.hitStopTimer > 0 ? 0.22 : 1.0;
  }

  getCameraShakeOffset() {
    if (this.shakeIntensity <= 0.005) return new THREE.Vector3();
    return new THREE.Vector3(
      (Math.random() - 0.5) * this.shakeIntensity,
      (Math.random() - 0.5) * this.shakeIntensity,
      (Math.random() - 0.5) * this.shakeIntensity
    );
  }

  addShake(amount) {
    this.shakeIntensity = Math.min(1.1, this.shakeIntensity + amount);
  }

  /**
   * Spawns a full-sized or scaled dynamic rigid-body voxel chunk
   * with real mass, rotation, bouncing, and water buoyancy.
   */
  spawnFallingBlock(blockId, x, y, z, velocity = null, opts = {}) {
    const maxBodies = this.detail === 'deep' ? 80 : 28;
    if (this.dynamicBodies.length >= maxBodies) {
      const oldest = this.dynamicBodies.shift();
      this.removeDynamicEntry(oldest);
    }

    const def = this.blockSystem.getBlockDef(blockId);
    const scale = opts.scale ?? 0.96;
    const mat = this.blockSystem.getMaterial(blockId);
    const mesh = new THREE.Mesh(this.blockSystem.unitGeometry, mat);
    mesh.scale.setScalar(scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    this.scene.add(mesh);

    const half = scale * 0.5;
    const body = new CANNON.Body({
      mass: Math.max(0.4, def.mass || 2.0),
      material: this.defaultMat,
      linearDamping: 0.08,
      angularDamping: 0.18,
    });
    body.addShape(new CANNON.Box(new CANNON.Vec3(half, half, half)));
    body.position.set(x + 0.5, y + 0.5, z + 0.5);

    if (velocity) {
      body.velocity.set(velocity.x, velocity.y, velocity.z);
    }
    if (!opts.settleOnRest) {
      body.angularVelocity.set(
        (Math.random() - 0.5) * 4.5,
        (Math.random() - 0.5) * 4.5,
        (Math.random() - 0.5) * 4.5
      );
    }

    this.cannonWorld.addBody(body);

    this.dynamicBodies.push({
      mesh,
      body,
      def,
      blockId,
      life: opts.life ?? 9.0,
      maxLife: opts.life ?? 9.0,
      settleOnRest: !!opts.settleOnRest,
      worldRef: opts.world || null,
      splashed: false,
    });
  }

  /**
   * Spawns sparkling glass shards or block break debris particles
   */
  spawnBlockDebris(blockId, x, y, z, count = 8, impulse = 4.5) {
    const def = this.blockSystem.getBlockDef(blockId);
    const isGlass = !!def.shatter;
    const pCount = this.detail === 'deep' ? count : Math.ceil(count * 0.5);

    const mat = new THREE.MeshStandardMaterial({
      color: def.color,
      roughness: isGlass ? 0.08 : 0.78,
      metalness: isGlass ? 0.4 : def.metalness || 0.05,
      transparent: isGlass,
      opacity: isGlass ? 0.8 : 1.0,
      emissive: def.emissive ? new THREE.Color(def.emissive) : new THREE.Color(0x000000),
      emissiveIntensity: def.emissiveIntensity ? def.emissiveIntensity * 0.8 : 0,
    });

    for (let i = 0; i < pCount; i++) {
      if (this.particles.length > 160) {
        const old = this.particles.shift();
        this.scene.remove(old.mesh);
      }
      const mesh = new THREE.Mesh(isGlass ? this.shardGeo : this.particleGeo, mat);
      mesh.position.set(
        x + 0.2 + Math.random() * 0.6,
        y + 0.2 + Math.random() * 0.6,
        z + 0.2 + Math.random() * 0.6
      );
      mesh.scale.setScalar(0.55 + Math.random() * 0.7);
      mesh.castShadow = !isGlass;
      this.scene.add(mesh);

      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * impulse * 1.4,
          1.5 + Math.random() * impulse,
          (Math.random() - 0.5) * impulse * 1.4
        ),
        rot: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8),
        life: 1.2 + Math.random() * 1.2,
        maxLife: 2.2,
        gravity: 20,
      });
    }
  }

  /**
   * Granular physics: Sand, Red Sand & Gravel fall immediately when block beneath is removed
   */
  triggerGranularFall(world, bx, by, bz) {
    let cy = by + 1;
    while (cy < world.maxHeight) {
      const id = world.getBlock(bx, cy, bz);
      if (!id) break;
      const def = this.blockSystem.getBlockDef(id);
      if (!def.granular) break;

      world.removeBlockRaw(bx, cy, bz);
      this.spawnFallingBlock(id, bx, cy, bz, { x: 0, y: -1.5, z: 0 }, {
        scale: 0.98,
        settleOnRest: true,
        world,
        life: 6.0,
      });
      cy++;
    }
  }

  /**
   * Teardown-style Structural Integrity Solver:
   * Runs a bounded BFS around a broken support block. Any disconnected cluster
   * (tree trunks, pillars, cabin roofs, overhangs) detaches into dynamic falling rigid-body chunks!
   */
  checkStructuralCollapse(world, bx, by, bz) {
    if (this.detail !== 'deep') return;

    const dirs = [
      [0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1],
    ];
    const checkedGlobal = new Set();

    for (const [dx, dy, dz] of dirs) {
      const sx = bx + dx;
      const sy = by + dy;
      const sz = bz + dz;
      const startKey = `${sx},${sy},${sz}`;
      if (checkedGlobal.has(startKey)) continue;

      const startId = world.getBlock(sx, sy, sz);
      if (!startId) continue;
      const startDef = this.blockSystem.getBlockDef(startId);
      if (startDef.liquid || startDef.unbreakable) continue;

      // Only collapse structural/tree/placed clusters above ground terrain
      const groundH = world.getBaseTerrainHeight(sx, sz);
      if (sy <= groundH && (startId === 1 || startId === 2 || startId === 4 || startId === 8)) continue;

      // BFS to verify if this cluster is still anchored to base terrain
      const queue = [[sx, sy, sz]];
      const cluster = [];
      const visited = new Set([startKey]);
      let anchored = false;
      const MAX_SCAN = 48;

      while (queue.length > 0 && cluster.length < MAX_SCAN) {
        const [cx, cy, cz] = queue.shift();
        const cId = world.getBlock(cx, cy, cz);
        if (!cId) continue;
        const cDef = this.blockSystem.getBlockDef(cId);
        if (cDef.liquid) continue;

        const baseH = world.getBaseTerrainHeight(cx, cz);
        if (cy <= baseH && (cId === 1 || cId === 2 || cId === 4 || cId === 8 || cId === 9)) {
          anchored = true;
          break;
        }

        cluster.push([cx, cy, cz, cId]);
        checkedGlobal.add(`${cx},${cy},${cz}`);

        for (const [nx, ny, nz] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]) {
          const tx = cx + nx, ty = cy + ny, tz = cz + nz;
          const tk = `${tx},${ty},${tz}`;
          if (!visited.has(tk) && world.getBlock(tx, ty, tz)) {
            visited.add(tk);
            queue.push([tx, ty, tz]);
          }
        }
      }

      // If unanchored and compact enough, detach the whole cluster into real physics!
      if (!anchored && cluster.length > 0 && cluster.length < MAX_SCAN) {
        for (const [cx, cy, cz, cId] of cluster) {
          world.removeBlockRaw(cx, cy, cz);
          const tiltX = (cx - bx) * 1.1 + (Math.random() - 0.5) * 1.6;
          const tiltZ = (cz - bz) * 1.1 + (Math.random() - 0.5) * 1.6;
          this.spawnFallingBlock(cId, cx, cy, cz, { x: tiltX, y: 0.8, z: tiltZ }, {
            scale: 0.94,
            life: 8.5,
            world,
          });
        }
        world.rebuildDirtyMeshes();
      }
    }
  }

  /**
   * TNT & Creeper Physics Explosion with Shockwave, Chain-Reaction, Fireball Glow & Hit-Stop
   */
  triggerExplosion(world, mobSystem, cx, cy, cz, radius = 4.2, force = 22) {
    this.audio.playExplosion();
    this.addShake(0.65);
    this.hitStopTimer = 0.085; // Brief cinematic hit-stop

    const origin = new THREE.Vector3(cx, cy, cz);
    const rCeil = Math.ceil(radius);
    let destroyedCount = 0;

    for (let dx = -rCeil; dx <= rCeil; dx++) {
      for (let dy = -rCeil; dy <= rCeil; dy++) {
        for (let dz = -rCeil; dz <= rCeil; dz++) {
          const dist = Math.hypot(dx, dy, dz);
          if (dist > radius) continue;

          const bx = Math.floor(cx + dx);
          const by = Math.floor(cy + dy);
          const bz = Math.floor(cz + dz);
          const id = world.getBlock(bx, by, bz);
          if (!id) continue;

          const def = this.blockSystem.getBlockDef(id);
          if (def.unbreakable || def.blastResist) continue;

          world.removeBlockRaw(bx, by, bz);
          destroyedCount++;

          // Chain-reaction on nearby TNT!
          if (def.explosive && dist > 0.6) {
            this.pendingTNT.push({
              x: bx + 0.5,
              y: by + 0.5,
              z: bz + 0.5,
              fuse: 0.16 + Math.random() * 0.22,
              world,
              mobSystem,
            });
            continue;
          }

          // Launch flying physical debris blocks
          if (!def.liquid && Math.random() < (this.detail === 'deep' ? 0.34 : 0.14)) {
            const dir = new THREE.Vector3(bx + 0.5 - cx, by + 0.5 - cy + 1.2, bz + 0.5 - cz).normalize();
            const speed = force * (1 - dist / (radius + 1)) * (0.65 + Math.random() * 0.5);
            this.spawnFallingBlock(id, bx, by, bz, {
              x: dir.x * speed,
              y: Math.max(4, dir.y * speed),
              z: dir.z * speed,
            }, { scale: 0.75, life: 6.0, world });
          }
        }
      }
    }

    if (destroyedCount > 0) {
      world.rebuildDirtyMeshes();
    }

    // Blast existing dynamic bodies outward
    for (const entry of this.dynamicBodies) {
      const p = entry.body.position;
      const diff = new THREE.Vector3(p.x - cx, p.y - cy, p.z - cz);
      const d = diff.length();
      if (d < radius * 2.2 && d > 0.1) {
        const power = force * (1 - d / (radius * 2.2));
        diff.normalize().multiplyScalar(power);
        entry.body.velocity.vadd(new CANNON.Vec3(diff.x, Math.abs(diff.y) + 5, diff.z), entry.body.velocity);
      }
    }

    // Blast mobs with physics knockback
    if (mobSystem) {
      mobSystem.applyExplosionImpulse(origin, radius * 2.1, force * 0.85);
    }

    // Glowing fiery bloom blast & dark smoke particles
    const fireMat = new THREE.MeshStandardMaterial({
      color: 0xff9922,
      emissive: 0xff5500,
      emissiveIntensity: 3.4,
      roughness: 0.4,
    });
    const smokeMat = new THREE.MeshStandardMaterial({
      color: 0x2c2f33,
      roughness: 0.95,
      transparent: true,
      opacity: 0.8,
    });

    for (let i = 0; i < 28; i++) {
      const isFire = i < 16;
      const mesh = new THREE.Mesh(this.particleGeo, isFire ? fireMat : smokeMat);
      mesh.position.set(cx, cy, cz);
      mesh.scale.setScalar(isFire ? 1.4 + Math.random() * 1.4 : 1.8 + Math.random() * 1.6);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 16,
          3 + Math.random() * 12,
          (Math.random() - 0.5) * 16
        ),
        rot: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        life: isFire ? 0.45 + Math.random() * 0.35 : 1.1 + Math.random() * 0.9,
        maxLife: isFire ? 0.8 : 2.0,
        gravity: isFire ? 2 : -1.5,
      });
    }
  }

  removeDynamicEntry(entry) {
    this.scene.remove(entry.mesh);
    this.cannonWorld.removeBody(entry.body);
  }

  update(dt, world) {
    if (this.hitStopTimer > 0) this.hitStopTimer -= dt;
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.8);

    // Process chain-reaction TNT fuses
    for (let i = this.pendingTNT.length - 1; i >= 0; i--) {
      const t = this.pendingTNT[i];
      t.fuse -= dt;
      if (t.fuse <= 0) {
        this.pendingTNT.splice(i, 1);
        this.triggerExplosion(t.world, t.mobSystem, t.x, t.y, t.z, 4.2, 22);
      }
    }

    const fixedStep = 1 / 60;
    this.cannonWorld.step(fixedStep, Math.min(dt, 0.05), 2);

    // Sync rigid-body voxel chunks with Three.js & terrain surface / water buoyancy
    for (let i = this.dynamicBodies.length - 1; i >= 0; i--) {
      const entry = this.dynamicBodies[i];
      const b = entry.body;
      entry.life -= dt;

      const gx = Math.floor(b.position.x);
      const gz = Math.floor(b.position.z);
      const surfY = world ? world.getSurfaceHeight(gx, gz) : 0;

      // Terrain collision response & bounce
      if (b.position.y - 0.48 < surfY) {
        b.position.y = surfY + 0.48;
        if (entry.settleOnRest && world) {
          // Granular sand/gravel settles back into the voxel grid!
          const placeY = Math.max(1, Math.floor(surfY));
          world.setBlock(gx, placeY, gz, entry.blockId);
          this.removeDynamicEntry(entry);
          this.dynamicBodies.splice(i, 1);
          continue;
        }
        const belowId = world ? world.getBlock(gx, Math.floor(surfY) - 1, gz) : 0;
        const bounce = belowId === 47 ? 0.92 : (entry.def.restitution || 0.25);
        if (b.velocity.y < -1.5) {
          b.velocity.y = -b.velocity.y * bounce;
          b.velocity.x *= 0.72;
          b.velocity.z *= 0.72;
        } else {
          b.velocity.y = 0;
          b.velocity.x *= 0.85;
          b.velocity.z *= 0.85;
        }
      }

      // Wood & Sponge realistic buoyancy on water!
      if (world && entry.def.buoyant && b.position.y < world.waterLevel + 0.15) {
        const submerge = (world.waterLevel + 0.15) - b.position.y;
        b.velocity.y += submerge * 42 * dt;
        b.velocity.y *= 0.92;
        b.velocity.x *= 0.96;
        b.velocity.z *= 0.96;
        if (!entry.splashed) {
          entry.splashed = true;
          this.audio.playSplash();
        }
      }

      entry.mesh.position.copy(b.position);
      entry.mesh.quaternion.copy(b.quaternion);

      // Smooth shrink out at end of lifespan
      if (entry.life < 1.0) {
        entry.mesh.scale.setScalar(Math.max(0.01, entry.life * 0.94));
      }
      if (entry.life <= 0) {
        this.removeDynamicEntry(entry);
        this.dynamicBodies.splice(i, 1);
      }
    }

    // Update particles & sparkling glass shards
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rot.x * dt;
      p.mesh.rotation.y += p.rot.y * dt;

      if (world) {
        const ground = world.getSurfaceHeight(Math.floor(p.mesh.position.x), Math.floor(p.mesh.position.z));
        if (p.mesh.position.y < ground + 0.08) {
          p.mesh.position.y = ground + 0.08;
          p.vel.y = Math.abs(p.vel.y) * 0.35;
          p.vel.x *= 0.7;
          p.vel.z *= 0.7;
        }
      }

      if (p.life < 0.4) {
        p.mesh.scale.multiplyScalar(0.9);
      }
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
      }
    }
  }

  clear() {
    for (const e of this.dynamicBodies) this.removeDynamicEntry(e);
    this.dynamicBodies = [];
    for (const p of this.particles) this.scene.remove(p.mesh);
    this.particles = [];
    this.pendingTNT = [];
  }
}
