/* ============================================================
   MUSIC
   If you drop a track at  assets/audio/theme.mp3  (or .ogg/.m4a/.wav)
   the toggle plays that file. Otherwise it falls back to a
   synthesized drone + fire crackle, so there is always sound.
   Nothing is bundled or downloaded by this project.
   ============================================================ */

const TRACK_CANDIDATES = ["assets/audio/theme.mp3"];

async function findTrack() {
  for (const url of TRACK_CANDIDATES) {
    try {
      const res = await fetch(url, { method: "HEAD", cache: "no-store" });
      if (res.ok) return url;
    } catch (e) {
      /* try the next one */
    }
  }
  return null;
}

export function initAudio() {
  const btn = document.getElementById("sound");
  if (!btn) return;

  let ctx = null;
  let master = null;
  let crackleTimer = 0;
  let playing = false;

  let trackUrl = null;
  let trackResolved = false;
  let audioEl = null;

  /* ---------------- synthesized fallback ---------------- */
  function buildSynth() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();

    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 240;
    lp.Q.value = 0.8;
    lp.connect(master);

    [55, 82.41, 110, 164.81].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? "triangle" : "sine";
      osc.frequency.value = freq;
      osc.detune.value = (i - 1.5) * 4;
      const g = ctx.createGain();
      g.gain.value = 0.14 / (i + 1);
      osc.connect(g).connect(lp);
      osc.start();
    });

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.042;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 110;
    lfo.connect(lfoGain).connect(lp.frequency);
    lfo.start();

    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    const wind = ctx.createBufferSource();
    wind.buffer = noiseBuf;
    wind.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 420;
    bp.Q.value = 0.7;
    const wg = ctx.createGain();
    wg.gain.value = 0.05;
    wind.connect(bp).connect(wg).connect(master);
    wind.start();

    const windLfo = ctx.createOscillator();
    windLfo.frequency.value = 0.07;
    const windLfoGain = ctx.createGain();
    windLfoGain.gain.value = 180;
    windLfo.connect(windLfoGain).connect(bp.frequency);
    windLfo.start();

    return true;
  }

  function crackle() {
    if (!playing || !ctx) return;
    const now = ctx.currentTime;
    const len = 1600;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.4);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.06 + Math.random() * 0.1, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 900;
    src.connect(hp).connect(g).connect(master);
    src.start(now);
    crackleTimer = setTimeout(crackle, 80 + Math.random() * 380);
  }

  /* ---------------- toggle ---------------- */
  function setLabel() {
    btn.textContent = playing ? "music · on" : "music · off";
    btn.setAttribute("aria-pressed", String(playing));
    document.body.classList.toggle("sound-on", playing);
  }

  btn.addEventListener("click", async () => {
    try {
      if (!trackResolved) {
        trackUrl = await findTrack();
        trackResolved = true;
        if (trackUrl) btn.title = "playing " + trackUrl;
      }

      if (trackUrl) {
        if (!audioEl) {
          audioEl = new Audio(trackUrl);
          audioEl.loop = true;
          audioEl.volume = 0;
          audioEl.preload = "auto";
        }
        playing = !playing;
        if (playing) {
          try {
            await audioEl.play();
          } catch (e) {
            console.warn("track playback blocked", e);
          }
          audioEl.volume = 0.55;
        } else {
          audioEl.volume = 0;
          setTimeout(() => {
            if (!playing && audioEl) audioEl.pause();
          }, 260);
        }
        setLabel();
        return;
      }

      if (!ctx && !buildSynth()) return;
      if (ctx.state === "suspended") await ctx.resume();

      playing = !playing;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.linearRampToValueAtTime(playing ? 0.32 : 0, ctx.currentTime + (playing ? 1.8 : 0.5));
      clearTimeout(crackleTimer);
      if (playing) crackle();
      setLabel();
    } catch (e) {
      console.warn("audio", e);
    }
  });
}
