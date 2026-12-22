export class SurvivalAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private windNode: AudioBufferSourceNode | null = null;
  private rainNode: AudioBufferSourceNode | null = null;
  private muted = false;
  private volume = 0.7;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;
    this.masterGain.connect(this.ctx.destination);

    // Gentle filtered noise for island wind & ocean surf
    const bufferSize = this.ctx.sampleRate * 2;
    const noiseBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = 0.04;
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 320;
    this.windNode = this.ctx.createBufferSource();
    this.windNode.buffer = noiseBuf;
    this.windNode.loop = true;
    this.windNode.connect(windFilter);
    windFilter.connect(this.ambientGain);
    this.ambientGain.connect(this.masterGain);
    this.windNode.start();

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1800;
    rainFilter.Q.value = 0.7;
    this.rainNode = this.ctx.createBufferSource();
    this.rainNode.buffer = noiseBuf;
    this.rainNode.loop = true;
    this.rainNode.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    this.rainNode.start();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setWeatherIntensity(rainLevel: number, windLevel: number): void {
    if (!this.ctx || !this.rainGain || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    this.rainGain.gain.setTargetAtTime(rainLevel * 0.09, now, 0.4);
    this.ambientGain.gain.setTargetAtTime(0.03 + windLevel * 0.07, now, 0.4);
  }

  public playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainLevel = 0.12,
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), now + duration);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gainLevel, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playFootstep(inWater = false): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const pitch = 0.92 + Math.random() * 0.16;
    if (inWater) {
      this.playTone(210 * pitch, 95, 0.11, 'triangle', 0.06);
    } else {
      this.playTone(105 * pitch, 48, 0.06, 'sine', 0.055);
    }
  }

  public playSwing(): void {
    this.playTone(280 + Math.random() * 40, 110, 0.14, 'triangle', 0.09);
  }

  public playChop(): void {
    this.playTone(170 + Math.random() * 25, 58, 0.11, 'square', 0.08);
    this.playTone(92, 42, 0.13, 'sine', 0.12);
  }

  public playMine(): void {
    this.playTone(540 + Math.random() * 90, 240, 0.09, 'triangle', 0.09);
    this.playTone(150, 70, 0.1, 'square', 0.06);
  }

  public playPickup(): void {
    this.playTone(480, 720, 0.12, 'triangle', 0.11);
    setTimeout(() => this.playTone(660, 880, 0.12, 'sine', 0.08), 55);
  }

  public playCraft(): void {
    this.playTone(320, 480, 0.11, 'triangle', 0.11);
    setTimeout(() => this.playTone(520, 740, 0.14, 'triangle', 0.09), 90);
  }

  public playBuild(): void {
    this.playTone(145, 62, 0.14, 'square', 0.12);
    setTimeout(() => this.playTone(220, 130, 0.12, 'triangle', 0.08), 60);
  }

  public playHurt(): void {
    this.playTone(145, 42, 0.24, 'sawtooth', 0.16);
  }

  public playEnemyTelegraph(): void {
    this.playTone(125, 220, 0.32, 'sawtooth', 0.09);
  }

  public playThunder(): void {
    this.playTone(88, 28, 0.9, 'sawtooth', 0.14);
  }

  public playVictory(): void {
    const notes = [330, 415, 494, 659];
    notes.forEach((n, i) => {
      setTimeout(() => this.playTone(n, n * 1.01, 0.45, 'triangle', 0.12), i * 110);
    });
  }

  public playDefeat(): void {
    const notes = [260, 220, 185, 130];
    notes.forEach((n, i) => {
      setTimeout(() => this.playTone(n, n * 0.96, 0.48, 'sawtooth', 0.09), i * 150);
    });
  }

  public playGunshot(category: 'mg' | 'minigun' | 'pistol' | 'bat', gainScale = 1): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const g = Math.min(1, gainScale);
    if (category === 'bat') {
      this.playTone(240 + Math.random() * 40, 82, 0.14, 'triangle', 0.12 * g);
      return;
    }
    if (category === 'minigun') {
      this.playTone(155 + Math.random() * 25, 42, 0.09, 'sawtooth', 0.15 * g);
      this.playTone(92, 34, 0.11, 'square', 0.09 * g);
      return;
    }
    if (category === 'pistol') {
      this.playTone(460 + Math.random() * 70, 92, 0.11, 'sawtooth', 0.13 * g);
      return;
    }
    // Machine gun rifle snap
    this.playTone(290 + Math.random() * 55, 55, 0.12, 'sawtooth', 0.14 * g);
    this.playTone(110, 40, 0.09, 'square', 0.08 * g);
  }

  public playReload(): void {
    this.playTone(580, 320, 0.07, 'square', 0.07);
    setTimeout(() => this.playTone(360, 620, 0.09, 'triangle', 0.08), 180);
  }

  public playHitmarker(headshot = false, killed = false): void {
    if (headshot) {
      this.playTone(1320, 980, 0.08, 'triangle', 0.14);
      setTimeout(() => this.playTone(1680, 1200, 0.09, 'sine', 0.12), 45);
    } else {
      this.playTone(880, 520, 0.06, 'triangle', 0.11);
    }
    if (killed) {
      setTimeout(() => this.playTone(620, 980, 0.14, 'triangle', 0.13), 85);
    }
  }

  public playRoll(): void {
    this.playTone(145, 72, 0.22, 'triangle', 0.08);
  }

  public playUiClick(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.playTone(640, 260, 0.065, 'triangle', 0.11);
    setTimeout(() => this.playTone(920, 480, 0.045, 'sine', 0.06), 28);
  }

  public playLand(intensity = 0.7): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const g = Math.min(1, Math.max(0.2, intensity));
    this.playTone(125, 38, 0.13, 'triangle', 0.12 * g);
    this.playTone(72, 30, 0.15, 'sine', 0.1 * g);
  }

  public dispose(): void {
    try {
      this.windNode?.stop();
      this.rainNode?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore already-closed context
    }
    this.ctx = null;
  }
}
