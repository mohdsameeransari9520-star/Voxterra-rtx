export class AudioSystem {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.volume = 0.75;
    this.noiseBuffer = null;
    this.ambienceStarted = false;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);

    // Pre-generate 2 seconds of white noise
    const len = this.ctx.sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    this.startAmbience();
  }

  setVolume(vol01) {
    this.volume = Math.max(0, Math.min(1, vol01));
    if (this.master) {
      this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    }
  }

  startAmbience() {
    if (!this.ctx || this.ambienceStarted) return;
    this.ambienceStarted = true;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 320;
    filter.Q.value = 1.8;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.025;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start();
  }

  playTone(freqStart, freqEnd, duration, type = 'sine', vol = 0.25) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + duration);
  }

  playNoise(duration, filterFreq, filterType = 'bandpass', vol = 0.28, q = 1.0) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.value = q;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(now, Math.random(), duration);
  }

  playBreak(soundType = 'stone') {
    this.init();
    if (soundType === 'glass') {
      // Sparkling crystalline shatter
      this.playNoise(0.22, 4800, 'highpass', 0.3);
      for (let i = 0; i < 4; i++) {
        setTimeout(() => {
          this.playTone(1800 + Math.random() * 2200, 900, 0.09, 'triangle', 0.14);
        }, i * 24);
      }
    } else if (soundType === 'wood') {
      this.playTone(190, 95, 0.11, 'triangle', 0.3);
      this.playNoise(0.1, 900, 'bandpass', 0.22);
    } else if (soundType === 'sand' || soundType === 'dirt') {
      this.playNoise(0.16, 1200, 'bandpass', 0.26, 0.8);
      this.playTone(110, 65, 0.09, 'sine', 0.16);
    } else if (soundType === 'metal') {
      this.playTone(620, 480, 0.22, 'square', 0.14);
      this.playTone(940, 880, 0.18, 'triangle', 0.14);
    } else if (soundType === 'slime') {
      this.playTone(160, 420, 0.14, 'sine', 0.26);
    } else if (soundType === 'water') {
      this.playSplash();
    } else {
      // Stone crunch
      this.playNoise(0.14, 1500, 'bandpass', 0.34, 1.2);
      this.playTone(145, 58, 0.12, 'sawtooth', 0.2);
    }
  }

  playPlace(soundType = 'stone') {
    this.init();
    if (soundType === 'wood') {
      this.playTone(240, 140, 0.08, 'triangle', 0.24);
    } else if (soundType === 'glass') {
      this.playTone(1400, 1100, 0.07, 'sine', 0.16);
    } else if (soundType === 'slime') {
      this.playTone(220, 360, 0.1, 'sine', 0.22);
    } else {
      this.playTone(180, 90, 0.08, 'triangle', 0.22);
      this.playNoise(0.06, 1100, 'bandpass', 0.16);
    }
  }

  playExplosion() {
    this.init();
    this.playTone(95, 22, 0.72, 'sawtooth', 0.55);
    this.playTone(60, 18, 0.9, 'sine', 0.65);
    this.playNoise(0.85, 420, 'lowpass', 0.58);
  }

  playSplash() {
    this.init();
    this.playNoise(0.32, 950, 'bandpass', 0.28, 0.7);
    this.playTone(280, 110, 0.16, 'sine', 0.12);
  }

  playJump() {
    this.init();
    this.playTone(180, 290, 0.09, 'sine', 0.12);
  }

  playBounce() {
    this.init();
    this.playTone(150, 520, 0.22, 'sine', 0.28);
  }

  playMobSound(mobKey, event = 'idle') {
    if (!this.ctx) return;
    if (event === 'hiss') {
      this.playNoise(0.85, 3600, 'highpass', 0.34, 1.5);
      return;
    }
    if (event === 'hurt') {
      this.playTone(260, 110, 0.13, 'sawtooth', 0.22);
      this.playNoise(0.08, 1400, 'bandpass', 0.2);
      return;
    }
    if (mobKey === 'cow') this.playTone(130, 95, 0.42, 'sawtooth', 0.14);
    else if (mobKey === 'pig') this.playTone(290, 210, 0.16, 'sawtooth', 0.14);
    else if (mobKey === 'chicken') this.playTone(680, 540, 0.11, 'triangle', 0.12);
    else if (mobKey === 'sheep') this.playTone(240, 180, 0.28, 'sawtooth', 0.12);
    else if (mobKey === 'zombie') this.playTone(115, 78, 0.45, 'sawtooth', 0.16);
    else if (mobKey === 'enderman') this.playTone(520, 140, 0.36, 'sine', 0.18);
    else if (mobKey === 'blaze') this.playNoise(0.3, 1800, 'bandpass', 0.18);
    else if (mobKey === 'iron_golem') this.playTone(110, 82, 0.22, 'square', 0.12);
  }
}
