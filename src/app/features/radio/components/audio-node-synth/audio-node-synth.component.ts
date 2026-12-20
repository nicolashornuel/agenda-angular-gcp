import { AfterViewInit, Component, EventEmitter, Input, OnDestroy, Output } from '@angular/core';
import { EnvParam } from '../audio-control-osc/audio-control-osc.component';

@Component({
  selector: 'app-audio-node-synth',
  templateUrl: './audio-node-synth.component.html',
  styleUrls: ['./audio-node-synth.component.scss']
})
export class AudioNodeSynthComponent implements AfterViewInit, OnDestroy {
  @Input('context') audioCtx!: AudioContext;
  @Input() gainNode!: GainNode;

  public isPlaying = false;
  public frequency = 55;
  public frequencyNote = 33;
  @Input() bpm = 120;
  @Output() bpmChange = new EventEmitter<number>();
  public division = 1;
  public waveform: OscillatorType = 'sawtooth';
  public synthLevel = 0.2;
  public filterFrequency = 700;
  public lfoDepth = 0;
  public distortion = 0;
  public noteName = 'La1';
  public envelope: EnvParam = { attack: 0.08, decay: 0.18, sustain: 0.65, release: 0.25 };

  public get pulseRate(): number {
    return this.bpm * this.division;
  }

  private oscillator!: OscillatorNode;
  private filter!: BiquadFilterNode;
  private shaper!: WaveShaperNode;
  private level!: GainNode;
  private lfo!: OscillatorNode;
  private lfoDepthGain!: GainNode;
  private isInitialized = false;
  private tapTimes: number[] = [];
  private nextBeatTime = 0;
  private schedulerTimer?: number;

  ngAfterViewInit(): void {
    this.oscillator = this.audioCtx.createOscillator();
    this.filter = this.audioCtx.createBiquadFilter();
    this.shaper = this.audioCtx.createWaveShaper();
    this.level = this.audioCtx.createGain();
    this.lfo = this.audioCtx.createOscillator();
    this.lfoDepthGain = this.audioCtx.createGain();

    this.oscillator.type = this.waveform;
    this.oscillator.frequency.value = this.frequency;
    this.filter.type = 'lowpass';
    this.filter.frequency.value = this.filterFrequency;
    this.filter.Q.value = 1;
    this.level.gain.value = 0;
    this.lfoDepthGain.gain.value = this.lfoDepth;
    this.lfo.connect(this.lfoDepthGain).connect(this.filter.frequency);
    this.oscillator.connect(this.filter).connect(this.shaper).connect(this.level).connect(this.gainNode);
    this.updateLfoRate();
    this.updateDistortion();
    this.oscillator.start();
    this.lfo.start();
    this.isInitialized = true;
  }

  ngOnDestroy(): void {
    if (!this.isInitialized) return;
    this.oscillator.stop();
    this.lfo.stop();
    this.oscillator.disconnect();
    this.filter.disconnect();
    this.shaper.disconnect();
    this.level.disconnect();
    this.lfo.disconnect();
    this.lfoDepthGain.disconnect();
    this.stopBeatScheduler();
  }

  onNoteChange(midiNote: number): void {
    this.frequencyNote = Math.round(midiNote);
    this.frequency = 440 * Math.pow(2, (this.frequencyNote - 69) / 12);
    this.oscillator.frequency.setTargetAtTime(this.frequency, this.audioCtx.currentTime, 0.025);
    this.updateNoteName();
  }

  onBpmChange(value: number): void {
    this.bpm = value;
    this.bpmChange.emit(value);
    this.updateLfoRate();
    if (this.isPlaying) this.startBeatScheduler();
  }

  onDivisionChange(event: Event): void {
    this.division = Number((event.target as HTMLSelectElement).value);
    this.updateLfoRate();
    if (this.isPlaying) this.startBeatScheduler();
  }

  onWaveformChange(event: Event): void {
    this.waveform = (event.target as HTMLSelectElement).value as OscillatorType;
    if (this.isInitialized) this.oscillator.type = this.waveform;
  }

  onLevelChange(value: number): void {
    this.synthLevel = value;
  }

  onEnvelopeChange(envelope: EnvParam): void {
    this.envelope = envelope;
  }

  onFilterChange(value: number): void {
    this.filterFrequency = value;
    this.filter.frequency.setTargetAtTime(value, this.audioCtx.currentTime, 0.025);
  }

  onLfoDepthChange(value: number): void {
    this.lfoDepth = value;
    this.lfoDepthGain.gain.setTargetAtTime(value, this.audioCtx.currentTime, 0.025);
  }

  onDistortionChange(value: number): void {
    this.distortion = value;
    this.updateDistortion();
  }

  togglePlaying(): void {
    this.isPlaying = !this.isPlaying;
    if (this.isPlaying) {
      this.startBeatScheduler();
    } else {
      this.stopBeatScheduler();
      const now = this.audioCtx.currentTime;
      this.level.gain.cancelScheduledValues(now);
      this.level.gain.setTargetAtTime(0, now, 0.025);
    }
  }

  tapTempo(): void {
    const now = performance.now();
    const previous = this.tapTimes[this.tapTimes.length - 1];
    if (previous !== undefined && now - previous > 2000) this.tapTimes = [];
    this.tapTimes.push(now);
    if (this.tapTimes.length > 5) this.tapTimes.shift();

    if (this.tapTimes.length < 2) return;
    const intervals = this.tapTimes.slice(1).map((time, index) => time - this.tapTimes[index]);
    const average = intervals.reduce((sum, interval) => sum + interval, 0) / intervals.length;
    this.onBpmChange(Math.round(Math.min(220, Math.max(40, 60000 / average))));
    this.restartLfoAtBeat();
  }

  private updateLfoRate(): void {
    if (!this.lfo) return;
    // One LFO cycle per selected beat subdivision.
    this.lfo.frequency.setTargetAtTime((this.bpm / 60) * this.division, this.audioCtx.currentTime, 0.025);
  }

  private startBeatScheduler(): void {
    if (!this.isInitialized) return;
    this.stopBeatScheduler();
    const now = this.audioCtx.currentTime;
    this.level.gain.cancelScheduledValues(now);
    this.level.gain.setValueAtTime(0, now);
    this.nextBeatTime = now + 0.05;
    this.schedulerTimer = window.setInterval(() => this.scheduleBeats(), 25);
  }

  private stopBeatScheduler(): void {
    if (this.schedulerTimer !== undefined) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = undefined;
    }
  }

  private scheduleBeats(): void {
    const period = 60 / this.bpm / this.division;
    const horizon = this.audioCtx.currentTime + 0.1;
    while (this.nextBeatTime < horizon) {
      this.scheduleEnvelope(this.nextBeatTime, period);
      this.nextBeatTime += period;
    }
  }

  private scheduleEnvelope(beatTime: number, period: number): void {
    const { attack, decay, sustain, release } = this.envelope;
    const attackDuration = attack * period;
    const decayDuration = decay * period;
    const releaseDuration = release * period;
    const peak = this.synthLevel;
    const sustainLevel = peak * sustain;
    const attackEnd = beatTime + attackDuration;
    const decayEnd = attackEnd + decayDuration;
    const releaseStart = beatTime + period - releaseDuration;
    const gain = this.level.gain;

    // Keep the preceding beat's release ramp: it ends exactly at this beat's
    // start, so canceling events here would remove its ramp endpoint and click.
    gain.setValueAtTime(0, beatTime);
    if (attackDuration > 0) gain.linearRampToValueAtTime(peak, attackEnd);
    else gain.setValueAtTime(peak, attackEnd);
    if (decayDuration > 0) gain.linearRampToValueAtTime(sustainLevel, decayEnd);
    else gain.setValueAtTime(sustainLevel, decayEnd);
    gain.setValueAtTime(sustainLevel, releaseStart);
    if (releaseDuration > 0) gain.linearRampToValueAtTime(0, releaseStart + releaseDuration);
    else gain.setValueAtTime(0, releaseStart);
  }

  private restartLfoAtBeat(): void {
    if (!this.isInitialized) return;
    const previousLfo = this.lfo;
    this.lfo = this.audioCtx.createOscillator();
    this.lfo.connect(this.lfoDepthGain);
    this.updateLfoRate();
    this.lfo.start();
    previousLfo.stop(this.audioCtx.currentTime);
    previousLfo.disconnect();
  }

  private updateDistortion(): void {
    if (!this.shaper) return;
    if (this.distortion === 0) {
      this.shaper.curve = null;
      return;
    }
    const samples = 44100;
    const curve = new Float32Array(samples);
    const amount = this.distortion;
    const normalizer = Math.tanh(amount);
    for (let i = 0; i < samples; i++) {
      const input = (i * 2) / samples - 1;
      curve[i] = Math.tanh(amount * input) / normalizer;
    }
    this.shaper.curve = curve;
    this.shaper.oversample = '4x';
  }

  private updateNoteName(): void {
    const midi = this.frequencyNote;
    const note = ['Do', 'Do♯', 'Ré', 'Ré♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'][midi % 12];
    this.noteName = `${note}${Math.floor(midi / 12) - 1}`;
  }
}
