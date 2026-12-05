/* ── FourierBackground · 「烨神」笔迹底纹 ──────────────────────────────
   位置：双字水平居中、垂直压在 42vh —— 标题与 2×2 网格之间的那条留白带，
         既不压大标题，又能从卡片缝隙里透出笔画。
   尺度：单字边长 min(30vw, 34vh, 420px)，整体约半屏宽；再大就会和正文抢注意力。
   墨色：笔迹取 --text-muted、旋转向量取 --accent，整体不透明度 0.10–0.22，
         暗色略高一点以补偿暖炭黑的低对比；全程无发光、无渐变堆积。
   节奏：烨 0–16s → 停 0.9s → 神 16.9–32.9s → 静置 1s → 2s 干涸渐隐 → 循环；
         两字共用一个循环而非各自独立，才有一口气写完一个词的整句感。
   ────────────────────────────────────────────────────────────────── */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;
  var DEFAULTS = {
    drawSeconds: 16,   // 每字书写时长
    sampleRate: 6000,  // 轨迹采样率：1/6000 秒一个点
    circles: 150,      // 实际绘制出来的圆 / 向量个数
    beat: 0.9,         // 两字之间的停顿
    hold: 1.0,         // 最后一字画完后的静置
    fade: 2.0,         // 整幅干涸渐隐
    minStep: 0.005,    // 归一化坐标下的抽稀阈值（约 1.5px）
    maxPoints: 12000,
    dprCap: 2
  };
  var FALLBACK = {
    accent: { r: 200, g: 168, b: 105 },
    muted: { r: 138, g: 129, b: 116 },
    bg: { r: 22, g: 19, b: 15 }
  };

  function parseColor(raw, fb) {
    if (!raw) return fb;
    var s = String(raw).trim(), m;
    if (s.charAt(0) === '#') {
      s = s.slice(1);
      if (s.length === 3 || s.length === 4) s = s.slice(0, 3).replace(/./g, '$&$&');
      if (s.length < 6) return fb;
      return { r: parseInt(s.slice(0, 2), 16), g: parseInt(s.slice(2, 4), 16), b: parseInt(s.slice(4, 6), 16) };
    }
    m = s.match(/rgba?\(([^)]+)\)/i);
    if (m) {
      var p = m[1].split(',');
      return { r: parseFloat(p[0]) || 0, g: parseFloat(p[1]) || 0, b: parseFloat(p[2]) || 0 };
    }
    return fb;
  }

  function readVar(cs, name, fb, dst) {
    var c = parseColor(cs.getPropertyValue(name), fb);
    dst.r = c.r; dst.g = c.g; dst.b = c.b;
  }

  function copyColor(dst, src) { dst.r = src.r; dst.g = src.g; dst.b = src.b; }
  function luma(c) { return (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255; }
  function css(c) { return 'rgb(' + Math.round(c.r) + ',' + Math.round(c.g) + ',' + Math.round(c.b) + ')'; }
  function ease(u) { return u * u * (3 - 2 * u); }

  /* 朝目标色靠拢，返回 1 表示这一帧颜色有变化（用于刷新缓存的颜色字符串） */
  function mix(a, b, k) {
    var dr = b.r - a.r, dg = b.g - a.g, db = b.b - a.b;
    if (Math.abs(dr) + Math.abs(dg) + Math.abs(db) < 0.6) {
      if (dr || dg || db) { copyColor(a, b); return 1; }
      return 0;
    }
    a.r += dr * k; a.g += dg * k; a.b += db * k;
    return 1;
  }

  /* 预计算：旋转相量、包围盒、归一化、起点 */
  function prepChar(src, cfg) {
    if (!src || !src.terms || !src.terms.length) return null;
    var terms = src.terms, n = terms.length, i, t, th;
    var nj = Math.min(cfg.circles, n);
    var st = {
      n: n, joints: nj,
      cre: new Float64Array(n), cim: new Float64Array(n),
      rotRe: new Float64Array(n), rotIm: new Float64Array(n),
      r4Re: new Float64Array(n), r4Im: new Float64Array(n),
      curRe: new Float64Array(n), curIm: new Float64Array(n),
      rad: new Float64Array(n),
      jx: new Float64Array(nj), jy: new Float64Array(nj),
      px: new Float32Array(cfg.maxPoints), py: new Float32Array(cfg.maxPoints),
      brk: new Uint8Array(cfg.maxPoints),          // 1 = 这一点是「抬笔跳线」的落点
      bridges: src.bridges || [],                  // 归一化 t 区间，区间内不画
      count: 1, sample: 0, built: false, m2: cfg.minStep * cfg.minStep,
      total: Math.round(cfg.drawSeconds * cfg.sampleRate),
      ox: 0, oy: 0, ns: 1, slot: 0, start: 0,
      tipX: 0, tipY: 0, lastX: 0, lastY: 0
    };
    for (i = 0; i < n; i++) {
      t = terms[i];
      th = TAU * t[0] / cfg.sampleRate;
      st.cre[i] = t[1]; st.cim[i] = t[2];
      st.rotRe[i] = Math.cos(th); st.rotIm[i] = Math.sin(th);
      st.r4Re[i] = Math.cos(th * 4); st.r4Im[i] = Math.sin(th * 4);
      st.curRe[i] = t[1]; st.curIm[i] = t[2];
    }
    // 稀疏采样估包围盒，只为归一化，不参与动画
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    var cr = st.cre.slice(0), ci = st.cim.slice(0);
    var sr = new Float64Array(n), si = new Float64Array(n), a12;
    for (i = 0; i < n; i++) {
      a12 = TAU * terms[i][0] * 12 / cfg.sampleRate;
      sr[i] = Math.cos(a12); si[i] = Math.sin(a12);
    }
    for (var s = 0; s <= st.total; s += 12) {
      var x = 0, y = 0, na, nb;
      for (i = 0; i < n; i++) {
        x += cr[i]; y += ci[i];
        na = cr[i] * sr[i] - ci[i] * si[i];
        nb = cr[i] * si[i] + ci[i] * sr[i];
        cr[i] = na; ci[i] = nb;
      }
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    st.ox = (minX + maxX) / 2;
    st.oy = (minY + maxY) / 2;
    st.ns = 1 / (Math.max(maxX - minX, maxY - minY) || 1);
    for (i = 0; i < n; i++) st.rad[i] = Math.sqrt(st.cre[i] * st.cre[i] + st.cim[i] * st.cim[i]) * st.ns;
    // 起点（t = 0 的笔尖）先落一个点
    var sx = 0, sy = 0;
    for (i = 0; i < n; i++) { sx += st.cre[i]; sy += st.cim[i]; }
    st.px[0] = (sx - st.ox) * st.ns;
    st.py[0] = (st.oy - sy) * st.ns;   // canvas y 轴向下，取反
    st.count = 1; st.lastX = st.px[0]; st.lastY = st.py[0];
    st.tipX = st.lastX; st.tipY = st.lastY;
    return st;
  }

  /* 前进一个采样点：600 项复数累加，顺带记下前 150 个关节 */
  function step(st, rr, ri, inc) {
    var n = st.n, cr = st.curRe, ci = st.curIm, nj = st.joints;
    var jx = st.jx, jy = st.jy, ox = st.ox, oy = st.oy, ns = st.ns;
    var x = 0, y = 0, i, a, b;
    for (i = 0; i < n; i++) {
      a = cr[i] * rr[i] - ci[i] * ri[i];
      b = cr[i] * ri[i] + ci[i] * rr[i];
      cr[i] = a; ci[i] = b;
      x += a; y += b;
      if (i < nj) { jx[i] = (x - ox) * ns; jy[i] = (oy - y) * ns; }
    }
    st.sample += inc;
    var tx = (x - ox) * ns, ty = (oy - y) * ns;
    st.tipX = tx; st.tipY = ty;
    var dx = tx - st.lastX, dy = ty - st.lastY;
    if (st.count < st.px.length && dx * dx + dy * dy >= st.m2) {
      st.px[st.count] = tx; st.py[st.count] = ty;
      if (st.bridges.length) {
        var tn = st.sample > st.total ? 1 : st.sample / st.total;
        for (var k = 0; k < st.bridges.length; k++) {
          if (tn >= st.bridges[k][0] && tn < st.bridges[k][1]) { st.brk[st.count] = 1; break; }
        }
      }
      st.count++; st.lastX = tx; st.lastY = ty;
    }
  }

  function resetChar(st) {
    st.sample = 0;
    st.curRe.set(st.cre); st.curIm.set(st.cim);
    st.count = 1; st.lastX = st.px[0]; st.lastY = st.py[0];
    st.tipX = st.lastX; st.tipY = st.lastY;
    st.jx.fill(0); st.jy.fill(0);
  }

  function mount(canvas, data, options) {
    var noop = { destroy: function () {}, setPaused: function () {} };
    if (!canvas || !canvas.getContext || !data || !data.chars) return noop;

    var cfg = {}, key;
    for (key in DEFAULTS) cfg[key] = DEFAULTS[key];
    if (options) for (key in options) if (key in DEFAULTS) cfg[key] = options[key];

    var ctx = canvas.getContext('2d');
    var root = document.documentElement;
    var mq = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var reduced = !!(mq && mq.matches);

    var chars = [], i;
    for (i = 0; i < data.chars.length; i++) {
      var st = prepChar(data.chars[i], cfg);
      if (st) chars.push(st);
    }
    if (!chars.length) return noop;

    // 时间线：逐字书写，整句循环
    var t0 = 0, mid = (chars.length - 1) / 2;
    for (i = 0; i < chars.length; i++) {
      chars[i].start = t0;
      chars[i].slot = i - mid;
      t0 += cfg.drawSeconds + cfg.beat;
    }
    var cycle = t0 - cfg.beat + cfg.hold + cfg.fade;
    var fadeStart = cycle - cfg.fade;

    canvas.style.pointerEvents = 'none';   // 绝不拦截任何点击

    var W = 1, H = 1, dpr = 1;
    var layout = { size: 1, adv: 1, x: 0, y: 0 };
    var cur = { accent: { r: 0, g: 0, b: 0 }, muted: { r: 0, g: 0, b: 0 }, bg: { r: 0, g: 0, b: 0 } };
    var tgt = { accent: { r: 0, g: 0, b: 0 }, muted: { r: 0, g: 0, b: 0 }, bg: { r: 0, g: 0, b: 0 } };
    var cssAccent = '', cssMuted = '';
    var clock = 0, running = false, paused = false, dead = false, raf = 0, rz = 0, last = 0;

    function refresh(instant) {
      var cs = global.getComputedStyle(root);
      readVar(cs, '--accent', FALLBACK.accent, tgt.accent);
      readVar(cs, '--text-muted', FALLBACK.muted, tgt.muted);
      readVar(cs, '--bg-primary', FALLBACK.bg, tgt.bg);
      if (instant) {
        copyColor(cur.accent, tgt.accent);
        copyColor(cur.muted, tgt.muted);
        copyColor(cur.bg, tgt.bg);
        cssAccent = css(cur.accent);
        cssMuted = css(cur.muted);
      }
    }

    function resize() {
      var rect = canvas.getBoundingClientRect();
      var cw = Math.round(rect.width) || global.innerWidth || 1;
      var ch = Math.round(rect.height) || global.innerHeight || 1;
      dpr = Math.min(cfg.dprCap, global.devicePixelRatio || 1);
      W = cw; H = ch;
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
      layout.size = Math.min(cw * 0.30, ch * 0.34, 420);
      layout.adv = layout.size * 1.04;
      layout.x = cw * 0.5;
      layout.y = ch * 0.42;
    }

    function drawChar(st, inkA, rigA) {
      if (st.count < 2 || inkA < 0.004) return;
      var s = layout.size;
      var ox = layout.x + st.slot * layout.adv, oy = layout.y;
      var n = st.count, i, r, cx, cy;

      ctx.beginPath();
      ctx.moveTo(ox + st.px[0] * s, oy + st.py[0] * s);
      for (i = 1; i < n; i++) {
        // 轮廓之间是抬笔跳线，断开而不是连过去
        if (st.brk[i]) ctx.moveTo(ox + st.px[i] * s, oy + st.py[i] * s);
        else ctx.lineTo(ox + st.px[i] * s, oy + st.py[i] * s);
      }
      ctx.globalAlpha = inkA;
      ctx.strokeStyle = cssMuted;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      if (rigA < 0.004) return;
      var nj = st.joints;
      ctx.strokeStyle = cssAccent;

      // 圆：攒成一条 path，只 stroke 一次
      ctx.globalAlpha = rigA * 0.7;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (i = 0; i < nj; i++) {
        r = st.rad[i] * s;
        if (r < 0.5) continue;
        cx = i === 0 ? ox : ox + st.jx[i - 1] * s;
        cy = i === 0 ? oy : oy + st.jy[i - 1] * s;
        ctx.moveTo(cx + r, cy);
        ctx.arc(cx, cy, r, 0, TAU);
      }
      ctx.stroke();

      // 向量链
      ctx.globalAlpha = rigA;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      for (i = 0; i < nj; i++) ctx.lineTo(ox + st.jx[i] * s, oy + st.jy[i] * s);
      ctx.stroke();

      // 笔尖
      ctx.globalAlpha = Math.min(1, rigA * 3.5);
      ctx.fillStyle = cssAccent;
      ctx.beginPath();
      ctx.arc(ox + st.tipX * s, oy + st.tipY * s, 1.7, 0, TAU);
      ctx.fill();
    }

    function clearAll() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
    }

    function staticFrame() {
      for (var c = 0; c < chars.length; c++) {
        var st = chars[c];
        if (st.built) continue;
        while (st.sample < st.total) step(st, st.r4Re, st.r4Im, 4); // 静态成图用粗采样换首屏速度
        st.built = true;
      }
      clearAll();
      var dark = luma(cur.bg) < 0.45;
      for (var j = 0; j < chars.length; j++) drawChar(chars[j], dark ? 0.20 : 0.14, 0);
      ctx.globalAlpha = 1;
    }

    function frame(now) {
      raf = global.requestAnimationFrame(frame);
      var dt = last ? (now - last) / 1000 : 0;
      last = now;
      if (dt > 0.1) dt = 0.1;

      if (mix(cur.accent, tgt.accent, dt * 5) | mix(cur.muted, tgt.muted, dt * 5) | mix(cur.bg, tgt.bg, dt * 5)) {
        cssAccent = css(cur.accent);
        cssMuted = css(cur.muted);
      }

      var t = clock + dt;
      if (t >= cycle) {
        t -= cycle;
        for (var r = 0; r < chars.length; r++) resetChar(chars[r]);
      }
      clock = t;

      clearAll();
      var dark = luma(cur.bg) < 0.45;
      var inkBase = dark ? 0.22 : 0.15;
      var rigBase = dark ? 0.13 : 0.11;
      var fu = (clock - fadeStart) / cfg.fade;
      var fadeK = fu > 0 ? 1 - ease(Math.min(1, fu)) : 1;

      for (var c = 0; c < chars.length; c++) {
        var st = chars[c];
        var local = clock - st.start;
        if (local < 0) continue;

        var p = local / cfg.drawSeconds;
        if (p > 1) p = 1;
        var need = Math.round(p * st.total);
        while (st.sample < need) step(st, st.rotRe, st.rotIm, 1);  // 每字每帧只累加一次

        var dry = (local - cfg.drawSeconds) / 1.6;
        dry = dry < 0 ? 0 : (dry > 1 ? 1 : dry);
        var inkA = inkBase * (1 - 0.42 * dry) * fadeK;

        var rigA = 0;
        if (local <= cfg.drawSeconds + 0.9) {
          var ap = local < 0.3 ? local / 0.3 : 1;
          var vp = local > cfg.drawSeconds ? 1 - (local - cfg.drawSeconds) / 0.9 : 1;
          rigA = rigBase * ap * vp * fadeK;
        }
        drawChar(st, inkA, rigA);
      }
      ctx.globalAlpha = 1;
    }

    function start() {
      if (dead || paused || reduced || running) return;
      running = true; last = 0;
      raf = global.requestAnimationFrame(frame);
    }

    function stop() {
      running = false;
      if (raf) global.cancelAnimationFrame(raf);
      raf = 0; last = 0;
    }

    function onVis() { if (document.hidden) stop(); else start(); }
    function onBlur() { stop(); }
    function onFocus() { start(); }
    function onResize() {
      if (rz) return;
      rz = global.requestAnimationFrame(function () {
        rz = 0;
        resize();
        if (reduced) staticFrame();
      });
    }
    function onTheme() {
      refresh(reduced);
      if (reduced) staticFrame();   // 静态模式没有过渡循环，直接换色重画
    }

    function destroy() {
      dead = true;
      stop();
      document.removeEventListener('visibilitychange', onVis);
      document.removeEventListener('dsh:themechange', onTheme);
      global.removeEventListener('blur', onBlur);
      global.removeEventListener('focus', onFocus);
      global.removeEventListener('resize', onResize);
      if (rz) global.cancelAnimationFrame(rz);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    function setPaused(v) {
      paused = !!v;
      if (paused) stop(); else start();
    }

    resize();
    refresh(true);

    document.addEventListener('visibilitychange', onVis);
    document.addEventListener('dsh:themechange', onTheme);
    global.addEventListener('blur', onBlur);
    global.addEventListener('focus', onFocus);
    global.addEventListener('resize', onResize);

    if (reduced) staticFrame(); else start();

    return { destroy: destroy, setPaused: setPaused };
  }

  global.FourierBackground = {
    mount: mount,
    /* 方便直接按 URL 挂载；任何失败（404 / 网络 / JSON）都静默返回 null */
    load: function (canvas, url, options) {
      if (!global.fetch) return Promise.resolve(null);
      return global.fetch(url, { credentials: 'same-origin' })
        .then(function (res) { return res && res.ok ? res.json() : null; })
        .then(function (data) { return data ? mount(canvas, data, options) : null; })
        .catch(function () { return null; });
    }
  };
})(window);
