(() => {
  'use strict';

  const DATA = window.PT_DATA;
  const SLIDES = new Map(DATA.slides.map(s => [s.id, s]));

  // DOM refs
  const stageWrap = document.getElementById('stage-wrap');
  const stage = document.getElementById('stage');
  const curtain = document.getElementById('transition-curtain');
  const clickHint = document.getElementById('click-hint');
  const questHud = document.getElementById('quest-hud');
  const deathHud = document.getElementById('death-hud');
  const deathCountEl = document.getElementById('death-count');
  const tpDeathToggle = document.getElementById('tp-death-toggle');
  const tpDeathReset = document.getElementById('tp-death-reset');
  const tpDeathStatus = document.getElementById('tp-death-status');
  const questToast = document.getElementById('quest-toast');
  const cluePopover = document.getElementById('clue-popover');
  const cpTitle = document.getElementById('cp-title');
  const cpBadge = document.getElementById('cp-badge');
  const cpDesc = document.getElementById('cp-desc');
  const cpImgWrap = document.getElementById('cp-img-wrap');
  const cpImg = document.getElementById('cp-img');
  const cpHint = document.getElementById('cp-hint');
  const clueLightbox = document.getElementById('clue-lightbox');
  const clTitle = document.getElementById('cl-title');
  const clImg = document.getElementById('cl-img');
  const clClose = document.getElementById('cl-close');
  const clLangToggle = document.getElementById('cl-lang-toggle');
  const clLangEn = document.getElementById('cl-lang-en');
  const clLangJa = document.getElementById('cl-lang-ja');

  const CLUE_META = {
    1: {
      title: "Quest Item 1 of 3 — Lisa's Note",
      titleJa: 'クエストアイテム 1/3 — リサの手紙',
      lockedDesc: 'Not found yet. Keep exploring the house—turn around when the hallway loops.',
      desc: 'Found inside the talking paper bag. A letter from Lisa describing what happened to her.',
      img: 'assets/clue1_lisa.png',
      imgJa: 'assets/clue1_lisa_ja.png',
    },
    2: {
      title: 'Quest Item 2 of 3 — Family Photo',
      lockedDesc: 'Not found yet. Listen closely to the radio stations for a hidden broadcast.',
      desc: 'Dropped when the hallway window shattered after the corrupted radio broadcast.',
      img: 'assets/clue2_photo.jpg',
    },
    3: {
      title: "Quest Item 3 of 3 — David's Note",
      titleJa: 'クエストアイテム 3/3 — デイビッドの手紙',
      lockedDesc: 'Not found yet. Wait by the clock until midnight to open the locked room.',
      desc: 'Given by the baby in the bathroom. A final confession note from David.',
      img: 'assets/clue3_david.png',
      imgJa: 'assets/clue3_david_ja.png',
    },
  };
  const teacherToggle = document.getElementById('teacher-toggle');
  const teacherPanel = document.getElementById('teacher-panel');
  const tpClose = document.getElementById('tp-close');
  const tpSlideBadge = document.getElementById('tp-slide-badge');
  const tpRestart = document.getElementById('tp-restart');
  const tpHallway = document.getElementById('tp-hallway');
  const tpShuffle = document.getElementById('tp-shuffle');
  const tpFullscreen = document.getElementById('tp-fullscreen');
  const tpSceneSelect = document.getElementById('tp-scene-select');
  const tpMute = document.getElementById('tp-mute');
  const tpVolume = document.getElementById('tp-volume');
  const tpVolLabel = document.getElementById('tp-vol-label');

  // Key scene bookmarks for teacher jump menu
  const SCENE_BOOKMARKS = [
    { id: 1, label: '01 — Title & Instructions' },
    { id: 2, label: '02 — Wake Up Intro' },
    { id: 3, label: '03 — P.T. Intro Video' },
    { id: 5, label: '05 — Main Hallway Start (Rain)' },
    { id: 6, label: '06 — Hallway (Dresser / Paintings)' },
    { id: 7, label: '07 — Hallway Corner' },
    { id: 8, label: '08 — Family Painting' },
    { id: 10, label: '10 — Lady Jane Grey Painting' },
    { id: 11, label: '11 — Saturn Painting (EAT HIM)' },
    { id: 13, label: '13 — Locked Door (Baby & Breathing)' },
    { id: 16, label: '16 — Bathroom Hallway (Baby)' },
    { id: 20, label: '20 — Clock (1-Minute Countdown)' },
    { id: 21, label: '21 — Bathroom Entrance' },
    { id: 23, label: '23 — Bathroom (Quest Item 3 — Note)' },
    { id: 25, label: '25 — Front Entrance' },
    { id: 28, label: '28 — Front Door Locked' },
    { id: 31, label: '31 — Radio Track 1' },
    { id: 33, label: '33 — Radio Track 2 (Gibberish)' },
    { id: 35, label: '35 — Radio Track 3 (204863)' },
    { id: 37, label: '37 — Radio Track 4 (Corrupted — 71s)' },
    { id: 38, label: '38 — Window Smash (Quest Item 2 — Photo)' },
    { id: 40, label: '40 — Hallway Return' },
    { id: 41, label: '41 — Ceiling / Radio Writing' },
    { id: 44, label: '44 — Dresser & Candy' },
    { id: 45, label: '45 — Phone Dialer (Shuffled)' },
    { id: 47, label: '47 — Wrong Number (Phone Rings)' },
    { id: 48, label: '48 — Phone Fail (Death)' },
    { id: 49, label: '49 — Final Boss Intro (Correct #)' },
    { id: 50, label: '50 — Final Boss Quiz (8 Questions)' },
    { id: 51, label: '51 — Boss Wrong Answer (NO WRONG)' },
    { id: 53, label: '53 — Boss Victory Giggle' },
    { id: 54, label: '54 — Ending Trailer (Silent Hills)' },
    { id: 66, label: '66 — Paper Bag (Quest Item 1 — Bag)' },
  ];

  // App state
  const state = {
    currentSlideId: 1,
    runToken: 0,
    timers: [],
    slideAudio: [],
    slideVideos: [],
    persistentAudio: new Map(), // key -> { el, remaining, persistent999, baseVol }
    collectedItems: new Set(),
    muted: false,
    masterVol: 1.0,
    pendingClickGroups: [],
    phoneOptions: [],
    toastTimer: null,
    deathCounterEnabled: false,
    deaths: 0,
    lookUpOrigin: 40,
  };

  const DEATH_SLIDES = new Set([14, 17, 26, 48, 52]);

  // --- Viewport Scaling ---
  function resizeStage() {
    const scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    stageWrap.style.transform = `translate(-50%, -50%) scale(${scale})`;
  }
  window.addEventListener('resize', resizeStage);
  resizeStage();

  // --- Shuffled Phone Number Generator (Slide 45) ---
  // Half (3) use middle bracket 204 (always including the correct 080-204-863),
  // and half (3) use middle bracket 402; final brackets keep the same near-miss + random mix.
  function generatePhoneOptions() {
    const correct = { parts: ['080', '204', '863'], target: 49, isCorrect: true };
    const nearFinals = ['869', '368', '386', '836', '683', '069', '042'].sort(() => Math.random() - 0.5);

    const randFinal = (excludeSet) => {
      while (true) {
        const f = String(Math.floor(100 + Math.random() * 900));
        if (!excludeSet.has(f)) return f;
      }
    };

    // 2 decoy endings for the 204 half (never 863)
    const used204 = new Set(['863']);
    const f204a = nearFinals[0];
    used204.add(f204a);
    const f204b = randFinal(used204);
    used204.add(f204b);

    // 3 decoy endings for the 402 half (include 863 as a decoy + 1 near-miss + 1 random)
    const used402 = new Set(['863']);
    const f402a = nearFinals[1];
    used402.add(f402a);
    const f402b = randFinal(used402);
    used402.add(f402b);

    const all = [
      correct,
      { parts: ['080', '204', f204a], target: 47, isCorrect: false },
      { parts: ['080', '204', f204b], target: 47, isCorrect: false },
      { parts: ['080', '402', '863'], target: 47, isCorrect: false },
      { parts: ['080', '402', f402a], target: 47, isCorrect: false },
      { parts: ['080', '402', f402b], target: 47, isCorrect: false },
    ];
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [all[i], all[j]] = [all[j], all[i]];
    }
    state.phoneOptions = all;
  }
  generatePhoneOptions();

  // --- Audio Helpers ---
  // Slides where players listen closely for audio clues (duck rain softly underneath)
  const CLUE_AUDIO_SLIDES = new Set([20, 23, 31, 33, 35, 37, 47, 49, 50]);
  let audioCtx = null;

  function applyVolume(el, baseVol = 0.8, duckFactor = 1.0, gainNode = null) {
    const targetVol = state.muted ? 0 : Math.max(0, Math.min(1, baseVol * duckFactor * state.masterVol));
    if (gainNode && audioCtx) {
      el.muted = state.muted;
      el.volume = 1.0;
      try {
        gainNode.gain.setTargetAtTime(targetVol, audioCtx.currentTime, 0.18);
      } catch (_) {
        gainNode.gain.value = targetVol;
      }
    } else {
      el.muted = state.muted;
      el.volume = targetVol;
    }
  }

  function rainDuckForSlide(slideId) {
    return CLUE_AUDIO_SLIDES.has(slideId) ? 0.45 : 1.0;
  }

  function updateAllVolumes() {
    const rainDuck = rainDuckForSlide(state.currentSlideId);
    for (const item of state.slideAudio) applyVolume(item.el, item.baseVol);
    for (const item of state.slideVideos) applyVolume(item.el, item.baseVol);
    for (const item of state.persistentAudio.values()) {
      applyVolume(item.el, item.baseVol, item.muffle ? rainDuck : 1.0, item.gainNode || null);
    }
    tpMute.textContent = state.muted ? 'Unmute (M)' : 'Mute (M)';
    tpMute.classList.toggle('active', state.muted);
    tpVolLabel.textContent = `${Math.round(state.masterVol * 100)}%`;
  }

  function stopAllPersistentAudio() {
    for (const item of state.persistentAudio.values()) {
      try {
        item.el.pause();
        item.el.src = '';
      } catch (_) {}
    }
    state.persistentAudio.clear();
  }

  function tickPersistentAudioOnNav(nextSlideId) {
    // Stop all ambient audio on Title (1), Intro Video (3), or Ending Trailer (54)
    if (nextSlideId === 1 || nextSlideId === 3 || nextSlideId === 54) {
      stopAllPersistentAudio();
      return;
    }
    for (const [key, item] of Array.from(state.persistentAudio.entries())) {
      if (item.persistent999) {
        continue; // Rain loop or one-shot footsteps stay alive
      }
      item.remaining -= 1;
      if (item.remaining <= 0) {
        try {
          item.el.pause();
          item.el.src = '';
        } catch (_) {}
        state.persistentAudio.delete(key);
      }
    }
  }

  function playAudioShape(sh) {
    if (!sh || !sh.src) return;
    const baseVol = sh.vol ?? 0.8;
    const numSld = sh.numSld || 1;
    const isPersistent = numSld > 1;
    const isLongLoop = numSld >= 900 && sh.loop;

    if (isLongLoop && state.persistentAudio.has(sh.src)) {
      // Already playing seamlessly (e.g. Rain loop when returning to Slide 5)
      const existing = state.persistentAudio.get(sh.src);
      applyVolume(existing.el, baseVol, existing.muffle ? rainDuckForSlide(state.currentSlideId) : 1.0, existing.gainNode || null);
      if (existing.el.paused) existing.el.play().catch(() => {});
      return;
    }

    const audio = new Audio(sh.src);
    audio.loop = !!sh.loop;
    const isMuffled = !!sh.muffle;
    let gainNode = null;

    // Subtle low-pass filter + GainNode on outdoor Rain loop so it sounds muffled outside the house
    if (isMuffled) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
          if (!audioCtx) audioCtx = new AC();
          if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
          const srcNode = audioCtx.createMediaElementSource(audio);
          const filter = audioCtx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.value = 1400;
          filter.Q.value = 0.7;
          gainNode = audioCtx.createGain();
          const initVol = state.muted ? 0 : baseVol * rainDuckForSlide(state.currentSlideId) * state.masterVol;
          gainNode.gain.value = initVol;
          srcNode.connect(filter);
          filter.connect(gainNode);
          gainNode.connect(audioCtx.destination);
        }
      } catch (_) {
        gainNode = null;
      }
    }
    applyVolume(audio, baseVol, isMuffled ? rainDuckForSlide(state.currentSlideId) : 1.0, gainNode);

    const startSec = (sh.trimStart || 0) / 1000;
    const playNow = () => {
      if (startSec > 0) {
        try { audio.currentTime = startSec; } catch (_) {}
      }
      audio.play().catch(() => {});
    };
    if (startSec > 0) {
      audio.addEventListener('loadedmetadata', playNow, { once: true });
      audio.load();
    } else {
      playNow();
    }

    if (isPersistent) {
      const key = isLongLoop ? sh.src : `${sh.src}#${Date.now()}_${Math.random()}`;
      state.persistentAudio.set(key, {
        el: audio,
        remaining: numSld,
        persistent999: numSld >= 900,
        baseVol,
        muffle: isMuffled,
        gainNode,
      });
      if (!sh.loop) {
        audio.addEventListener('ended', () => {
          state.persistentAudio.delete(key);
        }, { once: true });
      }
    } else {
      state.slideAudio.push({ el: audio, baseVol, shapeId: sh.id });
    }
  }

  function stopAudioShape(spid) {
    for (const item of state.slideAudio) {
      if (item.shapeId === spid) {
        try { item.el.pause(); } catch (_) {}
      }
    }
  }

  // --- Quest Item HUD ---
  function updateQuestHud() {
    const showHud = state.currentSlideId >= 5 && state.currentSlideId !== 54;
    questHud.classList.toggle('hidden', !showHud);
    if (!showHud) {
      cluePopover.classList.add('hidden');
      clueLightbox.classList.add('hidden');
    }

    document.querySelectorAll('.hud-slot').forEach(slot => {
      const num = Number(slot.dataset.item);
      const has = state.collectedItems.has(num);
      slot.classList.toggle('collected', has);
      const img = slot.querySelector('img');
      if (img && CLUE_META[num]) {
        img.src = has ? CLUE_META[num].img : 'assets/image29.png';
      }
    });
    document.querySelectorAll('.tp-item-toggle').forEach(btn => {
      const num = Number(btn.dataset.item);
      btn.classList.toggle('active', state.collectedItems.has(num));
    });
    updateDeathHud();
  }

  function updateDeathHud(pulse = false) {
    const show = state.deathCounterEnabled && state.currentSlideId >= 5 && state.currentSlideId !== 54;
    deathHud.classList.toggle('hidden', !show);
    deathCountEl.textContent = String(state.deaths);
    tpDeathToggle.textContent = state.deathCounterEnabled ? 'Death Counter: On' : 'Death Counter: Off';
    tpDeathToggle.classList.toggle('active', state.deathCounterEnabled);
    tpDeathStatus.textContent = state.deathCounterEnabled ? `On (${state.deaths})` : 'Off';
    tpDeathReset.textContent = `Reset (${state.deaths})`;
    if (pulse && show) {
      deathHud.classList.add('pulse');
      setTimeout(() => deathHud.classList.remove('pulse'), 1400);
    }
  }

  function showCluePopover(num) {
    const meta = CLUE_META[num];
    if (!meta) return;
    const has = state.collectedItems.has(num);
    cluePopover.classList.toggle('is-collected', has);
    cpTitle.textContent = has ? meta.title : `Quest Item ${num} of 3`;
    cpBadge.textContent = has ? 'Collected' : 'Not Found';
    cpDesc.textContent = has ? meta.desc : meta.lockedDesc;
    if (has) {
      cpImg.src = meta.img;
      cpImgWrap.classList.remove('hidden');
      cpHint.classList.remove('hidden');
    } else {
      cpImgWrap.classList.add('hidden');
      cpHint.classList.add('hidden');
    }
    cluePopover.classList.remove('hidden');
  }

  let lightboxClueNum = null;
  let lightboxLang = 'en';

  function renderClueLightbox() {
    if (!lightboxClueNum) return;
    const meta = CLUE_META[lightboxClueNum];
    if (!meta) return;
    const hasJa = !!meta.imgJa;
    clLangToggle.classList.toggle('hidden', !hasJa);
    const useJa = hasJa && lightboxLang === 'ja';
    clTitle.textContent = useJa && meta.titleJa ? meta.titleJa : meta.title;
    clImg.src = useJa ? meta.imgJa : meta.img;
    clLangEn.classList.toggle('active', !useJa);
    clLangJa.classList.toggle('active', useJa);
  }

  function openClueLightbox(num) {
    if (!state.collectedItems.has(num)) return;
    if (!CLUE_META[num]) return;
    cluePopover.classList.add('hidden');
    lightboxClueNum = num;
    lightboxLang = 'en';
    renderClueLightbox();
    clueLightbox.classList.remove('hidden');
  }

  clLangEn.addEventListener('click', (e) => {
    e.stopPropagation();
    lightboxLang = 'en';
    renderClueLightbox();
  });

  clLangJa.addEventListener('click', (e) => {
    e.stopPropagation();
    lightboxLang = 'ja';
    renderClueLightbox();
  });

  document.querySelectorAll('.hud-slot').forEach(slot => {
    const num = Number(slot.dataset.item);
    slot.addEventListener('mouseenter', () => showCluePopover(num));
    slot.addEventListener('mouseleave', () => cluePopover.classList.add('hidden'));
    slot.addEventListener('click', (e) => {
      e.stopPropagation();
      openClueLightbox(num);
    });
  });

  clClose.addEventListener('click', (e) => {
    e.stopPropagation();
    clueLightbox.classList.add('hidden');
  });
  clueLightbox.addEventListener('click', (e) => {
    if (e.target === clueLightbox) clueLightbox.classList.add('hidden');
  });

  function showToast(msg) {
    questToast.textContent = msg;
    questToast.classList.remove('hidden');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      questToast.classList.add('hidden');
    }, 3400);
  }

  function unlockQuestItem(itemNum, label) {
    if (!state.collectedItems.has(itemNum)) {
      state.collectedItems.add(itemNum);
      updateQuestHud();
      showToast(`Quest Item ${itemNum} of 3 Collected — ${label}`);
    }
  }

  // --- Timers & Slide Cleanup ---
  function schedule(fn, ms, token) {
    const id = setTimeout(() => {
      if (token === state.runToken) fn();
    }, Math.max(0, ms));
    state.timers.push(id);
    return id;
  }

  function clearCurrentSlide() {
    state.runToken += 1;
    for (const id of state.timers) clearTimeout(id);
    state.timers = [];
    state.pendingClickGroups = [];

    for (const item of state.slideAudio) {
      try {
        item.el.pause();
        item.el.src = '';
      } catch (_) {}
    }
    state.slideAudio = [];

    for (const item of state.slideVideos) {
      try {
        item.el.pause();
        item.el.removeAttribute('src');
        item.el.load();
      } catch (_) {}
    }
    state.slideVideos = [];

    clickHint.classList.add('hidden');
  }

  // --- Font Mapping ---
  function fontClassFor(fontName) {
    if (!fontName) return 'font-light';
    const f = fontName.toLowerCase();
    if (f.includes('crazy killer')) return 'font-horror';
    if (f.includes('libertine')) return 'font-serif';
    if (f.includes('light')) return 'font-light';
    return 'font-sans';
  }

  // --- Element Transform Helper ---
  function buildTransform(sh) {
    const parts = [];
    if (sh.rot) parts.push(`rotate(${sh.rot}deg)`);
    if (sh.flipH) parts.push('scaleX(-1)');
    if (sh.flipV) parts.push('scaleY(-1)');
    return parts.join(' ');
  }

  // --- Render Slide ---
  function goToSlide(rawTarget, opts = {}) {
    let targetId = rawTarget;
    if (targetId === 'next') targetId = state.currentSlideId + 1;
    if (targetId === 'prev') targetId = Math.max(1, state.currentSlideId - 1);

    let slide = SLIDES.get(targetId);
    if (!slide) return;

    // Pass transparently through 0ms PowerPoint reset slides
    let hops = 0;
    while (slide && slide.isReset && hops < 5) {
      slide = SLIDES.get(slide.id + 1);
      hops += 1;
    }
    if (!slide) return;

    // Re-shuffle phone numbers after dying from a wrong phone dial (Slide 48 -> 59/60)
    if (state.currentSlideId === 48 && slide.id !== 48) {
      generatePhoneOptions();
    }

    clearCurrentSlide();
    if (!opts.keepPersistentAudio) {
      tickPersistentAudioOnNav(slide.id);
    }

    const prevSlideId = state.currentSlideId;
    // Remember which side of the room the player looked up from (Slide 25 vs Slide 40)
    if (slide.id === 41 && (prevSlideId === 25 || prevSlideId === 40)) {
      state.lookUpOrigin = prevSlideId;
    }
    state.currentSlideId = slide.id;
    const token = state.runToken;
    updateAllVolumes();

    const isNewDeath = DEATH_SLIDES.has(slide.id) && slide.id !== prevSlideId;
    if (isNewDeath) {
      state.deaths += 1;
    }

    tpSlideBadge.textContent = `Slide ${slide.id}`;
    if (tpSceneSelect.querySelector(`option[value="${slide.id}"]`)) {
      tpSceneSelect.value = String(slide.id);
    }
    updateQuestHud();
    if (isNewDeath) {
      updateDeathHud(true);
    }

    // Fade transition curtain if slide has a fade transition
    const tType = slide.transition.type;
    const tDur = slide.transition.dur || 0;
    if (tType === 'fade' && tDur > 0 && !opts.instant) {
      curtain.style.transition = 'none';
      curtain.style.opacity = '1';
      requestAnimationFrame(() => {
        curtain.style.transition = `opacity ${Math.min(tDur, 900)}ms ease`;
        curtain.style.opacity = '0';
      });
    } else {
      curtain.style.transition = 'none';
      curtain.style.opacity = '0';
    }

    stage.innerHTML = '';
    delete stage.dataset.bossTransitioning;

    // 1. Layout background images
    for (const bg of slide.layoutBgs) {
      if (!bg.src) continue;
      const wrap = document.createElement('div');
      wrap.className = 'slide-el slide-img-wrap';
      wrap.style.left = `${bg.x}px`;
      wrap.style.top = `${bg.y}px`;
      wrap.style.width = `${bg.w}px`;
      wrap.style.height = `${bg.h}px`;
      const img = document.createElement('img');
      img.src = bg.src;
      wrap.appendChild(img);
      stage.appendChild(wrap);
    }

    const domById = new Map();
    const shapeById = new Map();
    const videoById = new Map();
    const triggerMap = new Map(); // shapeId -> [events]
    for (const trig of slide.triggers) {
      if (!triggerMap.has(trig.onShape)) triggerMap.set(trig.onShape, []);
      triggerMap.get(trig.onShape).push(...trig.events);
    }

    const hiddenSet = new Set(slide.initiallyHidden || []);
    const hiddenParasMap = slide.hiddenParas || {};

    // Special upgraded Slide 45 (Shuffled Phone Dialer)
    const isPhoneDialerSlide = slide.id === 45;

    // 2. Slide shapes
    for (const sh of slide.shapes) {
      shapeById.set(sh.id, sh);

      if (sh.kind === 'audio') {
        // Hidden audio element (never render speaker icons!)
        continue;
      }

      if (isPhoneDialerSlide && sh.kind === 'shape' && sh.id === '3') {
        renderPhoneDialer();
        continue;
      }

      if (sh.kind === 'video') {
        const wrap = document.createElement('div');
        wrap.className = 'slide-el';
        wrap.style.left = `${sh.x}px`;
        wrap.style.top = `${sh.y}px`;
        wrap.style.width = `${sh.w}px`;
        wrap.style.height = `${sh.h}px`;
        if (hiddenSet.has(sh.id)) {
          wrap.style.opacity = '0';
          wrap.style.pointerEvents = 'none';
        }
        const vid = document.createElement('video');
        vid.className = 'slide-video';
        vid.src = sh.src;
        if (sh.poster) vid.poster = sh.poster;
        vid.playsInline = true;
        vid.preload = 'auto';
        const baseVol = sh.vol ?? 0.8;
        applyVolume(vid, baseVol);

        // Handle loop & trimEnd cleanly (e.g., Slide 51 media1.mp4 trimEnd=860ms)
        if (sh.loop && !sh.trimEnd) {
          vid.loop = true;
        }
        if (sh.trimEnd > 0) {
          const trimEndSec = sh.trimEnd / 1000;
          vid.addEventListener('timeupdate', () => {
            if (vid.duration && vid.currentTime >= Math.max(0.2, vid.duration - trimEndSec)) {
              if (sh.loop) {
                vid.currentTime = (sh.trimStart || 0) / 1000;
                vid.play().catch(() => {});
              } else {
                vid.pause();
              }
            }
          });
        }

        wrap.appendChild(vid);
        stage.appendChild(wrap);
        domById.set(sh.id, wrap);
        videoById.set(sh.id, { el: vid, sh, baseVol });
        state.slideVideos.push({ el: vid, baseVol });
        continue;
      }

      if (sh.kind === 'image') {
        const wrap = document.createElement('div');
        wrap.className = 'slide-el slide-img-wrap';
        wrap.style.left = `${sh.x}px`;
        wrap.style.top = `${sh.y}px`;
        wrap.style.width = `${sh.w}px`;
        wrap.style.height = `${sh.h}px`;
        const tr = buildTransform(sh);
        if (tr) wrap.style.transform = tr;
        if (hiddenSet.has(sh.id)) {
          wrap.style.opacity = '0';
          wrap.style.pointerEvents = 'none';
        } else if (sh.opacity < 1) {
          wrap.style.opacity = String(sh.opacity);
        }

        const img = document.createElement('img');
        img.src = sh.src;
        if (sh.crop) {
          const l = sh.crop.l / 100;
          const t = sh.crop.t / 100;
          const r = sh.crop.r / 100;
          const b = sh.crop.b / 100;
          const visW = Math.max(0.01, 1 - l - r);
          const visH = Math.max(0.01, 1 - t - b);
          img.style.position = 'absolute';
          img.style.width = `${(1 / visW) * 100}%`;
          img.style.height = `${(1 / visH) * 100}%`;
          img.style.left = `${(-l / visW) * 100}%`;
          img.style.top = `${(-t / visH) * 100}%`;
        }
        wrap.appendChild(img);

        if (sh.link !== null && sh.link !== undefined) {
          wrap.classList.add('is-clickable');
          wrap.addEventListener('click', (e) => {
            e.stopPropagation();
            fireShapeTrigger(sh.id, slide, triggerMap, domById, shapeById, videoById, token);
            goToSlide(sh.link);
          });
        } else if (triggerMap.has(sh.id)) {
          wrap.classList.add('is-clickable');
          wrap.addEventListener('click', (e) => {
            e.stopPropagation();
            fireShapeTrigger(sh.id, slide, triggerMap, domById, shapeById, videoById, token);
          });
        }

        stage.appendChild(wrap);
        domById.set(sh.id, wrap);
        continue;
      }

      if (sh.kind === 'shape') {
        const el = document.createElement('div');
        el.className = `slide-el slide-shape anchor-${sh.anchor || 't'}${sh.wrap === 'none' ? ' wrap-none' : ''}`;
        el.style.left = `${sh.x}px`;
        el.style.top = `${sh.y}px`;
        el.style.width = `${sh.w}px`;
        el.style.height = `${sh.h}px`;
        el.style.background = sh.fill || 'transparent';
        if (sh.stroke) {
          el.style.border = `${sh.stroke.width}px solid ${sh.stroke.color}`;
        }
        if (sh.geom === 'roundRect') {
          el.style.borderRadius = '12px';
        }
        const ins = sh.insets || { l: 10, t: 6, r: 10, b: 6 };
        el.style.padding = `${ins.t}px ${ins.r}px ${ins.b}px ${ins.l}px`;
        const tr = buildTransform(sh);
        if (tr) el.style.transform = tr;

        if (hiddenSet.has(sh.id)) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
        }

        const shapeHasTrigger = triggerMap.has(sh.id);
        let hasRunLinks = false;

        const hiddenParas = new Set(hiddenParasMap[sh.id] || []);
        (sh.paragraphs || []).forEach((para, pIdx) => {
          const pEl = document.createElement('div');
          pEl.className = 'slide-para';
          pEl.dataset.paraIdx = String(pIdx);
          const alignMap = { l: 'left', ctr: 'center', r: 'right', just: 'justify' };
          pEl.style.textAlign = alignMap[para.align] || 'left';
          if (para.lineSpacing) {
            pEl.style.lineHeight = String(para.lineSpacing * 1.15);
          }
          if (hiddenParas.has(pIdx)) {
            pEl.style.opacity = '0';
          }

          if (!para.runs || para.runs.length === 0) {
            pEl.innerHTML = '&nbsp;';
          } else {
            for (const run of para.runs) {
              if (run.br) {
                pEl.appendChild(document.createElement('br'));
                continue;
              }
              const span = document.createElement('span');
              span.className = `slide-run ${fontClassFor(run.font)}`;
              span.textContent = run.text;
              span.style.fontSize = `${run.sizePx}px`;
              span.style.color = run.color || '#ffffff';
              if (run.bold) span.style.fontWeight = '700';
              if (run.italic) span.style.fontStyle = 'italic';
              if (run.underline) span.style.textDecoration = 'underline';

              if (run.link !== null && run.link !== undefined) {
                hasRunLinks = true;
                span.classList.add('is-link');
                span.addEventListener('click', (e) => {
                  e.stopPropagation();
                  // Slide 49 Q1 correct answer ("He is in the bathroom." -> Slide 50):
                  // Fade out question + other 3 answer boxes, linger on the correct answer, then fade out into Slide 50!
                  if (slide.id === 49 && run.link === 50) {
                    if (stage.dataset.bossTransitioning === '1') return;
                    stage.dataset.bossTransitioning = '1';
                    el.classList.add('correct-linger');
                    ['9', '12', '11b', '11c', '11d'].forEach(oid => {
                      const oEl = domById.get(oid);
                      if (oEl) {
                        oEl.style.pointerEvents = 'none';
                        oEl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 600, easing: 'ease-in', fill: 'forwards' });
                      }
                    });
                    // Linger 900ms, then fade out the correct answer (700ms), then advance to Slide 50
                    schedule(() => {
                      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700, easing: 'ease-in', fill: 'forwards' });
                    }, 900, token);
                    schedule(() => {
                      delete stage.dataset.bossTransitioning;
                      goToSlide(50);
                    }, 1700, token);
                    return;
                  }
                  if (shapeHasTrigger) {
                    fireShapeTrigger(sh.id, slide, triggerMap, domById, shapeById, videoById, token);
                  }
                  // Slide 41 ("Look up" ceiling view): "Go back" returns to whichever side (Slide 25 or Slide 40) the player came from
                  if (slide.id === 41 && run.link === 39) {
                    goToSlide(state.lookUpOrigin || 40);
                    return;
                  }
                  goToSlide(run.link);
                });
              }
              pEl.appendChild(span);
            }
          }
          el.appendChild(pEl);
        });

        if (sh.link !== null && sh.link !== undefined) {
          el.classList.add('is-clickable');
          el.addEventListener('click', (e) => {
            e.stopPropagation();
            if (shapeHasTrigger) {
              fireShapeTrigger(sh.id, slide, triggerMap, domById, shapeById, videoById, token);
            }
            goToSlide(sh.link);
          });
        } else if (shapeHasTrigger && !hasRunLinks) {
          el.classList.add('is-clickable');
          el.addEventListener('click', (e) => {
            e.stopPropagation();
            fireShapeTrigger(sh.id, slide, triggerMap, domById, shapeById, videoById, token);
          });
        }

        stage.appendChild(el);
        domById.set(sh.id, el);
      }
    }

    // 3. Execute automatic mainSeq groups and queue any click groups (e.g., Slide 1 black -> cover -> instructions)
    for (const grp of slide.mainGroups || []) {
      if (grp.auto) {
        runEvents(grp.events, domById, shapeById, videoById, token);
      } else {
        state.pendingClickGroups.push({ events: grp.events, domById, shapeById, videoById, token });
      }
    }
    if (slide.id === 1 && state.pendingClickGroups.length > 0) {
      clickHint.classList.remove('hidden');
    }

    // 4. Auto-advance timer (with all timing bugs fixed in slides_data.js!)
    if (slide.transition.advTm !== null && slide.transition.advTm !== undefined) {
      schedule(() => {
        goToSlide(slide.id + 1);
      }, slide.transition.advTm, token);
    }
  }

  // --- Render Upgraded Slide 45 Shuffled & Clue-Masked Phone Dialer ---
  // Each bracket quietly unlocks when its linked clue is collected:
  //   Bracket 1 -> Clue 1 (Lisa's Note)
  //   Bracket 2 -> Clue 2 (Family Photo)
  //   Bracket 3 -> Clue 3 (David's Note)
  function renderPhoneDialer() {
    const box = document.createElement('div');
    box.className = 'phone-dialer';

    const grid = document.createElement('div');
    grid.className = 'phone-grid';

    const has1 = state.collectedItems.has(1);
    const has2 = state.collectedItems.has(2);
    const has3 = state.collectedItems.has(3);

    for (const opt of state.phoneOptions) {
      const btn = document.createElement('button');
      btn.className = 'phone-choice';

      const segs = [
        { val: has1 ? opt.parts[0] : '***', masked: !has1 },
        { val: has2 ? opt.parts[1] : '***', masked: !has2 },
        { val: has3 ? opt.parts[2] : '***', masked: !has3 },
      ];
      segs.forEach((seg, idx) => {
        if (idx > 0) btn.appendChild(document.createTextNode(' – '));
        const sp = document.createElement('span');
        sp.textContent = seg.val;
        if (seg.masked) sp.className = 'phone-mask';
        btn.appendChild(sp);
      });

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        goToSlide(opt.target);
      });
      grid.appendChild(btn);
    }
    box.appendChild(grid);

    const back = document.createElement('button');
    back.className = 'phone-back';
    back.textContent = 'Go back';
    back.addEventListener('click', (e) => {
      e.stopPropagation();
      goToSlide(6);
    });
    box.appendChild(back);

    stage.appendChild(box);
  }

  // --- Fire Interactive Trigger ---
  function fireShapeTrigger(spid, slide, triggerMap, domById, shapeById, videoById, token) {
    // Prevent double-triggering on Final Boss correct answer boxes during linger/fade
    if (slide.id === 50) {
      const clickedEl = domById.get(spid);
      if (clickedEl) {
        if (clickedEl.dataset.triggered === '1') return;
        clickedEl.dataset.triggered = '1';
        clickedEl.classList.add('correct-linger');
      }
    }
    // Check if this trigger unlocks a Quest Item!
    if (slide.questUnlock && slide.questUnlock.triggerShape === spid) {
      unlockQuestItem(slide.questUnlock.item, slide.questUnlock.label);
    }
    const evts = triggerMap.get(spid);
    if (!evts || evts.length === 0) return;
    runEvents(evts, domById, shapeById, videoById, token);
  }

  // --- Animation & Media Event Runner ---
  function runEvents(events, domById, shapeById, videoById, token) {
    for (const ev of events) {
      schedule(() => {
        executeEvent(ev, domById, shapeById, videoById);
      }, ev.at || 0, token);
    }
  }

  function executeEvent(ev, domById, shapeById, videoById) {
    const sh = shapeById.get(ev.target);
    const el = domById.get(ev.target);

    switch (ev.action) {
      case 'mediaPlay': {
        if (sh && sh.kind === 'audio') {
          playAudioShape(sh);
        } else if (videoById.has(ev.target)) {
          const v = videoById.get(ev.target);
          if (v.sh.trimStart > 0) {
            try { v.el.currentTime = v.sh.trimStart / 1000; } catch (_) {}
          } else {
            try { v.el.currentTime = 0; } catch (_) {}
          }
          applyVolume(v.el, v.baseVol);
          v.el.play().catch(() => {});
        }
        break;
      }
      case 'mediaStop': {
        if (sh && sh.kind === 'audio') {
          stopAudioShape(ev.target);
        } else if (videoById.has(ev.target)) {
          videoById.get(ev.target).el.pause();
        }
        break;
      }
      case 'appear': {
        if (!el) break;
        if (ev.para !== undefined) {
          el.style.opacity = '1';
          el.style.pointerEvents = 'auto';
          const pEl = el.querySelector(`.slide-para[data-para-idx="${ev.para}"]`);
          if (pEl) pEl.style.opacity = '1';
        } else {
          el.getAnimations().forEach(a => a.cancel());
          el.style.opacity = '1';
          el.style.pointerEvents = 'auto';
        }
        break;
      }
      case 'fadeIn': {
        if (!el) break;
        const dur = Math.max(ev.dur || 600, 350);
        el.getAnimations().forEach(a => a.cancel());
        el.style.pointerEvents = 'auto';
        const anim = el.animate(
          [{ opacity: 0 }, { opacity: 1 }],
          { duration: dur, easing: 'ease-out', fill: 'forwards' }
        );
        anim.onfinish = () => {
          el.style.opacity = '1';
          anim.cancel();
        };
        break;
      }
      case 'disappear': {
        if (!el) break;
        el.getAnimations().forEach(a => a.cancel());
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        break;
      }
      case 'fadeOut': {
        if (!el) break;
        const dur = Math.max(ev.dur || 500, 250);
        const startOp = parseFloat(getComputedStyle(el).opacity) || 1;
        el.getAnimations().forEach(a => a.cancel());
        el.style.pointerEvents = 'none';
        const anim = el.animate(
          [{ opacity: startOp }, { opacity: 0 }],
          { duration: dur, easing: 'ease-in', fill: 'forwards' }
        );
        anim.onfinish = () => {
          el.style.opacity = '0';
          anim.cancel();
        };
        break;
      }
      case 'pathShake': {
        if (!el) break;
        el.animate(
          [
            { translate: '0px 0px' },
            { translate: '-14px 1px' },
            { translate: '0px 0px' },
          ],
          { duration: ev.dur || 70, iterations: ev.repeat || 5, easing: 'linear' }
        );
        break;
      }
      case 'pathFigure8': {
        if (!el) break;
        // Creepy swaying figure-8 camera drift on Slide 20 clock
        el.animate(
          [
            { translate: '0px 0px' },
            { translate: '23px 21px' },
            { translate: '48px 0px' },
            { translate: '73px -21px' },
            { translate: '96px 0px' },
            { translate: '73px 21px' },
            { translate: '48px 0px' },
            { translate: '23px -21px' },
            { translate: '0px 0px' },
          ],
          { duration: ev.dur || 7000, iterations: ev.repeat || 4, easing: 'ease-in-out' }
        );
        break;
      }
      case 'scaleGrow': {
        if (!el) break;
        const sx = ev.scaleX || 1.5;
        const sy = ev.scaleY || 1.5;
        el.animate(
          [
            { scale: '1 1' },
            { scale: `${sx} ${sy}` },
          ],
          { duration: ev.dur || 20000, fill: 'forwards', easing: 'ease-in' }
        );
        break;
      }
    }
  }

  // --- Stage Click / Keypress Advance (Slide 1 black -> PT title -> instructions) ---
  function advancePendingClickGroup() {
    if (state.pendingClickGroups.length === 0) return false;
    clickHint.classList.add('hidden');
    const grp = state.pendingClickGroups.shift();
    runEvents(grp.events, grp.domById, grp.shapeById, grp.videoById, grp.token);
    return true;
  }

  stage.addEventListener('click', () => {
    advancePendingClickGroup();
  });

  // --- Teacher Panel & Controls ---
  function toggleTeacherPanel(force) {
    const open = force !== undefined ? force : teacherPanel.classList.contains('hidden');
    teacherPanel.classList.toggle('hidden', !open);
    teacherToggle.classList.toggle('active', open);
  }

  function populateSceneSelect() {
    const optGroupKey = document.createElement('optgroup');
    optGroupKey.label = 'Key Scenes';
    for (const sc of SCENE_BOOKMARKS) {
      const opt = document.createElement('option');
      opt.value = String(sc.id);
      opt.textContent = sc.label;
      optGroupKey.appendChild(opt);
    }
    tpSceneSelect.appendChild(optGroupKey);

    const optGroupAll = document.createElement('optgroup');
    optGroupAll.label = 'All Slides (1–67)';
    for (const sl of DATA.slides) {
      if (sl.isReset) continue;
      const opt = document.createElement('option');
      opt.value = String(sl.id);
      opt.textContent = `Slide ${sl.id}`;
      optGroupAll.appendChild(opt);
    }
    tpSceneSelect.appendChild(optGroupAll);
  }
  populateSceneSelect();

  function restartGame() {
    stopAllPersistentAudio();
    state.collectedItems.clear();
    state.deaths = 0;
    generatePhoneOptions();
    updateQuestHud();
    toggleTeacherPanel(false);
    goToSlide(1);
  }

  function retryHallway() {
    generatePhoneOptions();
    toggleTeacherPanel(false);
    goToSlide(5);
  }

  function toggleFullscreen() {
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.app) {
      window.webkit.messageHandlers.app.postMessage({ action: 'toggleFullscreen' });
    } else if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  teacherToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleTeacherPanel();
  });
  tpClose.addEventListener('click', () => toggleTeacherPanel(false));
  tpRestart.addEventListener('click', restartGame);
  tpHallway.addEventListener('click', retryHallway);
  tpFullscreen.addEventListener('click', toggleFullscreen);

  tpShuffle.addEventListener('click', () => {
    generatePhoneOptions();
    showToast('Phone numbers shuffled (080 – 204 – 863 kept as clue)');
    if (state.currentSlideId === 45) {
      goToSlide(45, { keepPersistentAudio: true, instant: true });
    }
  });

  tpSceneSelect.addEventListener('change', () => {
    const id = Number(tpSceneSelect.value);
    if (id) {
      toggleTeacherPanel(false);
      goToSlide(id);
    }
  });

  tpMute.addEventListener('click', () => {
    state.muted = !state.muted;
    updateAllVolumes();
  });

  tpVolume.addEventListener('input', () => {
    state.masterVol = Number(tpVolume.value);
    if (state.masterVol > 0 && state.muted) state.muted = false;
    updateAllVolumes();
  });

  document.querySelectorAll('.tp-item-toggle').forEach(btn => {
    btn.addEventListener('click', () => {
      const num = Number(btn.dataset.item);
      if (state.collectedItems.has(num)) {
        state.collectedItems.delete(num);
      } else {
        state.collectedItems.add(num);
      }
      updateQuestHud();
      if (state.currentSlideId === 45) {
        goToSlide(45, { keepPersistentAudio: true, instant: true });
      }
    });
  });

  tpDeathToggle.addEventListener('click', () => {
    state.deathCounterEnabled = !state.deathCounterEnabled;
    updateDeathHud();
  });

  tpDeathReset.addEventListener('click', () => {
    state.deaths = 0;
    updateDeathHud();
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape' && !clueLightbox.classList.contains('hidden')) {
      e.preventDefault();
      clueLightbox.classList.add('hidden');
      return;
    }
    if (e.key === 'Escape' || e.key === 't' || e.key === 'T') {
      e.preventDefault();
      toggleTeacherPanel();
    } else if (e.key === 'f' || e.key === 'F') {
      e.preventDefault();
      toggleFullscreen();
    } else if (e.key === 'm' || e.key === 'M') {
      e.preventDefault();
      state.muted = !state.muted;
      updateAllVolumes();
    } else if (e.key === 'r' || e.key === 'R') {
      e.preventDefault();
      retryHallway();
    } else if (
      state.pendingClickGroups.length > 0 &&
      teacherPanel.classList.contains('hidden') &&
      !['Shift', 'CapsLock', 'Meta', 'Control', 'Alt'].includes(e.key)
    ) {
      e.preventDefault();
      advancePendingClickGroup();
    }
  });

  // Boot!
  goToSlide(1, { instant: true });
})();
