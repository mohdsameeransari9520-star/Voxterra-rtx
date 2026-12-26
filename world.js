import * as THREE from 'three';

export class WorldSystem {
  constructor(scene, blockSystem, shaderSystem) {
    this.scene = scene;
    this.blockSystem = blockSystem;
    this.shaderSystem = shaderSystem;

    this.halfSize = 24;        // 48x48 world (6x6 grid of 8x8 chunks)
    this.chunkSize = 8;
    this.maxActiveChunks = 10; // 10 closest chunks around player
    this.maxHeight = 32;
    this.waterLevel = 6;

    this.blocks = new Map();
    this.chunkData = new Map();
    this.activeChunks = new Map();
    this.dirtyChunks = new Set();
    this.baseTerrainMap = new Map();
    this.lightBlocks = new Map();

    // Real Fluid Simulation Queues (Water = 35, Lava = 36)
    this.fluidQueue = new Map(); // "x,y,z" -> { x, y, z, id, timer }
    this.fluidTickAccum = 0;

    this.lastPlayerChunkKey = '';
    this.pointLightPool = [];
    this.shadowsEnabled = true;
    this.graphicsPreset = 'ultra';

    this.waterPlaneGeo = new THREE.PlaneGeometry(1, 1);
    this.waterPlaneGeo.rotateX(-Math.PI / 2);

    this.initPointLightPool();
  }

  initPointLightPool() {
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

  chunkKeyFromCoords(x, z) {
    const cx = Math.floor(x / this.chunkSize);
    const cz = Math.floor(z / this.chunkSize);
    return `${cx},${cz}`;
  }

  isInActiveChunk(x, z) {
    return this.activeChunks.has(this.chunkKeyFromCoords(x, z));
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
      if (id && id !== 35 && id !== 36) return y + 1;
    }
    return 1;
  }

  getBlockCount() {
    return this.blocks.size;
  }

  computeTerrainHeight(x, z) {
    const distSpawn = Math.hypot(x - 0, z + 3);
    const flatBlend = THREE.MathUtils.clamp((distSpawn - 5.5) / 7.5, 0, 1);

    const h1 = Math.sin(x * 0.14) * Math.cos(z * 0.13) * 2.8;
    const h2 = Math.sin((x + z) * 0.08) * 1.6;
    const h3 = Math.cos(x * 0.27 - z * 0.22) * 0.7;
    let h = 8 + (h1 + h2 + h3) * flatBlend;

    const lakeDist = Math.hypot((x - 9) * 0.95, (z - 8) * 1.05);
    if (lakeDist < 9.5) {
      const dip = Math.cos((lakeDist / 9.5) * (Math.PI * 0.5));
      h -= dip * 5.2;
    }

    const cliffDist = Math.hypot((x + 15) * 0.85, (z + 2) * 0.65);
    if (cliffDist < 8.5) {
      const rise = Math.cos((cliffDist / 8.5) * (Math.PI * 0.5));
      h += rise * 6.8;
    }

    return Math.max(2, Math.min(20, Math.round(h)));
  }

  markChunkAndNeighborsDirty(x, z) {
    const ck = this.chunkKeyFromCoords(x, z);
    this.dirtyChunks.add(ck);
    const lx = ((x % this.chunkSize) + this.chunkSize) % this.chunkSize;
    const lz = ((z % this.chunkSize) + this.chunkSize) % this.chunkSize;
    if (lx === 0) this.dirtyChunks.add(this.chunkKeyFromCoords(x - 1, z));
    if (lx === this.chunkSize - 1) this.dirtyChunks.add(this.chunkKeyFromCoords(x + 1, z));
    if (lz === 0) this.dirtyChunks.add(this.chunkKeyFromCoords(x, z - 1));
    if (lz === this.chunkSize - 1) this.dirtyChunks.add(this.chunkKeyFromCoords(x, z + 1));
  }

  /**
   * Queues a water or lava block to flow into empty neighbor spaces
   */
  scheduleFluidAt(x, y, z, id) {
    if (!this.inBounds(x, y, z)) return;
    if (id !== 35 && id !== 36) return;
    const k = this.key(x, y, z);
    if (this.fluidQueue.has(k)) return;
    // Water flows fast (0.22s), Lava flows thick & slow (0.65s)
    this.fluidQueue.set(k, { x, y, z, id, timer: id === 35 ? 0.22 : 0.65 });
  }

  /**
   * Wakes up any water/lava sitting next to a freshly broken block
   */
  wakeNearbyFluids(x, y, z) {
    const dirs = [
      [0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1],
    ];
    for (const [dx, dy, dz] of dirs) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      const nid = this.getBlock(nx, ny, nz);
      if (nid === 35 || nid === 36) {
        this.scheduleFluidAt(nx, ny, nz, nid);
      }
    }
  }

  /**
   * Steps realistic water & lava flow (downward priority, then outward spread,
   * plus Lava + Water -> Cobblestone reaction!)
   */
  updateFluids(dt) {
    if (this.fluidQueue.size === 0) return;

    const toProcess = [];
    for (const [k, item] of this.fluidQueue.entries()) {
      item.timer -= dt;
      if (item.timer <= 0) {
        toProcess.push({ k, ...item });
      }
    }
    if (toProcess.length === 0) return;

    let changed = false;
    let processed = 0;
    const MAX_PER_FRAME = 14;

    for (const item of toProcess) {
      this.fluidQueue.delete(item.k);
      if (processed >= MAX_PER_FRAME) {
        this.fluidQueue.set(item.k, { x: item.x, y: item.y, z: item.z, id: item.id, timer: 0.08 });
        continue;
      }

      const currentId = this.getBlock(item.x, item.y, item.z);
      if (currentId !== item.id) continue;
      if (!this.isInActiveChunk(item.x, item.z)) continue;

      processed++;
      const otherLiquid = item.id === 35 ? 36 : 35;

      // 1. Flow DOWN first (gravity)
      const by = item.y - 1;
      if (this.inBounds(item.x, by, item.z)) {
        const below = this.getBlock(item.x, by, item.z);
        if (below === 0) {
          this.setBlockInternal(item.x, by, item.z, item.id);
          this.markChunkAndNeighborsDirty(item.x, by, item.z);
          this.scheduleFluidAt(item.x, by, item.z, item.id);
          changed = true;
          continue;
        } else if (below === otherLiquid) {
          // Lava meets Water -> Cobblestone!
          this.setBlockInternal(item.x, by, item.z, 5);
          this.markChunkAndNeighborsDirty(item.x, by, item.z);
          changed = true;
          continue;
        }
      }

      // 2. Otherwise spread horizontally
      const sides = [
        [1, 0], [-1, 0], [0, 1], [0, -1],
      ];
      for (const [dx, dz] of sides) {
        const nx = item.x + dx, nz = item.z + dz;
        if (!this.inBounds(nx, item.y, nz)) continue;
        const sideId = this.getBlock(nx, item.y, nz);
        if (sideId === 0) {
          this.setBlockInternal(nx, item.y, nz, item.id);
          this.markChunkAndNeighborsDirty(nx, item.y, nz);
          this.scheduleFluidAt(nx, item.y, nz, item.id);
          changed = true;
        } else if (sideId === otherLiquid) {
          this.setBlockInternal(nx, item.y, nz, 5); // Cobblestone!
          this.markChunkAndNeighborsDirty(nx, item.y, nz);
          changed = true;
        }
      }
    }

    if (changed) {
      this.rebuildDirtyMeshes();
    }
  }

  setBlockInternal(x, y, z, id) {
    if (!this.inBounds(x, y, z)) return;
    const k = this.key(x, y, z);
    const ck = this.chunkKeyFromCoords(x, z);

    if (id === 0) {
      this.blocks.delete(k);
      this.lightBlocks.delete(k);
      const set = this.chunkData.get(ck);
      if (set) set.delete(k);
      return;
    }

    this.blocks.set(k, id);
    if (!this.chunkData.has(ck)) this.chunkData.set(ck, new Set());
    this.chunkData.get(ck).add(k);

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
    this.markChunkAndNeighborsDirty(x, z);
    if (id === 35 || id === 36) {
      this.scheduleFluidAt(x, y, z, id);
    } else if (id === 0) {
      this.wakeNearbyFluids(x, y, z);
    }
    this.rebuildDirtyMeshes();
    return true;
  }

  removeBlockRaw(x, y, z) {
    if (!this.inBounds(x, y, z)) return false;
    const k = this.key(x, y, z);
    if (!this.blocks.has(k)) return false;
    this.setBlockInternal(x, y, z, 0);
    this.markChunkAndNeighborsDirty(x, z);
    this.wakeNearbyFluids(x, y, z); // Trigger Water/Lava flow automatically!
    return true;
  }

  unloadChunk(ck) {
    const entry = this.activeChunks.get(ck);
    if (!entry) return;
    this.scene.remove(entry.group);
    for (const m of entry.meshes) m.dispose?.();
    if (entry.waterMesh) entry.waterMesh.dispose?.();
    this.activeChunks.delete(ck);
  }

  clear() {
    for (const ck of Array.from(this.activeChunks.keys())) this.unloadChunk(ck);
    this.blocks.clear();
    this.chunkData.clear();
    this.dirtyChunks.clear();
    this.baseTerrainMap.clear();
    this.lightBlocks.clear();
    this.fluidQueue.clear();
    this.lastPlayerChunkKey = '';
    for (const p of this.pointLightPool) {
      p.light.visible = false;
      p.light.intensity = 0;
    }
  }

  generate() {
    this.clear();

    for (let x = -this.halfSize; x < this.halfSize; x++) {
      for (let z = -this.halfSize; z < this.halfSize; z++) {
        const h = this.computeTerrainHeight(x, z);
        this.baseTerrainMap.set(`${x},${z}`, h);

        for (let y = 0; y <= h; y++) {
          let id = 4;
          if (y === 0) id = 9;
          else if (y <= 2) id = 8;
          else if (y === h) {
            if (h <= this.waterLevel) id = Math.random() < 0.35 ? 30 : 27;
            else if (h === this.waterLevel + 1 && Math.hypot(x - 9, z - 8) < 11.5) id = 27;
            else if (h >= 13) id = Math.random() < 0.45 ? 10 : 4;
            else id = 1;
          } else if (y >= h - 2) {
            id = h <= this.waterLevel + 1 ? 27 : 2;
          } else if (h >= 12 && Math.random() < 0.14) {
            id = 10;
          }
          this.setBlockInternal(x, y, z, id);
        }

        if (h < this.waterLevel) {
          for (let y = h + 1; y <= this.waterLevel; y++) this.setBlockInternal(x, y, z, 35);
        }
      }
    }

    this.buildCabin(-2, -9);
    this.buildLakeBridge();
    this.buildCliffCave();
    this.buildLavaPocket(-13, -12);
    this.buildDemoTower(-10, 10);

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
      if (th > this.waterLevel + 1) this.buildTree(t.x, th + 1, t.z, t.type);
    }

    this.updateActiveChunks(new THREE.Vector3(0.5, 10, 3.5), true);
  }

  buildCabin(cx, cz) {
    const floorY = this.getBaseTerrainHeight(cx, cz);
    const w = 3;
    for (let x = cx - w; x <= cx + w; x++) {
      for (let z = cz - w; z <= cz + w; z++) {
        for (let y = floorY - 2; y < floorY; y++) this.setBlockInternal(x, y, z, 5);
        this.setBlockInternal(x, floorY, z, 14);
        this.baseTerrainMap.set(`${x},${z}`, floorY);
        for (let y = floorY + 1; y <= floorY + 6; y++) this.setBlockInternal(x, y, z, 0);
      }
    }
    for (let y = floorY + 1; y <= floorY + 3; y++) {
      for (let x = cx - w; x <= cx + w; x++) {
        for (let z = cz - w; z <= cz + w; z++) {
          const isEdgeX = x === cx - w || x === cx + w;
          const isEdgeZ = z === cz - w || z === cz + w;
          if (!isEdgeX && !isEdgeZ) continue;
          if (isEdgeX && isEdgeZ) this.setBlockInternal(x, y, z, 13);
          else if (z === cz + w && x === cx && y <= floorY + 2) this.setBlockInternal(x, y, z, 0);
          else if (y === floorY + 2 && (x === cx || z === cz)) this.setBlockInternal(x, y, z, 33);
          else this.setBlockInternal(x, y, z, 14);
        }
      }
    }
    for (let step = 0; step <= 3; step++) {
      const y = floorY + 4 + step;
      for (let z = cz - w - 1; z <= cz + w + 1; z++) {
        this.setBlockInternal(cx - w - 1 + step, y, z, 18);
        this.setBlockInternal(cx + w + 1 - step, y, z, 18);
      }
    }
    this.setBlockInternal(cx - 2, floorY + 1, cz - 2, 20);
    this.setBlockInternal(cx - 1, floorY + 1, cz - 2, 21);
    this.setBlockInternal(cx + 1, floorY + 1, cz - 2, 22);
    this.setBlockInternal(cx, floorY + 3, cz, 38);
    this.setBlockInternal(cx - 2, floorY + 2, cz + w + 1, 38);
    this.setBlockInternal(cx + 2, floorY + 2, cz + w + 1, 38);

    const cfX = cx + 2, cfZ = cz + w + 4;
    const cfY = this.getBaseTerrainHeight(cfX, cfZ);
    this.setBlockInternal(cfX, cfY + 1, cfZ, 42);
    this.setBlockInternal(cfX - 1, cfY + 1, cfZ, 13);
  }

  buildLakeBridge() {
    const bz = 8, by = this.waterLevel + 1;
    for (let x = 2; x <= 16; x++) {
      const arch = Math.round(Math.sin(((x - 2) / 14) * Math.PI) * 1.6);
      const y = by + arch;
      for (let z = bz - 1; z <= bz + 1; z++) {
        this.setBlockInternal(x, y, z, 7);
        if ((x === 3 || x === 9 || x === 15) && (z === bz - 1 || z === bz + 1)) {
          for (let py = y - 1; py >= 2; py--) this.setBlockInternal(x, py, z, 5);
        }
      }
      const rail = x % 4 === 0 ? 38 : 6;
      this.setBlockInternal(x, y + 1, bz - 1, rail);
      this.setBlockInternal(x, y + 1, bz + 1, rail);
    }
  }

  buildCliffCave() {
    const cx = -13, cz = 1, baseY = 7;
    for (let dx = -3; dx <= 3; dx++) {
      for (let dy = 0; dy <= 3; dy++) {
        for (let dz = -2; dz <= 2; dz++) {
          if (dy === 3 && Math.abs(dz) === 2) continue;
          this.setBlockInternal(cx + dx, baseY + dy, cz + dz, 0);
        }
      }
    }
    this.setBlockInternal(cx + 3, baseY + 2, cz - 2, 37);
    this.setBlockInternal(cx + 3, baseY + 2, cz + 2, 37);
    this.setBlockInternal(cx - 2, baseY + 2, cz, 39);
    this.setBlockInternal(cx - 1, baseY, cz - 1, 49);
  }

  buildLavaPocket(cx, cz) {
    const y = this.getBaseTerrainHeight(cx, cz);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const d = Math.hypot(dx, dz);
        if (d <= 2.4) {
          this.setBlockInternal(cx + dx, y, cz + dz, d < 1.5 ? 36 : 12);
          this.setBlockInternal(cx + dx, y - 1, cz + dz, 12);
          this.setBlockInternal(cx + dx, y + 1, cz + dz, 0);
        }
      }
    }
  }

  buildDemoTower(cx, cz) {
    const baseY = this.getBaseTerrainHeight(cx, cz);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        this.setBlockInternal(cx + dx, baseY, cz + dz, 7);
        this.baseTerrainMap.set(`${cx + dx},${cz + dz}`, baseY);
        for (let y = baseY + 1; y <= baseY + 9; y++) this.setBlockInternal(cx + dx, y, cz + dz, 0);
      }
    }
    for (let h = 1; h <= 6; h++) {
      const y = baseY + h;
      this.setBlockInternal(cx - 2, y, cz - 2, h === 3 ? 50 : 7);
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
    this.setBlockInternal(cx, baseY + 7, cz, 40);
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
    for (let y = 0; y < height; y++) this.setBlockInternal(tx, baseY + y, tz, logId);
    for (let dy = -2; dy <= 1; dy++) {
      const r = dy === 1 ? 1 : 2;
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.abs(dx) === r && Math.abs(dz) === r && dy >= 0) continue;
          const ly = baseY + height - 1 + dy;
          if (!this.getBlock(tx + dx, ly, tz + dz)) this.setBlockInternal(tx + dx, ly, tz + dz, leafId);
        }
      }
    }
  }

  isNeighborOccluding(x, y, z, currentDef) {
    const nId = this.getBlock(x, y, z);
    if (!nId) return false;
    const nDef = this.blockSystem.getBlockDef(nId);
    if (nDef.transparent || nDef.liquid) {
      if (currentDef.liquid && nId === currentDef.id) return true;
      return false;
    }
    return true;
  }

  buildChunkMesh(ck) {
    this.unloadChunk(ck);
    const blockKeys = this.chunkData.get(ck);
    if (!blockKeys || blockKeys.size === 0) return;

    const buckets = new Map();
    const waterTopTiles = [];

    for (const k of blockKeys) {
      const id = this.blocks.get(k);
      if (!id) continue;
      const [xs, ys, zs] = k.split(',');
      const x = Number(xs), y = Number(ys), z = Number(zs);

      if (id === 35) {
        if (this.getBlock(x, y + 1, z) !== 35) waterTopTiles.push([x, y, z]);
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

    const group = new THREE.Group();
    const meshes = [];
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
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }

      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.userData = { blockId: id, coords };

      group.add(mesh);
      meshes.push(mesh);
    }

    let waterMesh = null;
    if (waterTopTiles.length > 0) {
      const wMat = this.blockSystem.getMaterial(35);
      waterMesh = new THREE.InstancedMesh(this.waterPlaneGeo, wMat, waterTopTiles.length);
      for (let i = 0; i < waterTopTiles.length; i++) {
        const [x, y, z] = waterTopTiles[i];
        dummy.position.set(x + 0.5, y + 1.0, z + 0.5);
        dummy.scale.set(1.01, 1, 1.01);
        dummy.updateMatrix();
        waterMesh.setMatrixAt(i, dummy.matrix);
      }
      waterMesh.instanceMatrix.needsUpdate = true;
      waterMesh.computeBoundingSphere();
      waterMesh.renderOrder = 2;
      group.add(waterMesh);
    }

    this.scene.add(group);
    this.activeChunks.set(ck, { group, meshes, waterMesh });
  }

  updateActiveChunks(playerPos, force = false) {
    const pcx = Math.floor(playerPos.x / this.chunkSize);
    const pcz = Math.floor(playerPos.z / this.chunkSize);
    const currentKey = `${pcx},${pcz}`;
    if (!force && currentKey === this.lastPlayerChunkKey) return;
    this.lastPlayerChunkKey = currentKey;

    const scored = [];
    for (const ck of this.chunkData.keys()) {
      const [cx, cz] = ck.split(',').map(Number);
      const centerX = (cx + 0.5) * this.chunkSize;
      const centerZ = (cz + 0.5) * this.chunkSize;
      const distSq = (centerX - playerPos.x) ** 2 + (centerZ - playerPos.z) ** 2;
      scored.push({ ck, distSq });
    }
    scored.sort((a, b) => a.distSq - b.distSq);

    const desired = new Set(scored.slice(0, this.maxActiveChunks).map((s) => s.ck));

    for (const ck of Array.from(this.activeChunks.keys())) {
      if (!desired.has(ck)) this.unloadChunk(ck);
    }

    for (const ck of desired) {
      if (!this.activeChunks.has(ck)) {
        this.buildChunkMesh(ck);
        this.dirtyChunks.delete(ck);
      }
    }
  }

  rebuildDirtyMeshes() {
    if (this.dirtyChunks.size === 0) return;
    for (const ck of this.dirtyChunks) {
      if (this.activeChunks.has(ck)) this.buildChunkMesh(ck);
    }
    this.dirtyChunks.clear();
  }

  getRaycastMeshes() {
    const list = [];
    for (const entry of this.activeChunks.values()) {
      for (const m of entry.meshes) list.push(m);
    }
    return list;
  }

  setGraphicsPreset(preset) {
    this.graphicsPreset = preset;
    this.setShadowsEnabled(preset !== 'performance');
  }

  setShadowsEnabled(enabled) {
    this.shadowsEnabled = enabled;
    for (const entry of this.activeChunks.values()) {
      for (const mesh of entry.meshes) {
        const id = mesh.userData.blockId;
        const def = this.blockSystem.getBlockDef(id);
        mesh.castShadow = enabled && !def.liquid && id !== 33 && id !== 34;
        mesh.receiveShadow = enabled && !def.liquid;
      }
    }
  }

  updateLights(elapsedTime, playerPos, nightFactor) {
    const maxLights =
      this.graphicsPreset === 'ultra' ? 10 : this.graphicsPreset === 'balanced' ? 5 : 0;

    if (maxLights === 0) {
      for (const slot of this.pointLightPool) slot.light.visible = false;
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
