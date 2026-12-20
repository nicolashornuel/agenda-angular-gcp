import { Component, Input, OnDestroy } from '@angular/core';
import { AudioNodeSource } from '@features/radio/abstracts/audioDirective.abstract';

@Component({
  selector: 'app-audio-node-distortion',
  templateUrl: './audio-node-distortion.component.html',
  styleUrls: ['./audio-node-distortion.component.scss']
})
export class AudioNodeDistortionComponent extends AudioNodeSource implements OnDestroy {
  @Input() radioGainNode!: GainNode;
  
  public currentValue: number = 0;
  private distortion!: WaveShaperNode; //curve OverSampleType = "2x" | "4x" | "none";

  protected override initNode(): void {
    this.distortion = new WaveShaperNode(this.audioCtx);
  }

  protected override connectNode(): void {
    this.radioGainNode.disconnect(this.gainNode);
    this.radioGainNode.connect(this.distortion).connect(this.gainNode);
  }

  ngOnDestroy(): void {
    this.radioGainNode.disconnect(this.distortion);
    this.radioGainNode.connect(this.gainNode);
    this.distortion.disconnect();
  }

  onPotChange(value: number): void {
      this.distortion.curve = this.generateDistortion(value);
  }

  // https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/createWaveShaper#examples
  private generateDistortion(k: number) {
    const n_samples = 44100;
    const curve = new Float32Array(n_samples);
    const deg = Math.PI / 180;
    for (let i = 0; i < n_samples; i++) {
      const x = (i * 2) / n_samples - 1;
      curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
    }
    return curve;
  }

}
