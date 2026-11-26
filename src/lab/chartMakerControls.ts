const paths = {
  check: '<path d="m5 12 4 4L19 6"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  left: '<path d="m14 6-6 6 6 6"/>',
  right: '<path d="m10 6 6 6-6 6"/>',
  external: '<path d="M7 17 17 7M7 7h10v10"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  music: '<path d="M9 18V5l12-2v13M9 9l12-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="18" cy="16" rx="3" ry="2"/>',
  upload: '<path d="M12 15V4m-4 4 4-4 4 4M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 4H6a2 2 0 0 0-2 2v10"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/>',
  edit: '<path d="m13 6 5 5M4 20l5-1L20 8a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L5 15z"/>',
  repeat: '<path d="m16 3 4 4-4 4M4 11V9a2 2 0 0 1 2-2h14m-12 14-4-4 4-4m12 0v2a2 2 0 0 1-2 2H4"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  play: '<path d="m8 5 11 7-11 7z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M9 5v14m6-14v14" stroke-width="3"/>',
  fullscreen: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  exitFullscreen: '<path d="M4 9h5V4m11 5h-5V4M9 20v-5H4m11 5v-5h5"/>',
  jab: '<circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/>',
  straight: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/>',
  hook: '<path d="M4 17v-3a4 4 0 0 1 4-4h12m-5-5 5 5-5 5"/>',
  upper: '<path d="M6 20h2a5 5 0 0 0 5-5V4m-5 5 5-5 5 5"/>',
  down: '<path d="M12 4v16m-5-5 5 5 5-5"/>',
  up: '<path d="M12 20V4m-5 5 5-5 5 5"/>',
  cross: '<path d="m4 15 5 5 5-9 6-7m-5 0h5v5"/>',
  squat: '<path d="M12 3v12m-4-4 4 4 4-4M5 20h14"/>',
  weave: '<path d="M3 8c4 0 4 8 9 8s5-8 9-8m-4 0h4v4"/>',
  step: '<path d="M3 17h6v-5h5V7h7m-4-4 4 4-4 4"/>',
  guard: '<path d="M12 21c4-2 7-5 7-10V6l-7-3-7 3v5c0 5 3 8 7 10zM9 12l2 2 4-4"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  alert: '<circle cx="12" cy="12" r="8"/><path d="M12 8v5m0 3h.01"/>',
} as const;

export function icon(name: keyof typeof paths) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + '</svg>';
}

export function checkboxMark() {
  const mark = document.createElement('span');
  mark.className = 'check-mark';
  mark.innerHTML = icon('check') + icon('minus');
  return mark;
}

export function setChoice(control: HTMLInputElement, value: string) {
  control.value = value;
  control.parentElement!.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.choice === value));
  });
}

export function mountStudioControls() {
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-choice]')) {
    const control = button.parentElement!.querySelector<HTMLInputElement>('input')!;
    button.onclick = () => {
      if (control.value === button.dataset.choice) return;
      setChoice(control, button.dataset.choice!);
      control.dispatchEvent(new Event('input', { bubbles: true }));
      control.dispatchEvent(new Event('change', { bubbles: true }));
    };
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('.disclosure')) {
    const panel = document.getElementById(button.getAttribute('aria-controls')!)!;
    button.onclick = () => {
      panel.hidden = !panel.hidden;
      button.setAttribute('aria-expanded', String(!panel.hidden));
    };
  }
  for (const node of document.querySelectorAll<HTMLElement>('[data-icon]')) {
    node.insertAdjacentHTML('afterbegin', icon(node.dataset.icon as keyof typeof paths));
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('.stepper button')) {
    const delta = button.dataset.delta ?? button.dataset.rangeDelta ?? button.dataset.previewDelta ?? button.dataset.syncStep;
    button.innerHTML = icon(delta?.startsWith('-') ? 'minus' : 'plus');
  }
}

export function repeatStep(button: HTMLButtonElement, step: () => boolean) {
  let timer: number | undefined;
  let repeated = false;
  const stop = () => window.clearTimeout(timer);
  const repeat = () => {
    repeated = true;
    if (step()) timer = window.setTimeout(repeat, 85);
  };
  button.onpointerdown = (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    button.setPointerCapture(event.pointerId);
    stop();
    repeated = false;
    timer = window.setTimeout(repeat, 360);
  };
  button.onpointerup = button.onpointercancel = button.onlostpointercapture = stop;
  window.addEventListener('blur', stop);
  button.onclick = (event) => {
    if (!repeated || event.detail === 0) step();
  };
}

export function fillRange(input: HTMLInputElement) {
  const min = Number(input.min);
  input.style.setProperty('--fill', (100 * (input.valueAsNumber - min)) / (Number(input.max) - min) + '%');
}
