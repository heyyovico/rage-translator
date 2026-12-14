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
        "Scope: the loot pickup path only. Done when picking the same item twice adds one to the count and the HUD renders unchanged. Run the existing loot tests before you report back.",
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
        "Split the two dials: scope stays one menu, effort goes to parallel passes. Done when spacing holds at 390px and 1440px. Keep the winning pass, delete the rest.",
      kind: "brief",
    },
  ];

  /* ------------------------------------------------------------------ refs */

  const $ = (id) => document.getElementById(id);
  const dialogue = $("dialogue");
  const youText = $("you-text");
  const agentText = $("agent-text");
  const hearts = [...document.querySelectorAll(".heart")];
  const meterTicks = [...document.querySelectorAll("#meter i")];
  const heartsStatus = $("hearts-status");
  const heartsRestore = $("hearts-restore");
  const burst = $("burst");
  const screen = $("screen");
  const portrait = $("portrait");
  const nextBtn = $("next-prompt");
  const openSkill = $("open-skill");
  const openDict = $("open-dictionary");
  const skillPanel = $("panel-skill");
  const dictPanel = $("panel-dictionary");
  const search = $("dict-search");
  const dictList = $("dict-list");
  const dictDetail = $("dict-detail");
  const dictCount = $("dict-count");
  const dictNote = $("dict-note");

  let index = 0;
  let lastOpener = null;

  const menuItems = [...document.querySelectorAll(".menu-item")];
  const setCursor = (active) => {
    for (const item of menuItems) {
      if (item === active) item.setAttribute("data-cursor", "");
      else item.removeAttribute("data-cursor");
    }
  };
  setCursor(menuItems[0]);
  for (const item of menuItems) {
    item.addEventListener("pointerenter", () => setCursor(item));
    item.addEventListener("focus", () => setCursor(item));
  }

  /* ---------------------------------------------------------------- exercise */

  meterTicks.forEach((tick, i) => tick.classList.toggle("on", i === 0));

  function paint(animate) {
    const example = EXAMPLES[index];
    youText.textContent = example.you;
    agentText.textContent = example.agent;

    meterTicks.forEach((tick, i) => {
      const filled = Math.round(((index + 1) / EXAMPLES.length) * meterTicks.length);
      tick.classList.toggle("on", i < filled);
    });

    if (!animate) return;

    dialogue.classList.remove("swap");
    void dialogue.offsetWidth;
    dialogue.classList.add("swap");
    setTimeout(() => dialogue.classList.remove("swap"), 300);


    if (!reduceMotion.matches) {
      const heart = hearts[index % hearts.length];
      heart.classList.remove("punched");
      void heart.offsetWidth;
      heart.classList.add("punched");
      setTimeout(() => heart.classList.remove("punched"), 420);

      burst.classList.remove("go");
      void burst.offsetWidth;
      burst.classList.add("go");
      setTimeout(() => burst.classList.remove("go"), 560);

      screen.classList.remove("flash");
      void screen.offsetWidth;
      screen.classList.add("flash");
      setTimeout(() => screen.classList.remove("flash"), 460);

      heartsRestore.classList.remove("on");
      void heartsRestore.offsetWidth;
      heartsRestore.classList.add("on");
      setTimeout(() => heartsRestore.classList.remove("on"), 540);
    }

    playClack();
  }

  function cycle(step) {
    index = (index + step + EXAMPLES.length) % EXAMPLES.length;
    paint(true);
  }

  paint(false);

  portrait.addEventListener("click", () => cycle(1));
  nextBtn.addEventListener("click", () => cycle(1));
  portrait.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      cycle(1);
    }
  });

  /* ------------------------------------------------------------------ sound */

  const soundBtn = $("sound");
  const soundLabel = $("sound-label");
  let audio = null;
  let master = null;
  let soundOn = false;
  let stingPlayed = false;
  let lastClack = 0;
  let stingBuffer = null;
  let stingSource = null;
  let bgBuffer = null;
  let bgSource = null;
  let bgGain = null;
  const BG_LEVEL = 0.3;
  const live = new Set();

  function engine() {
    if (!audio) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audio = new Ctx();
      master = audio.createGain();
      master.gain.value = 1;
      master.connect(audio.destination);
    }
    if (audio.state === "suspended") void audio.resume();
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

  function setSound(on) {
    soundOn = on;
    soundBtn.setAttribute("aria-pressed", String(on));
    soundBtn.dataset.muted = String(!on);
    soundLabel.textContent = on ? "Sound on" : "Start sound";
    if (on) {
      const ctx = engine();
      if (ctx) {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(1, ctx.currentTime);
      }
      if (stingPlayed) startBg();
      else playSting();
    } else {
      silence();
    }
  }

  document.documentElement.dataset.bgm = "off";
  soundBtn.addEventListener("click", () => setSound(!soundOn));

  document.addEventListener("visibilitychange", () => {
    if (!audio || !soundOn) return;
    if (document.hidden) void audio.suspend();
    else void audio.resume();
  });

  /* ------------------------------------------------------------ star count */

  const repoLink = $("repo-link");
  const repoStars = $("repo-stars");
  const repoCount = $("repo-count");
  const REPO = "heyyovico/rage-translator";
  const COUNT_KEY = "rt:stars:v1";
  const COUNT_TTL = 10 * 60 * 1000;

  function showStars(count) {
    if (!Number.isFinite(count) || count < 0) return;
    const rounded = Math.floor(count);
    repoCount.textContent = rounded >= 10000 ? `${Math.round(rounded / 100) / 10}k` : String(rounded);
    repoCount.title = `${rounded} star${rounded === 1 ? "" : "s"}`;
    repoStars.hidden = false;
    repoLink.setAttribute("aria-label", `Rage Translator on GitHub, ${rounded} star${rounded === 1 ? "" : "s"}`);
    repoLink.dataset.stars = String(rounded);
  }

  function cachedStars() {
    try {
      const raw = localStorage.getItem(COUNT_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.count !== "number" || typeof parsed.at !== "number") return null;
      if (Date.now() - parsed.at > COUNT_TTL) return null;
      return parsed.count;
    } catch {
      return null;
    }
  }

  async function loadStars() {
    const cached = cachedStars();
    if (cached !== null) {
      showStars(cached);
      return;
    }
    try {
      const response = await fetch(`https://api.github.com/repos/${REPO}`, {
        headers: { accept: "application/vnd.github+json" },
      });
      if (!response.ok) return;
      const data = await response.json();
      if (typeof data?.stargazers_count !== "number") return;
      showStars(data.stargazers_count);
      try {
        localStorage.setItem(COUNT_KEY, JSON.stringify({ count: data.stargazers_count, at: Date.now() }));
      } catch {
        /* private mode: the count just is not cached */
      }
    } catch {
      /* offline or rate limited: the mark stays, the count stays hidden */
    }
  }

  loadStars();

  /* --------------------------------------------------------------- keyboard */

  const anyPanelOpen = () => document.querySelector("dialog.panel[open]");

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" && event.key !== "Esc") return;
    if (anyPanelOpen()) return; // native dialog handles its own Esc
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
    event.preventDefault();
    cycle(1);
  });

  /* ----------------------------------------------------------------- panels */

  function openPanel(panel, opener) {
    lastOpener = opener ?? document.activeElement;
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

  openSkill.addEventListener("click", () => openPanel(skillPanel, openSkill));
  openDict.addEventListener("click", () => {
    openPanel(dictPanel, openDict);
    ensureDictionary();
  });

  function routeHash() {
    if (location.hash === "#skill") openPanel(skillPanel, openSkill);
    else if (location.hash === "#dictionary") {
      openPanel(dictPanel, openDict);
      ensureDictionary();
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
