import { AfterViewInit, Component, EventEmitter, Input, OnDestroy, Output } from '@angular/core';
import { EnvParam } from '../audio-control-osc/audio-control-osc.component';
import { Selectable } from '@shared/models/fieldSet.model';

type StepTrackKind = 'kick' | 'snare' | 'hat' | 'synth' | 'radio';

interface StepTrack {
  id: StepTrackKind;
  name: string;
  pattern: boolean[];
  volume: number;
  muted: boolean;
  frequencyNote: number;
  level: number;
  envelope: EnvParam;
  filterFrequency: number;
  lfoDivision: number;
  lfoRate: number;
  gateSteps: number;
  radioGateUntil?: number;
  lfoDepth: number;
  distortion: number;
  pumpGain?: GainNode;
  channel?: GainNode;
  filter?: BiquadFilterNode;
  shaper?: WaveShaperNode;
  lfo?: OscillatorNode;
  lfoDepthGain?: GainNode;
}

@Component({
  selector: 'app-audio-step-sequencer',
  templateUrl: './audio-step-sequencer.component.html',
  styleUrls: ['./audio-step-sequencer.component.scss']
})
export class AudioStepSequencerComponent implements AfterViewInit, OnDestroy {
  @Input('context') audioCtx!: AudioContext;
  @Input() gainNode!: GainNode;
  @Input() radioGainNode!: GainNode;
  @Input() radioGateNode!: GainNode;
  @Output() bpmChange = new EventEmitter<number>();
  @Output() lfoSync = new EventEmitter<void>();

  @Input() public bpm = 120;
  public numberOfMeasures = 1;
  public readonly stepsPerMeasure = 8;
  public selectedMeasure = 0;
  public selectedMeasureOption = new Selectable('1 mesure', 1);
  public measureOptions = Array.from({ length: 4 }, (_, index) => new Selectable(`${index + 1} ${index === 0 ? 'mesure' : 'mesures'}`, index + 1));
  public selectedTrackIndex = 0;
  public activeMeasure = -1;
  public activeStep = -1;
  public isPlaying = false;
  public stepIndices = Array.from({ length: this.stepsPerMeasure }, (_, index) => index);
  public tracks: StepTrack[] = [
    this.createTrack('kick', 'Kick', [0, 4, 8, 12], 0.8, 31, 0.7, 1200),
    this.createTrack('snare', 'Snare', [2, 6, 10, 14], 0.65, 38, 0.7, 2400),
    this.createTrack('hat', 'Hi-hat', [0, 2, 4, 6, 8, 10, 12, 14], 0.35, 54, 0.7, 7000),
    this.createTrack('synth', 'Synthé', [0, 8], 0.5, 33, 0.7, 900),
    this.createTrack('radio', 'Radio', Array.from({ length: 32 }, (_, index) => index), 1, 33, 0.7, 1200)
  ];

  private noiseBuffer!: AudioBuffer;
  private sequenceStep = 0;
  private nextStepTime = 0;
  private timerId?: number;
  private tapTimes: number[] = [];
  private initialized = false;
  public synthMode: 'continuous' | 'sequence' = 'continuous';
  public pumpEnabled = false;
  public pumpDepth = 0.55;
  public pumpRelease = 0.32;
  private synthVoice?: OscillatorNode;
  private synthVoiceEnvelope?: GainNode;

  get selectedTrack(): StepTrack {
    return this.tracks[this.selectedTrackIndex];
  }

  get pulseRate(): number {
    return this.bpm * (this.stepsPerMeasure / 4);
  }

  ngAfterViewInit(): void {
    this.noiseBuffer = this.createNoiseBuffer();
    for (const track of this.tracks) {
      if (track.id === 'radio') {
        track.channel = this.radioGainNode;
        track.channel.gain.value = track.volume;
        continue;
      }

      track.channel = this.audioCtx.createGain();
      track.channel.gain.value = track.volume;
      track.filter = this.audioCtx.createBiquadFilter();
      track.filter.frequency.value = track.filterFrequency;
      track.filter.Q.value = 1;
      track.shaper = this.audioCtx.createWaveShaper();
      track.channel.connect(this.gainNode);
      if (track.id === 'synth') {
        track.pumpGain = this.audioCtx.createGain();
        track.pumpGain.gain.value = 1;
        track.filter.connect(track.shaper).connect(track.pumpGain).connect(track.channel);
      } else {
        track.filter.connect(track.shaper).connect(track.channel);
      }

      track.lfo = this.audioCtx.createOscillator();
      track.lfo.frequency.value = track.lfoRate;
      track.lfoDepthGain = this.audioCtx.createGain();
      track.lfoDepthGain.gain.value = track.lfoDepth;
      track.lfo.connect(track.lfoDepthGain).connect(track.filter.frequency);
      track.lfo.start();
    }
    this.initialized = true;
  }

  ngOnDestroy(): void {
    this.stopScheduler();
    this.releaseSustainedSynth(this.audioCtx.currentTime);
    for (const track of this.tracks) {
      track.lfo?.stop();
      track.lfo?.disconnect();
      track.lfoDepthGain?.disconnect();
      track.filter?.disconnect();
      track.shaper?.disconnect();
      track.pumpGain?.disconnect();
      if (track.id !== 'radio') track.channel?.disconnect();
    }
    this.radioGateNode.gain.value = 1;
  }

  onBpmChange(value: number): void {
    this.bpm = Math.round(value);
    this.bpmChange.emit(this.bpm);
    for (const track of this.tracks) this.updateLfoRate(track);
    if (this.isPlaying) this.startScheduler();
    else this.lfoSync.emit();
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
  }

  onMeasureSelect(option: Selectable<number>): void {
    if (!option.value) return;
    this.selectedMeasureOption = option;
    this.numberOfMeasures = option.value;
    this.selectedMeasure = Math.min(this.selectedMeasure, this.numberOfMeasures - 1);
    this.clampGateLengths();
    if (this.isPlaying) this.startScheduler();
  }

  selectMeasure(measure: number): void {
    this.selectedMeasure = measure;
  }

  selectTrack(index: number): void {
    this.selectedTrackIndex = index;
  }

  toggleStep(track: StepTrack, step: number): void {
    const index = this.patternIndex(this.selectedMeasure, step);
    track.pattern[index] = !track.pattern[index];
  }

  isStepOn(track: StepTrack, step: number): boolean {
    return track.pattern[this.patternIndex(this.selectedMeasure, step)];
  }

  supportsPitch(track: StepTrack): boolean {
    return track.id === 'kick' || track.id === 'synth';
  }

  supportsSynthLevel(track: StepTrack): boolean {
    return track.id === 'synth';
  }

  supportsProcessing(track: StepTrack): boolean {
    return track.id !== 'radio';
  }

  onVolumeChange(track: StepTrack, value: number): void {
    track.volume = value;
    if (track.channel) track.channel.gain.setTargetAtTime(track.muted ? 0 : value, this.audioCtx.currentTime, 0.01);
  }

  toggleMute(track: StepTrack): void {
    track.muted = !track.muted;
    if (track.id === 'radio') {
      const now = this.audioCtx.currentTime;
      this.radioGateNode.gain.cancelScheduledValues(now);
      this.radioGateNode.gain.setTargetAtTime(0, now, 0.01);
      track.radioGateUntil = undefined;
    } else if (track.channel) {
      track.channel.gain.setTargetAtTime(track.muted ? 0 : track.volume, this.audioCtx.currentTime, 0.01);
    }
  }

  onNoteChange(track: StepTrack, value: number): void {
    track.frequencyNote = Math.round(value);
    if (track.id === 'synth' && this.synthMode === 'continuous' && this.synthVoice) {
      this.synthVoice.frequency.setTargetAtTime(this.frequency(track), this.audioCtx.currentTime, 0.04);
    }
  }

  noteName(track: StepTrack): string {
    const names = ['Do', 'Do♯', 'Ré', 'Ré♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
    return `${names[track.frequencyNote % 12]}${Math.floor(track.frequencyNote / 12) - 1}`;
  }

  noteReadout(track: StepTrack): string {
    return `${this.noteName(track)} · ${this.frequency(track).toFixed(1)} Hz`;
  }

  frequency(track: StepTrack): number {
    return 440 * Math.pow(2, (track.frequencyNote - 69) / 12);
  }

  onLevelChange(track: StepTrack, value: number): void {
    track.level = value;
    if (track.id === 'synth' && this.synthVoiceEnvelope) {
      this.synthVoiceEnvelope.gain.setTargetAtTime(value * track.envelope.sustain, this.audioCtx.currentTime, 0.02);
    }
  }

  onEnvelopeChange(track: StepTrack, envelope: EnvParam): void {
    track.envelope = envelope;
    if (track.id === 'synth' && this.synthVoiceEnvelope) {
      this.synthVoiceEnvelope.gain.setTargetAtTime(track.level * envelope.sustain, this.audioCtx.currentTime, 0.02);
    }
  }

  onFilterChange(track: StepTrack, value: number): void {
    track.filterFrequency = value;
    track.filter?.frequency.setTargetAtTime(value, this.audioCtx.currentTime, 0.025);
  }

  onLfoDivisionChange(track: StepTrack, value: number): void {
    track.lfoDivision = Math.round(value * 4) / 4;
    this.updateLfoRate(track);
    if (this.isPlaying && track.lfo) this.syncTrackLfo(track, this.nextStepTime);
  }

  onGateStepsChange(track: StepTrack, value: number): void {
    track.gateSteps = Math.max(1, Math.min(this.totalSteps, Math.round(value)));
  }

  onSynthModeChange(mode: 'continuous' | 'sequence'): void {
    this.synthMode = mode;
    if (!this.isPlaying) return;
    if (mode === 'continuous') this.startSustainedSynth(this.audioCtx.currentTime + 0.03);
    else this.releaseSustainedSynth(this.audioCtx.currentTime);
  }

  onPumpEnabledChange(enabled: boolean): void {
    this.pumpEnabled = enabled;
    if (!enabled) {
      const pump = this.tracks.find(track => track.id === 'synth')?.pumpGain?.gain;
      if (pump) {
        const now = this.audioCtx.currentTime;
        pump.cancelScheduledValues(now);
        pump.setTargetAtTime(1, now, 0.02);
      }
    }
  }

  onLfoDepthChange(track: StepTrack, value: number): void {
    track.lfoDepth = value;
    track.lfoDepthGain?.gain.setTargetAtTime(value, this.audioCtx.currentTime, 0.025);
  }

  lfoDivisionName(track: StepTrack): string {
    const names: Record<number, string> = { 0.25: 'Ronde', 0.5: 'Blanche', 1: 'Noire', 2: 'Croche', 4: 'Double croche' };
    return names[track.lfoDivision] ?? `${track.lfoDivision}×`;
  }

  onDistortionChange(track: StepTrack, value: number): void {
    track.distortion = value;
    if (!track.shaper) return;
    if (value === 0) {
      track.shaper.curve = null;
      return;
    }
    const curve = new Float32Array(44100);
    const normalizer = Math.tanh(value);
    for (let index = 0; index < curve.length; index++) {
      const sample = (index * 2) / curve.length - 1;
      curve[index] = Math.tanh(value * sample) / normalizer;
    }
    track.shaper.curve = curve;
    track.shaper.oversample = '4x';
  }

  togglePlayback(): void {
    if (this.isPlaying) {
      this.isPlaying = false;
      this.stopScheduler();
      const now = this.audioCtx.currentTime;
      this.radioGateNode.gain.cancelScheduledValues(now);
      this.radioGateNode.gain.setTargetAtTime(1, now, 0.01);
      this.tracks.find(track => track.id === 'radio')!.radioGateUntil = undefined;
      this.releaseSustainedSynth(now);
      this.activeMeasure = -1;
      this.activeStep = -1;
      return;
    }
    this.isPlaying = true;
    void this.audioCtx.resume();
    this.startScheduler();
  }

  private startScheduler(): void {
    if (!this.initialized) return;
    this.stopScheduler();
    const now = this.audioCtx.currentTime;
    this.radioGateNode.gain.cancelScheduledValues(now);
    this.radioGateNode.gain.setValueAtTime(1, now);
    this.sequenceStep = 0;
    this.nextStepTime = now + 0.05;
    if (this.synthMode === 'continuous') this.startSustainedSynth(this.nextStepTime);
    for (const track of this.tracks) this.syncTrackLfo(track, this.nextStepTime);
    this.lfoSync.emit();
    this.schedulerTick();
    this.timerId = window.setInterval(() => this.schedulerTick(), 20);
  }

  private stopScheduler(): void {
    if (this.timerId !== undefined) {
      window.clearInterval(this.timerId);
      this.timerId = undefined;
    }
  }

  private schedulerTick(): void {
    const stepDuration = (60 / this.bpm) * (4 / this.stepsPerMeasure);
    const horizon = this.audioCtx.currentTime + 0.1;
    const totalSteps = this.numberOfMeasures * this.stepsPerMeasure;
    while (this.nextStepTime < horizon) {
      const measure = Math.floor(this.sequenceStep / this.stepsPerMeasure);
      const step = this.sequenceStep % this.stepsPerMeasure;
      this.activeMeasure = measure;
      this.activeStep = step;

      for (const track of this.tracks) {
        const patternStep = this.patternIndex(measure, step);
        const shouldPlay = track.pattern[patternStep] && !track.muted;
        if (track.id === 'radio') {
          if (shouldPlay) this.triggerRadioGate(track, this.nextStepTime, stepDuration);
          else if ((track.radioGateUntil ?? 0) <= this.nextStepTime) {
            this.radioGateNode.gain.setValueAtTime(0, this.nextStepTime);
            track.radioGateUntil = this.nextStepTime;
          }
        } else if (shouldPlay && (track.id !== 'synth' || this.synthMode === 'sequence')) {
          this.triggerTrack(track, this.nextStepTime, stepDuration);
        }
        if (track.id === 'kick' && shouldPlay && this.pumpEnabled) this.pumpSynth(this.nextStepTime);
      }

      this.sequenceStep = (this.sequenceStep + 1) % totalSteps;
      this.nextStepTime += stepDuration;
    }
    this.selectedMeasure = this.activeMeasure < 0 ? 0 : this.activeMeasure;
  }

  private patternIndex(measure: number, step: number): number {
    return measure * 8 + step * (8 / this.stepsPerMeasure);
  }

  get totalSteps(): number {
    return this.numberOfMeasures * this.stepsPerMeasure;
  }

  private clampGateLengths(): void {
    for (const track of this.tracks) track.gateSteps = Math.min(track.gateSteps, this.totalSteps);
  }

  private updateLfoRate(track: StepTrack): void {
    track.lfoRate = (this.bpm / 60) * track.lfoDivision;
    if (track.lfo) track.lfo.frequency.setTargetAtTime(track.lfoRate, this.audioCtx.currentTime, 0.025);
  }

  private syncTrackLfo(track: StepTrack, time: number): void {
    if (!track.filter || !track.lfoDepthGain) return;
    const previousLfo = track.lfo;
    if (previousLfo) {
      previousLfo.onended = () => previousLfo.disconnect();
      previousLfo.stop(time);
    }
    const oscillator = this.audioCtx.createOscillator();
    oscillator.frequency.value = track.lfoRate;
    oscillator.connect(track.lfoDepthGain).connect(track.filter.frequency);
    oscillator.start(time);
    track.lfo = oscillator;
  }

  private triggerRadioGate(track: StepTrack, time: number, stepDuration: number): void {
    const gateDuration = stepDuration * track.gateSteps;
    const gain = this.radioGateNode.gain;
    const previousEnd = track.radioGateUntil ?? 0;
    const releaseDuration = Math.min(track.envelope.release * stepDuration, gateDuration);
    const sustain = track.envelope.sustain;
    if (previousEnd > time) {
      gain.cancelScheduledValues(time);
      gain.setValueAtTime(sustain, Math.max(time, time + gateDuration - releaseDuration));
      if (releaseDuration > 0) gain.linearRampToValueAtTime(0, time + gateDuration);
      else gain.setValueAtTime(0, time + gateDuration);
    } else {
      this.scheduleEnvelope(gain, time, gateDuration, stepDuration, track.envelope);
    }
    track.radioGateUntil = time + gateDuration;
  }

  private triggerTrack(track: StepTrack, time: number, stepDuration: number): void {
    const gateDuration = stepDuration * track.gateSteps;
    switch (track.id) {
      case 'kick': this.triggerKick(track, time, stepDuration, gateDuration); break;
      case 'snare': this.triggerNoise(track, time, stepDuration, gateDuration, 1500); break;
      case 'hat': this.triggerNoise(track, time, stepDuration, gateDuration, 7000); break;
      case 'synth': this.triggerSynth(track, time, stepDuration, gateDuration); break;
    }
  }

  private triggerKick(track: StepTrack, time: number, stepDuration: number, gateDuration: number): void {
    const oscillator = this.audioCtx.createOscillator();
    const envelope = this.audioCtx.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(this.frequency(track) * 3, time);
    oscillator.frequency.exponentialRampToValueAtTime(this.frequency(track), time + Math.min(0.13, stepDuration * 0.45));
    this.scheduleEnvelope(envelope.gain, time, gateDuration, stepDuration, track.envelope, 0.9);
    oscillator.connect(envelope).connect(track.filter!);
    oscillator.start(time);
    oscillator.stop(time + gateDuration);
    oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
  }

  private pumpSynth(time: number): void {
    const pump = this.tracks.find(track => track.id === 'synth')?.pumpGain?.gain;
    if (!pump) return;
    const dip = Math.max(0.05, 1 - this.pumpDepth);
    const release = Math.max(0.03, this.pumpRelease);
    pump.cancelAndHoldAtTime(time);
    pump.linearRampToValueAtTime(dip, time + 0.008);
    pump.linearRampToValueAtTime(1, time + release);
  }

  private startSustainedSynth(time: number): void {
    if (this.synthVoice) this.releaseSustainedSynth(time);
    const track = this.tracks.find(item => item.id === 'synth')!;
    const oscillator = this.audioCtx.createOscillator();
    const envelope = this.audioCtx.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(this.frequency(track), time);
    envelope.gain.setValueAtTime(0, time);
    const stepDuration = (60 / this.bpm) * (4 / this.stepsPerMeasure);
    const attackDuration = Math.max(0.005, track.envelope.attack * stepDuration);
    const decayDuration = track.envelope.decay * stepDuration;
    const peak = track.level;
    const sustain = peak * track.envelope.sustain;
    envelope.gain.linearRampToValueAtTime(peak, time + attackDuration);
    envelope.gain.linearRampToValueAtTime(sustain, time + attackDuration + decayDuration);
    oscillator.connect(envelope).connect(track.filter!);
    oscillator.start(time);
    this.synthVoice = oscillator;
    this.synthVoiceEnvelope = envelope;
    oscillator.onended = () => {
      oscillator.disconnect();
      envelope.disconnect();
      if (this.synthVoice === oscillator) {
        this.synthVoice = undefined;
        this.synthVoiceEnvelope = undefined;
      }
    };
  }

  private releaseSustainedSynth(time: number): void {
    const oscillator = this.synthVoice;
    const envelope = this.synthVoiceEnvelope;
    if (!oscillator || !envelope) return;
    const track = this.tracks.find(item => item.id === 'synth')!;
    const stepDuration = (60 / this.bpm) * (4 / this.stepsPerMeasure);
    const releaseDuration = Math.max(0.025, track.envelope.release * stepDuration);
    envelope.gain.cancelAndHoldAtTime(time);
    envelope.gain.linearRampToValueAtTime(0, time + releaseDuration);
    oscillator.stop(time + releaseDuration);
    this.synthVoice = undefined;
    this.synthVoiceEnvelope = undefined;
  }

  private triggerNoise(track: StepTrack, time: number, stepDuration: number, gateDuration: number, cutoff: number): void {
    const source = this.audioCtx.createBufferSource();
    const filter = this.audioCtx.createBiquadFilter();
    const envelope = this.audioCtx.createGain();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    filter.type = 'highpass';
    filter.frequency.value = cutoff;
    this.scheduleEnvelope(envelope.gain, time, gateDuration, stepDuration, track.envelope, track.id === 'hat' ? 0.32 : 0.65);
    source.connect(filter).connect(envelope).connect(track.filter!);
    source.start(time);
    source.stop(time + gateDuration);
    source.onended = () => { source.disconnect(); filter.disconnect(); envelope.disconnect(); };
  }

  private triggerSynth(track: StepTrack, time: number, stepDuration: number, gateDuration: number): void {
    const oscillator = this.audioCtx.createOscillator();
    const envelope = this.audioCtx.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.value = this.frequency(track);
    this.scheduleEnvelope(envelope.gain, time, gateDuration, stepDuration, track.envelope, track.level);
    oscillator.connect(envelope).connect(track.filter!);
    oscillator.start(time);
    oscillator.stop(time + gateDuration);
    oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
  }

  private scheduleEnvelope(gain: AudioParam, time: number, duration: number, stepDuration: number, envelope: EnvParam, peak = 1): void {
    const attackDuration = envelope.attack * stepDuration;
    const decayDuration = envelope.decay * stepDuration;
    const releaseDuration = Math.min(envelope.release * stepDuration, duration);
    const attackEnd = time + attackDuration;
    const decayEnd = attackEnd + decayDuration;
    const releaseStart = time + duration - releaseDuration;
    const sustainLevel = peak * envelope.sustain;

    gain.setValueAtTime(0, time);
    if (attackDuration > 0) gain.linearRampToValueAtTime(peak, attackEnd);
    else gain.setValueAtTime(peak, attackEnd);
    if (decayDuration > 0) gain.linearRampToValueAtTime(sustainLevel, decayEnd);
    else gain.setValueAtTime(sustainLevel, decayEnd);
    gain.setValueAtTime(sustainLevel, releaseStart);
    if (releaseDuration > 0) gain.linearRampToValueAtTime(0, releaseStart + releaseDuration);
    else gain.setValueAtTime(0, releaseStart);
  }

  private createNoiseBuffer(): AudioBuffer {
    const buffer = this.audioCtx.createBuffer(1, this.audioCtx.sampleRate, this.audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < data.length; index++) data[index] = Math.random() * 2 - 1;
    return buffer;
  }

  private createTrack(id: StepTrackKind, name: string, active: number[], volume: number, frequencyNote: number, level: number, filterFrequency: number): StepTrack {
    const defaultEnvelope: Record<StepTrackKind, EnvParam> = {
      kick: { attack: 0.01, decay: 0.2, sustain: 0.08, release: 0.18 },
      snare: { attack: 0.01, decay: 0.12, sustain: 0.12, release: 0.18 },
      hat: { attack: 0.01, decay: 0.08, sustain: 0.04, release: 0.1 },
      synth: { attack: 0.08, decay: 0.18, sustain: 0.55, release: 0.25 },
      radio: { attack: 0.08, decay: 0.18, sustain: 0.55, release: 0.25 }
    };
    return {
      id,
      name,
      pattern: Array.from({ length: 32 }, (_, index) => active.includes(index)),
      volume,
      muted: false,
      frequencyNote,
      level,
      envelope: defaultEnvelope[id],
      filterFrequency,
      lfoRate: 2,
      lfoDivision: 1,
      gateSteps: 1,
      lfoDepth: 0,
      distortion: 0
    };
  }
}
