import * as THREE from 'three';

export class WorldSystem {
  constructor(scene, blockSystem, shaderSystem) {
    this.scene = scene;
    this.blockSystem = blockSystem;
    this.shaderSystem = shaderSystem;

    this.halfSize = 22;   // 44x44 world footprint (fast on PC & Mobile)
    this.maxHeight = 32;
    this.waterLevel = 6;

    this.blocks = new Map();
    this.baseTerrainMap = new Map();
    this.lightBlocks = new Map(); // key -> { x, y, z, id, color }

    this.instancedMeshes = new Map(); // blockId -> InstancedMesh
    this.waterMesh = null;
    this.pointLightPool = [];
    this.dirty = false;
    this.shadowsEnabled = true;
    this.graphicsPreset = 'ultra';

    this.waterPlaneGeo = new THREE.PlaneGeometry(1, 1);
    this.waterPlaneGeo.rotateX(-Math.PI / 2);

    this.initPointLightPool();
  }

  initPointLightPool() {
    // Reusable dynamic lights that illuminate BOTH blocks AND mobs
    for (let i = 0; i < 10; i++) {
      const light = new THREE.PointLight(0xffaa44, 0, 14, 1.5);
      light.visible = false;
      this.scene.add(light);
      this.pointLightPool.push({ light, baseIntensity: 0, phase: i * 1.37 });
    }
  }

  key(x, y, z) {
    return `${x},${y},${z}`;
  }

  inBounds(x, y, z) {
    return (
      x >= -this.halfSize &&
      x < this.halfSize &&
      z >= -this.halfSize &&
      z < this.halfSize &&
      y >= 0 &&
      y < this.maxHeight
    );
  }

  getBlock(x, y, z) {
    return this.blocks.get(this.key(x, y, z)) || 0;
  }

  isSolid(x, y, z) {
    const id = this.getBlock(x, y, z);
    if (!id) return false;
    const def = this.blockSystem.getBlockDef(id);
    return !def.liquid;
  }

  isLiquid(x, y, z) {
    const id = this.getBlock(x, y, z);
    return id === 35 || id === 36 ? id : 0;
  }

  getBaseTerrainHeight(x, z) {
    const k = `${x},${z}`;
    if (this.baseTerrainMap.has(k)) return this.baseTerrainMap.get(k);
    return this.computeTerrainHeight(x, z);
  }

  getSurfaceHeight(x, z) {
    for (let y = this.maxHeight - 1; y >= 0; y--) {
      const id = this.getBlock(x, y, z);
      if (id && id !== 35 && id !== 36) {
        return y + 1;
      }
    }
    return 1;
  }

  getBlockCount() {
    return this.blocks.size;
  }

  computeTerrainHeight(x, z) {
    // Flatten spawn meadow & cabin clearing slightly
    const distSpawn = Math.hypot(x - 0, z + 3);
    const flatBlend = THREE.MathUtils.clamp((distSpawn - 5.5) / 7.5, 0, 1);

    // Gentle rolling hills
    const h1 = Math.sin(x * 0.14) * Math.cos(z * 0.13) * 2.8;
    const h2 = Math.sin((x + z) * 0.08) * 1.6;
    const h3 = Math.cos(x * 0.27 - z * 0.22) * 0.7;
    let h = 8 + (h1 + h2 + h3) * flatBlend;

    // Scenic lake basin centered near (9, 8)
    const lakeDist = Math.hypot((x - 9) * 0.95, (z - 8) * 1.05);
    if (lakeDist < 9.5) {
      const dip = Math.cos((lakeDist / 9.5) * (Math.PI * 0.5));
      h -= dip * 5.2;
    }

    // Elevated stone cliff ridge near (-14, -4)
    const cliffDist = Math.hypot((x + 15) * 0.85, (z + 2) * 0.65);
    if (cliffDist < 8.5) {
      const rise = Math.cos((cliffDist / 8.5) * (Math.PI * 0.5));
      h += rise * 6.8;
    }

    return Math.max(2, Math.min(20, Math.round(h)));
  }

  setBlockInternal(x, y, z, id) {
    if (!this.inBounds(x, y, z)) return;
    const k = this.key(x, y, z);
    if (id === 0) {
      this.blocks.delete(k);
      this.lightBlocks.delete(k);
      return;
    }
    this.blocks.set(k, id);
    const def = this.blockSystem.getBlockDef(id);
    if (def.lightColor || id === 36) {
      this.lightBlocks.set(k, {
        x: x + 0.5,
        y: y + 0.5,
        z: z + 0.5,
        id,
        color: def.lightColor || 0xff5a18,
      });
    } else {
      this.lightBlocks.delete(k);
    }
  }

  setBlock(x, y, z, id) {
    if (!this.inBounds(x, y, z)) return false;
    this.setBlockInternal(x, y, z, id);
    this.dirty = true;
    this.rebuildDirtyMeshes();
    return true;
  }

  removeBlockRaw(x, y, z) {
    if (!this.inBounds(x, y, z)) return false;
    const k = this.key(x, y, z);
    if (!this.blocks.has(k)) return false;
    this.blocks.delete(k);
    this.lightBlocks.delete(k);
    this.dirty = true;
    return true;
  }

  clear() {
    for (const mesh of this.instancedMeshes.values()) {
      this.scene.remove(mesh);
      mesh.dispose?.();
    }
    this.instancedMeshes.clear();
    if (this.waterMesh) {
      this.scene.remove(this.waterMesh);
      this.waterMesh.dispose?.();
      this.waterMesh = null;
    }
    this.blocks.clear();
    this.baseTerrainMap.clear();
    this.lightBlocks.clear();
    for (const p of this.pointLightPool) {
      p.light.visible = false;
      p.light.intensity = 0;
    }
  }

  generate() {
    this.clear();

    // 1. Base procedural terrain, sandy shore, lake water & bedrock
    for (let x = -this.halfSize; x < this.halfSize; x++) {
      for (let z = -this.halfSize; z < this.halfSize; z++) {
        const h = this.computeTerrainHeight(x, z);
        this.baseTerrainMap.set(`${x},${z}`, h);

        for (let y = 0; y <= h; y++) {
          let id = 4; // stone
          if (y === 0) id = 9; // bedrock
          else if (y <= 2) id = 8; // deepslate
          else if (y === h) {
            if (h <= this.waterLevel) id = Math.random() < 0.35 ? 30 : 27; // clay / sand bed
            else if (h === this.waterLevel + 1 && Math.hypot(x - 9, z - 8) < 11.5) id = 27; // shoreline sand
            else if (h >= 13) id = Math.random() < 0.45 ? 10 : 4; // granite / stone cliff
            else id = 1; // grass
          } else if (y >= h - 2) {
            id = h <= this.waterLevel + 1 ? 27 : 2; // sand or dirt sub-layer
          } else if (h >= 12 && Math.random() < 0.14) {
            id = 10; // granite pockets in cliffs
          }
          this.setBlockInternal(x, y, z, id);
        }

        // Fill reflective lake up to waterLevel
        if (h < this.waterLevel) {
          for (let y = h + 1; y <= this.waterLevel; y++) {
            this.setBlockInternal(x, y, z, 35);
          }
        }
      }
    }

    // 2. Starter Wooden Cabin with Glass Windows, Lanterns, Crafting & Furnace
    this.buildCabin(-2, -9);

    // 3. Stone Arch Bridge across the edge of the lake
    this.buildLakeBridge();

    // 4. Cave Entrance with Mossy Cobble, Glowstone & Torches in the Cliff
    this.buildCliffCave();

    // 5. Volcanic Obsidian & Lava Pool (bloom + warm light on mobs!)
    this.buildLavaPocket(-13, -12);

    // 6. Demo Destructible Watchtower + TNT Stack + Slime Bounce Pad
    this.buildDemoTower(-10, 10);

    // 7. Scenic Oak & Birch Trees (wind-swaying leaves shader!)
    const trees = [
      { x: 6, z: -12, type: 'oak' },
      { x: -12, z: -1, type: 'birch' },
      { x: 14, z: -6, type: 'oak' },
      { x: -5, z: 14, type: 'birch' },
      { x: 3, z: 16, type: 'oak' },
      { x: 17, z: 12, type: 'birch' },
      { x: -16, z: 14, type: 'oak' },
      { x: 12, z: -16, type: 'oak' },
    ];
    for (const t of trees) {
      const th = this.getBaseTerrainHeight(t.x, t.z);
      if (th > this.waterLevel + 1) {
        this.buildTree(t.x, th + 1, t.z, t.type);
      }
    }

    this.dirty = true;
    this.rebuildDirtyMeshes();
  }

  buildCabin(cx, cz) {
    const floorY = this.getBaseTerrainHeight(cx, cz);
    const w = 3; // half width -> 7x7 footprint

    // Level mossy/cobble foundation & wooden floor
    for (let x = cx - w; x <= cx + w; x++) {
      for (let z = cz - w; z <= cz + w; z++) {
        for (let y = floorY - 2; y < floorY; y++) {
          this.setBlockInternal(x, y, z, 5); // cobblestone foundation
        }
        this.setBlockInternal(x, floorY, z, 14); // oak planks floor
        this.baseTerrainMap.set(`${x},${z}`, floorY);
        for (let y = floorY + 1; y <= floorY + 6; y++) {
          this.setBlockInternal(x, y, z, 0);
        }
      }
    }

    // Walls (Oak Log corners + Oak Planks + Glass windows)
    for (let y = floorY + 1; y <= floorY + 3; y++) {
      for (let x = cx - w; x <= cx + w; x++) {
        for (let z = cz - w; z <= cz + w; z++) {
          const isEdgeX = x === cx - w || x === cx + w;
          const isEdgeZ = z === cz - w || z === cz + w;
          if (!isEdgeX && !isEdgeZ) continue;

          if (isEdgeX && isEdgeZ) {
            this.setBlockInternal(x, y, z, 13); // oak log pillars
          } else if (z === cz + w && x === cx && y <= floorY + 2) {
            // Front doorway
            this.setBlockInternal(x, y, z, 0);
          } else if (y === floorY + 2 && (x === cx || z === cz)) {
            this.setBlockInternal(x, y, z, 33); // clear glass windows
          } else {
            this.setBlockInternal(x, y, z, 14); // oak planks
          }
        }
      }
    }

    // Pitched Spruce roof
    for (let step = 0; step <= 3; step++) {
      const y = floorY + 4 + step;
      for (let z = cz - w - 1; z <= cz + w + 1; z++) {
        this.setBlockInternal(cx - w - 1 + step, y, z, 18);
        this.setBlockInternal(cx + w + 1 - step, y, z, 18);
      }
    }

    // Interior & Exterior Lighting / Furnishings
    this.setBlockInternal(cx - 2, floorY + 1, cz - 2, 20); // bookshelf
    this.setBlockInternal(cx - 1, floorY + 1, cz - 2, 21); // crafting table
    this.setBlockInternal(cx + 1, floorY + 1, cz - 2, 22); // furnace
    this.setBlockInternal(cx, floorY + 3, cz, 38);         // hanging lantern inside
    this.setBlockInternal(cx - 2, floorY + 2, cz + w + 1, 38); // front porch left lantern
    this.setBlockInternal(cx + 2, floorY + 2, cz + w + 1, 38); // front porch right lantern

    // Cozy campfire just outside cabin doorway
    const cfX = cx + 2;
    const cfZ = cz + w + 4;
    const cfY = this.getBaseTerrainHeight(cfX, cfZ);
    this.setBlockInternal(cfX, cfY + 1, cfZ, 42); // campfire
    this.setBlockInternal(cfX - 1, cfY + 1, cfZ, 13); // log seat
  }

  buildLakeBridge() {
    const bz = 8;
    const by = this.waterLevel + 1;
    for (let x = 2; x <= 16; x++) {
      const arch = Math.round(Math.sin(((x - 2) / 14) * Math.PI) * 1.6);
      const y = by + arch;
      for (let z = bz - 1; z <= bz + 1; z++) {
        this.setBlockInternal(x, y, z, 7); // stone bricks deck
        // Pillars down to riverbed on edges & midpoints
        if (x === 3 || x === 9 || x === 15) {
          if (z === bz - 1 || z === bz + 1) {
            for (let py = y - 1; py >= 2; py--) {
              this.setBlockInternal(x, py, z, 5);
            }
          }
        }
      }
      // Side railings & lanterns
      if (x % 4 === 0) {
        this.setBlockInternal(x, y + 1, bz - 1, 38);
        this.setBlockInternal(x, y + 1, bz + 1, 38);
      } else {
        this.setBlockInternal(x, y + 1, bz - 1, 6);
        this.setBlockInternal(x, y + 1, bz + 1, 6);
      }
    }
  }

  buildCliffCave() {
    const cx = -13;
    const cz = 1;
    const baseY = 7;
    // Carve arched tunnel into cliff
    for (let dx = -3; dx <= 3; dx++) {
      for (let dy = 0; dy <= 3; dy++) {
        for (let dz = -2; dz <= 2; dz++) {
          if (dy === 3 && Math.abs(dz) === 2) continue;
          this.setBlockInternal(cx + dx, baseY + dy, cz + dz, 0);
        }
      }
    }
    // Decorative cave mouth frame + glowing ore & torches
    this.setBlockInternal(cx + 3, baseY + 2, cz - 2, 37);
    this.setBlockInternal(cx + 3, baseY + 2, cz + 2, 37);
    this.setBlockInternal(cx - 2, baseY + 2, cz, 39); // glowstone inside
    this.setBlockInternal(cx - 1, baseY, cz - 1, 49); // diamond block treasure!
  }

  buildLavaPocket(cx, cz) {
    const y = this.getBaseTerrainHeight(cx, cz);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const d = Math.hypot(dx, dz);
        if (d <= 2.4) {
          this.setBlockInternal(cx + dx, y, cz + dz, d < 1.5 ? 36 : 12); // lava + obsidian rim
          this.setBlockInternal(cx + dx, y - 1, cz + dz, 12);
          this.setBlockInternal(cx + dx, y + 1, cz + dz, 0);
        }
      }
    }
  }

  buildDemoTower(cx, cz) {
    const baseY = this.getBaseTerrainHeight(cx, cz);
    // Flatten small base
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        this.setBlockInternal(cx + dx, baseY, cz + dz, 7);
        this.baseTerrainMap.set(`${cx + dx},${cz + dz}`, baseY);
        for (let y = baseY + 1; y <= baseY + 9; y++) {
          this.setBlockInternal(cx + dx, y, cz + dz, 0);
        }
      }
    }

    // 4 pillars + glass walls + roof for Teardown collapse tests
    for (let h = 1; h <= 6; h++) {
      const y = baseY + h;
      this.setBlockInternal(cx - 2, y, cz - 2, h === 3 ? 50 : 7); // embedded TNT brick!
      this.setBlockInternal(cx + 2, y, cz - 2, 7);
      this.setBlockInternal(cx - 2, y, cz + 2, 7);
      this.setBlockInternal(cx + 2, y, cz + 2, 7);
      if (h === 3 || h === 6) {
        for (let dx = -2; dx <= 2; dx++) {
          for (let dz = -2; dz <= 2; dz++) {
            this.setBlockInternal(cx + dx, y, cz + dz, h === 6 ? 19 : 14);
          }
        }
      } else {
        this.setBlockInternal(cx, y, cz - 2, 33);
        this.setBlockInternal(cx, y, cz + 2, 33);
      }
    }
    this.setBlockInternal(cx, baseY + 7, cz, 40); // sea lantern beacon on top

    // Slime block bounce pad + mini TNT pyramid beside tower
    this.setBlockInternal(cx + 4, baseY, cz, 47);
    this.setBlockInternal(cx + 5, baseY, cz, 47);
    this.setBlockInternal(cx + 4, baseY + 1, cz + 3, 50);
    this.setBlockInternal(cx + 5, baseY + 1, cz + 3, 50);
    this.setBlockInternal(cx + 4, baseY + 2, cz + 3, 50);
  }

  buildTree(tx, baseY, tz, type = 'oak') {
    const logId = type === 'birch' ? 15 : 13;
    const leafId = type === 'birch' ? 26 : 25;
    const height = type === 'birch' ? 6 : 5;

    for (let y = 0; y < height; y++) {
      this.setBlockInternal(tx, baseY + y, tz, logId);
    }
    for (let dy = -2; dy <= 1; dy++) {
      const r = dy === 1 ? 1 : 2;
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.abs(dx) === r && Math.abs(dz) === r && dy >= 0) continue;
          const ly = baseY + height - 1 + dy;
          if (!this.getBlock(tx + dx, ly, tz + dz)) {
            this.setBlockInternal(tx + dx, ly, tz + dz, leafId);
          }
        }
      }
    }
  }

  isNeighborOccluding(x, y, z, currentDef) {
    const nId = this.getBlock(x, y, z);
    if (!nId) return false;
    const nDef = this.blockSystem.getBlockDef(nId);
    if (nDef.transparent || nDef.liquid) {
      // Hide identical adjacent transparent blocks slightly less harshly
      if (currentDef.liquid && nId === currentDef.id) return true;
      return false;
    }
    return true;
  }

  rebuildDirtyMeshes() {
    if (!this.dirty) return;
    this.dirty = false;

    for (const mesh of this.instancedMeshes.values()) {
      this.scene.remove(mesh);
      mesh.dispose?.();
    }
    this.instancedMeshes.clear();

    if (this.waterMesh) {
      this.scene.remove(this.waterMesh);
      this.waterMesh.dispose?.();
      this.waterMesh = null;
    }

    const buckets = new Map(); // blockId -> Array<[x,y,z]>
    const waterTopTiles = [];

    for (const [k, id] of this.blocks.entries()) {
      const [xs, ys, zs] = k.split(',');
      const x = Number(xs);
      const y = Number(ys);
      const z = Number(zs);

      if (id === 35) {
        // Only draw top exposed water surface plane to avoid overlapping wave planes
        if (this.getBlock(x, y + 1, z) !== 35) {
          waterTopTiles.push([x, y, z]);
        }
        continue;
      }

      const def = this.blockSystem.getBlockDef(id);
      const occluded =
        this.isNeighborOccluding(x + 1, y, z, def) &&
        this.isNeighborOccluding(x - 1, y, z, def) &&
        this.isNeighborOccluding(x, y + 1, z, def) &&
        this.isNeighborOccluding(x, y - 1, z, def) &&
        this.isNeighborOccluding(x, y, z + 1, def) &&
        this.isNeighborOccluding(x, y, z - 1, def);

      if (occluded) continue;

      if (!buckets.has(id)) buckets.set(id, []);
      buckets.get(id).push([x, y, z]);
    }

    const dummy = new THREE.Object3D();

    for (const [id, coords] of buckets.entries()) {
      if (coords.length === 0) continue;
      const def = this.blockSystem.getBlockDef(id);
      const mat = this.blockSystem.getMaterial(id);
      const mesh = new THREE.InstancedMesh(this.blockSystem.unitGeometry, mat, coords.length);

      mesh.castShadow = this.shadowsEnabled && !def.liquid && id !== 33 && id !== 34;
      mesh.receiveShadow = this.shadowsEnabled && !def.liquid;

      for (let i = 0; i < coords.length; i++) {
        const [x, y, z] = coords[i];
        dummy.position.set(x + 0.5, y + 0.5, z + 0.5);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }

      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.userData = { blockId: id, coords };

      this.scene.add(mesh);
      this.instancedMeshes.set(id, mesh);
    }

    // Continuous custom GLSL water surface mesh
    if (waterTopTiles.length > 0) {
      const wMat = this.blockSystem.getMaterial(35);
      this.waterMesh = new THREE.InstancedMesh(this.waterPlaneGeo, wMat, waterTopTiles.length);
      for (let i = 0; i < waterTopTiles.length; i++) {
        const [x, y, z] = waterTopTiles[i];
        dummy.position.set(x + 0.5, y + 1.0, z + 0.5);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1.01, 1, 1.01);
        dummy.updateMatrix();
        this.waterMesh.setMatrixAt(i, dummy.matrix);
      }
      this.waterMesh.instanceMatrix.needsUpdate = true;
      this.waterMesh.computeBoundingSphere();
      this.waterMesh.renderOrder = 2;
      this.scene.add(this.waterMesh);
    }
  }

  getRaycastMeshes() {
    return Array.from(this.instancedMeshes.values());
  }

  setGraphicsPreset(preset) {
    this.graphicsPreset = preset;
    this.setShadowsEnabled(preset !== 'performance');
  }

  setShadowsEnabled(enabled) {
    this.shadowsEnabled = enabled;
    for (const [id, mesh] of this.instancedMeshes.entries()) {
      const def = this.blockSystem.getBlockDef(id);
      mesh.castShadow = enabled && !def.liquid && id !== 33 && id !== 34;
      mesh.receiveShadow = enabled && !def.liquid;
    }
  }

  /**
   * Assigns nearest dynamic PointLights (lanterns, campfires, torches, lava)
   * around the player so BOTH terrain blocks AND walking mobs get real warm light & flicker!
   */
  updateLights(elapsedTime, playerPos, nightFactor) {
    const maxLights =
      this.graphicsPreset === 'ultra' ? 10 : this.graphicsPreset === 'balanced' ? 5 : 0;

    if (maxLights === 0) {
      for (const slot of this.pointLightPool) {
        slot.light.visible = false;
      }
      return;
    }

    const candidates = Array.from(this.lightBlocks.values());
    candidates.sort((a, b) => {
      const da = (a.x - playerPos.x) ** 2 + (a.y - playerPos.y) ** 2 + (a.z - playerPos.z) ** 2;
      const db = (b.x - playerPos.x) ** 2 + (b.y - playerPos.y) ** 2 + (b.z - playerPos.z) ** 2;
      return da - db;
    });

    const nightBoost = 1.0 + nightFactor * 1.45;
    for (let i = 0; i < this.pointLightPool.length; i++) {
      const slot = this.pointLightPool[i];
      if (i < maxLights && i < candidates.length) {
        const src = candidates[i];
        slot.light.visible = true;
        slot.light.position.set(src.x, src.y + 0.35, src.z);
        slot.light.color.setHex(src.color);

        const isFlame = src.id === 36 || src.id === 37 || src.id === 42;
        const flicker = isFlame
          ? 0.88 + 0.14 * Math.sin(elapsedTime * 7.5 + slot.phase) + 0.08 * Math.cos(elapsedTime * 13.0)
          : 1.0;

        slot.baseIntensity = (src.id === 36 || src.id === 42 ? 3.2 : 2.3) * nightBoost;
        slot.light.intensity = slot.baseIntensity * flicker;
        slot.light.distance = src.id === 36 ? 15 : 13;
      } else {
        slot.light.visible = false;
        slot.light.intensity = 0;
      }
    }
  }
}
