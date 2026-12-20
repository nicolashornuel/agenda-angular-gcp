import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedModule } from '@shared/shared.module';
import { GraphQLModule } from './graphql.module';
import { AudioHandlerComponent } from './components/audio-handler/audio-handler.component';
import { AudioControlPadComponent } from './components/audio-control-pad/audio-control-pad.component';
import { AudioControlPotComponent } from './components/audio-control-pot/audio-control-pot.component';
import { AudioControlEquComponent } from './components/audio-control-equ/audio-control-equ.component';
import { TruncateFreqPipe } from './pipes/truncate-freq.pipe';
import { AudioNodeDistortionComponent } from './components/audio-node-distortion/audio-node-distortion.component';
import { AudioNodeRadioComponent } from './components/audio-node-radio/audio-node-radio.component';
import { AudioNodeSynthComponent } from './components/audio-node-synth/audio-node-synth.component';
import { AudioStepSequencerComponent } from './components/audio-step-sequencer/audio-step-sequencer.component';
import { RadioHistoryComponent } from './components/radio-history/radio-history.component';
import { AudioNodeAnalyserComponent } from './components/audio-node-analyser/audio-node-analyser.component';
import { AudioAnalyserBarsDirective } from './directives/audio-analyser-bars.directive';
import { AudioAnalyserWaveDirective } from './directives/audio-analyser-wave.directive';
import { AudioPadDelayDirective } from './directives/audio-pad-delay.directive';
import { AudioPadFilterDirective } from './directives/audio-pad-filter.directive';
import { AudioPadReverbDirective } from './directives/audio-pad-reverb.directive';
import { AudioPadTremoloDirective } from './directives/audio-pad-tremolo.directive';
import { AudioAnalyserParticleDirective } from './directives/audio-analyser-particle.directive';
import { AudioControlOscComponent } from './components/audio-control-osc/audio-control-osc.component';
import {
  AudioVolumeService,
  EffectPersistService,
  RadioPlayingService,
  SourceAudioService,
  StationRadioService
} from './services/audio.observable.service';
import { AudioEqualizerService } from './services/audio.firestore.service';
import { CanvasService } from './services/canvas.service';
import { RadioTransformService } from './services/radio-transform.service';
import { RadioService } from './services/radio.service';

const RadioElements = [
  AudioHandlerComponent,
  AudioControlPadComponent,
  AudioControlPotComponent,
  AudioControlEquComponent,
  AudioControlOscComponent,
  TruncateFreqPipe,
  AudioNodeDistortionComponent,
  AudioNodeRadioComponent,
  AudioNodeSynthComponent,
  AudioStepSequencerComponent,
  RadioHistoryComponent,
  AudioPadFilterDirective,
  AudioPadReverbDirective,
  AudioPadTremoloDirective,
  AudioPadDelayDirective,
  AudioNodeAnalyserComponent,
  AudioAnalyserBarsDirective,
  AudioAnalyserWaveDirective,
  AudioAnalyserParticleDirective
];
@NgModule({
  declarations: RadioElements,
  imports: [CommonModule, SharedModule, GraphQLModule],
  exports: RadioElements,
  providers: [
    AudioEqualizerService,
    AudioVolumeService,
    EffectPersistService,
    SourceAudioService,
    StationRadioService,
    RadioPlayingService,
    CanvasService,
    RadioTransformService,
    RadioService
  ]
})
export class RadioModule {}
