import { icon } from '../lab/chartMakerControls';
import { stamp } from '../lab/chartMakerTimeline';
import type { LibraryTrack } from './library';

export function audioUrl({ path, root, size, mtime }: LibraryTrack) {
  return '/library/audio?' + new URLSearchParams({ path, root, size: String(size), mtime });
}

export function mountLibraryPlayer(options: {
  tracks: () => LibraryTrack[];
  isBusy: (track: LibraryTrack) => boolean;
  send: (track: LibraryTrack) => void;
  changed: (previous?: LibraryTrack, current?: LibraryTrack) => void;
}) {
  const get = <T extends HTMLElement>(id: string) => document.getElementById('music-player' + id) as T;
  const player = get('');
  const audio = get<HTMLAudioElement>('-audio');
  const title = get('-title'), time = get('-time'), error = get('-error');
  const toggle = get<HTMLButtonElement>('-toggle'), next = get<HTMLButtonElement>('-next');
  const previous = get<HTMLButtonElement>('-previous'), send = get<HTMLButtonElement>('-send');
  const seek = get<HTMLInputElement>('-seek');
  let current: LibraryTrack | undefined;

  for (const [button, glyph] of [[previous, 'left'], [next, 'right']] as const) button.innerHTML = icon(glyph);

  function failure(message = '') {
    error.textContent = message;
    error.hidden = !message;
  }

  function adjacent(step: -1 | 1) {
    const tracks = options.tracks();
    const index = tracks.findIndex((track) => track.key === current?.key);
    return tracks[index < 0 && step < 0 ? tracks.length - 1 : index + step];
  }

  function update() {
    previous.disabled = !adjacent(-1);
    next.disabled = !adjacent(1);
    send.disabled = !current || options.isBusy(current);
  }

  function updatePlayButton(button: HTMLButtonElement, track: LibraryTrack) {
    const playing = current?.key === track.key && !audio.paused && !audio.ended;
    const glyph = playing ? 'pause' : 'play';
    if (button.dataset.icon !== glyph || !button.firstChild) {
      button.dataset.icon = glyph;
      button.innerHTML = icon(glyph);
    }
    button.setAttribute('aria-label', track.title + (playing ? ' 일시정지' : ' 듣기'));
  }

  function updateTime() {
    const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
    seek.disabled = duration <= 0;
    seek.max = String(duration);
    seek.value = String(audio.currentTime);
    time.textContent = `${stamp(audio.currentTime)} / ${stamp(duration)}`;
    seek.setAttribute('aria-valuetext', `${stamp(audio.currentTime)} / ${stamp(duration)}`);
  }

  async function play(track: LibraryTrack) {
    failure();
    if (current?.key !== track.key) {
      const old = current;
      current = track;
      player.hidden = false;
      title.textContent = track.title;
      send.setAttribute('aria-label', track.title + ' 보내기');
      audio.src = audioUrl(track);
      updateTime();
      update();
      updatePlayButton(toggle, track);
      options.changed(old, current);
    } else if (audio.error) {
      audio.load();
    }
    try {
      await audio.play();
    } catch (reason) {
      if (current?.key === track.key && !(reason instanceof DOMException && reason.name === 'AbortError')) {
        failure('곡을 재생하지 못했어요. 음악 폴더 연결과 파일 형식을 확인해 주세요.');
        updatePlayButton(toggle, track);
        options.changed(undefined, current);
      }
    }
  }

  function toggleTrack(track: LibraryTrack) {
    if (current?.key === track.key && !audio.paused && !audio.ended) audio.pause();
    else void play(track);
  }

  function move(step: -1 | 1) {
    const track = adjacent(step);
    if (track) void play(track);
  }

  function seekTo(value: number) {
    if (Number.isFinite(audio.duration)) {
      audio.currentTime = Math.max(0, Math.min(audio.duration, value));
      updateTime();
    }
  }

  toggle.onclick = () => { if (current) toggleTrack(current); };
  next.onclick = () => move(1);
  previous.onclick = () => move(-1);
  send.onclick = () => { if (current) options.send(current); };
  seek.oninput = () => seekTo(seek.valueAsNumber);
  for (const event of ['timeupdate', 'loadedmetadata', 'durationchange', 'emptied'])
    audio.addEventListener(event, updateTime);
  for (const event of ['play', 'pause', 'ended', 'error']) {
    audio.addEventListener(event, () => {
      if (!current) return;
      if (event === 'error') failure('곡을 재생하지 못했어요. 음악 폴더 연결과 파일 형식을 확인해 주세요.');
      updatePlayButton(toggle, current);
      options.changed(undefined, current);
      if (event === 'ended') move(1);
    });
  }
  document.addEventListener('keydown', (event) => {
    if (!current || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    const target = event.target as HTMLElement | null;
    if (target?.isContentEditable || target?.closest('textarea, select, input:not([type="range"]):not([type="checkbox"])')) return;
    if (event.code === 'Space' && !target?.closest('button, a, summary, input[type="checkbox"]')) {
      event.preventDefault();
      if (!event.repeat) toggleTrack(current);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      seekTo(audio.currentTime + (event.key === 'ArrowLeft' ? -5 : 5));
    }
  });

  return {
    isCurrent: (track: LibraryTrack) => current?.key === track.key,
    update, updatePlayButton, toggleTrack,
    stop() {
      const old = current;
      current = undefined;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      player.hidden = true;
      title.textContent = '';
      failure();
      options.changed(old);
    },
  };
}
