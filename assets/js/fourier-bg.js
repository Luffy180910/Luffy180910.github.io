/* ── FourierBackground · 「烨神」字纹 ─────────────────────────────
   位置：首页扉页右侧，没有边框；宽高由 CSS 决定，笔迹、圆、笔尖全部画在
         canvas 内部，页面上任何文字都不与之重叠。
   尺度：单字边长 min(版宽 42%, 版高 80%, 440px)，双字水平并排、居中。
   层级：笔迹(--ink) > 向量链 / 旋转圆(--accent) > 淡字形 > 纸面。

   ── 圆的分级 ───────────────────────────────────────────────────
   按归一化半径（字宽 = 1）降序排一次，分三级落墨：

     级   数量   半径下限   alpha(× rigPeak)  线宽
     A    ≤8     0.030      1.00              1.05px   骨架：慢速大圆
     B   ≤22     0.012      0.55              0.85px   中景：看得出嵌套
     C   ≤26     0.0065     0.28              0.70px   笔尖附近的「结」
     丢弃  ∞     <0.0065    —                 —        亚像素圆只会糊成一团灰

   所有圆一律实线：没有 setLineDash，也没有任何开关。两字同屏时不会再出现
   两层虚线互相咬合。分级本身是信噪比的选择——眼睛读的只是 A 级那几个慢圈，
   把落墨量集中到少数大圆上，比把 100 个圆平均到 0.1 亮一个数量级。

   ── 亮度 ───────────────────────────────────────────────────────
   字是主角，所以笔迹直接用正文墨色；圆始终低一档。
       暗色：笔迹 0.95 · 圆 0.46      亮色：笔迹 0.92 · 圆 0.42
   开场先铺一层极淡的完整字形（0.07），第一眼就能认出在写什么；换成 N=12 或
   60 时它仍是目标字形，逼近误差一目了然。写完一个字后轮廓填实。
   不糊的四条保证：
   1) 三级 1.00 / 0.55 / 0.28 的落差始终保留，提亮是整条曲线一起抬，不是拉平。
   2) 半径 < 1.2px 的圆整只跳过；C 级在亮色下整级关闭。
   3) 圆线宽 ≤ 笔迹 1.60px；全场唯一的实心圆是 1.8px 的笔尖。
   4) 向量链只画最长的 18 节：再往后每节已短于一像素，画了只有噪点。

   ── 节奏 ───────────────────────────────────────────────────────
   一个字的完整笔迹用 samples=6000 步走完（每步相位增量 TAU*f/samples），
   这 6000 步均匀摊在 drawSeconds 秒里 —— 即 15s 一个字，不是每秒一遍。
   烨 0–15s → 停 1.1s → 神 16.1–31.1s → 静置 4s → 2.4s 渐隐 → 循环（≈37.5s）。
   圆：随笔画 0.55s 淡入 → 写完后再站 0.35s → 0.5s 内退干净。
   机构先撤、墨迹后干：写完一个字，仪器收起来。

   ── 降级 ───────────────────────────────────────────────────────
   每 45 帧量一次平均帧时，>21ms（≈47fps）降一档，只降不升（避免抖动）：
     0: A8/B22/C26, dpr≤2   1: A6/B13/C0, dpr≤1.5   2: A4/B7/C0, dpr≤1
   ─────────────────────────────────────────────────────────────── */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;

  var DEFAULTS = {
    drawSeconds: 15,   // 每字 15s
    samples: 6000,     // 一个字的总采样步数：每步相位增量 TAU*f/samples，
                       // 走满 samples 步正好 t=1，即一个字画完一遍
    circles: 220,      // 逐帧跟踪的关节数：必须覆盖半径排名前 56 的项，否则圆心缺失
    beat: 1.1,
    hold: 4.0,
    fade: 2.4,
    minStep: 0.005,
    maxPoints: 12000,
    dprCap: 2
  };

  /* 圆的三级配置：minR 是归一化半径准入线，k 是相对 rigPeak 的倍数，w 是线宽 */
  var RING = {
    a: { count: 8,  minR: 0.0300, k: 1.00, w: 1.05 },
    b: { count: 22, minR: 0.0120, k: 0.55, w: 0.85 },
    c: { count: 26, minR: 0.0065, k: 0.28, w: 0.70 }
  };
  var RING_CAP = RING.a.count + RING.b.count + RING.c.count;

  var QUALITY = [
    { a: 8, b: 22, c: 26, dpr: 2.0 },
    { a: 6, b: 13, c: 0,  dpr: 1.5 },
    { a: 4, b: 7,  c: 0,  dpr: 1.0 }
  ];

  /* 落墨峰值：圆永远比笔迹低一档（依据见文件头「亮度」） */
  var INK = { dark: 0.95, light: 0.92 };
  var RIG = { dark: 0.46, light: 0.42 };
  var GHOST = { dark: 0.075, light: 0.07 };  // 未写之前的淡字形
  var FILL = { dark: 0.90, light: 0.88 };    // 写完一个字后填实的浓度
  var GHOST_STEP = 4;
  var CHAIN_LINKS = 18;
  var TIP_R = 1.8;
  var INK_W = 1.60;

  var FALLBACK = {
    accent: { r: 200, g: 168, b: 105 },
    muted: { r: 233, g: 227, b: 215 },
    bg: { r: 22, g: 19, b: 15 }
  };

  function clampByte(v) {
    var s = String(v).trim(), n = parseFloat(s);
    if (!isFinite(n)) n = 0;
    if (s.indexOf('%') > -1) n *= 2.55;
    return n < 0 ? 0 : (n > 255 ? 255 : n);
  }

  /* 计算后的自定义属性是「rgb(200 168 105)」空格语法（var() 已展开），
     旧实现按逗号切分会读成 200,0,0。这里逗号 / 空格 / 斜杠三种都吃。 */
  function parseColor(raw, fb) {
    if (!raw) return fb;
    var s = String(raw).trim(), m, p;
    if (s.charAt(0) === '#') {
      s = s.slice(1);
      if (s.length === 3 || s.length === 4) s = s.slice(0, 3).replace(/./g, '$&$&');
      if (s.length < 6) return fb;
      return { r: parseInt(s.slice(0, 2), 16), g: parseInt(s.slice(2, 4), 16), b: parseInt(s.slice(4, 6), 16) };
    }
    m = s.match(/^rgba?\(([^)]+)\)/i);
    if (m) {
      p = m[1].trim().split(/[\s,\/]+/);
      if (p.length >= 3) return { r: clampByte(p[0]), g: clampByte(p[1]), b: clampByte(p[2]) };
      return fb;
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

  function mix(a, b, k) {
    var dr = b.r - a.r, dg = b.g - a.g, db = b.b - a.b;
    if (Math.abs(dr) + Math.abs(dg) + Math.abs(db) < 0.6) {
      if (dr || dg || db) { copyColor(a, b); return 1; }
      return 0;
    }
    a.r += dr * k; a.g += dg * k; a.b += db * k;
    return 1;
  }

  /* 预计算：旋转相量、包围盒、归一化、起点、可画的圆（按半径降序） */
  function prepChar(src, cfg) {
    if (!src || !src.terms || !src.terms.length) return null;
    var terms = src.terms, n = terms.length, i, t, th;
    var nj = Math.min(cfg.circles, n);
    var st = {
      label: src.char || '',
      n: n, activeN: n, joints: nj,
      cre: new Float64Array(n), cim: new Float64Array(n),
      rotRe: new Float64Array(n), rotIm: new Float64Array(n),
      r4Re: new Float64Array(n), r4Im: new Float64Array(n),
      curRe: new Float64Array(n), curIm: new Float64Array(n),
      rad: new Float64Array(n),
      rings: [],
      jx: new Float64Array(nj), jy: new Float64Array(nj),
      px: new Float32Array(cfg.maxPoints), py: new Float32Array(cfg.maxPoints),
      brk: new Uint8Array(cfg.maxPoints),          // 1 = 抬笔跳线的落点
      bridges: src.bridges || [],                  // 归一化 t 区间，区间内不连
      count: 1, sample: 0, built: false, m2: cfg.minStep * cfg.minStep,
      total: cfg.samples,        // 一个字走完一遍所需的总步数（与 drawSeconds 无关）
      ox: 0, oy: 0, ns: 1, x0: 0, y0: 0, slot: 0, start: 0,
      tipX: 0, tipY: 0, lastX: 0, lastY: 0
    };
    for (i = 0; i < n; i++) {
      t = terms[i];
      th = TAU * t[0] / cfg.samples;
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
      a12 = TAU * terms[i][0] * GHOST_STEP / cfg.samples;
      sr[i] = Math.cos(a12); si[i] = Math.sin(a12);
    }
    var gx = [], gy = [], gb = [], gi, gt;
    for (var s = 0; s <= st.total; s += GHOST_STEP) {
      var x = 0, y = 0, na, nb;
      for (i = 0; i < n; i++) {
        x += cr[i]; y += ci[i];
        na = cr[i] * sr[i] - ci[i] * si[i];
        nb = cr[i] * si[i] + ci[i] * sr[i];
        cr[i] = na; ci[i] = nb;
      }
      gt = s / st.total;
      for (gi = 0, na = 0; gi < st.bridges.length; gi++) {
        if (gt >= st.bridges[gi][0] && gt < st.bridges[gi][1]) { na = 1; break; }
      }
      gx.push(x); gy.push(y); gb.push(na);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    st.ox = (minX + maxX) / 2;
    st.oy = (minY + maxY) / 2;
    st.ns = 1 / (Math.max(maxX - minX, maxY - minY) || 1);
    // 目标字形（全部 N 项）归一化后留底：动画开始前先以极淡的墨色铺一层
    for (gi = 0; gi < gx.length; gi++) {
      gx[gi] = (gx[gi] - st.ox) * st.ns;
      gy[gi] = (st.oy - gy[gi]) * st.ns;
    }
    st.gx = gx; st.gy = gy; st.gb = gb;
    st.w = (maxX - minX) * st.ns;          // 归一化宽度，排版时按实际字宽留间距
    for (i = 0; i < n; i++) st.rad[i] = Math.sqrt(st.cre[i] * st.cre[i] + st.cim[i] * st.cim[i]) * st.ns;

    rebuildActive(st);
    resetChar(st);
    return st;
  }

  function rebuildActive(st) {
    var m = st.activeN, lim = Math.min(m, st.joints), i;
    var minR = m <= 64 ? 0.0015 : RING.c.minR;
    var ord = [];
    for (i = 0; i < lim; i++) if (st.rad[i] >= minR) ord.push(i);
    ord.sort(function (p, q) { return st.rad[q] - st.rad[p]; });
    st.rings = ord.slice(0, RING_CAP);

    var sx = 0, sy = 0;
    for (i = 0; i < m; i++) { sx += st.cre[i]; sy += st.cim[i]; }
    st.x0 = (sx - st.ox) * st.ns;
    st.y0 = (st.oy - sy) * st.ns;   // canvas y 轴向下，取反
  }

  /* 前进一个采样点：activeN 项复数累加，顺带记下前 nj 个关节 */
  function step(st, rr, ri, inc) {
    var n = st.activeN, cr = st.curRe, ci = st.curIm, nj = Math.min(n, st.joints);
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
    st.sample = 0; st.built = false;
    st.curRe.set(st.cre); st.curIm.set(st.cim);
    st.px[0] = st.x0; st.py[0] = st.y0;
    st.brk.fill(0);
    st.count = 1; st.lastX = st.x0; st.lastY = st.y0;
    st.tipX = st.x0; st.tipY = st.y0;
    st.jx.fill(0); st.jy.fill(0);
  }

  function mount(canvas, data, options) {
    var noop = {
      destroy: function () {},
      setPaused: function () {},
      setHarmonics: function () {},
      getHarmonics: function () { return 600; },
      restart: function () {}
    };
    if (!canvas || !canvas.getContext || !data || !data.chars) return noop;

    var cfg = {}, key;
    for (key in DEFAULTS) cfg[key] = DEFAULTS[key];
    if (options) for (key in options) if (key in DEFAULTS) cfg[key] = options[key];
    var onStateChange = options && typeof options.onStateChange === 'function' ? options.onStateChange : null;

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
    var darkNow = true, qual = 0, ftSum = 0, ftN = 0;
    var activeHarmonics = chars[0].activeN, lastStageIdx = -1;

    function notifyStage(idx) {
      if (!onStateChange) return;
      onStateChange({
        index: idx,
        char: chars[idx] ? chars[idx].label : '',
        harmonics: activeHarmonics
      });
    }

    function refresh(instant) {
      var cs = global.getComputedStyle(root);
      readVar(cs, '--accent', FALLBACK.accent, tgt.accent);
      readVar(cs, '--ink', FALLBACK.muted, tgt.muted);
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
      dpr = Math.min(QUALITY[qual].dpr, cfg.dprCap, global.devicePixelRatio || 1);
      W = cw; H = ch;
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
      // 画布是「图版」的版心：字宽取宽高的小者，
      // 但字间距按每个字的**实际宽度**算——草书字形宽高比差异大，
      // 固定 1.06 倍字高的步进会让相邻两字重叠。
      var gap = 0.16;                       // 字距（相对字高）
      var wsum = 0, jj;
      for (jj = 0; jj < chars.length; jj++) wsum += chars[jj].w || 1;
      var spanUnits = wsum + (chars.length - 1) * gap;
      var sizeW = (cw * 0.80) / spanUnits;  // 整组不超出版宽；再留出圆环半径的余量
      // 窄屏画布宽度本来就小，0.30 的占宽会让字缩得很小；放宽到 0.42，
      // 让加高后的图版里字纹把上下留白填起来，而不是缩在中间
      var wf = cw < 520 ? 0.46 : 0.42;
      layout.size = Math.min(cw * wf, ch * 0.80, 440, sizeW);
      layout.adv = ((wsum / Math.max(1, chars.length - 1)) * 0.5 + gap) * layout.size;
      layout.x = cw * 0.5;
      layout.y = ch * 0.5;
    }

    /* 一组圆：逐圆 arc，攒成一条 path 只 stroke 一次。全部实线。 */
    function strokeRings(st, ox, oy, s, from, count, alpha, width) {
      if (count <= 0 || alpha < 0.004) return;
      var rings = st.rings, jx = st.jx, jy = st.jy;
      var end = from + count, k, r, cx, cy, drew = 0;
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = cssAccent;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (var m = from; m < end; m++) {
        k = rings[m];
        r = st.rad[k] * s;
        if (r < 1.2) continue;                 // 亚像素圆不画，省的是脏不是像素
        cx = k ? ox + jx[k - 1] * s : ox;
        cy = k ? oy + jy[k - 1] * s : oy;
        ctx.moveTo(cx + r, cy);
        ctx.arc(cx, cy, r, 0, TAU);
        drew = 1;
      }
      if (drew) ctx.stroke();
    }

    /* 一条闭合轮廓集：桥接段（抬笔）断开。奇偶填充让笔画实、字心空。 */
    function traceOutline(px, py, brk, n, ox, oy, s) {
      ctx.beginPath();
      ctx.moveTo(ox + px[0] * s, oy + py[0] * s);
      for (var i = 1; i < n; i++) {
        if (brk[i]) ctx.moveTo(ox + px[i] * s, oy + py[i] * s);
        else ctx.lineTo(ox + px[i] * s, oy + py[i] * s);
      }
    }

    function drawGhost(st, alpha) {
      if (alpha < 0.004) return;
      traceOutline(st.gx, st.gy, st.gb, st.gx.length,
        layout.x + st.slot * layout.adv, layout.y, layout.size);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = cssMuted;
      ctx.fill('evenodd');
    }

    function drawChar(st, inkA, rigA, fillA) {
      var s = layout.size;
      var ox = layout.x + st.slot * layout.adv;
      var oy = layout.y;
      var i, n;

      // ① 笔迹：轮廓之间是抬笔跳线，moveTo 断开而不是连过去
      if (st.count > 1 && inkA > 0.004) {
        var px = st.px, py = st.py;
        n = st.count;
        traceOutline(px, py, st.brk, n, ox, oy, s);
        if (fillA > 0.004) {
          ctx.globalAlpha = fillA;
          ctx.fillStyle = cssMuted;
          ctx.fill('evenodd');
        }
        ctx.globalAlpha = inkA;
        ctx.strokeStyle = cssMuted;
        ctx.lineWidth = INK_W;
        ctx.stroke();
      }

      if (rigA < 0.004) return;

      var jx = st.jx, jy = st.jy;
      var links = Math.min(st.activeN, st.joints, CHAIN_LINKS);

      // ② 向量链：只画最长的 18 节
      ctx.globalAlpha = rigA * 0.9;
      ctx.strokeStyle = cssAccent;
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      for (i = 0; i < links; i++) ctx.lineTo(ox + jx[i] * s, oy + jy[i] * s);
      ctx.stroke();

      var rings = st.rings;
      var q = QUALITY[qual];
      var nA = Math.min(q.a, rings.length);
      var nB = Math.max(0, Math.min(q.b, rings.length - nA));
      var nC = darkNow ? Math.max(0, Math.min(q.c, rings.length - nA - nB)) : 0;
      var themeK = darkNow ? 1 : 0.8;

      // ③ 圆：三级、一律实线，一级一条 path
      strokeRings(st, ox, oy, s, 0, nA, rigA * RING.a.k, RING.a.w);
      strokeRings(st, ox, oy, s, nA, nB, rigA * RING.b.k * themeK, RING.b.w);
      strokeRings(st, ox, oy, s, nA + nB, nC, rigA * RING.c.k, RING.c.w);

      // ④ 笔尖
      ctx.globalAlpha = Math.min(1, rigA * 3.4);
      ctx.fillStyle = cssAccent;
      ctx.beginPath();
      ctx.arc(ox + st.tipX * s, oy + st.tipY * s, TIP_R, 0, TAU);
      ctx.fill();
    }

    function clearAll() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
    }

    function peaks() {
      darkNow = luma(cur.bg) < 0.45;
      return darkNow ? { ink: INK.dark, rig: RIG.dark, ghost: GHOST.dark, fill: FILL.dark }
                     : { ink: INK.light, rig: RIG.light, ghost: GHOST.light, fill: FILL.light };
    }

    /* reduced-motion：不播动画，但保留一张「冻结的机构」静态图 ——
       0.55× 峰值，圆和链都在终点位置，是设计签名而不是运动。
       想只要笔迹，把这里的 rig 传 0 即可。 */
    function staticFrame() {
      for (var c = 0; c < chars.length; c++) {
        var st = chars[c];
        if (st.built) continue;
        while (st.sample < st.total) step(st, st.r4Re, st.r4Im, 4);
        st.built = true;
      }
      clearAll();
      var pk = peaks();
      for (var j = 0; j < chars.length; j++) drawChar(chars[j], pk.ink, pk.rig * 0.55, pk.fill * 0.25);
      ctx.globalAlpha = 1;
    }

    function frame(now) {
      raf = global.requestAnimationFrame(frame);
      var dt = last ? (now - last) / 1000 : 0;
      last = now;
      if (dt > 0.1) dt = 0.1;

      // 帧时监测：只降不升，避免在阈值上来回抖
      if (dt > 0) { ftSum += dt; ftN++; }
      if (ftN >= 45) {
        var avg = ftSum / ftN;
        ftSum = 0; ftN = 0;
        if (avg > 0.021 && qual < QUALITY.length - 1 && clock > 2) {
          qual++;
          resize();
        }
      }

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

      var stageIdx = 0;
      for (var si = chars.length - 1; si >= 0; si--) {
        if (clock >= chars[si].start) { stageIdx = si; break; }
      }
      if (stageIdx !== lastStageIdx) {
        lastStageIdx = stageIdx;
        notifyStage(stageIdx);
      }

      clearAll();
      var pk = peaks();
      var fu = (clock - fadeStart) / cfg.fade;
      var fadeK = fu > 0 ? 1 - ease(Math.min(1, fu)) : 1;

      for (var c = 0; c < chars.length; c++) {
        var st = chars[c];
        var local = clock - st.start;
        drawGhost(st, pk.ghost);
        if (local < 0) continue;

        var p = local / cfg.drawSeconds;
        if (p > 1) p = 1;
        var need = Math.round(p * st.total);
        while (st.sample < need) step(st, st.rotRe, st.rotIm, 1);

        var dry = (local - cfg.drawSeconds) / 1.6;
        dry = dry < 0 ? 0 : (dry > 1 ? 1 : dry);
        var inkA = pk.ink * fadeK;
        var fillA = pk.fill * ease(dry) * fadeK;

        // 圆的进退：0.55s 淡入 → 写完后再站 0.35s → 0.5s 退干净
        var rigA = 0;
        var lt = local - cfg.drawSeconds;
        if (lt <= 0.35) {
          rigA = pk.rig * ease(Math.min(1, local / 0.55)) * fadeK;
        } else if (lt < 0.85) {
          rigA = pk.rig * (1 - ease((lt - 0.35) / 0.5)) * fadeK;
        }
        drawChar(st, inkA, rigA, fillA);
      }
      ctx.globalAlpha = 1;
    }

    function start() {
      if (dead || paused || reduced || running) return;
      if (!canvas.getClientRects().length) return;   // 画布被隐藏就别空转 rAF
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
        else if (!running) start();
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

    function setHarmonics(nTerms) {
      var target = Math.max(2, Math.min(chars[0].n, nTerms | 0));
      activeHarmonics = target;
      for (var c = 0; c < chars.length; c++) {
        var st = chars[c];
        st.activeN = Math.min(st.n, target);
        rebuildActive(st);
        resetChar(st);
        if (!reduced) {
          var local = clock - st.start;
          if (local > 0) {
            var p = Math.min(1, local / cfg.drawSeconds);
            var need = Math.round(p * st.total);
            while (st.sample < need) step(st, st.rotRe, st.rotIm, 1);
          }
        }
      }
      if (reduced) staticFrame();
      notifyStage(lastStageIdx >= 0 ? lastStageIdx : 0);
    }

    function restart() {
      clock = 0;
      lastStageIdx = -1;
      for (var c = 0; c < chars.length; c++) resetChar(chars[c]);
      if (reduced) staticFrame();
      else if (!running && !paused) start();
      notifyStage(0);
    }

    resize();
    refresh(true);

    document.addEventListener('visibilitychange', onVis);
    document.addEventListener('dsh:themechange', onTheme);
    global.addEventListener('blur', onBlur);
    global.addEventListener('focus', onFocus);
    global.addEventListener('resize', onResize);

    if (reduced) {
      staticFrame();
      notifyStage(0);
    } else {
      start();
    }

    return {
      destroy: destroy,
      setPaused: setPaused,
      setHarmonics: setHarmonics,
      getHarmonics: function () { return activeHarmonics; },
      restart: restart
    };
  }

  global.FourierBackground = {
    mount: mount,
    load: function (canvas, url, options) {
      if (!global.fetch) return Promise.resolve(null);
      return global.fetch(url, { credentials: 'same-origin' })
        .then(function (res) { return res && res.ok ? res.json() : null; })
        .then(function (data) { return data ? mount(canvas, data, options) : null; })
        .catch(function () { return null; });
    }
  };
})(window);
