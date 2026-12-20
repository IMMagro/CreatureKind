import { light } from '../engine/config.ts'

export class Ambience {
  private ctx?: AudioContext
  private music?: GainNode
  private effects?: GainNode
  private next = 0
  set(music: number, effects: number) {
    this.ctx ??= new AudioContext()
    this.ctx.resume()
    if (!this.music) {
      this.music = this.ctx.createGain()
      this.music.connect(this.ctx.destination)
    }
    if (!this.effects) {
      this.effects = this.ctx.createGain()
      this.effects.connect(this.ctx.destination)
    }
    this.music.gain.setTargetAtTime(music / 100, this.ctx.currentTime, 0.05)
    this.effects.gain.setTargetAtTime(effects / 100, this.ctx.currentTime, 0.05)
  }
  private play(bus: GainNode, hz: number, volume: number, duration: number) {
    const ctx = this.ctx!,
      now = ctx.currentTime
    const osc = ctx.createOscillator(),
      gain = ctx.createGain()
    osc.frequency.value = hz
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(volume, now + duration * 0.22)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    osc.connect(gain).connect(bus)
    osc.start(now)
    osc.stop(now + duration)
  }
  ping(volume = 1) {
    if (this.effects?.gain.value) this.play(this.effects, 660, 0.09 * volume, 0.38)
  }
  private lastSound = 0
  chime(kind: 'hatch' | 'birth' | 'bite' | 'study', volume: number) {
    if (!this.effects?.gain.value || !this.ctx) return
    if (kind !== 'study' && this.ctx.currentTime - this.lastSound < 0.22) return
    this.lastSound = this.ctx.currentTime
    const pitch = { birth: 523, hatch: 784, bite: 147, study: 659 }[kind]
    this.play(this.effects, pitch, 0.065 * volume, kind === 'bite' ? 0.15 : 0.5)
    if (kind === 'hatch' || kind === 'study') this.play(this.effects, pitch * 1.5, 0.04 * volume, 0.85)
  }
  update(tick: number, count: number) {
    if (!this.ctx || !this.music?.gain.value || this.ctx.currentTime < this.next) return
    const notes = [1, 1.5, 2, 2.25, 2.5, 3, 4]
    const base = light(tick) > 0.3 ? 130.81 : 110
    this.play(this.music, base * notes[Math.floor(Math.random() * notes.length)], 0.068, 6)
    this.play(this.music, base * 0.5, 0.04, 5)
    this.next = this.ctx.currentTime + 3.4 - Math.min(1.7, count / 600)
  }
}
