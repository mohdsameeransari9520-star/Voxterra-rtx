import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * Generates procedural Normal & Roughness maps from a diffuse canvas
 * so every voxel block has realistic micro-surface lighting under shaders.
 */
export function createPBRMapsFromCanvas(diffuseCanvas, bumpStrength = 1.6, baseRoughness = 0.72) {
  const w = diffuseCanvas.width;
  const h = diffuseCanvas.height;
  const ctx = diffuseCanvas.getContext('2d', { willReadFrequently: true });
  const src = ctx.getImageData(0, 0, w, h).data;

  // Heightmap from luminance
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = src[i * 4];
    const g = src[i * 4 + 1];
    const b = src[i * 4 + 2];
    lum[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  // Normal map canvas
  const normCanvas = document.createElement('canvas');
  normCanvas.width = w;
  normCanvas.height = h;
  const nCtx = normCanvas.getContext('2d');
  const nImg = nCtx.createImageData(w, h);

  // Roughness map canvas
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx.createImageData(w, h);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;
      const ym = (y - 1 + h) % h;
      const yp = (y + 1) % h;

      const dx = (lum[y * w + xp] - lum[y * w + xm]) * bumpStrength;
      const dy = (lum[yp * w + x] - lum[ym * w + x]) * bumpStrength;
      const dz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * w + x) * 4;
      nImg.data[idx] = Math.floor((-dx * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.floor((-dy * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.floor((dz * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;

      const roughVal = Math.max(0.08, Math.min(0.98, baseRoughness + (0.5 - lum[y * w + x]) * 0.25));
      const rv = Math.floor(roughVal * 255);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }

  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.magFilter = THREE.NearestFilter;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.magFilter = THREE.NearestFilter;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;

  return { normalMap, roughnessMap };
}

/**
 * Patches a Three.js MeshStandardMaterial with a wind-swaying vertex shader
 * for realistic leaves and foliage movement while retaining PBR shadows.
 */
export function applyWindShader(material, sharedUniforms) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uWindStrength = sharedUniforms.uWindStrength;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      uniform float uTime;
      uniform float uWindStrength;`
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec4 wp = modelMatrix * vec4(transformed, 1.0);
      float sway = sin(uTime * 2.3 + wp.x * 0.7 + wp.z * 0.6) * 0.065 * uWindStrength;
      float flutter = cos(uTime * 4.1 + wp.y * 1.4 + wp.x) * 0.025 * uWindStrength;
      transformed.x += sway + flutter;
      transformed.z += sway * 0.7;`
    );
  };
  return material;
}

/**
 * Custom GLSL Ultra-Realistic Water Shader (waves, Fresnel sky reflections,
 * sun glints, turquoise-to-deep-blue depth tint, and shoreline foam).
 */
export function createWaterShaderMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uSunDir: sharedUniforms.uSunDir,
      uSunColor: sharedUniforms.uSunColor,
      uSkyZenith: sharedUniforms.uSkyZenith,
      uSkyHorizon: sharedUniforms.uSkyHorizon,
      uFogColor: sharedUniforms.uFogColor,
      uFogDensity: sharedUniforms.uFogDensity,
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying float vWaveHeight;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        float w1 = sin(worldPos.x * 0.9 + uTime * 2.1) * 0.055;
        float w2 = cos(worldPos.z * 1.2 + uTime * 1.7) * 0.045;
        float w3 = sin((worldPos.x + worldPos.z) * 1.8 - uTime * 2.8) * 0.025;
        float wave = w1 + w2 + w3;

        worldPos.y += wave - 0.12;
        vWaveHeight = wave;
        vWorldPos = worldPos.xyz;

        // Analytical perturbed normal for glistening specular highlights
        float dx = cos(worldPos.x * 0.9 + uTime * 2.1) * 0.09 + cos((worldPos.x + worldPos.z) * 1.8 - uTime * 2.8) * 0.06;
        float dz = -sin(worldPos.z * 1.2 + uTime * 1.7) * 0.08 + cos((worldPos.x + worldPos.z) * 1.8 - uTime * 2.8) * 0.06;
        vNormal = normalize(vec3(-dx, 1.0, -dz));

        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyZenith;
      uniform vec3 uSkyHorizon;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying float vWaveHeight;

      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 N = normalize(vNormal);

        // Micro ripple normal detail
        float ripple = sin(vWorldPos.x * 6.5 + uTime * 3.4) * cos(vWorldPos.z * 6.5 - uTime * 2.9);
        N = normalize(N + vec3(ripple * 0.06, 0.0, ripple * 0.06));

        // Fresnel effect
        float fresnel = pow(1.0 - max(dot(viewDir, N), 0.0), 3.2);
        fresnel = clamp(fresnel * 0.85 + 0.12, 0.0, 1.0);

        // Turquoise shallow to deep ocean gradient
        vec3 shallowColor = vec3(0.06, 0.56, 0.62);
        vec3 deepColor = vec3(0.02, 0.16, 0.30);
        float distFade = clamp(length(cameraPosition - vWorldPos) / 36.0, 0.0, 1.0);
        vec3 waterBase = mix(shallowColor, deepColor, distFade * 0.75 + 0.2);

        // Sky reflection tint
        vec3 skyReflect = mix(uSkyHorizon, uSkyZenith, clamp(fresnel, 0.0, 1.0));
        vec3 col = mix(waterBase, skyReflect, fresnel * 0.78);

        // Sun sparkling specular highlight
        vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
        float spec = pow(max(dot(N, halfVec), 0.0), 140.0);
        float sunVisible = smoothstep(-0.05, 0.2, uSunDir.y);
        col += uSunColor * spec * 1.9 * sunVisible;

        // Subtle crest / shoreline foam
        float foam = smoothstep(0.075, 0.115, vWaveHeight + ripple * 0.015);
        col = mix(col, vec3(0.92, 0.98, 1.0), foam * 0.45);

        // Exponential distance fog
        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        float alpha = mix(0.76, 0.94, fresnel);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Atmospheric Sky Dome with Volumetric-Style Sun Glow, Sunset Scattering & Stars
 */
export function createAtmosphericSky(sharedUniforms) {
  const skyGeo = new THREE.SphereGeometry(220, 32, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: sharedUniforms.uSunDir,
      uSkyZenith: sharedUniforms.uSkyZenith,
      uSkyHorizon: sharedUniforms.uSkyHorizon,
      uSunColor: sharedUniforms.uSunColor,
      uNightFactor: sharedUniforms.uNightFactor,
      uTime: sharedUniforms.uTime,
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uSkyZenith;
      uniform vec3 uSkyHorizon;
      uniform vec3 uSunColor;
      uniform float uNightFactor;
      uniform float uTime;
      varying vec3 vDir;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(h, 0.55));

        // Volumetric sun halo & crisp solar disc
        vec3 sunDir = normalize(uSunDir);
        float sunDot = max(dot(dir, sunDir), 0.0);
        float sunHalo = pow(sunDot, 12.0) * 0.45 + pow(sunDot, 96.0) * 0.95;
        float sunDisc = smoothstep(0.9985, 0.9994, sunDot) * 2.4;
        float sunAbove = smoothstep(-0.12, 0.12, sunDir.y);
        sky += uSunColor * (sunHalo + sunDisc) * sunAbove;

        // Subtle procedural clouds
        if (dir.y > 0.04) {
          vec2 cloudUV = dir.xz / (dir.y + 0.18) * 1.4 + vec2(uTime * 0.012, uTime * 0.005);
          float c1 = sin(cloudUV.x * 2.1) * cos(cloudUV.y * 1.9);
          float c2 = sin(cloudUV.x * 4.7 - cloudUV.y * 3.3) * 0.5;
          float cloudMask = smoothstep(0.45, 1.05, c1 + c2) * smoothstep(0.04, 0.28, dir.y);
          vec3 cloudCol = mix(vec3(0.96, 0.97, 1.0), uSunColor, 0.25) * (1.0 - uNightFactor * 0.78);
          sky = mix(sky, cloudCol, cloudMask * 0.42);
        }

        // Twinkling stars & moon at night
        if (uNightFactor > 0.05 && dir.y > 0.0) {
          vec3 starCell = floor(dir * 160.0);
          float s = hash(starCell);
          if (s > 0.994) {
            float twinkle = 0.65 + 0.35 * sin(uTime * 3.0 + s * 200.0);
            sky += vec3(0.85, 0.92, 1.0) * uNightFactor * twinkle * smoothstep(0.0, 0.2, dir.y);
          }
          float moonDot = max(dot(dir, -sunDir), 0.0);
          float moonDisc = smoothstep(0.9988, 0.9994, moonDot);
          sky += vec3(0.85, 0.92, 1.0) * (moonDisc * 1.6 + pow(moonDot, 48.0) * 0.22) * uNightFactor;
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(skyGeo, skyMat);
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * Full Shader & Lighting Controller (Day/Night, Shadows, Fog, ACES Tone Mapping & Bloom)
 */
export class ShaderSystem {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.preset = 'ultra';

    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.uniforms = {
      uTime: { value: 0 },
      uWindStrength: { value: 1.0 },
      uSunDir: { value: new THREE.Vector3(0.5, 0.8, 0.3).normalize() },
      uSunColor: { value: new THREE.Color(0xfff1d6) },
      uSkyZenith: { value: new THREE.Color(0x1f67c8) },
      uSkyHorizon: { value: new THREE.Color(0x9ed4ff) },
      uFogColor: { value: new THREE.Color(0x9ed4ff) },
      uFogDensity: { value: 0.011 },
      uNightFactor: { value: 0.0 },
    };

    // Exponential atmospheric fog
    this.scene.fog = new THREE.FogExp2(0x9ed4ff, 0.011);

    // Sky dome
    this.skyDome = createAtmosphericSky(this.uniforms);
    this.scene.add(this.skyDome);

    // Lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xaad8ff, 0x3b4d30, 0.65);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 140;
    const d = 42;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Subtle warm bounce fill light
    this.ambientLight = new THREE.AmbientLight(0x405068, 0.25);
    this.scene.add(this.ambientLight);

    // Post-Processing (Bloom for lanterns, lava, torches, blazes & explosions)
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.38,  // strength
      0.55,  // radius
      0.86   // threshold (only bright lights/sun/lava glow)
    );
    this.outputPass = new OutputPass();

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);

    this.waterMaterial = createWaterShaderMaterial(this.uniforms);
  }

  setGraphicsPreset(preset) {
    this.preset = preset;
    if (preset === 'ultra') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
      this.bloomPass.enabled = true;
      this.bloomPass.strength = 0.42;
      this.uniforms.uWindStrength.value = 1.0;
      this.setShadowQuality('high');
    } else if (preset === 'balanced') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
      this.bloomPass.enabled = true;
      this.bloomPass.strength = 0.24;
      this.uniforms.uWindStrength.value = 0.7;
      this.setShadowQuality('soft');
    } else {
      this.renderer.setPixelRatio(1);
      this.bloomPass.enabled = false;
      this.uniforms.uWindStrength.value = 0.0;
      this.setShadowQuality('off');
    }
    this.onResize(window.innerWidth, window.innerHeight);
  }

  setShadowQuality(mode) {
    if (mode === 'off') {
      this.sunLight.castShadow = false;
      this.renderer.shadowMap.enabled = false;
    } else {
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
      const size = mode === 'high' ? 2048 : 1024;
      if (this.sunLight.shadow.mapSize.x !== size) {
        this.sunLight.shadow.mapSize.set(size, size);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
      }
    }
  }

  setRenderDistance(dist) {
    const density = THREE.MathUtils.clamp(0.42 / Math.max(dist, 16), 0.005, 0.025);
    this.scene.fog.density = density;
    this.uniforms.uFogDensity.value = density;
  }

  update(dt, timeOfDay, playerPos) {
    this.uniforms.uTime.value += dt;

    // Keep sky dome centered on player
    this.skyDome.position.copy(playerPos);

    // Sun angle from 0..24 hours (6 = sunrise, 12 = noon, 18 = sunset)
    const angle = ((timeOfDay - 6) / 24) * Math.PI * 2;
    const sunY = Math.sin(angle);
    const sunX = Math.cos(angle);
    const sunZ = 0.32;

    const sunDir = this.uniforms.uSunDir.value.set(sunX, sunY, sunZ).normalize();
    const dayFactor = THREE.MathUtils.clamp((sunY + 0.15) / 0.55, 0, 1);
    const sunsetFactor = THREE.MathUtils.clamp(1.0 - Math.abs(sunY - 0.06) * 4.2, 0, 1);
    const nightFactor = 1.0 - dayFactor;
    this.uniforms.uNightFactor.value = nightFactor;

    // Color grading for Noon, Golden Hour, and Starry Night
    const zenithDay = new THREE.Color(0x1b62c4);
    const zenithNight = new THREE.Color(0x050916);
    const horizonDay = new THREE.Color(0x9cd3ff);
    const horizonSunset = new THREE.Color(0xff8247);
    const horizonNight = new THREE.Color(0x0d172b);

    this.uniforms.uSkyZenith.value.copy(zenithNight).lerp(zenithDay, dayFactor);
    this.uniforms.uSkyHorizon.value
      .copy(horizonNight)
      .lerp(horizonDay, dayFactor)
      .lerp(horizonSunset, sunsetFactor * 0.85);

    this.uniforms.uFogColor.value.copy(this.uniforms.uSkyHorizon.value);
    this.scene.fog.color.copy(this.uniforms.uFogColor.value);

    const sunDayCol = new THREE.Color(0xfff5e0);
    const sunSetCol = new THREE.Color(0xff8c42);
    this.uniforms.uSunColor.value.copy(sunDayCol).lerp(sunSetCol, sunsetFactor);

    // Update directional light & shadow frustum around player
    const lightDir = sunY >= -0.05 ? sunDir : sunDir.clone().negate();
    this.sunLight.position.set(
      playerPos.x + lightDir.x * 55,
      playerPos.y + Math.max(lightDir.y * 55, 14),
      playerPos.z + lightDir.z * 55
    );
    this.sunLight.target.position.copy(playerPos);

    if (sunY >= -0.05) {
      this.sunLight.color.copy(this.uniforms.uSunColor.value);
      this.sunLight.intensity = 0.35 + dayFactor * 2.15;
    } else {
      // Cool moonlight at night
      this.sunLight.color.setHex(0x6e98d8);
      this.sunLight.intensity = 0.42;
    }

    this.hemiLight.intensity = 0.22 + dayFactor * 0.52;
    this.ambientLight.intensity = 0.14 + dayFactor * 0.16;
  }

  onResize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }

  render() {
    if (this.preset === 'performance') {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }
  }
}
