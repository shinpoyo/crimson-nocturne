(() => {
  'use strict';
  // All control glyphs share one stroke weight at the 24-unit grid.
  const paths = {
    swap: 'M3 7h17l-5-5m6 15H4l5 5M3 7v4m18 6v-4',
    thread: 'M6 12a2.5 2.5 0 1 0 0 .01M18 12a2.5 2.5 0 1 1 0 .01M6 12h12M12 5l3 7-3 7-3-7z',
    knife: 'M2 3l14 8-5 5L2 3zm7 14 8-8m-4 5 5 5m1 0a2 2 0 1 0 1 0z',
    charm: 'M9 2l11 3-5 17-11-3zM10 7l6 2m-7 5 2-3 1 4 2-3',
    arrow: 'M3 21 21 3M13 4l8-1-1 8M3 13l8 8M3 17l4 4',
    scythe: 'M4 3l17 18M8 7q13-3 13 10Q16 6 5 11l3-4z',
    fire: 'M12 22C-1 20 5 10 10 2c0 5 5 5 5 10 2-1 3-3 3-5 7 9 1 14-6 15zM11 21q-3-2 1-7 5 5 1 7',
    shield: 'M12 2l9 4v5q-1 7-9 11-8-4-9-11V6zM12 6v12',
    dash: 'M4 12h11m-4-5 6 5-6 5M2 7h5M2 17h5',
    trail: 'M4 17c4-2 5-8 8-10s4 4 8 2M4 17a2 2 0 1 0 .01 0M12 7a2 2 0 1 0 .01 0M20 9a2 2 0 1 0 .01 0',
    spread: 'M12 4l8 14H4zM12 4a2 2 0 1 0 .01 0M20 18a2 2 0 1 0 .01 0M4 18a2 2 0 1 0 .01 0',
    vanguard: 'M12 3l8 16-8-5-8 5zM12 9v5',
    chest: 'M3 9h18v11H3zM3 9l2-5h14l2 5M10 9v4h4V9',
    shrine: 'M12 3l5 6H7zM8 9v10M16 9v10M5 19h14M12 12v4',
    altar: 'M12 2l3 6 6 2-5 4 1 6-5-3-5 3 1-6-5-4 6-2z',
    crown: 'M3 18l2-10 4 4 3-7 3 7 4-4 2 10zM4 20h16',
    chevron: 'm9 5 7 7-7 7',
    swords: 'M3 3l4 1 11 11-3 3L4 7z M14 19l5-5m-2 3 4 4m0-2-2 2 M14.7 7.7 18 4l3-1-1 4-3.3 3.3 M9 15l-3 3m1-5-3 3m-1 5 4-4m-4 2 2 2',
    book: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14 M5 9q2-.5 4 .4 M5 12q2-.5 4 .4 M19 9q-2-.5-4 .4 M19 12q-2-.5-4 .4',
    cup: 'M6 3h12v5q0 7-6 8-6-1-6-8z M6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 4v4m-5 1h10m-8 0 3-3 3 3',
    back: 'M20 12H3M10 5l-7 7 7 7',
    audio: 'M3 9h4l5-5v16l-5-5H3z M16 8q4 4 0 8 M19 5q7 7 0 14',
    muted: 'M3 9h4l5-5v16l-5-5H3z M16 9l6 6m-6 0 6-6',
    gear: 'M9.9 2h4.2l.5 2.5 2.1.9 2.1-1.3 2.9 3-1.4 2.2.8 2 1.9.5v2.5l-2.6.6-1 2 .9 2.2-2.6 2.2-2.2-1.4-2 .6-.6 2.1h-3.2l-.6-2.4-2-.9-2 .9-2.5-2.6 1.3-2.1-.7-2-2.2-.6v-3l2.5-.6.9-2-1-2L7 4.1l1.6 1 1-.6z M15.6 12a3.6 3.6 0 1 0-7.2 0 3.6 3.6 0 0 0 7.2 0',
    full: 'M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6',
    exit: 'M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6',
    close: 'M5 5l14 14M19 5 5 19',
    check: 'M4 12l5 5L20 6',
    pause: 'M7 5h3v14H7z M15 5h3v14h-3z',
    play: 'M6 3l15 9-15 9z',
    retry: 'M3 4v6h6m-6 0a9 9 0 1 1 1 7',
    home: 'M2 11l10-9 10 9M5 9v12h5v-7h4v7h5V9',
    skull: 'M8 20v-3C0 15 2 3 12 3s12 12 4 14v3z M11 18v2m2-2v2 M9 11a1 1 0 1 0-2 0 1 1 0 1 0 2 0 M17 11a1 1 0 1 0-2 0 1 1 0 1 0 2 0',
    sword: 'M8 13 17 4l5-2-2 5-9 9z M5 10l9 9m-5-4-6 6m-1-3 4 4',
    bolt: 'm12 2 2.8 7L22 12l-7.2 3L12 22l-3-7L2 12l7-3z M4 4l2 2m12 0 2-2M4 20l2-2m12 0 2 2',
    ice: 'M12 2v20M3 7l18 10M3 17 21 7 M9 4l3 3 3-3M5 6l2.5 3.5-4 1M21 10l-4-1 1.5-4M9 20l3-3 3 3m-10-2 2.5-3.5-4-1M21 14l-4 1 1.5 4',
    lightning: 'M14 2 4 14h7l-1 8 10-13h-7z',
    heart: 'M12 21C-9 6 8-2 12 7c4-9 21-1 0 14z',
    power: 'M12 2C9 8 5 11 5 15a7 7 0 0 0 14 0c0-4-4-7-7-13z M8 15q0 3 3 3',
    haste: 'M5 3h14M5 21h14M7 3v4q0 2 5 5-5 3-5 5v4m10 0v-4q0-2-5-5 5-3 5-5V3M9 7h6m-6 11h6',
    range: 'M18 9a7 7 0 1 1-14 0 7 7 0 1 1 14 0M11 16v6m-3 0h6M8 10l4-5m-1 7 3-4',
    speed: 'M2 6h8l2 5 8 4q2 1 2 5H4l2-6M2 9h5M1 12h4M5 17h16',
    magnet: 'M3 4v10a9 9 0 0 0 18 0V4h-5v10a4 4 0 0 1-8 0V4z M3 9h5m8 0h5',
    burst: 'M19 17A10 10 0 0 1 8 3a10 10 0 1 0 11 14zM16 2l1.6 5.4L22 9l-4.4 1.5L16 15l-1.6-4.5L10 9l4.4-1.6z',
    gem: 'M12 2l7 10-7 10-7-10z M12 2l2 10-2 10-2-10z M5 12h14',
    move: 'M2 12h20M12 2v20m-3-3 3 3 3-3M9 5l3-3 3 3m4 4 3 3-3 3M5 9l-3 3 3 3'
  };

  function icon(id) {
    return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[id]}"/></svg>`;
  }

  const wing = `<svg viewBox="0 0 96 20" aria-hidden="true">
    <path d="M0 10L75 9l9 1-9 1zM63 10l9-4-3 4 3 4zm14 0L84 6l8 4-8 4z"/>
    <path d="M42 10Q70 9 82 2L76 7zM42 10Q70 11 82 18L76 13z"/>
  </svg>`;

  const corner = `<svg viewBox="0 0 120 120"><path d="M2 106V2h104M7 70V34Q32 32 34 7h36M19 2 2 19m0 13Q28 28 32 2"/>
    <path fill="currentColor" stroke="none" d="m11 11 12 4-6 2-2 6z M7 89l-2-8 2-8 2 8z M89 7l-8-2-8 2 8 2zM2 115l-2-8 2-8 2 8z M115 2l-8-2-8 2 8 2z M30 30C19 32 15 49 15 58c-7-9 1-22 15-28 2-10 14-21 28-15-14 2-24 7-28 15Zm-2-2 11 6-5 1-1 4z"/></svg>`;
  // Layered double edge and hand-drawn gold inlays at either end of a menu button.
  const filigree = `<svg class="finial" viewBox="0 0 60 70" aria-hidden="true">
    <path d="M46 5H23L19 16Q14 29 2 35q12 6 17 19l4 11h23M29 11Q27 22 16 30m13 29Q27 48 16 40"/>
    <path fill="currentColor" stroke="none" d="M17 35q13-1 18-16-1 9-5 12l17 4-17 4q4 3 5 12-5-15-18-16zM23 6h32L34 8l-9 8zM23 64h32L34 62l-9-8z"/>
    <path d="M5 35 15 24l10 11-10 11z" fill="#4a0e22"/><path d="m9 35 6-7 6 7-6 7z" fill="#fc174a"/><path d="m10 35 5-5-1 5z" fill="#fff"/>
  </svg>`;

  function decorate(parent) {
    for (const el of parent.querySelectorAll('[data-icon]')) {
      el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));
    }
    for (const el of parent.querySelectorAll('.decorated')) el.innerHTML = wing + el.innerHTML + wing;
    for (const el of parent.querySelectorAll('.primary')) el.innerHTML = filigree + el.innerHTML + filigree;
  }

  globalThis.Ornaments = { icon, decorate, corner };
})();
