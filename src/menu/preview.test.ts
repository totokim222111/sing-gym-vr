import { expect, it, vi } from 'vitest';
import { PREVIEW_LENGTH, SongPreview } from './preview';

class FakeAudio {
  src = '';
  volume = 0;
  preload = '';
  paused = true;
  ended = false;
  seeking = false;
  readyState = 2;
  duration = 100;
  currentTime = 0;
  error: {code:number} | null = null;
  play = vi.fn(async () => { this.paused = false; });
  pause() { this.paused = true; }
  removeAttribute() { this.src = ''; }
  load() { this.currentTime = 0; }
}

function setup() {
  const media:FakeAudio[] = [];
  let time=0;
  const preview=new SongPreview(()=>{
    const audio=new FakeAudio();
    media.push(audio);
    return audio as unknown as HTMLAudioElement;
  },()=>time);
  return {preview,media,tick:(at:number)=>{time=at;preview.update();}};
}

it('debounces selection and seeks the latest song before fading in',()=>{
  const {preview,media:[first],tick}=setup();
  preview.queue('one','/a.mp3',20);
  tick(.20);
  preview.queue('two','/b.mp3',40);
  tick(.49);
  expect(first.play).not.toHaveBeenCalled();
  tick(.51);
  expect(first.play).toHaveBeenCalledTimes(1);
  expect(first.src).toBe('/b.mp3');
  expect(first.currentTime).toBe(40);
  expect(first.volume).toBe(0);
  tick(.71);
  expect(first.volume).toBeCloseTo(.55/2);
  tick(.92);
  expect(first.volume).toBeCloseTo(.55);
});

it('waits for the switched stream before cross-fading and scales both voices once',()=>{
  const {preview,media:[old,incoming],tick}=setup();
  preview.volumeScale=.64;
  preview.voiceScale=.5;
  preview.queue('one','/a.mp3',20);
  tick(.30);
  tick(.72);
  preview.queue('two','/b.mp3',40);
  incoming.readyState=0;
  tick(1.03);
  expect(old.volume).toBeCloseTo(.55*.64*.5);
  expect(incoming.volume).toBe(0);
  incoming.readyState=2;
  tick(1.2);
  tick(1.4);
  expect(incoming.volume).toBeCloseTo(.55*.64*.5/2);
  expect(old.volume).toBeCloseTo(incoming.volume);
  tick(1.61);
  expect(old.paused).toBe(true);
  expect(old.src).toBe('');
  expect(incoming.volume).toBeCloseTo(.55*.64*.5);
});

it('keeps the original stream if the player reselects it during buffering',()=>{
  const {preview,media:[old,incoming],tick}=setup();
  preview.queue('one','/a.mp3',20);
  tick(.3);
  tick(.71);
  incoming.readyState=0;
  preview.queue('two','/b.mp3',40);
  tick(1.05);
  old.currentTime=21;
  preview.queue('one','/a.mp3',20);
  tick(1.4);
  expect(incoming.paused).toBe(true);
  expect(preview.songId).toBe('one');
  expect(old.play).toHaveBeenCalledTimes(1);
  expect(old.currentTime).toBe(21);
  expect(old.volume).toBeCloseTo(.55);
});

it('toggles off with a fade, restarts on the same song, and stops at the excerpt end',()=>{
  const {preview,media,tick}=setup();
  preview.queue('one','/a.mp3',20);
  tick(.3);
  tick(.71);
  expect(preview.songId).toBe('one');
  preview.stop();
  expect(preview.songId).toBeUndefined();
  tick(.91);
  expect(media[0].volume).toBeCloseTo(.55/2);
  tick(1.12);
  expect(preview.engaged).toBe(false);
  preview.queue('one','/a.mp3',20);
  tick(1.43);
  tick(1.84);
  media[0].currentTime=20+PREVIEW_LENGTH-.2;
  tick(2);
  expect(media[0].volume).toBeCloseTo(.55/2);
  media[0].currentTime=20+PREVIEW_LENGTH;
  tick(2.2);
  expect(preview.songId).toBeUndefined();
  expect(media[0].play).toHaveBeenCalledTimes(2);
});

it('cancels queued work on leaving and immediately clears both streams before countdown',()=>{
  const {preview,media,tick}=setup();
  preview.queue('one','/a.mp3',20);
  preview.stop();
  tick(.4);
  expect(media[0].play).not.toHaveBeenCalled();
  preview.queue('one','/a.mp3',20);
  tick(.71);
  tick(1.12);
  preview.queue('two','/b.mp3',40);
  tick(1.43);
  expect(media.every(audio=>!audio.paused)).toBe(true);
  preview.stop(true);
  expect(preview.engaged).toBe(false);
  expect(media.every(audio=>audio.paused&&!audio.src&&audio.volume===0)).toBe(true);
});

it('retries a blocked stream on unlock, with silence at a zero music setting',async()=>{
  const {preview,media:[first],tick}=setup();
  first.play.mockRejectedValueOnce(new DOMException('blocked','NotAllowedError'));
  preview.queue('one','/a.mp3',20);
  tick(.3);
  await Promise.resolve();
  expect(first.paused).toBe(true);
  preview.unlock();
  preview.volumeScale=0;
  tick(.8);
  tick(1.3);
  expect(first.play).toHaveBeenCalledTimes(2);
  expect(first.paused).toBe(false);
  expect(first.volume).toBe(0);
});
