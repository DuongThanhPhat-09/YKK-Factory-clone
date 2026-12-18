import { carry, type Ear, pick, type Source, VOICES } from './mix';
import { type SoundId, synth } from './synth';

/** Seconds over which a sound comes and goes. */
const FADE = 0.5;
/**
 * A machine stopped by its operator runs down instead of going quiet at once: lower and softer over this long, from
 * its own pace to `SPIN` of it. Started again, it comes back up from there.
 */
export const RUN_DOWN = 0.9;
export const SPIN = 0.55;
/** After this long in silence the sound card is let go. */
const REST_MS = 1500;
/** Enough for sounds this dull, and a third of the memory. */
const RATE = 16_000;

interface Voice {
  gain: GainNode;
  panner: PannerNode;
  source: AudioBufferSourceNode | null;
  id: string | null;
}

export interface Scene {
  sources: readonly Source[];
  /** What has just been stopped on purpose (a paused machine): it runs down rather than fades. */
  stopped?: ReadonlySet<string>;
  ear: Ear;
  /** Where the listener looks. */
  look: Ear;
  /** 0 outdoors, 1 in a building. */
  inside: number;
}

/**
 * Plays what is around the camera. It is made when somebody switches the sound on, never before: browsers only allow
 * sound that was asked for. Silence costs nothing: the audio clock is stopped while paused.
 */
export class Player {
  private readonly ctx: AudioContext;
  private readonly master: GainNode;
  private readonly voices: Voice[] = [];
  private readonly buffers = new Map<SoundId, AudioBuffer>();
  private readonly rooms: Record<'air' | 'outdoors', GainNode>;
  private resting: ReturnType<typeof setTimeout> | null = null;
  private playing = false;
  private volume = 0;
  /** Sounds that ran down, which come back up when they are heard again. */
  private readonly wound = new Set<string>();

  constructor(make: () => AudioContext = () => new AudioContext({ latencyHint: 'playback' })) {
    this.ctx = make();
    const { ctx } = this;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    // Several machines at once never get louder than one a little nearer.
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -20;
    limit.ratio.value = 6;
    this.master.connect(limit).connect(ctx.destination);
    for (let i = 0; i < VOICES; i++) {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const panner = ctx.createPanner();
      panner.panningModel = 'equalpower';
      // The distance is in the strength already (see carry): the panner only gives the direction.
      panner.rolloffFactor = 0;
      gain.connect(panner).connect(this.master);
      this.voices.push({ gain, panner, source: null, id: null });
    }
    const room = (id: 'air' | 'outdoors') => {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(this.master);
      this.loop(id, 1).connect(gain);
      return gain;
    };
    this.rooms = { air: room('air'), outdoors: room('outdoors') };
  }

  private loop(id: SoundId, pace: number): AudioBufferSourceNode {
    let buffer = this.buffers.get(id);
    if (!buffer) {
      const samples = synth(id, RATE);
      buffer = this.ctx.createBuffer(1, samples.length, RATE);
      buffer.copyToChannel(samples, 0);
      this.buffers.set(id, buffer);
    }
    const node = this.ctx.createBufferSource();
    node.buffer = buffer;
    node.loop = true;
    node.playbackRate.value = pace;
    // Two machines alike do not run in step.
    node.start(0, (this.ctx.currentTime * 1.7) % buffer.duration);
    return node;
  }

  private glide(p: AudioParam, to: number, seconds = FADE): void {
    p.setTargetAtTime(to, this.ctx.currentTime, seconds / 3);
  }

  /** Sets how loud everything is, 0 to 1, and whether there is any sound at all. */
  set(volume: number, playing: boolean): void {
    if (volume === this.volume && playing === this.playing) return;
    this.volume = volume;
    this.playing = playing;
    const heard = playing && volume > 0;
    if (this.resting) clearTimeout(this.resting);
    this.resting = null;
    if (heard) void this.ctx.resume();
    // Ears hear strength unevenly: squared, the middle of the slider sounds like half.
    this.glide(this.master.gain, heard ? volume * volume * 3.2 : 0);
    if (!heard) this.resting = setTimeout(() => void this.ctx.suspend(), REST_MS);
  }

  update({ sources, stopped, ear, look, inside }: Scene): void {
    if (!this.playing) return;
    this.listen(ear, look);
    this.glide(this.rooms.air.gain, 0.34 * inside, 1.5);
    this.glide(this.rooms.outdoors.gain, 0.2 * (1 - inside), 1.5);

    const held = new Set(this.voices.flatMap((v) => v.id ?? []));
    const chosen = new Map(pick(sources, ear, held).map((s) => [s.id, s]));
    for (const v of this.voices) {
      const s = v.id ? chosen.get(v.id) : undefined;
      if (s) {
        this.aim(v, s, ear);
        chosen.delete(s.id);
      } else if (v.id) {
        if (stopped?.has(v.id)) this.runDown(v);
        else this.release(v);
      }
    }
    for (const v of this.voices) {
      if (v.source || chosen.size === 0) continue;
      const s = chosen.values().next().value!;
      chosen.delete(s.id);
      v.id = s.id;
      // A little higher or lower from one machine to the next.
      const pace = 0.94 + (hash(s.id) % 13) / 100;
      v.source = this.loop(s.sound, pace);
      v.source.connect(v.gain);
      if (this.wound.delete(s.id)) {
        v.source.playbackRate.value = pace * SPIN;
        this.glide(v.source.playbackRate, pace, RUN_DOWN);
      }
      this.aim(v, s, ear);
    }
  }

  private aim(v: Voice, s: Source, ear: Ear): void {
    const { positionX, positionY, positionZ } = v.panner;
    if (v.source && v.gain.gain.value < 0.001)
      [positionX.value, positionY.value, positionZ.value] = [s.x, s.y, s.z];
    this.glide(positionX, s.x, 0.2);
    this.glide(positionY, s.y, 0.2);
    this.glide(positionZ, s.z, 0.2);
    this.glide(v.gain.gain, s.gain * carry(Math.hypot(s.x - ear.x, s.y - ear.y, s.z - ear.z)));
  }

  /** Lets a sound fade, and the voice go to another afterwards. */
  private release(v: Voice, seconds = FADE / 2): void {
    const { source } = v;
    v.id = null;
    this.glide(v.gain.gain, 0, seconds);
    if (!source) return;
    source.onended = () => {
      source.disconnect();
      if (v.source === source) v.source = null;
    };
    source.stop(this.ctx.currentTime + Math.max(FADE, seconds));
  }

  /** A machine stopped on purpose: lower and softer until it is quiet. */
  private runDown(v: Voice): void {
    if (v.id) this.wound.add(v.id);
    if (v.source) this.glide(v.source.playbackRate, v.source.playbackRate.value * SPIN, RUN_DOWN);
    this.release(v, RUN_DOWN);
  }

  private listen(ear: Ear, look: Ear): void {
    const l = this.ctx.listener;
    if (l.positionX) {
      this.glide(l.positionX, ear.x, 0.1);
      this.glide(l.positionY, ear.y, 0.1);
      this.glide(l.positionZ, ear.z, 0.1);
      this.glide(l.forwardX, look.x, 0.1);
      this.glide(l.forwardY, look.y, 0.1);
      this.glide(l.forwardZ, look.z, 0.1);
    } else {
      // Firefox
      l.setPosition(ear.x, ear.y, ear.z);
      l.setOrientation(look.x, look.y, look.z, 0, 1, 0);
    }
  }

  /** Names of what is heard, for tests and measurements. */
  get heard(): string[] {
    return this.voices.flatMap((v) => v.id ?? []);
  }

  close(): void {
    if (this.resting) clearTimeout(this.resting);
    void this.ctx.close();
  }
}

const hash = (s: string): number => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
