/* The desk: busses, the room, and one-shot sounds placed in the world. */
import type * as THREE from 'three';
import type { Rng } from '../core/rng';
import type { Bank } from './bank';
import type { Space } from './dsp';

export interface PlaceOptions {
  gain?: number;
  /** Metres at which it is half as loud. */
  reach?: number;
  rate?: number;
  /** 0..1 into the echo. */
  room?: number;
  delay?: number;
  to?: AudioNode;
}

/** The weather sits under the music, even at its worst. */
const WEATHER = 0.42;
/** The band is what a phone is listened to for, over the wind and over whatever is in the room. */
const BAND = 1.4;
const ECHO = 0.5;
/** Indoors, anything further off than this is on the other side of a thick wall. */
const WALLS = 11;
/** How strongly each place answers. */
const SPACES: Record<Space, number> = { cave: 0.5, tomb: 0.5, alley: 0.42, stairs: 0.5 };
/** Seconds a sound takes to go from one ear to the other. */
const HEAD = 0.00058;

export class Mixer {
  readonly music: GainNode;
  readonly weather: GainNode;
  readonly effects: GainNode;
  /** Two ways into the same echo, so each side's volume holds for its echo too. */
  readonly room: GainNode;
  readonly musicRoom: GainNode;
  /** Everything passes here; scenes duck it. */
  readonly duck: GainNode;
  /** Loops that belong out of doors. */
  readonly open: GainNode;
  private gap: BiquadFilterNode;
  private thatch: BiquadFilterNode;
  private wall: GainNode;
  private veil: BiquadFilterNode;
  private outEcho: GainNode;
  private inEcho: GainNode;
  private parlour: ConvolverNode | undefined;
  private indoors = false;
  private master: GainNode;
  private limit: AudioNode;
  private tap: MediaStreamAudioDestinationNode | undefined;
  private echo: ConvolverNode;
  private live = 0;
  private lastPick = new Map<string, number>();
  private earX = 0; private earY = 0; private earZ = 0; private rightX = 1; private rightZ = 0; private aheadX = 0; private aheadZ = 1;

  constructor(readonly ac: BaseAudioContext, private bank: Bank, private rng: Rng, /** Two ears, on machines that can spare the time. */ private fine = true) {
    const gain = (v: number, to: AudioNode) => { const g = ac.createGain(); g.gain.value = v; g.connect(to); return g; };
    const limit = ac.createDynamicsCompressor();
    limit.threshold.value = -4; limit.ratio.value = 20; limit.knee.value = 0; limit.attack.value = 0.002; limit.release.value = 0.12;
    limit.connect(ac.destination);
    this.limit = limit;
    const glue = ac.createDynamicsCompressor();
    glue.threshold.value = -15; glue.ratio.value = 2; glue.knee.value = 12; glue.attack.value = 0.02; glue.release.value = 0.35;
    glue.connect(limit);
    this.master = gain(0.9, glue);
    this.duck = gain(1, this.master);
    const low = (to: AudioNode) => { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 20000; f.Q.value = 0.4; f.connect(to); return f; };
    this.veil = low(this.duck);
    this.music = gain(BAND, this.veil);
    this.wall = gain(1, this.duck);
    this.thatch = low(this.wall);
    this.gap = ac.createBiquadFilter();
    this.gap.type = 'peaking'; this.gap.frequency.value = 950; this.gap.Q.value = 0.35; this.gap.gain.value = 0;
    this.gap.connect(this.thatch);
    this.weather = gain(WEATHER, this.gap);
    this.effects = gain(1, this.duck);
    this.open = gain(1, this.effects);
    this.outEcho = gain(1, this.duck);
    this.inEcho = gain(0, this.duck);
    this.echo = ac.createConvolver();
    this.echo.normalize = false;
    this.echo.connect(this.outEcho);
    this.room = gain(ECHO, this.echo);
    this.musicRoom = gain(ECHO * BAND, this.echo);
    this.tryRoom();
  }

  /** The echo is rendered with everything else, so it may turn up a moment late. */
  tryRoom() {
    const hills = this.bank.get('room')?.[0], small = this.bank.get('parlour')?.[0];
    if (hills && !this.echo.buffer) this.fit(hills, this.echo);
    // The small one costs nothing until somebody first lifts the latch.
    if (small && this.indoors && !this.parlour) {
      this.parlour = this.ac.createConvolver();
      this.parlour.normalize = false;
      this.fit(small, this.parlour);
      this.room.connect(this.parlour); this.musicRoom.connect(this.parlour);
      this.parlour.connect(this.inEcho);
    }
  }

  private fit(room: AudioBuffer, echo: ConvolverNode) {
    // A convolver insists on the context's own sample rate, which differs from machine to machine.
    const { sampleRate } = this.ac;
    const step = room.sampleRate / sampleRate;
    const n = Math.floor((room.length - 1) / step);
    const fitted = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate });
    for (let c = 0; c < 2; c++) {
      const from = room.getChannelData(c), to = fitted.getChannelData(c);
      for (let i = 0; i < n; i++) { const x = i * step, k = Math.floor(x); to[i] = (from[k]! + (from[k + 1]! - from[k]!) * (x - k)) * step; }
    }
    echo.buffer = fitted;
  }

  private spaces = new Map<Space, { echo: ConvolverNode; send: GainNode; out: GainNode; amount: number }>();
  private roofed = 0;
  /**
   * How much of a place is round her, 0..1. Unlike the hills, a cave answers everything that sounds in it, whether or not it was asked to,
   * and it goes on answering after she has gone.
   */
  space(name: Space, amount: number) {
    const { ac } = this, t = ac.currentTime;
    let s = this.spaces.get(name);
    if (!s) {
      if (amount < 0.02) return;
      const buffer = this.bank.get(name)?.[0];
      if (!buffer) return;
      const echo = ac.createConvolver(), send = ac.createGain(), out = ac.createGain();
      echo.normalize = false;
      this.fit(buffer, echo);
      send.gain.value = 0; out.gain.value = 0;
      this.effects.connect(send); this.room.connect(send); this.musicRoom.connect(send);
      if (name === 'cave') { const surge = ac.createGain(); surge.gain.value = 0.45; this.weather.connect(surge).connect(send); }
      send.connect(echo).connect(out).connect(this.duck);
      out.gain.value = SPACES[name];
      this.spaces.set(name, s = { echo, send, out, amount: 0 });
    }
    if (Math.abs(amount - s.amount) < 0.004) return;
    s.amount = amount;
    s.send.gain.setTargetAtTime(amount, t, 0.12);
    // The hills cannot be heard from under one.
    const roofed = Math.max(...[...this.spaces].map(([k, v]) => (k === 'alley' ? 0.5 : 1) * v.amount));
    if (roofed !== this.roofed) { this.roofed = roofed; if (!this.indoors) this.outEcho.gain.setTargetAtTime(1 - 0.9 * roofed, t, 0.15); }
  }

  /** Through the door, one way or the other. */
  inside(on: boolean) {
    if (on === this.indoors) return;
    this.indoors = on;
    this.tryRoom();
    const t = this.ac.currentTime, ease = 0.11;
    this.thatch.frequency.setTargetAtTime(on ? 340 : 20000, t, on ? ease : ease * 2);
    this.wall.gain.setTargetAtTime(on ? 0.2 : 1, t, ease);
    this.open.gain.setTargetAtTime(on ? 0 : 1, t, ease);
    this.outEcho.gain.setTargetAtTime(on ? 0 : 1 - 0.9 * this.roofed, t, ease);
    this.inEcho.gain.setTargetAtTime(on ? 0.9 : 0, t, ease);
  }

  /** Music from the next room: only the round part of it comes through. */
  behindDoor(on: boolean) { this.veil.frequency.setTargetAtTime(on ? 1500 : 20000, this.ac.currentTime, 0.15); }

  /** The band from the far side of a hill, 0 beside them .. 1 as far as it goes: the top is gone from it, and then most of the middle. */
  afar(by: number) { this.veil.frequency.setTargetAtTime(20000 * (1700 / 20000) ** by, this.ac.currentTime, 0.3); }

  private carved = 0;
  /** A storm makes room in its middle for whoever is speaking or playing, and keeps its weight and its hiss. In decibels. */
  carve(by: number) {
    if (Math.abs(by - this.carved) < 0.4) return;
    this.carved = by;
    this.gap.gain.setTargetAtTime(-by, this.ac.currentTime, 0.5);
  }

  private asked = 1;
  private manners = 1;
  /** Whether somebody has her ear just now. */
  get spokenTo() { return this.manners < 1; }
  /** The band plays down while somebody is speaking to her. */
  giveWay(on: boolean) {
    const to = on ? 0.34 : 1;
    if (to === this.manners) return;
    this.manners = to;
    const t = this.ac.currentTime, ease = on ? 0.12 : 0.6;
    this.music.gain.setTargetAtTime(BAND * this.asked * to, t, ease);
    this.musicRoom.gain.setTargetAtTime(ECHO * BAND * this.asked * to, t, ease);
  }

  volume(master: number, music: number, effects: number) {
    const t = this.ac.currentTime;
    this.master.gain.setTargetAtTime(0.9 * master, t, 0.05);
    this.asked = music;
    this.music.gain.setTargetAtTime(BAND * music * this.manners, t, 0.05);
    this.musicRoom.gain.setTargetAtTime(ECHO * BAND * music * this.manners, t, 0.05);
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

  /** 1 straight ahead .. -1 behind. */
  front(dx: number, dz: number) { return (dx * this.aheadX + dz * this.aheadZ) / (Math.hypot(dx, dz) || 1); }

  has(key: string) { return !!this.bank.get(key)?.length; }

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
  play(key: string, gain: number, o: { rate?: number; pan?: number; room?: number; delay?: number; to?: AudioNode; lowpass?: number; /** -1..1: heard by two ears with a head between them, instead of panned. */ ears?: number } = {}): number {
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
    if (o.ears) {
      const side = Math.max(-1, Math.min(1, o.ears)), far = Math.abs(side), turn = ((far * 0.78 + 1) * Math.PI) / 4;
      const near = ac.createGain(), off = ac.createGain(), late = ac.createDelay(0.002), dull = ac.createBiquadFilter(), both = ac.createChannelMerger(2);
      near.gain.value = Math.sin(turn); off.gain.value = Math.cos(turn) + 0.06;
      late.delayTime.value = HEAD * far;
      dull.type = 'lowpass'; dull.frequency.value = 15000 - 11000 * far; dull.Q.value = 0.4;
      node.connect(near).connect(both, 0, side > 0 ? 1 : 0);
      node.connect(late).connect(dull).connect(off).connect(both, 0, side > 0 ? 0 : 1);
      node = both;
    }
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
    const out = this.indoors && d > WALLS;
    const g = (o.gain ?? 1) * (reach / (reach + d)) ** 1.25 * (out ? 0.3 : 1);
    if (g < 0.003) return 0;
    const behind = dx * this.aheadX + dz * this.aheadZ < 0 ? 0.8 : 1;
    const side = this.side(dx, dz), ears = this.fine && Math.abs(side) > 0.12 && this.live < 28 && this.bank.get(key)?.[0]?.numberOfChannels === 1;
    return this.play(key, g, {
      rate: o.rate, delay: o.delay, to: o.to, ...(ears ? { ears: side } : { pan: side * 0.8 }),
      room: out ? 0 : (o.room ?? 0.3) * Math.min(2.2, 0.6 + d / 45),
      lowpass: out ? 480 : (900 + 15000 * Math.exp(-d / 95)) * behind,
    });
  }

  /** All of it, as a stream for a film. */
  stream(): MediaStream | null {
    // A recorder waits for a sound that has not started, and loses the picture meanwhile.
    if (!(this.ac instanceof AudioContext) || this.ac.state !== 'running') return null;
    if (!this.tap) this.limit.connect((this.tap = this.ac.createMediaStreamDestination()));
    return this.tap.stream;
  }

  /** Whether it is under the same roof as the listener. What is outside is shut out, and this is not. */
  under(p: { x: number; y: number; z: number }) { return this.indoors && this.distance(p) < WALLS; }

  /** Where the listener is. */
  get at() { return { x: this.earX, y: this.earY, z: this.earZ }; }

  distance(p: { x: number; y: number; z: number }) { return Math.hypot(p.x - this.earX, p.y - this.earY, p.z - this.earZ); }
}
