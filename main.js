import * as THREE from 'three';
import { ShaderSystem } from './shaders.js';
import { createBlockSystem, BLOCKS } from './blocks.js';
import { MobSystem, MOB_DEFS } from './mobs.js?v=3';
const MOB_BY_KEY = Object.fromEntries(MOB_DEFS.map((m) => [m.key, m]));
import { PhysicsSystem } from './physics.js';
import { AudioSystem } from './audio.js';
import { WorldSystem } from './world.js';
import { QuestSystem } from './quest.js';

const isTouchDevice =
  'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 820;

const SVG_MOBILE = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><rect x="6" y="2" width="12" height="20" rx="2" fill="#8ad8ff" stroke="#18222c" stroke-width="2"/><rect x="8" y="5" width="8" height="12" fill="#2b5a84"/><circle cx="12" cy="19.5" r="1" fill="#18222c"/></svg>`;
const SVG_PC = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><rect x="2" y="3" width="20" height="14" rx="2" fill="#8ad8ff" stroke="#18222c" stroke-width="2"/><rect x="4" y="5" width="16" height="10" fill="#2b5a84"/><path d="M8 21h8M12 17v4" stroke="#d8e2ec" stroke-width="2.2" stroke-linecap="round"/></svg>`;

// Core Setup (Full Ultra Quality)
const container = document.getElementById('game-container');
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 240);
camera.rotation.order = 'YXZ';

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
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

const heldLight = new THREE.PointLight(0xffbb55, 0, 12, 1.4);
heldLight.visible = false;
scene.add(heldLight);

// Procedural Sky PMREM Environment Map
const pmremGenerator = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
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
envScene.add(new THREE.Mesh(new THREE.SphereGeometry(16, 12, 8), envSkyMat));
let currentEnvRT = null;

function rebuildEnvironmentMap() {
  if (settings.graphics === 'performance') {
    scene.environment = null;
    return;
  }
  envSkyMat.uniforms.uZenith.value.copy(shaderSystem.uniforms.uSkyZenith.value);
  envSkyMat.uniforms.uHorizon.value.copy(shaderSystem.uniforms.uSkyHorizon.value);
  const day = 1.0 - shaderSystem.uniforms.uNightFactor.value;
  envSkyMat.uniforms.uGround.value.setHex(0x182115).lerp(new THREE.Color(0x3a4d30), day);

  const nextRT = pmremGenerator.fromScene(envScene, 0.04);
  if (currentEnvRT) currentEnvRT.dispose();
  currentEnvRT = nextRT;
  scene.environment = currentEnvRT.texture;
}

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
    if (!mob.def.emissive && !mob.def.translucent) {
      mat.roughness = targetRough;
    }
  });
}

function applyGraphicsToAllMobs() {
  for (const mob of mobSystem.mobs) {
    const isWet = mob.pos.y < world.waterLevel + 0.35;
    mob._wasWet = isWet;
    syncMobGraphics(mob, isWet);
  }
}

const highlightGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, 1.02, 1.02));
const highlightMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88 });
const highlightBox = new THREE.LineSegments(highlightGeo, highlightMat);
highlightBox.visible = false;
scene.add(highlightBox);

// Settings
const settings = {
  gameMode: 'creative', // 'creative' | 'survival'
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

const hotbarSlots = [
  { type: 'block', id: 1 },
  { type: 'block', id: 14 },
  { type: 'block', id: 7 },
  { type: 'block', id: 33 },
  { type: 'block', id: 27 },
  { type: 'block', id: 38 },
  { type: 'block', id: 47 },
  { type: 'block', id: 50 },
  { type: 'mob', key: 'creeper' },
];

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
  inLava: false,
  hp: 20,      // 10 hearts (2 hp each)
  hunger: 20,  // 10 drumsticks
  damageCooldown: 0,
  hungerTimer: 0,
};

const keys = {};
const mobileMove = { x: 0, y: 0, sprint: false };
let pointerLocked = false;
let currentTarget = null;

// UI Elements
const startScreen = document.getElementById('start-screen');
const startPcBtn = document.getElementById('start-pc-btn');
const startMobileBtn = document.getElementById('start-mobile-btn');
const btnPlay = document.getElementById('btn-play');
const hud = document.getElementById('hud');
const btnModeToggle = document.getElementById('btn-mode-toggle');
const btnSlowMoHud = document.getElementById('btn-slowmo-hud');
const btnInventoryHud = document.getElementById('btn-inventory-hud');
const btnSettingsHud = document.getElementById('btn-settings-hud');
const mobileControls = document.getElementById('mobile-controls');
const toastEl = document.getElementById('toast-message');
const hotbarEl = document.getElementById('hotbar');
const hotbarLabel = document.getElementById('hotbar-label');
const invModal = document.getElementById('inventory-modal');
const invGrid = document.getElementById('inventory-grid');
const invTabs = document.getElementById('inventory-tabs');
const invPreview = document.getElementById('inventory-hotbar-preview');
const settingsModal = document.getElementById('settings-modal');
const survivalBars = document.getElementById('survival-bars');
const heartsBar = document.getElementById('hearts-bar');
const hungerBar = document.getElementById('hunger-bar');

const setGameModeEl = document.getElementById('set-gamemode');
const setGraphicsEl = document.getElementById('set-graphics');
const setShadowsEl = document.getElementById('set-shadows');
const setPhysicsEl = document.getElementById('set-physics');
const setRenderEl = document.getElementById('set-render-dist');

let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1500);
}

// Chemistry & Physics Quest System (with 3D SVG icons!)
const quests = new QuestSystem(audio, showToast);
window.__onFluidReaction = () => quests.advance('alchemist');

function renderSurvivalBars() {
  if (!survivalBars || !heartsBar || !hungerBar) return;
  const isSurvival = settings.gameMode === 'survival';
  survivalBars.classList.toggle('hidden', !isSurvival);
  if (!isSurvival) return;

  let heartsHtml = '';
  for (let i = 0; i < 10; i++) {
    const full = player.hp >= (i + 1) * 2;
    const half = !full && player.hp >= i * 2 + 1;
    const fill = full ? '#e62424' : half ? '#ff7070' : '#2a2a2a';
    heartsHtml += `<svg width="11" height="11" viewBox="0 0 12 12"><path d="M6 10.5L1.2 5.7C.2 4.7.2 3 1.2 2s2.6-1 3.6 0L6 3.2 7.2 2c1-1 2.6-1 3.6 0s1 2.7 0 3.7L6 10.5z" fill="${fill}" stroke="#111" stroke-width="1"/></svg>`;
  }
  heartsBar.innerHTML = heartsHtml;

  let hungerHtml = '';
  for (let i = 0; i < 10; i++) {
    const full = player.hunger >= (i + 1) * 2;
    const fill = full ? '#d98a36' : '#2a2a2a';
    hungerHtml += `<svg width="11" height="11" viewBox="0 0 12 12"><circle cx="5" cy="5" r="3.8" fill="${fill}" stroke="#111" stroke-width="1"/><rect x="7.5" y="7.5" width="3" height="1.8" transform="rotate(45 7.5 7.5)" fill="#e8e2d5"/></svg>`;
  }
  hungerBar.innerHTML = hungerHtml;
}

function formatClock(t) {
  const hrs = Math.floor(t) % 24;
  const mins = Math.floor((t - Math.floor(t)) * 60);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

function getSlotIcon(slot) {
  return slot.type === 'block' ? blockSystem.getIcon(slot.id) : mobSystem.getSpawnEggIcon(slot.key);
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
  if (activeInvCategory !== 'mobs') {
    const filtered = activeInvCategory === 'all' ? BLOCKS : BLOCKS.filter((b) => b.category === activeInvCategory);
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
  startPcBtn.classList.toggle('mc-active', !isMobile);
  startMobileBtn.classList.toggle('mc-active', isMobile);
  btnModeToggle.innerHTML = isMobile ? SVG_MOBILE : SVG_PC;
  const setModeSelect = document.getElementById('set-control-mode');
  if (setModeSelect) setModeSelect.value = mode;

  if (gameStarted && !modalOpen && isMobile) mobileControls.classList.remove('hidden');
  else mobileControls.classList.add('hidden');
  if (isMobile && document.pointerLockElement) document.exitPointerLock?.();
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
    if (settings.controlMode === 'pc') renderer.domElement.requestPointerLock?.();
  }
}

function resetWorld() {
  physics.clear();
  mobSystem.clearAll();
  world.generate();
  world.setGraphicsPreset(settings.graphics);
  mobSystem.spawnInitialMobs();
  applyGraphicsToAllMobs();
  quests.reset();

  const spawnY = world.getSurfaceHeight(0, 3);
  player.pos.set(0.5, spawnY + 0.1, 3.5);
  player.vel.set(0, 0, 0);
  player.hp = 20;
  player.hunger = 20;
  renderSurvivalBars();
  world.updateActiveChunks(player.pos, true);
  showToast('World Reset!');
}

// Initial Boot
world.generate();
mobSystem.spawnInitialMobs();
physics.setDetail(settings.physics);
shaderSystem.setGraphicsPreset(settings.graphics);
shaderSystem.setShadowQuality(settings.shadows);
world.setGraphicsPreset(settings.graphics);
shaderSystem.setRenderDistance(settings.renderDist);
shaderSystem.update(0, settings.timeOfDay, new THREE.Vector3(0, 10, 0));
rebuildEnvironmentMap();
applyGraphicsToAllMobs();
applyControlMode(settings.controlMode);
renderHotbar();
renderInventoryGrid();
renderSurvivalBars();

const initialY = world.getSurfaceHeight(0, 3);
player.pos.set(0.5, initialY + 0.1, 3.5);
world.updateActiveChunks(player.pos, true);

// Raycast Targeting
const raycaster = new THREE.Raycaster();
const centerNDC = new THREE.Vector2(0, 0);

function updateRaycastTarget() {
  raycaster.setFromCamera(centerNDC, camera);
  raycaster.far = 6.5;

  const mobHits = raycaster.intersectObjects(mobSystem.getRaycastTargets(), true);
  const nearestMob = mobHits.length > 0 ? mobHits[0] : null;
  const blockHits = raycaster.intersectObjects(world.getRaycastMeshes(), false);
  const nearestBlock = blockHits.length > 0 ? blockHits[0] : null;

  if (nearestMob && (!nearestBlock || nearestMob.distance <= nearestBlock.distance)) {
    const mob = nearestMob.object.userData.mob;
    if (mob && !mob.dead) {
      currentTarget = { kind: 'mob', mob, point: nearestMob.point, dist: nearestMob.distance };
      highlightBox.visible = false;
      return;
    }
  }
  if (nearestBlock && nearestBlock.instanceId !== undefined) {
    const coord = nearestBlock.object.userData.coords?.[nearestBlock.instanceId];
    if (coord) {
      const [bx, by, bz] = coord;
      const blockId = world.getBlock(bx, by, bz);
      const normal = nearestBlock.face ? nearestBlock.face.normal.clone().round() : new THREE.Vector3(0, 1, 0);
      currentTarget = { kind: 'block', x: bx, y: by, z: bz, blockId, normal, dist: nearestBlock.distance };
      highlightBox.visible = true;
      highlightBox.position.set(bx + 0.5, by + 0.5, bz + 0.5);
      return;
    }
  }
  currentTarget = null;
  highlightBox.visible = false;
}

function performPrimaryAction() {
  if (!gameStarted || modalOpen) return;
  audio.init();
  updateRaycastTarget();
  if (!currentTarget) return;

  if (currentTarget.kind === 'mob') {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    forward.y = 0.25;
    forward.normalize().multiplyScalar(8.5);
    const targetMob = currentTarget.mob;
    mobSystem.hitMob(targetMob, 7, forward);
    physics.addShake(0.08);
    if (targetMob.dead && targetMob.def.hostile) {
      quests.advance('night_survivor');
    }
    return;
  }

  const { x, y, z, blockId } = currentTarget;
  const def = blockSystem.getBlockDef(blockId);
  if (def.unbreakable) return;

  if (def.explosive) {
    world.removeBlockRaw(x, y, z);
    world.rebuildDirtyMeshes();
    physics.spawnBlockDebris(blockId, x, y, z, 10, 5);
    physics.pendingTNT.push({ x: x + 0.5, y: y + 0.5, z: z + 0.5, fuse: 0.35, world, mobSystem });
    quests.advance('demo_expert');
    showToast('TNT Ignited!');
    audio.playMobSound('creeper', 'hiss');
    return;
  }

  if (blockId === 49) {
    quests.advance('treasure_hunter');
  }

  world.removeBlockRaw(x, y, z);
  world.rebuildDirtyMeshes();
  audio.playBreak(def.sound);
  physics.spawnBlockDebris(blockId, x, y, z, def.shatter ? 12 : 8, def.shatter ? 5.5 : 4.2);
  physics.triggerGranularFall(world, x, y, z);
  physics.checkStructuralCollapse(world, x, y, z);
}

function playerOverlapsBlock(bx, by, bz) {
  return (
    bx < player.pos.x + player.radius && bx + 1 > player.pos.x - player.radius &&
    by < player.pos.y + player.height && by + 1 > player.pos.y &&
    bz < player.pos.z + player.radius && bz + 1 > player.pos.z - player.radius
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
      showToast(`Spawned ${spawned.def.name}`);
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
  quests.advance('master_builder');
  if (def.granular && !world.isSolid(px, py - 1, pz)) physics.triggerGranularFall(world, px, py - 1, pz);
}

function checkPlayerCollision(pos) {
  const minX = Math.floor(pos.x - player.radius), maxX = Math.floor(pos.x + player.radius);
  const minY = Math.floor(pos.y + 0.01), maxY = Math.floor(pos.y + player.height - 0.05);
  const minZ = Math.floor(pos.z - player.radius), maxZ = Math.floor(pos.z + player.radius);
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        if (world.isSolid(x, y, z)) return true;
      }
    }
  }
  return false;
}

function damagePlayer(amount, reason = '') {
  if (settings.gameMode !== 'survival' || player.damageCooldown > 0) return;
  player.hp = Math.max(0, player.hp - amount);
  player.damageCooldown = 0.7;
  physics.addShake(0.22);
  renderSurvivalBars();
  if (reason) showToast(reason);

  if (player.hp <= 0) {
    player.hp = 20;
    player.hunger = 20;
    const spawnY = world.getSurfaceHeight(0, 3);
    player.pos.set(0.5, spawnY + 1, 3.5);
    player.vel.set(0, 0, 0);
    renderSurvivalBars();
    showToast('Respawned!');
  }
}

function updatePlayer(dt) {
  if (player.damageCooldown > 0) player.damageCooldown -= dt;

  let moveF = 0, moveR = 0, wantJump = false, sprinting = false;
  if (settings.controlMode === 'pc') {
    if (keys['KeyW'] || keys['ArrowUp']) moveF += 1;
    if (keys['KeyS'] || keys['ArrowDown']) moveF -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) moveR += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) moveR -= 1;
    wantJump = !!keys['Space'];
    sprinting = !!(keys['ShiftLeft'] || keys['ShiftRight']);
  } else {
    moveF = -mobileMove.y;
    moveR = mobileMove.x;
    wantJump = mobileJumpHeld;
    sprinting = mobileMove.sprint;
  }

  const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
  const wish = new THREE.Vector3().addScaledVector(forward, moveF).addScaledVector(right, moveR);
  if (wish.lengthSq() > 1) wish.normalize();

  if (settings.gameMode === 'survival' && wish.lengthSq() > 0.1) {
    player.hungerTimer += dt * (sprinting ? 1.8 : 0.6);
    if (player.hungerTimer >= 16) {
      player.hungerTimer = 0;
      if (player.hunger > 0) {
        player.hunger -= 1;
        renderSurvivalBars();
      } else {
        damagePlayer(1, 'Starving!');
      }
    }
  }

  const footBlock = world.getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y - 0.1), Math.floor(player.pos.z));
  const liquidHere = world.isLiquid(Math.floor(player.pos.x), Math.floor(player.pos.y + 0.5), Math.floor(player.pos.z));
  const wasInWater = player.inWater;
  player.inWater = liquidHere === 35;
  player.inLava = liquidHere === 36 || footBlock === 36;
  if (player.inWater && !wasInWater) audio.playSplash();
  if (player.inLava) damagePlayer(3, 'Burning in Lava!');

  const onIce = footBlock === 32;
  const maxSpeed = (sprinting ? 8.8 : 5.6) * (player.inWater ? 0.65 : player.inLava ? 0.45 : 1.0);
  const accel = onIce ? 2.4 : player.inWater ? 5.5 : 13.0;

  player.vel.x = THREE.MathUtils.lerp(player.vel.x, wish.x * maxSpeed, Math.min(1, accel * dt));
  player.vel.z = THREE.MathUtils.lerp(player.vel.z, wish.z * maxSpeed, Math.min(1, accel * dt));

  if (player.inWater || player.inLava) {
    player.vel.y = Math.max(player.vel.y - 7.5 * dt, -3.5);
    if (wantJump) player.vel.y = 4.6;
  } else {
    player.vel.y -= 24 * dt;
    if (wantJump && player.onGround) {
      player.vel.y = 8.9;
      player.onGround = false;
      audio.playJump();
    }
  }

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
      const belowId = world.getBlock(Math.floor(player.pos.x), Math.floor(player.pos.y - 0.15), Math.floor(player.pos.z));
      if (belowId === 47 && player.vel.y < -2.5) {
        player.vel.y = 14.5;
        player.onGround = false;
        audio.playBounce();
      } else {
        player.vel.y = 0;
      }
    } else player.vel.y = 0;
  }

  if (player.pos.y < 1) {
    player.pos.y = world.getSurfaceHeight(0, 3) + 2;
    player.vel.set(0, 0, 0);
  }

  const shake = physics.getCameraShakeOffset();
  camera.position.set(player.pos.x + shake.x, player.pos.y + player.eyeHeight + shake.y, player.pos.z + shake.z);
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch;

  const activeSlot = hotbarSlots[selectedSlot];
  const heldDef = activeSlot.type === 'block' ? blockSystem.getBlockDef(activeSlot.id) : null;
  if (settings.graphics !== 'performance' && heldDef && (heldDef.lightColor || heldDef.id === 36)) {
    heldLight.visible = true;
    heldLight.position.copy(camera.position);
    heldLight.color.setHex(heldDef.lightColor || 0xff5511);
    heldLight.intensity = 1.9 + shaderSystem.uniforms.uNightFactor.value * 1.8;
  } else heldLight.visible = false;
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
  renderSurvivalBars();
  quests.render();
  if (settings.controlMode === 'pc') renderer.domElement.requestPointerLock?.();
});

btnModeToggle.addEventListener('click', () => applyControlMode(settings.controlMode === 'pc' ? 'mobile' : 'pc'));
btnSlowMoHud.addEventListener('click', () => {
  slowMo = !slowMo;
  btnSlowMoHud.classList.toggle('active', slowMo);
  showToast(slowMo ? 'Slow-Motion ON (0.3x)' : 'Normal Speed (1x)');
});
btnInventoryHud.addEventListener('click', openInventory);
btnSettingsHud.addEventListener('click', openSettings);
document.getElementById('btn-close-inventory').addEventListener('click', closeModals);
document.getElementById('btn-close-settings').addEventListener('click', closeModals);
document.getElementById('btn-resume').addEventListener('click', closeModals);
document.getElementById('btn-reset-world').addEventListener('click', () => { resetWorld(); closeModals(); });

invTabs.addEventListener('click', (e) => {
  const btn = e.target.closest('.inv-tab');
  if (!btn) return;
  document.querySelectorAll('.inv-tab').forEach((t) => t.classList.remove('active'));
  btn.classList.add('active');
  activeInvCategory = btn.dataset.cat;
  renderInventoryGrid();
});

if (setGameModeEl) {
  setGameModeEl.addEventListener('change', (e) => {
    settings.gameMode = e.target.value;
    if (settings.gameMode === 'survival') { player.hp = 20; player.hunger = 20; }
    renderSurvivalBars();
    showToast(settings.gameMode === 'survival' ? 'Survival Mode ON' : 'Creative Mode ON');
  });
}

setGraphicsEl.addEventListener('change', (e) => {
  settings.graphics = e.target.value;
  shaderSystem.setGraphicsPreset(settings.graphics);
  world.setGraphicsPreset(settings.graphics);
  rebuildEnvironmentMap();
  applyGraphicsToAllMobs();
});
document.getElementById('set-control-mode').addEventListener('change', (e) => applyControlMode(e.target.value));
setShadowsEl.addEventListener('change', (e) => {
  settings.shadows = e.target.value;
  shaderSystem.setShadowQuality(settings.shadows);
  world.setShadowsEnabled(settings.shadows !== 'off' && settings.graphics !== 'performance');
  applyGraphicsToAllMobs();
});
setPhysicsEl.addEventListener('change', (e) => { settings.physics = e.target.value; physics.setDetail(settings.physics); });
document.getElementById('set-mobs').addEventListener('change', (e) => { settings.mobs = e.target.value; });
setRenderEl.addEventListener('input', (e) => {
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
  rebuildEnvironmentMap();
});
document.getElementById('set-auto-time').addEventListener('change', (e) => { settings.autoTime = e.target.checked; });
document.getElementById('set-volume').addEventListener('input', (e) => {
  settings.volume = Number(e.target.value) / 100;
  document.getElementById('val-volume').textContent = e.target.value;
  audio.setVolume(settings.volume);
});

// PC Controls
document.addEventListener('pointerlockchange', () => { pointerLocked = document.pointerLockElement === renderer.domElement; });
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (!gameStarted) return;
  if (e.code === 'KeyE') invModal.classList.contains('hidden') ? openInventory() : closeModals();
  else if (e.code === 'Escape') modalOpen ? closeModals() : openSettings();
  else if (e.code === 'KeyT' && !modalOpen) btnSlowMoHud.click();
  else if (e.code.startsWith('Digit') && !modalOpen) {
    const n = Number(e.code.replace('Digit', ''));
    if (n >= 1 && n <= 9) { selectedSlot = n - 1; renderHotbar(); }
  }
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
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
  if (!pointerLocked) { renderer.domElement.requestPointerLock?.(); return; }
  if (e.button === 0) performPrimaryAction();
  else if (e.button === 2) performSecondaryAction();
});
window.addEventListener('contextmenu', (e) => e.preventDefault());

// Mobile Multi-Touch
const joyZone = document.getElementById('joystick-zone');
const joyStick = document.getElementById('joystick-stick');
let joyTouchId = null, joyCenter = { x: 0, y: 0 };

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
    const maxR = 26;
    let dx = t.clientX - joyCenter.x, dy = t.clientY - joyCenter.y;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) { dx = (dx / dist) * maxR; dy = (dy / dist) * maxR; }
    joyStick.style.transform = `translate(${dx}px, ${dy}px)`;
    mobileMove.x = dx / maxR; mobileMove.y = dy / maxR;
  }
}, { passive: false });
const endJoy = (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === joyTouchId) {
      joyTouchId = null; joyStick.style.transform = 'translate(0px, 0px)';
      mobileMove.x = 0; mobileMove.y = 0;
    }
  }
};
joyZone.addEventListener('touchend', endJoy);
joyZone.addEventListener('touchcancel', endJoy);

let lookTouchId = null, lastLook = { x: 0, y: 0 };
renderer.domElement.addEventListener('touchstart', (e) => {
  if (!gameStarted || modalOpen || settings.controlMode !== 'mobile' || lookTouchId !== null) return;
  const t = e.changedTouches[0];
  lookTouchId = t.identifier; lastLook = { x: t.clientX, y: t.clientY };
}, { passive: true });
renderer.domElement.addEventListener('touchmove', (e) => {
  if (!gameStarted || modalOpen || settings.controlMode !== 'mobile') return;
  for (const t of e.changedTouches) {
    if (t.identifier !== lookTouchId) continue;
    const dx = t.clientX - lastLook.x, dy = t.clientY - lastLook.y;
    lastLook = { x: t.clientX, y: t.clientY };
    player.yaw -= dx * 0.0055;
    player.pitch = THREE.MathUtils.clamp(player.pitch - dy * 0.0055, -1.48, 1.48);
  }
}, { passive: true });
const endLook = (e) => { for (const t of e.changedTouches) if (t.identifier === lookTouchId) lookTouchId = null; };
renderer.domElement.addEventListener('touchend', endLook);
renderer.domElement.addEventListener('touchcancel', endLook);

let mobileJumpHeld = false;
const mobBreakBtn = document.getElementById('btn-mob-break');
const mobPlaceBtn = document.getElementById('btn-mob-place');
const mobJumpBtn = document.getElementById('btn-mob-jump');
const mobSprintBtn = document.getElementById('btn-mob-sprint');

mobBreakBtn.addEventListener('touchstart', (e) => { e.preventDefault(); mobBreakBtn.classList.add('pressed'); performPrimaryAction(); });
mobBreakBtn.addEventListener('touchend', () => mobBreakBtn.classList.remove('pressed'));
mobPlaceBtn.addEventListener('touchstart', (e) => { e.preventDefault(); mobPlaceBtn.classList.add('pressed'); performSecondaryAction(); });
mobPlaceBtn.addEventListener('touchend', () => mobPlaceBtn.classList.remove('pressed'));
mobJumpBtn.addEventListener('touchstart', (e) => { e.preventDefault(); mobileJumpHeld = true; mobJumpBtn.classList.add('pressed'); });
mobJumpBtn.addEventListener('touchend', () => { mobileJumpHeld = false; mobJumpBtn.classList.remove('pressed'); });
mobSprintBtn.addEventListener('touchstart', (e) => { e.preventDefault(); mobileMove.sprint = !mobileMove.sprint; mobSprintBtn.classList.toggle('pressed', mobileMove.sprint); });

window.addEventListener('resize', () => shaderSystem.onResize(window.innerWidth, window.innerHeight));

// 30 FPS LOCKED Main Loop
const TARGET_FRAME_MS = 1000 / 30;
let lastFrameTime = performance.now();
let elapsed = 0, raycastAccum = 0, lightAccum = 0, wetCheckAccum = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const deltaMs = now - lastFrameTime;
  if (deltaMs < TARGET_FRAME_MS) return;
  lastFrameTime = now - (deltaMs % TARGET_FRAME_MS);

  const rawDt = Math.min(deltaMs / 1000, 0.06);
  elapsed += rawDt;

  const simScale = (slowMo ? 0.28 : 1.0) * physics.getHitStopScale();
  const simDt = rawDt * simScale;

  if (gameStarted && !modalOpen) {
    if (settings.autoTime) settings.timeOfDay = (settings.timeOfDay + simDt * 0.14) % 24;

    updatePlayer(rawDt);
    world.updateActiveChunks(player.pos);
    world.updateFluids(simDt);

    raycastAccum += rawDt;
    if (raycastAccum >= 0.1) { raycastAccum = 0; updateRaycastTarget(); }

    physics.update(simDt, world);
    mobSystem.update(simDt, player.pos, settings.timeOfDay, settings.mobs);
  } else if (!gameStarted) {
    const angle = elapsed * 0.18;
    const focus = new THREE.Vector3(1.5, 9.5, -2.0);
    camera.position.set(focus.x + Math.cos(angle) * 20, 16 + Math.sin(angle * 0.7) * 1.6, focus.z + Math.sin(angle) * 20);
    camera.lookAt(focus);
  }

  shaderSystem.update(rawDt, settings.timeOfDay, camera.position);

  lightAccum += rawDt;
  if (lightAccum >= 0.25) {
    lightAccum = 0;
    world.updateLights(elapsed, camera.position, shaderSystem.uniforms.uNightFactor.value);
  }

  wetCheckAccum += rawDt;
  if (wetCheckAccum >= 0.5) {
    wetCheckAccum = 0;
    for (const mob of mobSystem.mobs) {
      const isWet = mob.pos.y < world.waterLevel + 0.35;
      if (mob._wasWet !== isWet) { mob._wasWet = isWet; syncMobGraphics(mob, isWet); }
    }
  }

  shaderSystem.render();
}

requestAnimationFrame(animate);
