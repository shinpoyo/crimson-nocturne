(() => {
  'use strict';

  // A media element keeps the score streamable when index.html opens via file://.
  const music = new Audio(assetPath('assets/sound/nocturne.mp3'));
  music.loop = true;
  music.preload = 'metadata';
  const modes = { menu: 0.39, battle: 0.72, pause: 0.18, end: 0.27 };
  let mode = 'menu';
  let musicVolume = 0.65;
  let effectsVolume = 0.65;
  let unlocked = false;
  let fade = 0;
  let context, master, noise;

  function updateMusic(smooth = false) {
    cancelAnimationFrame(fade);
    const target = modes[mode] * musicVolume;
    if (!unlocked || document.hidden || target === 0) {
      music.pause();
      return;
    }
    if (music.paused) {
      music.volume = 0;
      music.play().catch(() => {}); // A subsequent user gesture can resume playback.
    }
    if (!smooth) {
      music.volume = target;
      return;
    }
    const start = performance.now();
    const previous = music.volume;
    function ramp(now) {
      const t = Math.min(1, Math.max(0, (now - start) / 420));
      music.volume = previous + (target - previous) * t;
      if (t < 1) fade = requestAnimationFrame(ramp);
    }
    fade = requestAnimationFrame(ramp);
  }

  function unlock() {
    if (!unlocked || music.paused) {
      unlocked = true;
      updateMusic(true);
    }
    if (!context) {
      const AudioEngine = window.AudioContext || window.webkitAudioContext;
      if (!AudioEngine) return;
      context = new AudioEngine();
      master = context.createGain();
      master.gain.value = effectsVolume;
      master.connect(context.destination);
      noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (context.state !== 'running') context.resume().catch(() => {});
  }

  function setVolume(bgm, sfx) {
    musicVolume = Math.max(0, Math.min(1, bgm));
    effectsVolume = Math.max(0, Math.min(1, sfx));
    updateMusic();
    if (master) master.gain.setTargetAtTime(effectsVolume, context.currentTime, 0.01);
  }

  function setMode(next) {
    if (!Object.hasOwn(modes, next) || next === mode) return;
    mode = next;
    updateMusic(true);
  }

  document.addEventListener('visibilitychange', () => {
    updateMusic(true);
    if (!context) return;
    if (document.hidden) context.suspend().catch(() => {});
    else context.resume().catch(() => {});
  });

  // Both pitched transients and filtered air use a short attack to avoid clicks.
  function sweep(type, from, to, duration, amplitude, delay = 0, attack = 0.005) {
    const start = context.currentTime + delay;
    const end = start + duration;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(amplitude, start + attack);
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);
    envelope.connect(master);
    let source, frequency;
    if (type === 'noise') {
      source = context.createBufferSource();
      source.buffer = noise;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 0.9;
      frequency = filter.frequency;
      source.connect(filter).connect(envelope);
    } else {
      source = context.createOscillator();
      source.type = type;
      frequency = source.frequency;
      source.connect(envelope);
    }
    frequency.setValueAtTime(from, start);
    frequency.exponentialRampToValueAtTime(to, end);
    source.start(start);
    source.stop(end);
  }

  function bell(pitch, duration, volume, delay = 0) {
    sweep('sine', pitch, pitch, duration, volume, delay);
    sweep('sine', pitch * 2.01, pitch * 2, duration * 0.52, volume * 0.32, delay);
  }

  const effects = {
    select() {
      bell(880, 0.095, 0.05);
    },
    click() {
      sweep('noise', 2500, 900, 0.07, 0.13);
      bell(660, 0.24, 0.08);
    },
    start() {
      sweep('noise', 480, 5100, 0.48, 0.18, 0, 0.12);
      bell(587, 0.72, 0.11, 0.12);
      bell(880, 0.64, 0.07, 0.12);
    },
    slash() {
      sweep('noise', 3600, 360, 0.22, 0.21, 0, 0.035);
      sweep('triangle', 580, 80, 0.14, 0.082, 0.02);
    },
    bolt() {
      sweep('sine', 740, 176, 0.17, 0.057);
      sweep('noise', 2200, 750, 0.1, 0.08);
    },
    ice() {
      bell(1470, 0.16, 0.032);
      sweep('noise', 5600, 1900, 0.14, 0.068);
    },
    lightning() {
      sweep('noise', 6700, 370, 0.19, 0.21);
      sweep('noise', 230, 90, 0.36, 0.33, 0.025);
    },
    arrow() {
      sweep('triangle', 1060, 235, .09, .058);
      sweep('noise', 7200, 1850, .17, .094, .015);
    },
    scythe() {
      sweep('noise', 550, 2100, .23, .135);
      sweep('triangle', 235, 60, .27, .049, .06);
    },
    knife() {
      for (let i=0; i<2; i++) sweep('noise', 4560, 1550, .075, .105, i * .052);
      bell(2190, .08, .023);
    },
    fire() {
      sweep('noise', 270, 1330, .27, .18, 0, .09);
      sweep('sine', 300, 67, .29, .049, .04);
    },
    charm() {
      sweep('noise', 4900, 2700, .09, .11);
      bell(1010, .32, .036, .17);
    },
    bell() {
      bell(172, 2.6, .122);
      bell(347, 2.15, .061, .035);
      sweep('noise', 550, 110, .63, .145);
    },
    // 近くに落ちた一発と、遠ざかっていく地鳴り。
    thunder() {
      sweep('noise', 5400, 420, .18, .32);
      sweep('noise', 310, 62, 1.9, .44, .05, .04);
      sweep('noise', 150, 48, 2.7, .3, .4, .5);
      sweep('triangle', 74, 32, 1.5, .17, .04, .03);
    },
    chain() {
      sweep('noise', 4400, 800, .22, .16);
      bell(1280, .36, .049, .033);
    },
    note() {
      sweep('sine', 940, 1740, .17, .06);
      bell(1720, .3, .039, .096);
    },
    song() {
      sweep('sine', 890, 2120, .33, .066);
      bell(1530, .63, .061, .12);
    },
    phase() {
      sweep('noise', 1450, 275, .69, .17);
      bell(128, 1.74, .13);
    },
    kill() {
      sweep('triangle', 145 + Math.random() * 38, 44, 0.13, 0.084);
      sweep('noise', 1400, 250, 0.08, 0.12);
    },
    swap() {
      sweep('noise', 550, 3400, 0.17, 0.18);
      sweep('sine', 430, 850, 0.18, 0.08);
    },
    xp() {
      sweep('sine', 850 + Math.random() * 50, 1450, 0.09, 0.035);
    },
    magnet() {
      sweep('noise', 180, 3800, 0.36, 0.15, 0, 0.16);
      sweep('sine', 260, 960, 0.32, 0.08, 0, 0.12);
    },
    levelup() {
      bell(587, 0.6, 0.1);
      bell(880, 0.75, 0.075, 0.055);
      bell(1174, 0.85, 0.06, 0.11);
    },
    rescue() {
      [523, 659, 784, 1046].forEach((p, i) => bell(p, 0.72, 0.085, i * 0.06));
    },
    awaken() {
      [440, 587, 880, 1318].forEach((p, i) => bell(p, 0.9, 0.09, i * 0.055));
      sweep('noise', 600, 4800, 0.45, 0.16, 0, 0.09);
    },
    miniboss() {
      sweep('noise', 180, 900, 0.65, 0.2, 0, 0.2);
      sweep('triangle', 165, 110, 0.65, 0.1, 0, 0.15);
    },
    heal() {
      sweep('sine', 440, 880, 0.35, 0.07);
      bell(880, 0.45, 0.057, 0.13);
    },
    rise() {
      sweep('sine', 330, 990, 0.42, 0.075);
      [440, 587, 880].forEach((p, i) => bell(p, 0.7, 0.07, 0.08 + i * 0.08));
    },
    aegis() {
      sweep('noise', 780, 4100, 0.15, 0.09);
      bell(1275, 0.29, 0.052);
    },
    break() {
      sweep('noise', 3100, 135, 0.32, 0.33);
      sweep('sawtooth', 125, 37, 0.38, 0.075);
      bell(1580, 0.48, 0.072);
      bell(2110, 0.34, 0.056, 0.05);
    },
    hurt() {
      sweep('triangle', 245, 65, 0.36, 0.17);
      sweep('noise', 900, 140, 0.32, 0.31);
    },
    burst() {
      sweep('noise', 280, 4700, 0.48, 0.29, 0, 0.085);
      sweep('triangle', 185, 39, 0.74, 0.32, 0.075);
      sweep('noise', 1200, 140, 0.77, 0.27, 0.085);
      bell(1174, 0.75, 0.073, 0.095);
    },
    round() {
      sweep('noise', 380, 2100, 0.6, 0.11, 0, 0.24);
      bell(440, 1.1, 0.075, 0.27);
    },
    seal() {
      bell(587, 0.64, 0.11);
      bell(880, 0.79, 0.073, 0.055);
      bell(1174, 0.86, 0.06, 0.11);
    },
    boss() {
      sweep('noise', 150, 650, 0.95, 0.26, 0, 0.32);
      sweep('sawtooth', 75, 65, 0.93, 0.062, 0, 0.19);
      sweep('triangle', 146, 111, 0.95, 0.11, 0, 0.19);
    },
    won() {
      [294, 440, 587, 880, 1174].forEach((pitch, i) => bell(pitch, 1.65, 0.105 - i * 0.012, i * 0.065));
      sweep('noise', 6100, 3600, 0.82, 0.105, 0.21, 0.05);
    },
    lost() {
      sweep('triangle', 294, 73, 1.4, 0.11, 0, 0.045);
      sweep('noise', 830, 160, 0.9, 0.19);
      bell(147, 1.65, 0.12, 0.39);
    }
  };

  const interval = { select: 0.065, slash: 0.11, bolt: 0.085, ice: 0.14, lightning: 0.15, kill: 0.17, xp: 0.18 };
  const last = new Map();
  function play(event) {
    if (!context || !effectsVolume || document.hidden || !Object.hasOwn(effects, event)) return;
    const now = context.currentTime;
    if (now - (last.get(event) ?? -1) < (interval[event] ?? 0.05)) return;
    last.set(event, now);
    effects[event]();
  }

  globalThis.Sounds = { unlock, setVolume, setMode, play };
})();
