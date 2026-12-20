import { Component, OnInit } from '@angular/core';
import { AudioVolumeService, EffectPersistService } from '@features/radio/services/audio.observable.service';
import { DestroyService } from '@shared/services/destroy.service';
import { IsMobileService, RightBarIsOpenedService } from '@shared/services/shared.observable.service';
import { combineLatest, takeUntil } from 'rxjs';

@Component({
  selector: 'app-audio-handler',
  templateUrl: './audio-handler.component.html',
  styleUrls: ['./audio-handler.component.scss']
})
export class AudioHandlerComponent implements OnInit {
  public audioCtx!: AudioContext;
  public gainNode!: GainNode;
  public radioGainNode!: GainNode;
  public radioGateNode!: GainNode;
  public bpm = 120;
  public padLfoDivision = 1;
  public lfoSyncToken = 0;
  public effectList: string[] = ['highpass', 'lowpass', 'bandpass', 'tremolo', 'Reverb', 'Delay'];
  public effectSelected: string = this.effectList[0];
  public lfoDepth = 0;
  public isPersist: boolean = false;
  public isMobile!: boolean;
  public isLoading!: boolean;

  public get isFilterEffectSelected(): boolean {
    return ['highpass', 'lowpass', 'bandpass'].includes(this.effectSelected);
  }

  public get padLfoRate(): number {
    return (this.bpm / 60) * this.padLfoDivision;
  }

  constructor(
    private volumeService: AudioVolumeService,
    private persistService: EffectPersistService,
    private isMobileService: IsMobileService,
    private rightBarIsOpenedService: RightBarIsOpenedService,
    private destroy$: DestroyService
  ) {}

  ngOnInit(): void {
    this.isLoading = true;
    this.audioCtx = new AudioContext();
    this.gainNode = new GainNode(this.audioCtx);
    this.radioGainNode = new GainNode(this.audioCtx);
    this.radioGateNode = new GainNode(this.audioCtx);
    combineLatest([
      this.volumeService.get$,
      this.persistService.get$,
      this.isMobileService.get$,
      this.rightBarIsOpenedService.get$
    ])
      .pipe(takeUntil(this.destroy$))
      .subscribe(values => {
        this.gainNode.gain.value = values[0];
        this.isPersist = values[1];
        this.isMobile = values[2]!;
        if (values[3]) this.audioCtx.resume();
        this.isLoading = false;
      });
  }

  onGainChange(value: number): void {
    this.volumeService.set$(value);
  }

  onBpmChange(value: number): void {
    this.bpm = value;
  }

  onLfoSync(): void {
    this.lfoSyncToken++;
  }

  onPadLfoDivisionChange(value: number): void {
    this.padLfoDivision = Math.round(value * 4) / 4;
    this.lfoSyncToken++;
  }

  get padLfoDivisionName(): string {
    const names: Record<number, string> = { 0.25: 'Ronde', 0.5: 'Blanche', 1: 'Noire', 2: 'Croche', 4: 'Double croche' };
    return names[this.padLfoDivision] ?? `${this.padLfoDivision}×`;
  }

  onSelectEffect(effectSelected: string) {
    this.effectSelected = effectSelected;
    this.onPersistChange(false);
  }

  onPersistChange(event: boolean): void {
    this.isPersist = event;
    this.persistService.set$(this.isPersist);
  }
}
