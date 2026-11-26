import { glassColor } from '../ui/glass';
import { nightPalette, type Mood } from '../render/mood';

export const GAME_NAME = 'VR GYM';
export const wordmarkTracking=-.085;
export const ink = glassColor;
const horizons:Record<string,string> = {
  classic:'#8abbff', abyss:'#2879ba', aurora:'#bab1ff', blossom:'#c2a8ed',
  dreamwood:'#79b6f3', neogym:'#77a3cb', rooftop:'#5692df',
  ruins:'#dfbc92', threemoons:'#b9c3e7',
};
export const horizonColor = (environment: string) => horizons[environment] ?? nightPalette(environment).horizon;
const daylightVenues=new Set(['classic','lake','coast','isles','autumn','neogym']);
export const brightStage=(environment:string,mood:Mood)=>mood==='day'&&daylightVenues.has(environment);
export const timing = {
  opening: 3.8, returning: 2, horizon: .19, ignition: .42, logo: .65, greeting: .82,
  fold: .22, unfold: .22, stagger: .035, fade: .42, title: 1.2, retryTitle: 1.2, retryFade:.26, retryReveal:.56, reveal: .68,
  finish: 2, score: 1.45, rank: 1.6, calories: 2.18, best: 3.65, results: 4.5,
  pause: .22, resumeBeats: 2, exit: .5, previewFade: .4, inputRelease:.32,
};
export const stageRing = { radius: 4.97, width: .056, z: 1.5, segments: 96 };
export const audioTuning = { kick: .23, whoosh: .13, rise: .095, tick: .08, reward: .105, music: .57, cutoff: 420 };


export function countInUnit(bpm:number){
  const beat=60/bpm;
  return beat<.5?2*beat:beat;
}
