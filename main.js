import * as THREE from 'three';
import { ShaderSystem } from './shaders.js';
import { createBlockSystem, BLOCKS } from './blocks.js';
import { MobSystem, MOB_DEFS, MOB_BY_KEY } from './mobs.js';
import { PhysicsSystem } from './physics.js';
import { AudioSystem } from './audio.js';
import { WorldSystem } from './world.js';

// Core Setup
const container = document.getElementById('game-container');
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  300
);
camera.rotation.order = 'YXZ';

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
container.appendChild(renderer.domElement);

// Systems
const shaderSystem = new ShaderSystem(renderer, scene, camera);
const blockSystem = createBlockSystem(shaderSystem);
const audio = new AudioSystem();
const physics = new PhysicsSystem(scene, blockSystem, audio);
const world = new WorldSystem(scene, blockSystem, shaderSystem);
const mobSystem = new MobSystem(scene, world, physics, audio);

// Dynamic Held Light (illuminates blocks AND mobs when holding Lantern/Torch/Lava/Glowstone!)
const heldLight = new THREE.PointLight(0xffbb55, 0, 12, 1.4);
heldLight.visible = false;
scene.add(heldLight);

// Procedural Sky PMREM Environment Map so Mobs (Iron Golem, Slime, Blaze) & Shiny Blocks catch real sky/sunset reflections!
const pmremGenerator = new THREE.PMREMGenerator(renderer);
pmremGenerator.compileEquirectangularShader();
const envScene = new THREE.Scene();
const envSkyGeo = new THREE.SphereGeometry(20, 16, 12);
const envSkyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  uniforms: {
    uZenith: { value: new THREE.Color(0x1b62c4) },
    uHorizon: { value: new THREE.Color(0x9cd3ff) },
    uGround: { value: new THREE.Color(0x283622) },
  },
  vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform vec3 uZenith, uHorizon, uGround;
    varying vec3 vDir;
    void main() {
      float y = vDir.y;
      vec3 col = y >= 0.0 ? mix(uHorizon, uZenith, pow(y, 0.55)) : mix(uHorizon, uGround, pow(-y, 0.4));
      gl_FragColor = vec4(col, 1.0);
    }
  `,
});
envScene.add(new THREE.Mesh(envSkyGeo, envSkyMat));
let currentEnvRT = null;
let envUpdateTimer = 999;

function rebuildEnvironmentMap(force = false) {
  if (settings.graphics === 'performance') {
    scene.environment = null;
    return;
  }
  if (!force && envUpdateTimer < 1.2) return;
  envUpdateTimer = 0;

  envSkyMat.uniforms.uZenith.value.copy(shaderSystem.uniforms.uSkyZenith.value);
  envSkyMat.uniforms.uHorizon.value.copy(shaderSystem.uniforms.uSkyHorizon.value);
  const day = 1.0 - shaderSystem.uniforms.uNightFactor.value;
  envSkyMat.uniforms.uGround.value.setHex(0x182115).lerp(new THREE.Color(0x3a4d30), day);

  const nextRT = pmremGenerator.fromScene(envScene, 0.04);
  if (currentEnvRT) currentEnvRT.dispose();
  currentEnvRT = nextRT;
  scene.environment = currentEnvRT.texture;
}

/**
 * Applies Ultra / Balanced / Performance shader settings directly to EVERY Mob mesh
 * (Shadows, Normal Map depth, Sky Reflections, Emissive Glow, and Wet Water Sheen!)
 */
function syncMobGraphics(mob, isWet = false) {
  const preset = settings.graphics;
  const allowShadow = preset !== 'performance' && settings.shadows !== 'off';
  const normalAmp = preset === 'ultra' ? 0.95 : preset === 'balanced' ? 0.55 : 0.0;
  const envAmp = preset === 'ultra' ? 1.15 : preset === 'balanced' ? 0.65 : 0.08;
  const baseRough = mob.def.rough ?? 0.8;
  const targetRough = isWet && preset !== 'performance' ? Math.min(baseRough, 0.22) : baseRough;

  mob.mesh.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = allowShadow;
    child.receiveShadow = allowShadow;
    const mat = child.material;
    if (!mat) return;
    if (mat.normalScale) mat.normalScale.set(normalAmp, normalAmp);
    mat.envMapIntensity = isWet ? envAmp * 1.45 : envAmp;
    if (!mob.def.emissive && !mob.def.translucent && Math.abs(mat.roughness - targetRough) > 0.04) {
      mat.roughness = targetRough;
    }
  });
}

function applyGraphicsToAllMobs() {
  for (const mob of mobSystem.mobs) {
    const isWet = mob.pos.y < world.waterLevel + 0.35;
    syncMobGraphics(mob, isWet);
  }
}

// Target Block Wireframe Highlight
const highlightGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, 1.02, 1.02));
const highlightMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88 });
const highlightBox = new THREE.LineSegments(highlightGeo, highlightMat);
highlightBox.visible = false;
scene.add(highlightBox);

// Game State & Settings
const isTouchDevice =
  'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 820;

const settings = {
  graphics: 'ultra',
  controlMode: isTouchDevice ? 'mobile' : 'pc',
  shadows: 'high',
  physics: 'deep',
  mobs: 'on',
  renderDist: 36,
  fov: 75,
  timeOfDay: 10.5,
  autoTime: true,
  volume: 0.75,
};

let gameStarted = false;
let modalOpen = false;
let slowMo = false;
let activeInvCategory = 'all';
let selectedSlot = 0;

// 9-Slot Hotbar (Blocks + Creeper Spawn Egg ready right away!)
const hotbarSlots = [
  { type: 'block', id: 1 },        // Grass
  { type: 'block', id: 14 },       // Oak Planks
  { type: 'block', id: 7 },        // Stone Bricks
  { type: 'block', id: 33 },       // Glass
  { type: 'block', id: 27 },       // Sand
  { type: 'block', id: 38 },       // Lantern
  { type: 'block', id: 47 },       // Slime Block
  { type: 'block', id: 50 },       // TNT
  { type: 'mob', key: 'creeper' }, // Creeper Spawn Egg
];

// Player Physics State
const player = {
  pos: new THREE.Vector3(0.5, 12, 3.5),
  vel: new THREE.Vector3(),
  yaw: 0,
  pitch: -0.08,
  height: 1.8,
  eyeHeight: 1.62,
  radius: 0.32,
  onGround: false,
  inWater: false,
};

// Input State
const keys = {};
const mobileMove = { x: 0, y: 0, sprint: false };
let pointerLocked = false;
let currentTarget = null; // { kind: 'block'|'mob', ... }

// UI Elements
const startScreen = document.getElementById('start-screen');
const startPcBtn = document.getElementById('start-pc-btn');
const startMobileBtn = document.getElementById('start-mobile-btn');
const btnPlay = document.getElementById('btn-play');
const hud = document.getElementById('hud');
const hudStats = document.getElementById('hud-stats');
const hudTime = document.getElementById('hud-time');
const btnModeToggle = document.getElementById('btn-mode-toggle');
const btnSlowMoHud = document.getElementById('btn-slowmo-hud');
const btnInventoryHud = document.getElementById('btn-inventory-hud');
const btnSettingsHud = document.getElementById('btn-settings-hud');
const mobileControls = document.getElementById('mobile-controls');
const targetInfo = document.getElementById('target-info');
const toastEl = document.getElementById('toast-message');
const hotbarEl = document.getElementById('hotbar');
const hotbarLabel = document.getElementById('hotbar-label');
const invModal = document.getElementById('inventory-modal');
const invGrid = document.getElementById('inventory-grid');
const invTabs = document.getElementById('inventory-tabs');
const invPreview = document.getElementById('inventory-hotbar-preview');
const settingsModal = document.getElementById('settings-modal');

let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1800);
}

function formatClock(t) {
  const hrs = Math.floor(t) % 24;
  const mins = Math.floor((t - Math.floor(t)) * 60);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

function getSlotIcon(slot) {
  return slot.type === 'block'
    ? blockSystem.getIcon(slot.id)
    : mobSystem.getSpawnEggIcon(slot.key);
}

function getSlotName(slot) {
  if (slot.type === 'block') return blockSystem.getBlockDef(slot.id).name;
  const mob = MOB_BY_KEY[slot.key];
  return mob ? `${mob.name} Egg` : 'Egg';
}

function renderHotbar() {
  hotbarEl.innerHTML = '';
  invPreview.innerHTML = '';

  hotbarSlots.forEach((slot, idx) => {
    const icon = getSlotIcon(slot);
    const makeEl = (forPreview) => {
      const div = document.createElement('div');
      div.className = `hotbar-slot ${idx === selectedSlot ? 'active' : ''}`;
      div.innerHTML = `<span class="slot-num">${idx + 1}</span><img src="${icon}" alt="" />`;
      div.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedSlot = idx;
        renderHotbar();
        if (!forPreview) showToast(getSlotName(slot));
      });
      return div;
    };
    hotbarEl.appendChild(makeEl(false));
    invPreview.appendChild(makeEl(true));
  });

  hotbarLabel.textContent = getSlotName(hotbarSlots[selectedSlot]);
}

function renderInventoryGrid() {
  invGrid.innerHTML = '';

  const showBlocks = activeInvCategory !== 'mobs';
  if (showBlocks) {
    const filtered =
      activeInvCategory === 'all'
        ? BLOCKS
        : BLOCKS.filter((b) => b.category === activeInvCategory);

    for (const b of filtered) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'inv-item';
      item.innerHTML = `<img src="${blockSystem.getIcon(b.id)}" alt="" /><span>${b.name}</span>`;
      item.addEventListener('click', () => {
        hotbarSlots[selectedSlot] = { type: 'block', id: b.id };
        renderHotbar();
        showToast(`Slot ${selectedSlot + 1}: ${b.name}`);
      });
      invGrid.appendChild(item);
    }
  }

  if (activeInvCategory === 'all' || activeInvCategory === 'mobs') {
    for (const m of MOB_DEFS) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'inv-item';
      item.innerHTML = `<img src="${mobSystem.getSpawnEggIcon(m.key)}" alt="" /><span>${m.name}</span>`;
      item.addEventListener('click', () => {
        hotbarSlots[selectedSlot] = { type: 'mob', key: m.key };
        renderHotbar();
        showToast(`Slot ${selectedSlot + 1}: ${m.name} Egg`);
      });
      invGrid.appendChild(item);
    }
  }
}

function applyControlMode(mode) {
  settings.controlMode = mode;
  const isMobile = mode === 'mobile';

  startPcBtn.classList.toggle('active', !isMobile);
  startMobileBtn.classList.toggle('active', isMobile);
  btnModeToggle.textContent = isMobile ? '📱 Mobile Mode' : '💻 PC Mode';

  const setModeSelect = document.getElementById('set-control-mode');
  if (setModeSelect) setModeSelect.value = mode;

  if (gameStarted && !modalOpen) {
    mobileControls.classList.toggle('hidden', !isMobile);
  } else {
    mobileControls.classList.add('hidden');
  }

  if (isMobile && document.pointerLockElement) {
    document.exitPointerLock?.();
  }
  if (gameStarted) {
    showToast(isMobile ? 'Mobile Mode: On-screen controls ON' : 'PC Mode: Click game to lock mouse');
  }
}

function openInventory() {
  modalOpen = true;
  invModal.classList.remove('hidden');
  settingsModal.classList.add('hidden');
  mobileControls.classList.add('hidden');
  if (document.pointerLockElement) document.exitPointerLock?.();
  renderInventoryGrid();
  renderHotbar();
}

function openSettings() {
  modalOpen = true;
  settingsModal.classList.remove('hidden');
  invModal.classList.add('hidden');
  mobileControls.classList.add('hidden');
  if (document.pointerLockElement) document.exitPointerLock?.();
}

function closeModals() {
  modalOpen = false;
  invModal.classList.add('hidden');
  settingsModal.classList.add('hidden');
  if (gameStarted) {
    mobileControls.classList.toggle('hidden', settings.controlMode !== 'mobile');
    if (settings.controlMode === 'pc') {
      renderer.domElement.requestPointerLock?.();
    }
  }
}

function resetWorld() {
  physics.clear();
  mobSystem.clearAll();
  world.generate();
  world.setGraphicsPreset(settings.graphics);
  mobSystem.spawnInitialMobs();
  applyGraphicsToAllMobs();

  const spawnY = world.getSurfaceHeight(0, 3);
  player.pos.set(0.5, spawnY + 0.1, 3.5);
  player.vel.set(0, 0, 0);
  player.yaw = 0;
  player.pitch = -0.05;
  showToast('World Reset!');
}

// Initial World Boot
world.generate();
mobSystem.spawnInitialMobs();
shaderSystem.setGraphicsPreset(settings.graphics);
world.setGraphicsPreset(settings.graphics);
shaderSystem.setRenderDistance(settings.renderDist);
shaderSystem.update(0, settings.timeOfDay, new THREE.Vector3(0, 10, 0));
rebuildEnvironmentMap(true);
applyGraphicsToAllMobs();
applyControlMode(settings.controlMode);
renderHotbar();
renderInventoryGrid();

const initialY = world.getSurfaceHeight(0, 3);
player.pos.set(0.5, initialY + 0.1, 3.5);

// Raycast Targeting (Checks BOTH Voxels AND Living Mobs!)
const raycaster = new THREE.Raycaster();
const centerNDC = new THREE.Vector2(0, 0);

function updateRaycastTarget() {
  raycaster.setFromCamera(centerNDC, camera);
  raycaster.far = 7.0;

  // Check mobs first
  const mobTargets = mobSystem.getRaycastTargets();
  const mobHits = raycaster.intersectObjects(mobTargets, true);
  const nearestMob = mobHits.length > 0 ? mobHits[0] : null;

  // Check solid voxel meshes
  const blockHits = raycaster.intersectObjects(world.getRaycastMeshes(), false);
  const nearestBlock = blockHits.length > 0 ? blockHits[0] : null;

  if (nearestMob && (!nearestBlock || nearestMob.distance <= nearestBlock.distance)) {
    const mob = nearestMob.object.userData.mob;
    if (mob && !mob.dead) {
      currentTarget = { kind: 'mob', mob, point: nearestMob.point, dist: nearestMob.distance };
      highlightBox.visible = false;
      targetInfo.textContent = `${mob.def.name} (${Math.ceil(mob.hp)} HP)`;
      return;
    }
  }

  if (nearestBlock && nearestBlock.instanceId !== undefined) {
    const mesh = nearestBlock.object;
    const coord = mesh.userData.coords?.[nearestBlock.instanceId];
    if (coord) {
      const [bx, by, bz] = coord;
      const blockId = world.getBlock(bx, by, bz);
      const normal = nearestBlock.face
        ? nearestBlock.face.normal.clone().round()
        : new THREE.Vector3(0, 1, 0);
      currentTarget = {
        kind: 'block',
        x: bx,
        y: by,
        z: bz,
        blockId,
        normal,
        dist: nearestBlock.distance,
      };
      highlightBox.visible = true;
      highlightBox.position.set(bx + 0.5, by + 0.5, bz + 0.5);
      targetInfo.textContent = blockSystem.getBlockDef(blockId).name;
      return;
    }
  }

  currentTarget = null;
  highlightBox.visible = false;
  targetInfo.textContent = '';
}

// Actions: Break / Attack & Place / Spawn Mob
function performPrimaryAction() {
  if (!gameStarted || modalOpen) return;
  audio.init();
  updateRaycastTarget();
  if (!currentTarget) return;

  if (currentTarget.kind === 'mob') {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    forward.y = 0.25;
    forward.normalize().multiplyScalar(8.5);
    mobSystem.hitMob(currentTarget.mob, 7, forward);
    physics.addShake(0.08);
    return;
  }

  const { x, y, z, blockId } = currentTarget;
  const def = blockSystem.getBlockDef(blockId);
  if (def.unbreakable) {
    showToast('Bedrock is unbreakable!');
    return;
  }

  // TNT ignites immediately into a chain-reaction physics blast!
  if (def.explosive) {
    world.removeBlockRaw(x, y, z);
    world.rebuildDirtyMeshes();
    physics.spawnBlockDebris(blockId, x, y, z, 10, 5);
    physics.pendingTNT.push({
      x: x + 0.5,
      y: y + 0.5,
      z: z + 0.5,
      fuse: 0.35,
      world,
      mobSystem,
    });
    showToast('TNT Ignited!');
    audio.playMobSound('creeper', 'hiss');
    return;
  }

  world.removeBlockRaw(x, y, z);
  world.rebuildDirtyMeshes();
  audio.playBreak(def.sound);
  physics.spawnBlockDebris(blockId, x, y, z, def.shatter ? 14 : 9, def.shatter ? 5.8 : 4.2);

  // Trigger granular sand/gravel fall + Teardown structural collapse!
  physics.triggerGranularFall(world, x, y, z);
  physics.checkStructuralCollapse(world, x, y, z);
}

function playerOverlapsBlock(bx, by, bz) {
  const minX = player.pos.x - player.radius;
  const maxX = player.pos.x + player.radius;
  const minY = player.pos.y;
  const maxY = player.pos.y + player.height;
  const minZ = player.pos.z - player.radius;
  const maxZ = player.pos.z + player.radius;
  return (
    bx < maxX && bx + 1 > minX &&
    by < maxY && by + 1 > minY &&
    bz < maxZ && bz + 1 > minZ
  );
}

function performSecondaryAction() {
  if (!gameStarted || modalOpen) return;
  audio.init();
  updateRaycastTarget();
  const slot = hotbarSlots[selectedSlot];

  if (slot.type === 'mob') {
    let sx = player.pos.x + Math.sin(-player.yaw) * 3;
    let sz = player.pos.z - Math.cos(player.yaw) * 3;
    let sy = world.getSurfaceHeight(Math.floor(sx), Math.floor(sz)) + 0.2;

    if (currentTarget && currentTarget.kind === 'block') {
      sx = currentTarget.x + currentTarget.normal.x + 0.5;
      sy = currentTarget.y + currentTarget.normal.y + 0.1;
      sz = currentTarget.z + currentTarget.normal.z + 0.5;
    }

    const spawned = mobSystem.spawnMob(slot.key, sx, sy, sz);
    if (spawned) {
      syncMobGraphics(spawned, spawned.pos.y < world.waterLevel + 0.35);
      audio.playMobSound(slot.key, 'idle');
      showToast(`Spawned ${spawned.def.name}!`);
    } else {
      showToast('Max mob limit reached');
    }
    return;
  }

  if (!currentTarget || currentTarget.kind !== 'block') return;
  const px = currentTarget.x + currentTarget.normal.x;
  const py = currentTarget.y + currentTarget.normal.y;
  const pz = currentTarget.z + currentTarget.normal.z;
  if (!world.inBounds(px, py, pz)) return;

  const def = blockSystem.getBlockDef(slot.id);
  if (!def.liquid && playerOverlapsBlock(px, py, pz)) return;

  world.setBlock(px, py, pz, slot.id);
  audio.playPlace(def.sound);

  // Drop sand/gravel immediately if placed in mid-air
  if (def.granular && !world.isSolid(px, py - 1, pz)) {
    physics.triggerGranularFall(world, px, py - 1, pz);
  }
}

// Player Movement & Voxel Collision Solver
function checkPlayerCollision(pos) {
  const minX = Math.floor(pos.x - player.radius);
  const maxX = Math.floor(pos.x + player.radius);
  const minY = Math.floor(pos.y + 0.01);
  const maxY = Math.floor(pos.y + player.height - 0.05);
  const minZ = Math.floor(pos.z - player.radius);
  const maxZ = Math.floor(pos.z + player.radius);

  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        if (world.isSolid(x, y, z)) return true;
      }
    }
  }
  return false;
}

function updatePlayer(dt) {
  let moveF = 0;
  let moveR = 0;
  let wantJump = false;
  let sprinting = false;

  if (settings.controlMode === 'pc') {
    if (keys['KeyW'] || keys['ArrowUp']) moveF += 1;
    if (keys['KeyS'] || keys['ArrowDown']) moveF -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) moveR += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) moveR -= 1;
    wantJump = !!(keys['Space']);
    sprinting = !!(keys['ShiftLeft'] || keys['ShiftRight']);
  } else {
    moveF = -mobileMove.y;
    moveR = mobileMove.x;
    wantJump = mobileJumpHeld;
    sprinting = mobileMove.sprint;
  }

  // Forward / right on XZ plane from yaw
  const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
  const wish = new THREE.Vector3()
    .addScaledVector(forward, moveF)
    .addScaledVector(right, moveR);
  if (wish.lengthSq() > 1) wish.normalize();

  // Check water immersion & block underfoot
  const footBlock = world.getBlock(
    Math.floor(player.pos.x),
    Math.floor(player.pos.y - 0.1),
    Math.floor(player.pos.z)
  );
  const liquidHere = world.isLiquid(
    Math.floor(player.pos.x),
    Math.floor(player.pos.y + 0.5),
    Math.floor(player.pos.z)
  );
  const wasInWater = player.inWater;
  player.inWater = liquidHere === 35;
  if (player.inWater && !wasInWater) audio.playSplash();

  const onIce = footBlock === 32;
  const maxSpeed = (sprinting ? 8.8 : 5.6) * (player.inWater ? 0.65 : 1.0);
  const accel = onIce ? 2.4 : player.inWater ? 5.5 : 13.0;

  player.vel.x = THREE.MathUtils.lerp(player.vel.x, wish.x * maxSpeed, Math.min(1, accel * dt));
  player.vel.z = THREE.MathUtils.lerp(player.vel.z, wish.z * maxSpeed, Math.min(1, accel * dt));

  if (player.inWater) {
    player.vel.y -= 7.5 * dt;
    player.vel.y = Math.max(player.vel.y, -3.5);
    if (wantJump) player.vel.y = 4.6;
  } else {
    player.vel.y -= 24 * dt;
    if (wantJump && player.onGround) {
      player.vel.y = 8.9;
      player.onGround = false;
      audio.playJump();
    }
  }

  // Axis-separated collision
  const limit = world.halfSize - 0.8;

  const tryX = player.pos.clone();
  tryX.x = THREE.MathUtils.clamp(player.pos.x + player.vel.x * dt, -limit, limit);
  if (!checkPlayerCollision(tryX)) player.pos.x = tryX.x;
  else player.vel.x = 0;

  const tryZ = player.pos.clone();
  tryZ.z = THREE.MathUtils.clamp(player.pos.z + player.vel.z * dt, -limit, limit);
  if (!checkPlayerCollision(tryZ)) player.pos.z = tryZ.z;
  else player.vel.z = 0;

  const tryY = player.pos.clone();
  tryY.y = player.pos.y + player.vel.y * dt;
  if (!checkPlayerCollision(tryY)) {
    player.pos.y = tryY.y;
    player.onGround = false;
  } else {
    if (player.vel.y < 0) {
      player.onGround = true;
      // Slime block super-bounce!
      const belowId = world.getBlock(
        Math.floor(player.pos.x),
        Math.floor(player.pos.y - 0.15),
        Math.floor(player.pos.z)
      );
      if (belowId === 47 && player.vel.y < -2.5) {
        player.vel.y = 14.5;
        player.onGround = false;
        audio.playBounce();
      } else {
        player.vel.y = 0;
      }
    } else {
      player.vel.y = 0;
    }
  }

  // Keep player from falling below world
  if (player.pos.y < 1) {
    player.pos.y = world.getSurfaceHeight(0, 3) + 2;
    player.vel.set(0, 0, 0);
  }

  // Camera sync + Explosion screen shake
  const shake = physics.getCameraShakeOffset();
  camera.position.set(
    player.pos.x + shake.x,
    player.pos.y + player.eyeHeight + shake.y,
    player.pos.z + shake.z
  );
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch;

  // Dynamic Held Light if holding Torch, Lantern, Glowstone, Sea Lantern, Campfire, Redstone Lamp or Lava
  const activeSlot = hotbarSlots[selectedSlot];
  const heldDef = activeSlot.type === 'block' ? blockSystem.getBlockDef(activeSlot.id) : null;
  if (settings.graphics !== 'performance' && heldDef && (heldDef.lightColor || heldDef.id === 36)) {
    heldLight.visible = true;
    heldLight.position.copy(camera.position);
    heldLight.color.setHex(heldDef.lightColor || 0xff5511);
    heldLight.intensity = 1.9 + shaderSystem.uniforms.uNightFactor.value * 1.8;
  } else {
    heldLight.visible = false;
  }
}

// UI Events
startPcBtn.addEventListener('click', () => applyControlMode('pc'));
startMobileBtn.addEventListener('click', () => applyControlMode('mobile'));

btnPlay.addEventListener('click', () => {
  audio.init();
  gameStarted = true;
  startScreen.classList.add('hidden');
  hud.classList.remove('hidden');
  applyControlMode(settings.controlMode);
  if (settings.controlMode === 'pc') {
    renderer.domElement.requestPointerLock?.();
  }
});

btnModeToggle.addEventListener('click', () => {
  applyControlMode(settings.controlMode === 'pc' ? 'mobile' : 'pc');
});

btnSlowMoHud.addEventListener('click', () => {
  slowMo = !slowMo;
  btnSlowMoHud.classList.toggle('active', slowMo);
  btnSlowMoHud.textContent = slowMo ? '⏱️ 0.3x' : '⏱️ 1x';
  showToast(slowMo ? 'Cinematic Slow-Motion ON' : 'Normal Speed');
});

btnInventoryHud.addEventListener('click', openInventory);
btnSettingsHud.addEventListener('click', openSettings);
document.getElementById('btn-close-inventory').addEventListener('click', closeModals);
document.getElementById('btn-close-settings').addEventListener('click', closeModals);
document.getElementById('btn-resume').addEventListener('click', closeModals);
document.getElementById('btn-reset-world').addEventListener('click', () => {
  resetWorld();
  closeModals();
});

invTabs.addEventListener('click', (e) => {
  const btn = e.target.closest('.inv-tab');
  if (!btn) return;
  document.querySelectorAll('.inv-tab').forEach((t) => t.classList.remove('active'));
  btn.classList.add('active');
  activeInvCategory = btn.dataset.cat;
  renderInventoryGrid();
});

// Settings Controls Wiring
document.getElementById('set-graphics').addEventListener('change', (e) => {
  settings.graphics = e.target.value;
  shaderSystem.setGraphicsPreset(settings.graphics);
  world.setGraphicsPreset(settings.graphics);
  rebuildEnvironmentMap(true);
  applyGraphicsToAllMobs();
  showToast(`Graphics: ${settings.graphics.toUpperCase()}`);
});

document.getElementById('set-control-mode').addEventListener('change', (e) => {
  applyControlMode(e.target.value);
});

document.getElementById('set-shadows').addEventListener('change', (e) => {
  settings.shadows = e.target.value;
  shaderSystem.setShadowQuality(settings.shadows);
  world.setShadowsEnabled(settings.shadows !== 'off' && settings.graphics !== 'performance');
  applyGraphicsToAllMobs();
});

document.getElementById('set-physics').addEventListener('change', (e) => {
  settings.physics = e.target.value;
  physics.setDetail(settings.physics);
});

document.getElementById('set-mobs').addEventListener('change', (e) => {
  settings.mobs = e.target.value;
});

document.getElementById('set-render-dist').addEventListener('input', (e) => {
  settings.renderDist = Number(e.target.value);
  document.getElementById('val-render-dist').textContent = e.target.value;
  shaderSystem.setRenderDistance(settings.renderDist);
});

document.getElementById('set-fov').addEventListener('input', (e) => {
  settings.fov = Number(e.target.value);
  document.getElementById('val-fov').textContent = e.target.value;
  camera.fov = settings.fov;
  camera.updateProjectionMatrix();
});

document.getElementById('set-time').addEventListener('input', (e) => {
  settings.timeOfDay = Number(e.target.value);
  document.getElementById('val-time').textContent = formatClock(settings.timeOfDay);
  shaderSystem.update(0, settings.timeOfDay, player.pos);
  rebuildEnvironmentMap(true);
});

document.getElementById('set-auto-time').addEventListener('change', (e) => {
  settings.autoTime = e.target.checked;
});

document.getElementById('set-volume').addEventListener('input', (e) => {
  settings.volume = Number(e.target.value) / 100;
  document.getElementById('val-volume').textContent = e.target.value;
  audio.setVolume(settings.volume);
});

// PC Keyboard & Mouse Controls
document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === renderer.domElement;
});

window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (!gameStarted) return;

  if (e.code === 'KeyE') {
    if (invModal.classList.contains('hidden')) openInventory();
    else closeModals();
  } else if (e.code === 'Escape') {
    if (modalOpen) closeModals();
    else openSettings();
  } else if (e.code === 'KeyT' && !modalOpen) {
    btnSlowMoHud.click();
  } else if (e.code.startsWith('Digit') && !modalOpen) {
    const n = Number(e.code.replace('Digit', ''));
    if (n >= 1 && n <= 9) {
      selectedSlot = n - 1;
      renderHotbar();
    }
  }
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

window.addEventListener('wheel', (e) => {
  if (!gameStarted || modalOpen || settings.controlMode !== 'pc') return;
  selectedSlot = (selectedSlot + (e.deltaY > 0 ? 1 : 8)) % 9;
  renderHotbar();
});

window.addEventListener('mousemove', (e) => {
  if (!gameStarted || modalOpen || settings.controlMode !== 'pc' || !pointerLocked) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch = THREE.MathUtils.clamp(player.pitch - e.movementY * 0.0022, -1.48, 1.48);
});

renderer.domElement.addEventListener('mousedown', (e) => {
  if (!gameStarted || modalOpen || settings.controlMode !== 'pc') return;
  if (!pointerLocked) {
    renderer.domElement.requestPointerLock?.();
    return;
  }
  if (e.button === 0) performPrimaryAction();
  else if (e.button === 2) performSecondaryAction();
});

window.addEventListener('contextmenu', (e) => e.preventDefault());

// Mobile Multi-Touch Controls (Joystick + Drag-Look + Action Buttons)
const joyZone = document.getElementById('joystick-zone');
const joyStick = document.getElementById('joystick-stick');
let joyTouchId = null;
let joyCenter = { x: 0, y: 0 };

joyZone.addEventListener('touchstart', (e) => {
  e.preventDefault();
  if (joyTouchId !== null) return;
  const t = e.changedTouches[0];
  joyTouchId = t.identifier;
  const rect = joyZone.getBoundingClientRect();
  joyCenter = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}, { passive: false });

joyZone.addEventListener('touchmove', (e) => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (t.identifier !== joyTouchId) continue;
    const maxR = 40;
    let dx = t.clientX - joyCenter.x;
    let dy = t.clientY - joyCenter.y;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    joyStick.style.transform = `translate(${dx}px, ${dy}px)`;
    mobileMove.x = dx / maxR;
    mobileMove.y = dy / maxR;
  }
}, { passive: false });

const endJoy = (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === joyTouchId) {
      joyTouchId = null;
      joyStick.style.transform = 'translate(0px, 0px)';
      mobileMove.x = 0;
      mobileMove.y = 0;
    }
  }
};
joyZone.addEventListener('touchend', endJoy);
joyZone.addEventListener('touchcancel', endJoy);

// Canvas Touch-Drag Camera Look
let lookTouchId = null;
let lastLook = { x: 0, y: 0 };

renderer.domElement.addEventListener('touchstart', (e) => {
  if (!gameStarted || modalOpen || settings.controlMode !== 'mobile') return;
  if (lookTouchId !== null) return;
  const t = e.changedTouches[0];
  lookTouchId = t.identifier;
  lastLook = { x: t.clientX, y: t.clientY };
}, { passive: true });

renderer.domElement.addEventListener('touchmove', (e) => {
  if (!gameStarted || modalOpen || settings.controlMode !== 'mobile') return;
  for (const t of e.changedTouches) {
    if (t.identifier !== lookTouchId) continue;
    const dx = t.clientX - lastLook.x;
    const dy = t.clientY - lastLook.y;
    lastLook = { x: t.clientX, y: t.clientY };
    player.yaw -= dx * 0.0055;
    player.pitch = THREE.MathUtils.clamp(player.pitch - dy * 0.0055, -1.48, 1.48);
  }
}, { passive: true });

const endLook = (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === lookTouchId) lookTouchId = null;
  }
};
renderer.domElement.addEventListener('touchend', endLook);
renderer.domElement.addEventListener('touchcancel', endLook);

// Mobile Action Buttons
let mobileJumpHeld = false;
const mobBreakBtn = document.getElementById('btn-mob-break');
const mobPlaceBtn = document.getElementById('btn-mob-place');
const mobJumpBtn = document.getElementById('btn-mob-jump');
const mobSprintBtn = document.getElementById('btn-mob-sprint');

mobBreakBtn.addEventListener('touchstart', (e) => {
  e.preventDefault();
  mobBreakBtn.classList.add('pressed');
  performPrimaryAction();
});
mobBreakBtn.addEventListener('touchend', () => mobBreakBtn.classList.remove('pressed'));

mobPlaceBtn.addEventListener('touchstart', (e) => {
  e.preventDefault();
  mobPlaceBtn.classList.add('pressed');
  performSecondaryAction();
});
mobPlaceBtn.addEventListener('touchend', () => mobPlaceBtn.classList.remove('pressed'));

mobJumpBtn.addEventListener('touchstart', (e) => {
  e.preventDefault();
  mobileJumpHeld = true;
  mobJumpBtn.classList.add('pressed');
});
mobJumpBtn.addEventListener('touchend', () => {
  mobileJumpHeld = false;
  mobJumpBtn.classList.remove('pressed');
});

mobSprintBtn.addEventListener('touchstart', (e) => {
  e.preventDefault();
  mobileMove.sprint = !mobileMove.sprint;
  mobSprintBtn.classList.toggle('pressed', mobileMove.sprint);
});

// Resize
window.addEventListener('resize', () => {
  shaderSystem.onResize(window.innerWidth, window.innerHeight);
});

// Main Animation Loop
let lastTime = performance.now();
let elapsed = 0;
let fpsFrames = 0;
let fpsAccum = 0;
let displayFps = 60;
let wetCheckAccum = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const rawDt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  elapsed += rawDt;
  envUpdateTimer += rawDt;

  fpsFrames++;
  fpsAccum += rawDt;
  if (fpsAccum >= 0.5) {
    displayFps = Math.round(fpsFrames / fpsAccum);
    fpsFrames = 0;
    fpsAccum = 0;
  }

  // Slow-mo + hit-stop time dilation for physics, debris & mobs
  const simScale = (slowMo ? 0.28 : 1.0) * physics.getHitStopScale();
  const simDt = rawDt * simScale;

  if (gameStarted && !modalOpen) {
    if (settings.autoTime) {
      settings.timeOfDay = (settings.timeOfDay + simDt * 0.14) % 24;
      const tInput = document.getElementById('set-time');
      if (tInput) tInput.value = settings.timeOfDay.toFixed(1);
      const tVal = document.getElementById('val-time');
      if (tVal) tVal.textContent = formatClock(settings.timeOfDay);
    }

    updatePlayer(rawDt);
    updateRaycastTarget();
    physics.update(simDt, world);
    mobSystem.update(simDt, player.pos, settings.timeOfDay, settings.mobs);
  } else if (!gameStarted) {
    // Live scenic rotating hero camera behind Start Screen!
    const angle = elapsed * 0.18;
    const focus = new THREE.Vector3(1.5, 9.5, -2.0);
    camera.position.set(
      focus.x + Math.cos(angle) * 20,
      16 + Math.sin(angle * 0.7) * 1.6,
      focus.z + Math.sin(angle) * 20
    );
    camera.lookAt(focus);
    mobSystem.update(rawDt * 0.6, focus, settings.timeOfDay, 'peaceful');
  }

  // Update Shaders, Sky Reflections & Dynamic Point Lights (affects BOTH world & mobs!)
  shaderSystem.update(rawDt, settings.timeOfDay, camera.position);
  world.updateLights(elapsed, camera.position, shaderSystem.uniforms.uNightFactor.value);
  if (settings.autoTime) rebuildEnvironmentMap(false);

  // Wet-mob sheen & shader sync check ~4 times/sec
  wetCheckAccum += rawDt;
  if (wetCheckAccum >= 0.25) {
    wetCheckAccum = 0;
    for (const mob of mobSystem.mobs) {
      const isWet = mob.pos.y < world.waterLevel + 0.35;
      syncMobGraphics(mob, isWet);
    }
  }

  // Telemetry HUD
  if (gameStarted) {
    const presetLabel =
      settings.graphics === 'ultra' ? 'Ultra Shader' :
      settings.graphics === 'balanced' ? 'Balanced' : 'Performance';
    const skyEmoji = shaderSystem.uniforms.uNightFactor.value > 0.55 ? '🌙' : '☀️';
    hudStats.textContent = `FPS: ${displayFps} | Blocks: ${world.getBlockCount()} | Debris: ${physics.getActiveDebrisCount()} | Mobs: ${mobSystem.mobs.length}`;
    hudTime.textContent = `${skyEmoji} ${formatClock(settings.timeOfDay)} • ${presetLabel}`;
  }

  shaderSystem.render();
}

requestAnimationFrame(animate);
