/* The desk: busses, the room, and one-shot sounds placed in the world. */
import type * as THREE from 'three';
import type { Rng } from '../core/rng';
import type { Bank } from './bank';

export interface PlaceOptions {
  gain?: number;
  /** Metres at which it is half as loud. */
  reach?: number;
  rate?: number;
  /** 0..1 into the echo. */
  room?: number;
  delay?: number;
}

/** The weather sits under the music, even at its worst. */
const WEATHER = 0.5;
const ECHO = 0.5;

export class Mixer {
  readonly music: GainNode;
  readonly weather: GainNode;
  readonly effects: GainNode;
  /** Two ways into the same echo, so each side's volume holds for its echo too. */
  readonly room: GainNode;
  readonly musicRoom: GainNode;
  /** Everything passes here; scenes duck it. */
  readonly duck: GainNode;
  private master: GainNode;
  private echo: ConvolverNode;
  private live = 0;
  private lastPick = new Map<string, number>();
  private earX = 0; private earY = 0; private earZ = 0; private rightX = 1; private rightZ = 0; private aheadX = 0; private aheadZ = 1;

  constructor(readonly ac: BaseAudioContext, private bank: Bank, private rng: Rng) {
    const gain = (v: number, to: AudioNode) => { const g = ac.createGain(); g.gain.value = v; g.connect(to); return g; };
    const limit = ac.createDynamicsCompressor();
    limit.threshold.value = -4; limit.ratio.value = 20; limit.knee.value = 0; limit.attack.value = 0.002; limit.release.value = 0.12;
    limit.connect(ac.destination);
    const glue = ac.createDynamicsCompressor();
    glue.threshold.value = -20; glue.ratio.value = 2; glue.knee.value = 14; glue.attack.value = 0.02; glue.release.value = 0.35;
    glue.connect(limit);
    this.master = gain(0.9, glue);
    this.duck = gain(1, this.master);
    this.music = gain(1, this.duck);
    this.weather = gain(WEATHER, this.duck);
    this.effects = gain(1, this.duck);
    this.echo = ac.createConvolver();
    this.echo.normalize = false;
    this.echo.connect(this.duck);
    this.room = gain(ECHO, this.echo);
    this.musicRoom = gain(ECHO, this.echo);
    this.tryRoom();
  }

  /** The echo is rendered with everything else, so it may turn up a moment late. */
  tryRoom() {
    const room = this.bank.get('room')?.[0];
    if (!room || this.echo.buffer) return;
    // A convolver insists on the context's own sample rate, which differs from machine to machine.
    const { sampleRate } = this.ac;
    const step = room.sampleRate / sampleRate;
    const n = Math.floor((room.length - 1) / step);
    const fitted = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate });
    for (let c = 0; c < 2; c++) {
      const from = room.getChannelData(c), to = fitted.getChannelData(c);
      for (let i = 0; i < n; i++) { const x = i * step, k = Math.floor(x); to[i] = (from[k]! + (from[k + 1]! - from[k]!) * (x - k)) * step; }
    }
    this.echo.buffer = fitted;
  }

  volume(master: number, music: number, effects: number) {
    const t = this.ac.currentTime;
    this.master.gain.setTargetAtTime(0.9 * master, t, 0.05);
    this.music.gain.setTargetAtTime(music, t, 0.05);
    this.musicRoom.gain.setTargetAtTime(ECHO * music, t, 0.05);
    this.room.gain.setTargetAtTime(ECHO * effects, t, 0.05);
    this.effects.gain.setTargetAtTime(effects, t, 0.05);
    this.weather.gain.setTargetAtTime(WEATHER * effects, t, 0.05);
  }

  listen(camera: THREE.Camera) {
    const m = camera.matrixWorld.elements;
    this.earX = m[12]!; this.earY = m[13]!; this.earZ = m[14]!;
    const r = Math.hypot(m[0]!, m[2]!) || 1;
    this.rightX = m[0]! / r; this.rightZ = m[2]! / r;
    this.aheadX = this.rightZ; this.aheadZ = -this.rightX;
  }

  /** -1 hard left .. 1 hard right, for a direction on the ground. */
  side(dx: number, dz: number) {
    const d = Math.hypot(dx, dz);
    return d < 0.01 ? 0 : ((dx * this.rightX + dz * this.rightZ) / d) * Math.min(1, d / 6);
  }

  /** One of the takes of this sound, never the same one twice running. */
  pick(key: string): AudioBuffer | undefined {
    const takes = this.bank.get(key);
    if (!takes) return undefined;
    let i = Math.floor(this.rng() * takes.length);
    if (takes.length > 1 && i === this.lastPick.get(key)) i = (i + 1) % takes.length;
    this.lastPick.set(key, i);
    return takes[i];
  }

  /** Play something that is nowhere in particular. */
  play(key: string, gain: number, o: { rate?: number; pan?: number; room?: number; delay?: number; to?: AudioNode; lowpass?: number } = {}): number {
    const buffer = this.pick(key);
    if (!buffer || this.live > 48) return 0;
    const { ac } = this;
    const at = ac.currentTime + (o.delay ?? 0);
    const s = ac.createBufferSource();
    s.buffer = buffer;
    s.playbackRate.value = o.rate ?? 1;
    const g = ac.createGain();
    g.gain.value = gain;
    let node: AudioNode = s;
    if (o.lowpass !== undefined && o.lowpass < 12000) {
      const f = ac.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = o.lowpass; f.Q.value = 0.5;
      node = node.connect(f);
    }
    node = node.connect(g);
    if (o.pan) { const p = ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)); node = node.connect(p); }
    node.connect(o.to ?? this.effects);
    if (o.room) { const w = ac.createGain(); w.gain.value = o.room; node.connect(w).connect(this.room); }
    this.live++;
    s.onended = () => { this.live--; node.disconnect(); };
    s.start(at);
    return buffer.duration / s.playbackRate.value;
  }

  /** Play something that is somewhere. Far things are quieter, duller, and mostly echo. */
  place(key: string, p: { x: number; y: number; z: number }, o: PlaceOptions = {}): number {
    const dx = p.x - this.earX, dy = p.y - this.earY, dz = p.z - this.earZ;
    const d = Math.hypot(dx, dy, dz);
    const reach = o.reach ?? 12;
    const g = (o.gain ?? 1) * (reach / (reach + d)) ** 1.25;
    if (g < 0.003) return 0;
    const behind = dx * this.aheadX + dz * this.aheadZ < 0 ? 0.8 : 1;
    return this.play(key, g, {
      rate: o.rate, delay: o.delay, pan: this.side(dx, dz) * 0.8,
      room: (o.room ?? 0.3) * Math.min(2.2, 0.6 + d / 45),
      lowpass: (900 + 15000 * Math.exp(-d / 95)) * behind,
    });
  }

  /** Where the listener is. */
  get at() { return { x: this.earX, z: this.earZ }; }

  distance(p: { x: number; y: number; z: number }) { return Math.hypot(p.x - this.earX, p.y - this.earY, p.z - this.earZ); }
}
