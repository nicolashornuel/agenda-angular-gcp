import { AfterViewInit, Component, ElementRef, EventEmitter, Input, OnChanges, Output, SimpleChanges, ViewChild } from '@angular/core';

export interface EnvParam {
  attack: number;
  decay: number;
  sustain: number;
  release: number;
}

@Component({
  selector: 'app-audio-control-osc',
  templateUrl: './audio-control-osc.component.html',
  styleUrls: ['./audio-control-osc.component.scss']
})
export class AudioControlOscComponent implements AfterViewInit, OnChanges {
  @Input() envParam: EnvParam = { attack: 0.08, decay: 0.18, sustain: 0.65, release: 0.25 };
  @Input() disabled = false;
  @Output() envParamChange = new EventEmitter<EnvParam>();
  @ViewChild('canvas') canvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('scalling') scalling!: ElementRef<HTMLCanvasElement>;

  public readonly width = 240;
  public readonly height = 130;
  private readonly margin = 10;
  private readonly color = '#00d68f';
  private canvasCtx!: CanvasRenderingContext2D;

  ngAfterViewInit(): void {
    this.canvas.nativeElement.width = this.width;
    this.canvas.nativeElement.height = this.height;
    this.scalling.nativeElement.width = this.width;
    this.scalling.nativeElement.height = this.height;
    this.canvasCtx = this.canvas.nativeElement.getContext('2d')!;
    this.drawScale();
    this.drawEnvelope();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['envParam'] && this.canvasCtx) this.drawEnvelope();
  }

  setParameter(parameter: keyof EnvParam, value: number): void {
    this.envParam = { ...this.envParam, [parameter]: value };
    this.drawEnvelope();
    this.envParamChange.emit(this.envParam);
  }

  private drawScale(): void {
    const ctx = this.scalling.nativeElement.getContext('2d')!;
    ctx.strokeStyle = `${this.color}55`;
    ctx.lineWidth = 1;
    for (let x = 0; x < this.width; x += 10) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
      ctx.stroke();
    }
    for (let y = 0; y < this.height; y += 10) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
      ctx.stroke();
    }
  }

  private drawEnvelope(): void {
    if (!this.canvasCtx) return;
    const ctx = this.canvasCtx;
    const { attack, decay, sustain, release } = this.envParam;
    const span = this.width - 2 * this.margin;
    const bottom = this.height - this.margin;
    const peak = this.margin;
    const sustainY = bottom - sustain * (bottom - peak);
    const attackX = this.margin + attack * span;
    const decayX = attackX + decay * span;
    const releaseX = this.width - this.margin - release * span;

    ctx.clearRect(0, 0, this.width, this.height);
    ctx.strokeStyle = this.color;
    ctx.fillStyle = this.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(this.margin, bottom);
    ctx.lineTo(attackX, peak);
    ctx.lineTo(decayX, sustainY);
    ctx.lineTo(releaseX, sustainY);
    ctx.lineTo(this.width - this.margin, bottom);
    ctx.stroke();

    for (const point of [{ x: attackX, y: peak }, { x: decayX, y: sustainY }, { x: releaseX, y: sustainY }]) {
      ctx.beginPath();
      ctx.arc(point.x, point.y, 3, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
}
