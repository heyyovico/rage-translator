import { renderBgLoop, renderSting, SAMPLE_RATE } from "./audio.js";

(() => {
  "use strict";

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* ---------------------------------------------------------------- examples */

  const EXAMPLES = [
    {
      you: "it’s still broken. don’t rewrite the whole thing.",
      agent: "What still breaks, and what did you expect instead?",
      kind: "question",
    },
    {
      you: "make no mistakes on the save system.",
      agent: "Which saves have to keep working after a reload, and which case would you test first?",
      kind: "question",
    },
    {
      you: "fix the duplicate loot bug. don’t touch the HUD.",
      agent:
        "Scope: loot pickup only. Done when a second pickup adds one to the count and the loot tests pass.",
      kind: "brief",
    },
    {
      you: "ship the settings screen. don’t make it AI slop.",
      agent: "Which screen is this replacing, and what should it look like instead?",
      kind: "question",
    },
    {
      you: "let it cook.",
      agent: "What are we shipping, and how would I know it’s done?",
      kind: "question",
    },
    {
      you: "zerg the menu polish. make it simple, don’t overcook it.",
      agent:
        "Scope stays one menu, effort goes parallel. Done when spacing holds at 390 and 1440. Keep the best pass.",
      kind: "brief",
    },
  ];

  /* ------------------------------------------------------------------ refs */

  const $ = (id) => document.getElementById(id);
  const crt = $("crt");
  const crtTitle = $("crt-title");
  const crtGame = $("crt-game");
  const crtScene = $("crt-scene");
  const youText = $("you-text");
  const agentText = $("agent-text");
  const hearts = [...document.querySelectorAll(".heart")];
  const meterTicks = [...document.querySelectorAll("#meter i")];
  const heartsRestore = $("hearts-restore");
  const burst = $("burst");
  const portrait = $("portrait");
  const nextBtn = $("next-prompt");
  const heroInstall = $("hero-install");
  const heroHow = $("hero-how");
  const openDict = $("open-dictionary");
  const howtoDict = $("howto-dictionary");
  const skillPanel = $("panel-skill");
  const dictPanel = $("panel-dictionary");
  const search = $("dict-search");
  const dictList = $("dict-list");
  const dictDetail = $("dict-detail");
  const dictCount = $("dict-count");
  const dictNote = $("dict-note");

  let index = 0;
  let lastOpener = null;

  /* ----------------------------------------------------- audio state (shared) */

  let audio = null;
  let master = null;
  let soundOn = true;
  let armed = false;
  let stingPlayed = false;
  let lastClack = 0;
  let lastBlip = 0;
  let stingBuffer = null;
  let stingSource = null;
  let bgBuffer = null;
  let bgSource = null;
  let bgGain = null;
  const BG_LEVEL = 0.3;
  const live = new Set();

  /* ---------------------------------------------------------------- exercise */

  meterTicks.forEach((tick, i) => tick.classList.toggle("on", i === 0));

  const TITLE_HOLD = 1800;
  const SCENE_DWELL = 3800;
  let titleTimer = null;
  let titleDone = false;
  const YOU_SPEED = 27;
  const AGENT_SPEED = 21;
  const liveRegion = $("scene-live");

  let typingTimer = null;
  let dwellTimer = null;
  let paused = false;
  let finished = false;

  function clearTyping() {
    if (typingTimer) clearTimeout(typingTimer);
    typingTimer = null;
    youText.classList.remove("typing");
    agentText.classList.remove("typing");
  }

  function clearDwell() {
    if (dwellTimer) clearTimeout(dwellTimer);
    dwellTimer = null;
  }

  function updateMeter() {
    meterTicks.forEach((tick, i) => {
      const filled = Math.round(((index + 1) / EXAMPLES.length) * meterTicks.length);
      tick.classList.toggle("on", i < filled);
    });
  }

  function announce(example) {
    liveRegion.textContent = `Scene ${index + 1} of ${EXAMPLES.length}. You said: ${example.you} The agent replied: ${example.agent}`;
  }

  function typeInto(element, text, speed, done) {
    let position = 0;
    element.classList.add("typing");
    element.textContent = "";
    const step = () => {
      position += 1;
      element.textContent = text.slice(0, position);
      if (position % 3 === 0) playBlip();
      if (position >= text.length) {
        element.classList.remove("typing");
        done();
        return;
      }
      typingTimer = setTimeout(step, speed);
    };
    step();
  }

  function scheduleAdvance() {
    clearDwell();
    if (paused || reduceMotion.matches) return;
    dwellTimer = setTimeout(() => {
      dwellTimer = null;
      if (paused || anyPanelOpen() || document.hidden) return;
      cycle(1);
    }, SCENE_DWELL);
  }

  function finishScene() {
    finished = true;
    announce(EXAMPLES[index]);
    scheduleAdvance();
  }

  function paint(animate) {
    const example = EXAMPLES[index];
    clearTyping();
    clearDwell();
    updateMeter();
    crtScene.textContent = `${index + 1}/${EXAMPLES.length}`;

    const instant = !animate || reduceMotion.matches;
    if (instant) {
      youText.textContent = example.you;
      agentText.textContent = example.agent;
      finished = true;
      announce(example);
      return;
    }

    finished = false;
    youText.textContent = "";
    agentText.textContent = "";
    typeInto(youText, example.you, YOU_SPEED, () => {
      typingTimer = setTimeout(() => {
        typeInto(agentText, example.agent, AGENT_SPEED, finishScene);
      }, 350);
    });

    crtGame.classList.remove("swap");
    void crtGame.offsetWidth;
    crtGame.classList.add("swap");
    setTimeout(() => crtGame.classList.remove("swap"), 300);

    const heart = hearts[index % hearts.length];
    heart.classList.remove("punched");
    void heart.offsetWidth;
    heart.classList.add("punched");
    setTimeout(() => heart.classList.remove("punched"), 420);

    burst.classList.remove("go");
    void burst.offsetWidth;
    burst.classList.add("go");
    setTimeout(() => burst.classList.remove("go"), 560);

    crt.classList.remove("power");
    void crt.offsetWidth;
    crt.classList.add("power");
    setTimeout(() => crt.classList.remove("power"), 500);

    heartsRestore.classList.remove("on");
    void heartsRestore.offsetWidth;
    heartsRestore.classList.add("on");
    setTimeout(() => heartsRestore.classList.remove("on"), 540);

    playClack();
  }

  function cycle(step) {
    clearTyping();
    clearDwell();
    index = (index + step + EXAMPLES.length) % EXAMPLES.length;
    paint(true);
  }

  function setPaused(next) {
    if (paused === next) return;
    paused = next;
    if (paused) clearDwell();
    else if (finished) scheduleAdvance();
  }

  function startGame() {
    if (titleDone) return;
    titleDone = true;
    clearTimeout(titleTimer);
    titleTimer = null;
    crtGame.hidden = false;
    requestAnimationFrame(() => {
      crt.classList.add("is-game");
      paint(true);
    });
    crt.classList.add("power");
    setTimeout(() => crt.classList.remove("power"), 500);
  }

  function advance() {
    if (!titleDone) {
      startGame();
      return;
    }
    cycle(1);
  }

  paint(false);
  if (reduceMotion.matches) {
    startGame();
  } else {
    titleTimer = setTimeout(startGame, TITLE_HOLD);
  }

  crt.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("button, a")) return;
    advance();
  });

  portrait.addEventListener("click", (event) => {
    event.stopPropagation();
    advance();
  });
  if (nextBtn) {
    nextBtn.addEventListener("click", (event) => {
      event.preventDefault();
      advance();
    });
  }
  portrait.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      event.stopPropagation();
      advance();
    }
  });

  crt.addEventListener("pointerenter", () => setPaused(true));
  crt.addEventListener("pointerleave", () => setPaused(false));
  crt.addEventListener("focusin", () => setPaused(true));
  crt.addEventListener("focusout", (event) => {
    if (!crt.contains(event.relatedTarget)) setPaused(false);
  });
  document.addEventListener("visibilitychange", () => setPaused(document.hidden));

  /* ------------------------------------------------------------------ sound */

  const soundBtn = $("sound");
  const soundLabel = $("sound-label");

  function engine() {
    if (!audio) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audio = new Ctx();
      master = audio.createGain();
      master.gain.value = 1;
      master.connect(audio.destination);
    }
    return audio;
  }

  function track(node) {
    live.add(node);
    node.addEventListener("ended", () => live.delete(node), { once: true });
  }

  function playSting() {
    const ctx = engine();
    if (!ctx || stingPlayed) return;
    stingPlayed = true;
    soundBtn.dataset.sting = "played";

    if (!stingBuffer) {
      const samples = renderSting();
      stingBuffer = ctx.createBuffer(1, samples.length, SAMPLE_RATE);
      stingBuffer.copyToChannel(samples, 0);
    }
    const source = ctx.createBufferSource();
    source.buffer = stingBuffer;
    const gain = ctx.createGain();
    gain.gain.value = 0.62;
    source.connect(gain).connect(master);
    track(source);
    source.addEventListener("ended", () => {
      if (stingSource === source && soundOn) startBg();
    });
    stingSource = source;
    source.start();

    if (!reduceMotion.matches) {
      document.getElementById("game").classList.add("waking");
      setTimeout(() => document.getElementById("game").classList.remove("waking"), 1100);
    }
  }

  function playBlip() {
    if (!soundOn || !audio || audio.state !== "running") return;
    const now = audio.currentTime;
    if (now - lastBlip < 0.045) return;
    lastBlip = now;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(760, now);
    gain.gain.setValueAtTime(0.018, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.03);
    osc.connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  function playClack() {
    if (!soundOn) return;
    const ctx = engine();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - lastClack < 0.06) return;
    lastClack = now;

    const frames = Math.floor(ctx.sampleRate * 0.035);
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) {
      const decay = 1 - i / frames;
      data[i] = (Math.random() * 2 - 1) * decay * decay;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 1900;
    band.Q.value = 1.1;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    source.connect(band).connect(gain).connect(master);
    track(source);
    source.start(now);

    const tone = ctx.createOscillator();
    const toneGain = ctx.createGain();
    tone.type = "square";
    tone.frequency.setValueAtTime(1320, now + 0.02);
    tone.frequency.exponentialRampToValueAtTime(880, now + 0.06);
    toneGain.gain.setValueAtTime(0.035, now + 0.02);
    toneGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    tone.connect(toneGain).connect(master);
    tone.start(now + 0.02);
    tone.stop(now + 0.12);
  }

  function startBg() {
    const ctx = engine();
    if (!ctx || !soundOn || bgSource) return;
    if (!bgBuffer) {
      const samples = renderBgLoop();
      bgBuffer = ctx.createBuffer(1, samples.length, SAMPLE_RATE);
      bgBuffer.copyToChannel(samples, 0);
    }
    const now = ctx.currentTime;
    bgSource = ctx.createBufferSource();
    bgSource.buffer = bgBuffer;
    bgSource.loop = true;
    bgGain = ctx.createGain();
    bgGain.gain.setValueAtTime(0.0001, now);
    bgGain.gain.linearRampToValueAtTime(BG_LEVEL, now + 1.6);
    bgSource.connect(bgGain).connect(master);
    bgSource.start(now);
    document.documentElement.dataset.bgm = "on";
  }

  function stopBg() {
    if (document.documentElement.dataset.bgm) document.documentElement.dataset.bgm = "off";
    if (!bgSource) return;
    const source = bgSource;
    const gain = bgGain;
    bgSource = null;
    bgGain = null;
    if (audio) {
      try {
        source.stop(audio.currentTime + 0.02);
      } catch {
        /* already stopped */
      }
    }
    try {
      source.disconnect();
      gain.disconnect();
    } catch {
      /* disconnected with the node */
    }
  }

  function silence() {
    stopBg();
    if (!audio) return;
    const now = audio.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(0, now, 0.004);
    for (const node of live) {
      try {
        node.stop(now + 0.02);
      } catch {
        /* already stopped */
      }
    }
    live.clear();
  }

  function beginAudio() {
    const ctx = audio;
    if (!ctx || !soundOn) return;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(1, now);
    document.documentElement.dataset.audio = "running";
    if (stingPlayed) startBg();
    else playSting();
  }

  function arm() {
    if (armed || !soundOn) return;
    armed = true;
    document.documentElement.dataset.audio = "armed";
    window.addEventListener("pointerdown", onUnlock, true);
    window.addEventListener("keydown", onUnlock, true);
    window.addEventListener("touchstart", onUnlock, { capture: true, passive: true });
  }

  function disarm() {
    if (!armed) return;
    armed = false;
    window.removeEventListener("pointerdown", onUnlock, true);
    window.removeEventListener("keydown", onUnlock, true);
    window.removeEventListener("touchstart", onUnlock, true);
  }

  function onUnlock(event) {
    if (!armed || !soundOn) return;
    if (event.target instanceof Element && event.target.closest("#sound")) return;
    disarm();
    const ctx = engine();
    if (!ctx) return;
    Promise.resolve(ctx.resume())
      .then(() => {
        if (soundOn && ctx.state === "running") beginAudio();
        else arm();
      })
      .catch(() => arm());
  }

  function tryStart() {
    const ctx = engine();
    if (!ctx) {
      document.documentElement.dataset.audio = "unavailable";
      return;
    }
    if (ctx.state === "running") {
      disarm();
      beginAudio();
      return;
    }
    arm();
    Promise.resolve(ctx.resume())
      .then(() => {
        if (!soundOn) return;
        if (ctx.state === "running") {
          disarm();
          beginAudio();
        }
      })
      .catch(() => undefined);
  }

  function setSound(on) {
    soundOn = on;
    soundBtn.setAttribute("aria-pressed", String(on));
    soundBtn.dataset.muted = String(!on);
    soundLabel.textContent = on ? "Sound on" : "Sound off";
    soundBtn.setAttribute("aria-label", on ? "Sound on" : "Sound off");
    if (on) {
      tryStart();
    } else {
      disarm();
      silence();
      document.documentElement.dataset.audio = "off";
    }
  }

  document.documentElement.dataset.bgm = "off";
  document.documentElement.dataset.audio = "idle";
  soundBtn.addEventListener("click", () => setSound(!soundOn));
  setSound(true);

  document.addEventListener("visibilitychange", () => {
    if (!audio || !soundOn) return;
    if (document.hidden) void audio.suspend();
    else void audio.resume();
  });

  /* --------------------------------------------------------------- keyboard */

  const anyPanelOpen = () => document.querySelector("dialog.panel[open]");

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" && event.key !== "Esc") return;
    if (anyPanelOpen()) return; // native dialog handles its own Esc
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
    event.preventDefault();
    advance();
  });

  /* ----------------------------------------------------------------- panels */

  function openPanel(panel, opener) {
    lastOpener = opener ?? document.activeElement;
    setPaused(true);
    if (typeof panel.showModal === "function") panel.showModal();
    else panel.setAttribute("open", "");
    const focusable = panel.querySelector("input, .dict-item, .btn, button");
    if (focusable) setTimeout(() => focusable.focus({ preventScroll: true }), 20);
  }

  function closePanel(panel) {
    if (typeof panel.close === "function") panel.close();
    else panel.removeAttribute("open");
  }

  [skillPanel, dictPanel].forEach((panel) => {
    panel.addEventListener("close", () => {
      if (!anyPanelOpen()) setPaused(false);
      if (lastOpener && document.contains(lastOpener)) lastOpener.focus({ preventScroll: true });
      if (location.hash === "#skill" || location.hash === "#dictionary") {
        history.replaceState(null, "", location.pathname + location.search);
      }
    });
    panel.querySelectorAll("[data-close]").forEach((btn) =>
      btn.addEventListener("click", () => closePanel(panel)),
    );
    panel.addEventListener("click", (event) => {
      if (event.target === panel) closePanel(panel);
    });
  });

  heroInstall.addEventListener("click", () => openPanel(skillPanel, heroInstall));
  heroHow.addEventListener("click", (event) => {
    const target = document.getElementById("how-to-play");
    if (!target) return;
    event.preventDefault();
    target.scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth", block: "start" });
    target.focus?.({ preventScroll: true });
  });
  const openDictionary = (opener) => {
    openPanel(dictPanel, opener);
    ensureDictionary();
  };
  openDict.addEventListener("click", () => openDictionary(openDict));
  howtoDict?.addEventListener("click", () => openDictionary(howtoDict));

  function routeHash() {
    if (location.hash === "#skill") openPanel(skillPanel, heroInstall);
    else if (location.hash === "#dictionary") {
      openDictionary(openDict);
    }
  }

  /* -------------------------------------------------------------- clipboard */

  function flash(el, message) {
    el.textContent = message;
    clearTimeout(el._t);
    el._t = setTimeout(() => {
      el.textContent = "";
    }, 2400);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const field = document.createElement("textarea");
      field.value = text;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.appendChild(field);
      field.select();
      const ok = document.execCommand("copy");
      field.remove();
      return ok;
    }
  }

  for (const button of document.querySelectorAll("[data-copy]")) {
    button.addEventListener("click", async () => {
      const ok = await copyText(button.dataset.copy);
      flash($(button.dataset.flash ?? "copy-flash"), ok ? "COPIED" : "COPY FAILED");
    });
  }

  /* ------------------------------------------------------------- dictionary */

  let entries = null;
  let filtered = [];
  let selected = 0;

  function normalize(entry) {
    if (!entry || typeof entry !== "object") return null;
    const text = (value) => (typeof value === "string" ? value.trim() : "");
    const phrase = text(entry.phrase);
    const meaning = text(entry.meaning);
    if (!phrase || !meaning) return null;
    return {
      phrase,
      meaning,
      example: text(entry.example),
      translation: text(entry.translation),
      source: text(entry.source),
    };
  }

  function renderDetail(entry) {
    dictDetail.replaceChildren();
    if (!entry) {
      const p = document.createElement("p");
      p.className = "dict-placeholder";
      p.textContent = "Pick a phrase to see how it translates.";
      dictDetail.append(p);
      return;
    }
    const h = document.createElement("p");
    h.className = "dict-phrase";
    h.textContent = entry.phrase;
    dictDetail.append(h);

    const block = (label, value, muted) => {
      if (!value) return;
      const wrap = document.createElement("div");
      wrap.className = "dict-block";
      const l = document.createElement("p");
      l.className = "dict-label";
      l.textContent = label;
      const t = document.createElement("p");
      t.className = muted ? "dict-text muted" : "dict-text";
      t.textContent = value;
      wrap.append(l, t);
      dictDetail.append(wrap);
    };

    block("Meaning", entry.meaning);
    block("Example", entry.example, true);
    block("Translates to", entry.translation);

    if (entry.source) {
      const p = document.createElement("p");
      p.className = "dict-source";
      p.append("Source: ");
      if (/^https?:\/\//i.test(entry.source)) {
        const a = document.createElement("a");
        a.href = entry.source;
        a.textContent = entry.source;
        a.rel = "noopener noreferrer";
        p.append(a);
      } else {
        p.append(entry.source);
      }
      dictDetail.append(p);
    }
  }

  function renderList() {
    dictList.replaceChildren();
    if (!filtered.length) {
      const li = document.createElement("li");
      li.className = "dict-empty";
      li.textContent = entries && entries.length
        ? "No phrase matches that search."
        : "The dictionary isn’t in this build yet. It ships with the skill file.";
      dictList.append(li);
      renderDetail(null);
      return;
    }
    filtered.forEach((entry, i) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dict-item";
      btn.textContent = entry.phrase;
      if (i === selected) btn.setAttribute("aria-current", "true");
      btn.addEventListener("click", () => {
        selected = i;
        renderList();
        renderDetail(filtered[selected]);
        search.focus({ preventScroll: true });
      });
      li.append(btn);
      dictList.append(li);
    });
  }

  function applyFilter() {
    const query = search.value.trim().toLowerCase();
    const list = entries ?? [];
    filtered = query
      ? list.filter((entry) =>
          `${entry.phrase} ${entry.meaning} ${entry.example} ${entry.translation}`
            .toLowerCase()
            .includes(query),
        )
      : list.slice();
    selected = 0;
    dictCount.textContent = entries ? `${filtered.length} of ${list.length}` : "";
    renderList();
    renderDetail(filtered[0] ?? null);
  }

  search.addEventListener("input", applyFilter);
  dictList.addEventListener("keydown", (event) => {
    if (!filtered.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const move = event.key === "ArrowDown" ? 1 : -1;
      selected = (selected + move + filtered.length) % filtered.length;
      renderList();
      renderDetail(filtered[selected]);
      const active = dictList.querySelectorAll(".dict-item")[selected];
      if (active) active.focus({ preventScroll: true });
    }
  });

  routeHash();
  window.addEventListener("hashchange", routeHash);

  async function ensureDictionary() {
    if (entries !== null) return;
    dictNote.textContent =
      "Entries come from the skill’s dictionary.json; each one keeps its original wording and any source it has.";
    try {
      const response = await fetch("content/dictionary.json", { cache: "no-cache" });
      if (!response.ok) throw new Error(String(response.status));
      const raw = await response.json();
      entries = Array.isArray(raw) ? raw.map(normalize).filter(Boolean) : [];
      if (!entries.length) throw new Error("empty");
    } catch {
      entries = [];
      dictNote.textContent =
        "The dictionary is generated from the skill’s own dictionary.json and isn’t in this build yet. Download the skill to read it in full.";
    }
    applyFilter();
  }
})();
