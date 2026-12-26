import * as THREE from 'three';
import { createPBRMapsFromCanvas, applyWindShader } from './shaders.js';

export const BLOCKS = [
  // Terrain & Stone (12)
  { id: 1, key: 'grass', name: 'Grass Block', category: 'terrain', color: '#4d9a3e', side: '#7d5a3b', top: '#4ea33c', pattern: 'grass', mass: 2.5, sound: 'dirt' },
  { id: 2, key: 'dirt', name: 'Dirt', category: 'terrain', color: '#7a5538', accent: '#5d3f28', pattern: 'noise', mass: 2.2, sound: 'dirt' },
  { id: 3, key: 'coarse_dirt', name: 'Coarse Dirt', category: 'terrain', color: '#6b482e', accent: '#8e8173', pattern: 'pebble', mass: 2.4, sound: 'dirt' },
  { id: 4, key: 'stone', name: 'Stone', category: 'terrain', color: '#7f848a', accent: '#62676d', pattern: 'stone', mass: 4.5, sound: 'stone' },
  { id: 5, key: 'cobblestone', name: 'Cobblestone', category: 'terrain', color: '#73777c', accent: '#4b4e52', pattern: 'cobble', mass: 4.5, sound: 'stone' },
  { id: 6, key: 'mossy_cobble', name: 'Mossy Cobble', category: 'terrain', color: '#6e766e', accent: '#3d7a37', pattern: 'cobble', mass: 4.4, sound: 'stone' },
  { id: 7, key: 'stone_bricks', name: 'Stone Bricks', category: 'terrain', color: '#83888f', accent: '#52565c', pattern: 'bricks', mass: 4.8, sound: 'stone' },
  { id: 8, key: 'deepslate', name: 'Deepslate', category: 'terrain', color: '#45484f', accent: '#2c2f36', pattern: 'stone', mass: 5.5, sound: 'stone' },
  { id: 9, key: 'bedrock', name: 'Bedrock', category: 'terrain', color: '#27292e', accent: '#121316', pattern: 'cobble', mass: 99, unbreakable: true, sound: 'stone' },
  { id: 10, key: 'granite', name: 'Granite', category: 'terrain', color: '#9c6c5a', accent: '#754b3c', pattern: 'pebble', mass: 4.5, sound: 'stone' },
  { id: 11, key: 'sandstone', name: 'Sandstone', category: 'terrain', color: '#d8c593', accent: '#baa36e', pattern: 'strata', mass: 3.6, sound: 'stone' },
  { id: 12, key: 'obsidian', name: 'Obsidian', category: 'terrain', color: '#1b1426', accent: '#442868', pattern: 'stone', mass: 12, blastResist: true, roughness: 0.28, metalness: 0.25, sound: 'stone' },

  // Wood & Building (12)
  { id: 13, key: 'oak_log', name: 'Oak Log', category: 'wood', color: '#6e5233', accent: '#4a351e', top: '#b8945f', pattern: 'log', mass: 1.6, buoyant: true, sound: 'wood' },
  { id: 14, key: 'oak_planks', name: 'Oak Planks', category: 'wood', color: '#b48a52', accent: '#8c6737', pattern: 'planks', mass: 1.4, buoyant: true, sound: 'wood' },
  { id: 15, key: 'birch_log', name: 'Birch Log', category: 'wood', color: '#dcd9ce', accent: '#36342f', top: '#cbb789', pattern: 'birch', mass: 1.5, buoyant: true, sound: 'wood' },
  { id: 16, key: 'birch_planks', name: 'Birch Planks', category: 'wood', color: '#d5c18a', accent: '#b39d66', pattern: 'planks', mass: 1.3, buoyant: true, sound: 'wood' },
  { id: 17, key: 'spruce_log', name: 'Spruce Log', category: 'wood', color: '#46321f', accent: '#2b1d10', top: '#805b38', pattern: 'log', mass: 1.7, buoyant: true, sound: 'wood' },
  { id: 18, key: 'spruce_planks', name: 'Spruce Planks', category: 'wood', color: '#785534', accent: '#54391f', pattern: 'planks', mass: 1.5, buoyant: true, sound: 'wood' },
  { id: 19, key: 'bricks', name: 'Red Bricks', category: 'wood', color: '#9c4b3b', accent: '#c5bcae', pattern: 'bricks', mass: 5.0, sound: 'stone' },
  { id: 20, key: 'bookshelf', name: 'Bookshelf', category: 'wood', color: '#b48a52', accent: '#8e2d2d', top: '#b48a52', pattern: 'bookshelf', mass: 2.0, buoyant: true, sound: 'wood' },
  { id: 21, key: 'crafting_table', name: 'Crafting Table', category: 'wood', color: '#9e6b3f', accent: '#5a3b20', top: '#b9824f', pattern: 'crafting', mass: 1.8, buoyant: true, sound: 'wood' },
  { id: 22, key: 'furnace', name: 'Furnace', category: 'wood', color: '#74787e', accent: '#27292d', top: '#868b91', pattern: 'furnace', mass: 5.2, sound: 'stone' },
  { id: 23, key: 'iron_block', name: 'Iron Block', category: 'wood', color: '#d3d8de', accent: '#9ba3ad', pattern: 'metal', mass: 9.5, roughness: 0.26, metalness: 0.85, sound: 'metal' },
  { id: 24, key: 'gold_block', name: 'Gold Block', category: 'wood', color: '#f5c73d', accent: '#c9921a', pattern: 'metal', mass: 11.0, roughness: 0.22, metalness: 0.9, sound: 'metal' },

  // Nature, Granular, Glass & Liquids (12)
  { id: 25, key: 'oak_leaves', name: 'Oak Leaves', category: 'nature', color: '#397d2f', accent: '#24591c', pattern: 'leaves', mass: 0.5, windSway: true, transparent: true, opacity: 0.93, sound: 'dirt' },
  { id: 26, key: 'birch_leaves', name: 'Birch Leaves', category: 'nature', color: '#5b9641', accent: '#3d6e29', pattern: 'leaves', mass: 0.5, windSway: true, transparent: true, opacity: 0.93, sound: 'dirt' },
  { id: 27, key: 'sand', name: 'Sand', category: 'nature', color: '#e2d29b', accent: '#cbb87b', pattern: 'noise', mass: 2.6, granular: true, sound: 'sand' },
  { id: 28, key: 'red_sand', name: 'Red Sand', category: 'nature', color: '#be6732', accent: '#994b1e', pattern: 'noise', mass: 2.7, granular: true, sound: 'sand' },
  { id: 29, key: 'gravel', name: 'Gravel', category: 'nature', color: '#837f7c', accent: '#5d5956', pattern: 'pebble', mass: 3.0, granular: true, sound: 'sand' },
  { id: 30, key: 'clay', name: 'Clay', category: 'nature', color: '#9ca4b3', accent: '#7f8796', pattern: 'noise', mass: 2.8, sound: 'dirt' },
  { id: 31, key: 'snow', name: 'Snow Block', category: 'nature', color: '#eef6fa', accent: '#cfe1eb', pattern: 'noise', mass: 1.0, roughness: 0.85, sound: 'sand' },
  { id: 32, key: 'ice', name: 'Ice', category: 'nature', color: '#8ecbf5', accent: '#c7e9ff', pattern: 'ice', mass: 2.4, transparent: true, opacity: 0.82, roughness: 0.1, friction: 0.04, slippery: true, sound: 'glass' },
  { id: 33, key: 'glass', name: 'Glass', category: 'nature', color: '#d5f2ff', accent: '#ffffff', pattern: 'glass', mass: 1.8, transparent: true, opacity: 0.36, roughness: 0.08, metalness: 0.15, shatter: true, sound: 'glass' },
  { id: 34, key: 'tinted_glass', name: 'Tinted Glass', category: 'nature', color: '#2b2436', accent: '#594b70', pattern: 'glass', mass: 2.0, transparent: true, opacity: 0.62, roughness: 0.1, shatter: true, sound: 'glass' },
  { id: 35, key: 'water', name: 'Water', category: 'nature', color: '#2498cc', accent: '#6cd2ff', pattern: 'liquid', mass: 1.0, liquid: true, transparent: true, sound: 'water' },
  { id: 36, key: 'lava', name: 'Lava', category: 'nature', color: '#ff5500', accent: '#ffd038', pattern: 'lava', mass: 2.0, liquid: true, emissive: '#ff4800', emissiveIntensity: 2.2, damagesMobs: true, sound: 'water' },

  // Lighting & Functional (6)
  { id: 37, key: 'torch', name: 'Torch Block', category: 'lighting', color: '#ffbe44', accent: '#7a5024', pattern: 'torch', mass: 0.6, emissive: '#ff9c2a', emissiveIntensity: 2.4, lightColor: 0xffaa44, sound: 'wood' },
  { id: 38, key: 'lantern', name: 'Lantern', category: 'lighting', color: '#ffcb6b', accent: '#2f3842', pattern: 'lantern', mass: 1.5, emissive: '#ffab3d', emissiveIntensity: 2.3, lightColor: 0xffbb55, roughness: 0.35, metalness: 0.5, sound: 'metal' },
  { id: 39, key: 'glowstone', name: 'Glowstone', category: 'lighting', color: '#ffda78', accent: '#c28c32', pattern: 'cobble', mass: 2.2, emissive: '#ffbe4d', emissiveIntensity: 2.0, lightColor: 0xffcf70, shatter: true, sound: 'glass' },
  { id: 40, key: 'sea_lantern', name: 'Sea Lantern', category: 'lighting', color: '#9cf5ea', accent: '#4ea8a1', pattern: 'metal', mass: 2.4, emissive: '#78f0e4', emissiveIntensity: 2.1, lightColor: 0x80f2e6, shatter: true, sound: 'glass' },
  { id: 41, key: 'redstone_lamp', name: 'Redstone Lamp', category: 'lighting', color: '#e69b50', accent: '#542c15', pattern: 'lantern', mass: 2.8, emissive: '#ff8a2b', emissiveIntensity: 1.9, lightColor: 0xff9e45, sound: 'glass' },
  { id: 42, key: 'campfire', name: 'Campfire', category: 'lighting', color: '#ff7b1c', accent: '#4f331c', pattern: 'campfire', mass: 1.4, emissive: '#ff6600', emissiveIntensity: 2.5, lightColor: 0xff7722, sound: 'wood' },

  // Colors & Special Physics (8)
  { id: 43, key: 'red_concrete', name: 'Red Concrete', category: 'special', color: '#b52f2f', accent: '#8f2222', pattern: 'noise', mass: 4.2, roughness: 0.78, sound: 'stone' },
  { id: 44, key: 'blue_concrete', name: 'Blue Concrete', category: 'special', color: '#2d57b8', accent: '#203f8a', pattern: 'noise', mass: 4.2, roughness: 0.78, sound: 'stone' },
  { id: 45, key: 'white_concrete', name: 'White Concrete', category: 'special', color: '#e2e6eb', accent: '#c8cfd6', pattern: 'noise', mass: 4.2, roughness: 0.74, sound: 'stone' },
  { id: 46, key: 'yellow_concrete', name: 'Yellow Concrete', category: 'special', color: '#e3b92b', accent: '#bd961b', pattern: 'noise', mass: 4.2, roughness: 0.76, sound: 'stone' },
  { id: 47, key: 'slime_block', name: 'Slime Block', category: 'special', color: '#6bd959', accent: '#3ea832', pattern: 'slime', mass: 1.2, transparent: true, opacity: 0.84, roughness: 0.14, restitution: 1.15, bouncy: true, sound: 'slime' },
  { id: 48, key: 'sponge', name: 'Sponge', category: 'special', color: '#d4c34a', accent: '#8f7d22', pattern: 'sponge', mass: 0.8, buoyant: true, roughness: 0.94, sound: 'dirt' },
  { id: 49, key: 'diamond_block', name: 'Diamond Block', category: 'special', color: '#4ee6df', accent: '#99fff9', pattern: 'metal', mass: 8.5, roughness: 0.14, metalness: 0.75, emissive: '#14585c', emissiveIntensity: 0.35, sound: 'metal' },
  { id: 50, key: 'tnt', name: 'TNT', category: 'special', color: '#d4312c', accent: '#f2f2f2', top: '#a8221e', pattern: 'tnt', mass: 2.0, explosive: true, sound: 'dirt' },
];

export const BLOCK_BY_ID = Object.fromEntries(BLOCKS.map((b) => [b.id, b]));
export const BLOCK_BY_KEY = Object.fromEntries(BLOCKS.map((b) => [b.key, b]));

function seededRand(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function drawFaceCanvas(def, face = 'side') {
  const size = 32;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const rng = seededRand(def.id * 97 + (face === 'top' ? 13 : face === 'bottom' ? 29 : 1));

  const baseColor = face === 'top' && def.top ? def.top : face === 'side' && def.side ? def.side : def.color;
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);

  const p = def.pattern;

  // Base subtle pixel noise
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const n = (rng() - 0.5) * 30;
      ctx.fillStyle = n > 0 ? `rgba(255,255,255,${Math.abs(n) / 255})` : `rgba(0,0,0,${Math.abs(n) / 255})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }

  if (p === 'grass' && face === 'side') {
    ctx.fillStyle = def.top;
    ctx.fillRect(0, 0, size, 8);
    for (let x = 0; x < size; x += 2) {
      const drip = 4 + Math.floor(rng() * 7);
      ctx.fillRect(x, 6, 2, drip);
    }
  } else if (p === 'stone' || p === 'cobble') {
    ctx.strokeStyle = def.accent;
    ctx.lineWidth = p === 'cobble' ? 2 : 1;
    const count = p === 'cobble' ? 12 : 7;
    for (let i = 0; i < count; i++) {
      const rx = Math.floor(rng() * 24);
      const ry = Math.floor(rng() * 24);
      const rw = 5 + Math.floor(rng() * 8);
      const rh = 4 + Math.floor(rng() * 6);
      ctx.strokeRect(rx, ry, rw, rh);
    }
  } else if (p === 'bricks') {
    ctx.fillStyle = def.accent;
    for (let y = 0; y < size; y += 8) {
      ctx.fillRect(0, y, size, 2);
      const offset = (y / 8) % 2 === 0 ? 0 : 8;
      for (let x = offset; x < size; x += 16) {
        ctx.fillRect(x, y, 2, 8);
      }
    }
  } else if (p === 'planks') {
    ctx.fillStyle = def.accent;
    for (let y = 0; y < size; y += 8) {
      ctx.fillRect(0, y, size, 1.5);
    }
    ctx.fillRect(14, 0, 1.5, 8);
    ctx.fillRect(24, 8, 1.5, 8);
    ctx.fillRect(8, 16, 1.5, 8);
    ctx.fillRect(20, 24, 1.5, 8);
  } else if (p === 'log' || p === 'birch') {
    if (face === 'top' || face === 'bottom') {
      ctx.strokeStyle = def.accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(3, 3, 26, 26);
      ctx.strokeRect(8, 8, 16, 16);
      ctx.strokeRect(13, 13, 6, 6);
    } else {
      ctx.fillStyle = def.accent;
      if (p === 'birch') {
        for (let i = 0; i < 14; i++) {
          ctx.fillRect(Math.floor(rng() * 24), Math.floor(rng() * 30), 4 + Math.floor(rng() * 8), 2);
        }
      } else {
        for (let x = 2; x < size; x += 5) {
          ctx.fillRect(x, 0, 2, size);
        }
      }
    }
  } else if (p === 'leaves') {
    ctx.fillStyle = def.accent;
    for (let i = 0; i < 36; i++) {
      ctx.fillRect(Math.floor(rng() * 30), Math.floor(rng() * 30), 3, 3);
    }
  } else if (p === 'pebble' || p === 'sponge') {
    ctx.fillStyle = def.accent;
    for (let i = 0; i < 24; i++) {
      ctx.fillRect(Math.floor(rng() * 28), Math.floor(rng() * 28), 3, 3);
    }
  } else if (p === 'strata') {
    ctx.fillStyle = def.accent;
    ctx.fillRect(0, 6, size, 2);
    ctx.fillRect(0, 14, size, 3);
    ctx.fillRect(0, 24, size, 2);
  } else if (p === 'metal') {
    ctx.strokeStyle = def.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, 28, 28);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(4, 4, 24, 3);
    ctx.fillRect(4, 4, 3, 24);
  } else if (p === 'glass' || p === 'ice') {
    ctx.strokeStyle = def.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 30, 30);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillRect(6, 6, 4, 2);
    ctx.fillRect(8, 8, 4, 2);
    ctx.fillRect(18, 20, 6, 2);
  } else if (p === 'bookshelf' && face === 'side') {
    const bookColors = ['#a83232', '#2c5da8', '#2f8a48', '#b88628', '#7d3ca8'];
    ctx.fillStyle = '#3b2413';
    ctx.fillRect(0, 4, size, 10);
    ctx.fillRect(0, 18, size, 10);
    for (let row = 0; row < 2; row++) {
      const y = row === 0 ? 5 : 19;
      for (let x = 2; x < 30; x += 4) {
        ctx.fillStyle = bookColors[Math.floor(rng() * bookColors.length)];
        ctx.fillRect(x, y, 3, 9);
      }
    }
  } else if (p === 'crafting') {
    if (face === 'top') {
      ctx.strokeStyle = '#472d16';
      ctx.lineWidth = 2;
      ctx.strokeRect(3, 3, 26, 26);
      for (let i = 11; i < 24; i += 9) {
        ctx.beginPath();
        ctx.moveTo(i, 3); ctx.lineTo(i, 29);
        ctx.moveTo(3, i); ctx.lineTo(29, i);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = def.accent;
      ctx.fillRect(4, 4, 24, 24);
      ctx.fillStyle = '#c8cfd6';
      ctx.fillRect(8, 8, 5, 14);
      ctx.fillRect(18, 10, 6, 10);
    }
  } else if (p === 'furnace' && face === 'side') {
    ctx.fillStyle = '#202226';
    ctx.fillRect(6, 6, 20, 8);
    ctx.fillStyle = '#ff6a1a';
    ctx.fillRect(8, 19, 16, 9);
    ctx.fillStyle = '#ffd257';
    ctx.fillRect(11, 21, 10, 5);
  } else if (p === 'lantern' || p === 'torch' || p === 'campfire') {
    ctx.fillStyle = def.accent;
    ctx.fillRect(0, 0, size, 5);
    ctx.fillRect(0, 27, size, 5);
    ctx.fillRect(0, 0, 5, size);
    ctx.fillRect(27, 0, 5, size);
    ctx.fillStyle = '#fff5c2';
    ctx.fillRect(9, 9, 14, 14);
  } else if (p === 'lava') {
    ctx.fillStyle = def.accent;
    for (let i = 0; i < 16; i++) {
      ctx.fillRect(Math.floor(rng() * 26), Math.floor(rng() * 26), 6, 4);
    }
  } else if (p === 'slime') {
    ctx.fillStyle = def.accent;
    ctx.fillRect(6, 6, 20, 20);
    ctx.fillStyle = '#a8ff96';
    ctx.fillRect(8, 8, 5, 5);
  } else if (p === 'tnt') {
    if (face === 'side') {
      ctx.fillStyle = '#f2f2f2';
      ctx.fillRect(0, 10, size, 12);
      ctx.fillStyle = '#181818';
      ctx.font = 'bold 10px monospace';
      ctx.fillText('TNT', 6, 19);
    } else {
      ctx.fillStyle = '#222';
      ctx.fillRect(13, 13, 6, 6);
    }
  }

  return c;
}

function buildMaterialFromCanvas(canvas, def, shaderSystem) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;

  const baseRough = def.roughness ?? 0.78;
  const { normalMap, roughnessMap } = createPBRMapsFromCanvas(canvas, def.pattern === 'glass' ? 0.35 : 1.7, baseRough);

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap,
    roughness: baseRough,
    metalness: def.metalness ?? 0.04,
    transparent: !!def.transparent,
    opacity: def.opacity ?? 1.0,
    emissive: def.emissive ? new THREE.Color(def.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: def.emissiveIntensity ?? 0.0,
  });

  if (def.windSway && shaderSystem) {
    applyWindShader(mat, shaderSystem.uniforms);
  }
  return mat;
}

export function createBlockSystem(shaderSystem) {
  const materials = new Map();
  const icons = new Map();
  const unitGeometry = new THREE.BoxGeometry(1, 1, 1);

  for (const def of BLOCKS) {
    const sideCanvas = drawFaceCanvas(def, 'side');
    icons.set(def.id, sideCanvas.toDataURL());

    if (def.key === 'water') {
      materials.set(def.id, shaderSystem.waterMaterial);
      continue;
    }

    const needsMultiFace = def.top || def.pattern === 'grass' || def.pattern === 'log' || def.pattern === 'birch' || def.pattern === 'tnt' || def.pattern === 'crafting' || def.pattern === 'bookshelf' || def.pattern === 'furnace';

    if (needsMultiFace) {
      const topCanvas = drawFaceCanvas(def, 'top');
      const bottomCanvas = def.pattern === 'grass' ? drawFaceCanvas(BLOCK_BY_KEY.dirt, 'side') : drawFaceCanvas(def, 'bottom');
      const sideMat = buildMaterialFromCanvas(sideCanvas, def, shaderSystem);
      const topMat = buildMaterialFromCanvas(topCanvas, def, shaderSystem);
      const botMat = buildMaterialFromCanvas(bottomCanvas, def, shaderSystem);
      // BoxGeometry order: +x, -x, +y (top), -y (bottom), +z, -z
      materials.set(def.id, [sideMat, sideMat, topMat, botMat, sideMat, sideMat]);
    } else {
      materials.set(def.id, buildMaterialFromCanvas(sideCanvas, def, shaderSystem));
    }
  }

  return {
    BLOCKS,
    BLOCK_BY_ID,
    BLOCK_BY_KEY,
    unitGeometry,
    getMaterial: (id) => materials.get(id) || materials.get(4),
    getBlockDef: (id) => BLOCK_BY_ID[id] || BLOCK_BY_ID[4],
    getIcon: (id) => icons.get(id) || '',
  };
}
