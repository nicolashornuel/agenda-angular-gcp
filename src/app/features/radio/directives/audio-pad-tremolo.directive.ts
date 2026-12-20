import { Directive } from '@angular/core';
import { AudioNodePad, PadParam, Position } from '../abstracts/audioDirective.abstract';

@Directive({ selector: '[audioPadTremolo]' })
export class AudioPadTremoloDirective extends AudioNodePad {
  private oscillator!: OscillatorNode;
  private depth!: GainNode;
  private connected = false;
  override padParam: PadParam = {
    libelleX: 'speed (Hz)',
    libelleY: 'depth',
    isPersist: false,
    onEventStart: () => this.connectNode(),
    onEventMove: ({ x, y }: Position) => {
      this.oscillator.frequency.setTargetAtTime(this.normalizeValueFromX(x, 0.5, 12), this.audioCtx.currentTime, 0.02);
      this.depth.gain.setTargetAtTime(this.normalizeValueFromY(y, 0, 0.8), this.audioCtx.currentTime, 0.02);
    },
    onEventEnd: () => { if (!this.padParam.isPersist) this.disconnectNode(); }
  };

  override initNode(): void {
    this.oscillator = this.audioCtx.createOscillator();
    this.oscillator.type = 'sine';
    this.oscillator.frequency.value = 4;
    this.depth = this.audioCtx.createGain();
    this.depth.gain.value = 0;
    this.oscillator.connect(this.depth);
    this.oscillator.start();
  }

  override connectNode(): void {
    if (this.connected) return;
    this.depth.connect(this.gainNode.gain);
    this.connected = true;
  }

  override disconnectNode(): void {
    if (!this.connected) return;
    this.depth.disconnect();
    this.connected = false;
  }

  override ngOnDestroy(): void {
    this.disconnectNode();
    this.oscillator?.stop();
    this.oscillator?.disconnect();
  }
}
