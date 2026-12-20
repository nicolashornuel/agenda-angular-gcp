import { Directive, Input, OnDestroy } from '@angular/core';
import { AudioNodePad, PAD_MAX, PadParam, Position } from '../abstracts/audioDirective.abstract';

@Directive({
  selector: '[audioPadFilter]'
})
export class AudioPadFilterDirective extends AudioNodePad implements OnDestroy {
  @Input() type!: BiquadFilterType;
  @Input() radioGateNode!: GainNode;
  @Input() set lfoRate(value: number) {
    this.lfoRateValue = value;
    if (this.lfo) this.lfo.frequency.setTargetAtTime(value, this.audioCtx.currentTime, 0.02);
  }
  @Input() set lfoDepth(value: number) {
    this.lfoDepthValue = value;
    if (this.lfoDepthGain) this.lfoDepthGain.gain.setTargetAtTime(value, this.audioCtx.currentTime, 0.02);
  }
  @Input() set lfoSyncToken(value: number) {
    if (value === this.syncToken) return;
    this.syncToken = value;
    if (this.lfo) this.restartLfoPhase();
  }
  private filterNode!: BiquadFilterNode;
  private lfo!: OscillatorNode;
  private lfoDepthGain!: GainNode;
  private lfoRateValue = 2;
  private lfoDepthValue = 0;
  private syncToken = 0;
  private connected = false;
  private readonly Q_MAX = 100; // FLOAT32_MAX = 3.4028234663852886e+38;
  private readonly Q_DEFAULT = 1;
  private readonly FREQUENCY_MAX = 8000; // 24000
  private readonly FREQUENCY_DEFAULT = 350;

  override padParam: PadParam = {
    libelleX: 'frequency',
    libelleY: 'Q factor',
    isPersist: false,
    onEventStart: () => {
      this.filterNode.type = this.type;
      this.connectNode();
    },
    onEventMove: (position: Position) => {
      const frequency = (position.x / PAD_MAX) * this.FREQUENCY_MAX;
      const q = (this.Q_MAX * (PAD_MAX - 2 * position.y)) / PAD_MAX;
      this.filterNode.frequency.value = frequency;
      this.filterNode.Q.value = q;
    },
    onEventEnd: () => { if (!this.padParam.isPersist) this.disconnectNode(); }
  };


  override initNode(): void {
    this.filterNode = this.audioCtx.createBiquadFilter();
    this.lfo = this.audioCtx.createOscillator();
    this.lfo.frequency.value = this.lfoRateValue;
    this.lfoDepthGain = this.audioCtx.createGain();
    this.lfoDepthGain.gain.value = this.lfoDepthValue;
    this.lfo.connect(this.lfoDepthGain).connect(this.filterNode.frequency);
    this.lfo.start();
  }

  override connectNode(): void {
    if (this.connected) return;
    // Remove the dry path while the filter is active so the unfiltered signal
    // does not mask the filter's response.
    this.sourceNode.disconnect(this.radioGateNode);
    this.sourceNode.connect(this.filterNode).connect(this.radioGateNode);
    this.connected = true;
  }

  override disconnectNode(): void {
    if (!this.filterNode) return;
    this.filterNode.disconnect();
    if (this.connected) this.sourceNode.connect(this.radioGateNode);
    this.connected = false;
    this.filterNode.frequency.value = this.FREQUENCY_DEFAULT;
    this.filterNode.Q.value = this.Q_DEFAULT;
  }

  override ngOnDestroy(): void {
    super.ngOnDestroy();
    this.lfo?.stop();
    this.lfo?.disconnect();
    this.lfoDepthGain?.disconnect();
  }

  private restartLfoPhase(): void {
    const previousLfo = this.lfo;
    this.lfo = this.audioCtx.createOscillator();
    this.lfo.frequency.value = this.lfoRateValue;
    this.lfo.connect(this.lfoDepthGain);
    this.lfo.start();
    previousLfo.stop(this.audioCtx.currentTime);
    previousLfo.disconnect();
  }
}
