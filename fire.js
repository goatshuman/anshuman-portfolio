/* ============================================================
   fire.js — one small WebGL edge-fire surface + tiny embers
   • fragment shader (fbm rising noise, transparent → red →
     orange → pale yellow at the border, masked to top/left/right)
   • smoothed intensity, ignite from the entry point, sparks
   • renders only while intensity > 0 and the tab is visible
   • DPR capped at 2
   ============================================================ */

const VERT = `
attribute vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uIntensity;
uniform vec2 uEnter;
uniform vec4 uCard;   // left, right, top, bottom (uv)
uniform float uSeed;
uniform float uSparks;
uniform float uSpread;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++){ v += a * noise(p); p = p * 2.03 + 17.3; a *= 0.5; }
  return v;
}

void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float x = uv.x, y = uv.y;
  float t = uTime;
  float aspect = uRes.x / max(uRes.y, 1.0);

  // distance to the nearest flaming edge, and the flame mask
  float mask = 0.0;
  float d = 1e3;

  // TOP edge — flames rise upward
  if (y > uCard.z){
    float dt = (y - uCard.z) / max(1.0 - uCard.z, 0.001);
    float hx = smoothstep(uCard.x - 0.09, uCard.x + 0.01, x) *
               smoothstep(uCard.y + 0.09, uCard.y - 0.01, x);
    float m = (1.0 - smoothstep(0.0, 0.82, dt)) * hx;
    if (m > mask){ mask = m; }
    if (m > 0.001){ d = min(d, dt); }
  }
  // LEFT edge — flames lick sideways / up
  if (x < uCard.x){
    float dl = (uCard.x - x) / max(uCard.x, 0.001);
    float hy = smoothstep(uCard.w + 0.04, uCard.w + 0.16, y) *
               smoothstep(uCard.z + 0.12, uCard.z - 0.01, y);
    float m = (1.0 - smoothstep(0.0, 0.82, dl)) * hy;
    if (m > mask){ mask = m; }
    if (m > 0.001){ d = min(d, dl); }
  }
  // RIGHT edge
  if (x > uCard.y){
    float dr = (x - uCard.y) / max(1.0 - uCard.y, 0.001);
    float hy = smoothstep(uCard.w + 0.04, uCard.w + 0.16, y) *
               smoothstep(uCard.z + 0.12, uCard.z - 0.01, y);
    float m = (1.0 - smoothstep(0.0, 0.82, dr)) * hy;
    if (m > mask){ mask = m; }
    if (m > 0.001){ d = min(d, dr); }
  }

  float prox = clamp(1.0 - d, 0.0, 1.0);

  // domain-warped noise scrolling upward
  vec2 q = vec2(x * 5.2 + uSeed, y * 4.6 - t * 1.9);
  float n = fbm(q);
  float n2 = fbm(q * 2.1 + vec2(3.7, -t * 1.3));
  float tongue = smoothstep(0.18, 0.82, n * 0.72 + n2 * 0.5 + prox * 0.16);

  // transparent → deep red → orange → pale yellow at the base
  vec3 deep   = vec3(0.48, 0.05, 0.015);
  vec3 orange = vec3(1.00, 0.44, 0.07);
  vec3 pale   = vec3(1.00, 0.95, 0.70);
  vec3 col = mix(deep, orange, smoothstep(0.0, 0.52, prox));
  col = mix(col, pale, smoothstep(0.58, 0.98, prox));

  // ignites from the cursor entry point while the intensity ramps up
  float dp = length((uv - uEnter) * vec2(aspect, 1.0));
  float local = smoothstep(0.0, 1.0, uIntensity * 1.45 - dp * 0.85);
  float grow = mix(1.0, mix(local, 1.0, uIntensity), uSpread);
  float a = mask * tongue * uIntensity * grow * 1.5;
  a *= smoothstep(0.0, 0.16, mask);

  // sparks flying up from the top edge
  for (int i = 0; i < 8; i++){
    float fi = float(i);
    float on = step(fi + 0.5, uSparks);
    float h = hash(vec2(fi * 3.17, 7.1));
    float life = fract(t * 0.17 + h);
    float sx = uCard.x + (uCard.y - uCard.x) * hash(vec2(fi * 11.7, 2.3));
    float sy = uCard.z + life * (1.0 - uCard.z) * 0.95;
    sx += sin(t * 1.9 + fi * 2.1) * 0.012;
    vec2 sp = vec2((x - sx) * aspect, y - sy);
    float dot = smoothstep(0.011, 0.0, length(sp));
    col += vec3(1.0, 0.74, 0.40) * dot * (1.0 - life) * uIntensity * on;
    a += dot * (1.0 - life) * uIntensity * on * 0.9;
  }

  a = clamp(a, 0.0, 1.0);
  if (a < 0.01) discard;
  gl_FragColor = vec4(col, a);
}
`;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.warn("fire shader", gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

/**
 * Put a transparent edge-fire surface on `canvas`.
 * `opts.host` is the element whose border is the flame base.
 */
export function createEdgeFire(canvas, opts = {}) {
  if (!canvas) return null;
  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: false,
    premultipliedAlpha: false,
    powerPreference: "low-power"
  });
  if (!gl) return null;

  const vs = compile(gl, gl.VERTEX_SHADER, VERT);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;

  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn("fire link", gl.getProgramInfoLog(prog));
    return null;
  }
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW
  );
  const aPos = gl.getAttribLocation(prog, "aPos");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  const uRes = gl.getUniformLocation(prog, "uRes");
  const uTime = gl.getUniformLocation(prog, "uTime");
  const uIntensity = gl.getUniformLocation(prog, "uIntensity");
  const uEnter = gl.getUniformLocation(prog, "uEnter");
  const uCard = gl.getUniformLocation(prog, "uCard");
  const uSeed = gl.getUniformLocation(prog, "uSeed");
  const uSparks = gl.getUniformLocation(prog, "uSparks");
  const uSpread = gl.getUniformLocation(prog, "uSpread");

  const host = opts.host || canvas.parentElement;
  const sparks = opts.sparks || 6;
  const seed = Math.random() * 10;
  gl.uniform1f(uSeed, seed);
  gl.uniform1f(uSparks, sparks);
  gl.uniform1f(uSpread, 1);

  let intensity = 0;
  let base = 0;
  let hover = false;
  let enter = [0.5, 0.5];
  let raf = 0;
  let last = 0;
  let visible = true;
  let destroyed = false;
  let wasActive = false;

  const dpr = () => Math.min(devicePixelRatio || 1, 2);

  function sync() {
    const r = canvas.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    const w = Math.round(r.width * dpr());
    const h = Math.round(r.height * dpr());
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    const cr = host.getBoundingClientRect();
    const left = (cr.left - r.left) / r.width;
    const right = (cr.right - r.left) / r.width;
    // uv runs bottom-up: the card top sits one flame-margin below the canvas top
    const top = 1 - (cr.top - r.top) / r.height;
    const bottom = 1 - (cr.bottom - r.top) / r.height;
    gl.uniform4f(uCard, left, right, top, bottom);
    gl.uniform2f(uRes, w, h);
  }

  function clear() {
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  function tick(now) {
    raf = 0;
    if (destroyed) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    const target = Math.max(base, hover ? 1 : 0);
    const tau = target > intensity ? 0.13 : 0.2; // ~400 ms / ~600 ms
    intensity += (target - intensity) * (1 - Math.exp(-dt / tau));
    if (target === 0 && intensity < 0.002) intensity = 0;

    const active = intensity > 0.002;
    if (visible && !document.hidden && active) {
      sync();
      clear();
      gl.uniform1f(uTime, (now - t0) / 1000);
      gl.uniform1f(uIntensity, intensity);
      gl.uniform2f(uEnter, enter[0], enter[1]);
      gl.uniform1f(uSpread, hover ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      wasActive = true;
    } else if (wasActive) {
      clear();
      wasActive = false;
    }

    if (active) raf = requestAnimationFrame(tick);
  }

  const t0 = performance.now();

  function kick() {
    if (raf || destroyed) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  addEventListener("resize", sync);
  if ("ResizeObserver" in window) {
    const ro = new ResizeObserver(sync);
    ro.observe(canvas);
    ro.observe(host);
  }
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(
      (en) => {
        visible = en[0].isIntersecting && !document.hidden;
        if (visible) kick();
      },
      { threshold: 0 }
    ).observe(canvas);
  }
  document.addEventListener("visibilitychange", () => {
    visible = !document.hidden;
    if (visible) kick();
  });
  canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());

  sync();

  return {
    ignite(x, y) {
      if (typeof x === "number" && typeof y === "number") enter = [x, y];
      kick();
    },
    igniteAt(clientX, clientY) {
      const r = canvas.getBoundingClientRect();
      enter = [(clientX - r.left) / r.width, 1 - (clientY - r.top) / r.height];
      kick();
    },
    setHover(v) {
      hover = !!v;
      kick();
    },
    setBase(v) {
      base = Math.max(0, Math.min(1, v));
      kick();
    },
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }
  };
}

/* ============================================================
   tiny idle embers: 8–12 dots, 2–4 px, low alpha, bottom edge only
   ============================================================ */
export function createTinyEmbers(canvas, opts = {}) {
  const ctx = canvas && canvas.getContext("2d");
  if (!ctx) return null;

  const reduce = !!opts.reduce;
  const count = opts.count || 10;

  const sprite = (() => {
    const s = document.createElement("canvas");
    s.width = s.height = 16;
    const c = s.getContext("2d");
    const g = c.createRadialGradient(8, 8, 0, 8, 8, 8);
    g.addColorStop(0, "rgba(255,214,160,1)");
    g.addColorStop(0.42, "rgba(255,146,66,0.9)");
    g.addColorStop(1, "rgba(255,90,20,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 16, 16);
    return s;
  })();

  let W = 1;
  let H = 1;
  let dpr = 1;
  let raf = 0;
  let last = 0;
  let visible = true;
  const parts = [];

  function spawn(p, initial) {
    p.x = Math.random() * W;
    p.y = initial ? H * (0.55 + Math.random() * 0.45) : H + 4;
    p.r = 0.8 + Math.random() * 0.5;
    p.vy = 6 + Math.random() * 12;
    p.vx = (Math.random() - 0.5) * 3;
    p.a = 0.18 + Math.random() * 0.17;
    p.ph = Math.random() * Math.PI * 2;
    p.sp = 0.4 + Math.random() * 0.8;
    return p;
  }

  for (let i = 0; i < count; i++) parts.push(spawn({}, true));

  function resize() {
    const r = canvas.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width;
    H = r.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (reduce) draw(0);
  }

  function draw(dt) {
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (dt) {
        p.ph += p.sp * dt;
        p.x += p.vx * dt + Math.sin(p.ph) * 0.15;
        p.y -= p.vy * dt;
        if (p.y < H * 0.45) spawn(p, false);
      }
      // only the lower half of the card; fade out by the middle
      const fade = Math.max(0, Math.min(1, (p.y / H - 0.48) / 0.34));
      if (fade <= 0.01) continue;
      const size = p.r * 3;
      ctx.globalAlpha = p.a * fade;
      ctx.drawImage(sprite, p.x - size / 2, p.y - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  function tick(now) {
    raf = 0;
    if (!visible || document.hidden) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    draw(dt);
    raf = requestAnimationFrame(tick);
  }

  function kick() {
    if (raf || reduce || !visible || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  addEventListener("resize", resize);
  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(canvas);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(
      (en) => {
        visible = en[0].isIntersecting && !document.hidden;
        if (visible) kick();
      },
      { threshold: 0 }
    ).observe(canvas);
  }
  document.addEventListener("visibilitychange", () => {
    visible = !document.hidden;
    if (visible) kick();
  });

  resize();
  if (reduce) draw(0);
  else kick();

  return { kick };
}
