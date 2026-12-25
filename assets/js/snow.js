/**
 * 积雪与滚雪球 — projects/snow/index.html
 *
 * 积雪不是粒子，而是一维高度场：每隔 COL 像素记两个数，薄层 thin 和雪堆 mound，
 * 画面上的雪高就是两者之和。飘落的雪花只负责好看，不参与堆积。
 *
 * 单位：长度是 CSS 像素；质量是松雪的面积（px²），所以“从地里挖走多少”可以
 * 直接加到球上。球是压实的雪，同样的质量只占 1 / PACK 的面积。
 *
 * 目录：参数 · 工具 · 高度场 · 雪球 · 碎雪与雪花 · 指针 · 绘制 · 帧循环 · 控件
 */
(function () {
  'use strict';

  const stage = document.getElementById('snow-stage');
  const canvas = document.getElementById('snow-canvas');
  const ledgeBox = document.getElementById('snow-ledge');
  if (!stage || !canvas || !ledgeBox) return;
  const ctx = canvas.getContext('2d');

  /* ----- 参数 ------------------------------------------------------------ */
  const COL = 2;               // 每一列的宽度
  const THIN = 10;             // 薄层上限
  const MOUND = 62;            // 雪堆上限
  const THIN_TAU = 6;          // 薄层回填的时间常数，秒
  const MOUND_TIME = 150;      // 雪堆从零长到上限要多久，秒
  const SETTLE_TAU = 25;       // 堆过上限的雪慢慢压实回去，秒
  const SLOPE = 1.1;           // 相邻两列的高差超过它就往下滑
  const PACK = 1.6;            // 球比松雪密多少
  const MAX_D = 65;            // 球滚到这个直径就散
  const MAX_MASS = PACK * Math.PI * (MAX_D / 2) ** 2;
  const START_TRAVEL = 26;     // 慢扫这么远以后，推着的雪才成球
  const START_MASS = 130;
  const FAST = 600;            // 比这更快只会扬雪，px/s
  const BRUSH = 7;             // 指针半径
  const GRAVITY = 1500;
  const CHIP = 520;            // 落地快过它会掉渣，px/s
  const SHATTER = 1300;        // 快过它整个碎掉
  const MAX_BALLS = 14;
  const MAX_GRAINS = 420;

  /* ----- 工具 ------------------------------------------------------------ */
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (lo, hi, v) => {
    const t = clamp((v - lo) / (hi - lo), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const radiusOf = (mass) => Math.sqrt(Math.max(0, mass) / (PACK * Math.PI));
  const rand = (lo, hi) => lo + Math.random() * (hi - lo);

  function hash(n) {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  }
  // 平滑的一维值噪声，0..1
  function noise(x) {
    const i = Math.floor(x);
    const f = x - i;
    return lerp(hash(i), hash(i + 1), f * f * (3 - 2 * f));
  }

  /* ----- 状态 ------------------------------------------------------------ */
  let W = 0;
  let H = 0;
  let dpr = 1;
  let ledge = null;            // 题板顶上的积雪
  let ground = null;           // 图版底部的积雪
  let panel = { x0: 0, x1: 0, y0: 0, y1: 0 };
  let balls = [];
  let grains = [];
  let flakes = [];
  let seeded = false;          // 天上是不是已经铺过一遍雪花
  let held = null;             // 手里的球
  let bank = null;             // 正在推、还没成球的一小堆
  let clock = 0;
  const seed = 17.3;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tuning = { snowing: !reduced, amount: 1, speed: 1, section: false };

  /* ----- 高度场 ---------------------------------------------------------- */
  function makeField(kind, x0, x1, y, old) {
    const n = Math.max(8, Math.round((x1 - x0) / COL) + 1);
    const f = {
      kind, x0, x1, y, n,
      thin: new Float32Array(n), mound: new Float32Array(n),
      thinCap: new Float32Array(n), moundCap: new Float32Array(n),
      limit: new Float32Array(n), view: new Float32Array(n), tmp: new Float32Array(n),
    };
    for (let i = 0; i < n; i++) {
      const x = i * COL;
      const swell = 0.42 + 0.46 * noise(seed + (x0 + x) / 170) + 0.12 * noise(seed * 3 + x / 52);
      let edge = 1;
      if (kind === 'ledge') {
        // 两端收成圆角，雪才像是搭在题板上
        const d = Math.min(x, (n - 1) * COL - x);
        const R = 30;
        edge = d >= R ? 1 : Math.sqrt(Math.max(0, 1 - (1 - d / R) ** 2));
      } else {
        // 题板挡着，正下方落不到多少雪
        const inside = Math.min(x0 + x - panel.x0, panel.x1 - x0 - x);
        edge = 1 - 0.74 * smooth(-34, 46, inside);
      }
      f.thinCap[i] = THIN * edge * (0.8 + 0.2 * noise(x / 40));
      f.moundCap[i] = MOUND * swell * edge;
      if (old) {
        const j = Math.round((i / (n - 1)) * (old.n - 1));
        f.thin[i] = old.thin[j];
        f.mound[i] = old.mound[j];
      }
    }
    // 轮廓自己的坡不算“太陡”，否则两端的圆角会一直往下塌
    f.limit[0] = SLOPE;
    for (let i = 1; i < n; i++) {
      const own = Math.abs(f.thinCap[i] + f.moundCap[i] - f.thinCap[i - 1] - f.moundCap[i - 1]);
      f.limit[i] = Math.max(SLOPE, own * 1.15);
    }
    return f;
  }

  const colAt = (f, x) => clamp(Math.round((x - f.x0) / COL), 0, f.n - 1);
  const covers = (f, x) => x >= f.x0 && x <= f.x1;
  const heightAt = (f, x) => {
    const i = colAt(f, x);
    return f.thin[i] + f.mound[i];
  };
  const surfaceY = (f, x) => f.y - heightAt(f, x);

  // 从第 i 列挖走最多 amount 高的雪，先挖面上的薄层
  function take(f, i, amount) {
    const a = Math.min(f.thin[i], amount);
    const b = Math.min(f.mound[i], amount - a);
    f.thin[i] -= a;
    f.mound[i] -= b;
    return a + b;
  }

  // 把质量为 mass 的雪按三角形铺在 x 附近；落到题板外面的那部分继续往下掉。
  // 雪越多铺得越宽，坡度始终不超过雪能站住的角度。
  function heap(f, x, mass, narrow) {
    if (!(mass > 0)) return;
    const reach = Math.max(narrow, Math.round(Math.sqrt(mass / (0.5 * COL * COL))));
    const c = Math.round((x - f.x0) / COL);
    const total = (reach + 1) ** 2;
    for (let d = -reach; d <= reach; d++) {
      const share = (mass * (reach + 1 - Math.abs(d))) / total;
      let i = c + d;
      if (i < 0 || i >= f.n) {
        if (f.kind === 'ledge') {
          grains.push(newGrain(f.x0 + i * COL, f.y - 2, Math.sign(d) * rand(10, 40), 0, share));
          continue;
        }
        i = clamp(i, 0, f.n - 1);
      }
      f.mound[i] += share / COL;
    }
  }

  function buildUp(f, dt) {
    const rate = tuning.snowing ? tuning.amount * tuning.speed : 0;
    const k = 1 - Math.exp((-dt * rate) / THIN_TAU);
    const settle = 1 - Math.exp(-dt / SETTLE_TAU);
    const shades = balls
      .filter((b) => !b.on && b.field === f && b !== held && b.grounded)
      .map((b) => [colAt(f, b.x - b.r * 0.8), colAt(f, b.x + b.r * 0.8)]);
    for (let i = 0; i < f.n; i++) {
      const cap = f.moundCap[i];
      if (f.mound[i] > cap) f.mound[i] += (cap - f.mound[i]) * settle;
      if (!rate || shades.some(([a, b]) => i >= a && i <= b)) continue;   // 球底下不积雪
      f.thin[i] += (f.thinCap[i] - f.thin[i]) * k;
      if (f.mound[i] < cap) f.mound[i] = Math.min(cap, f.mound[i] + (cap * dt * rate) / MOUND_TIME);
    }
  }

  // 太陡的地方往低处滑。只在相邻两列之间搬，总量不变。
  function slide(f, dt) {
    const k = Math.min(0.9, dt * 30);
    for (let i = 1; i < f.n; i++) {
      const d = f.thin[i] + f.mound[i] - f.thin[i - 1] - f.mound[i - 1];
      const over = Math.abs(d) - f.limit[i];
      if (over <= 0) continue;
      const from = d > 0 ? i : i - 1;
      const to = d > 0 ? i - 1 : i;
      f.mound[to] += take(f, from, (over / 2) * k);
    }
  }

  /* ----- 雪球 ------------------------------------------------------------ */
  function newBall(x, y, mass, field) {
    const ball = {
      x, y, vx: 0, vy: 0, mass, r: radiusOf(mass), spin: rand(0, 6), field,
      grounded: false, on: null, load: null, born: clock, touched: clock,
      grown: 0,                // 雪人的手和鼻子长出来的进度
    };
    balls.push(ball);
    if (balls.length > MAX_BALLS) {
      const idle = balls.filter((b) => b !== ball && b !== held && !b.on && !b.load);
      idle.sort((a, b) => a.touched - b.touched);
      if (idle[0]) crumble(idle[0]);
    }
    return ball;
  }

  function unlink(ball) {
    if (ball.on) ball.on.load = null;
    if (ball.load) ball.load.on = null;
    ball.on = ball.load = null;
  }

  function removeBall(ball) {
    unlink(ball);
    balls = balls.filter((b) => b !== ball);
    if (held === ball) held = null;
  }

  // 滚到头或者放太久：原地塌成一堆
  function crumble(ball) {
    const f = ball.field || ground;
    removeBall(ball);
    burst(ball, ball.mass * 0.35, 90);
    heap(f, clamp(ball.x, f.x0, f.x1), ball.mass * 0.65, Math.round(ball.r * 1.5));
  }

  // 摔碎：全部变成碎雪
  function shatter(ball) {
    removeBall(ball);
    burst(ball, ball.mass, 260);
  }

  // 从球上崩出 mass 这么多碎雪，不改球本身
  function burst(ball, mass, power) {
    const n = clamp(Math.round(mass / 22), 3, 70);
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      const d = ball.r * Math.sqrt(Math.random());
      grains.push(newGrain(
        ball.x + Math.cos(a) * d, ball.y + Math.sin(a) * d,
        ball.vx * 0.3 + Math.cos(a) * rand(0.2, 1) * power,
        -Math.abs(Math.sin(a)) * rand(0.2, 1) * power, mass / n,
      ));
    }
  }

  // 球沿地面走 dx，每经过一列就粘走面上的一层
  function roll(ball, dx) {
    const f = ball.field;
    if (ball.grounded && f) {
      const from = colAt(f, ball.x);
      const to = colAt(f, ball.x + dx);
      const step = Math.sign(to - from);
      for (let i = from; i !== to; i += step) {
        ball.mass += take(f, i + step, 5 + ball.r * 0.1) * COL;
      }
      ball.r = radiusOf(ball.mass);
    }
    ball.x += dx;
    ball.spin += dx / Math.max(4, ball.r);
    if (ball.mass >= MAX_MASS) {
      crumble(ball);
      say(`滚到 ${MAX_D} px，撑不住，散了`, 2.6);
      return false;
    }
    return true;
  }

  // 球心在 x 时，球应该停在多高
  function restY(f, ball) {
    const a = colAt(f, ball.x - ball.r * 0.5);
    const b = colAt(f, ball.x + ball.r * 0.5);
    let sum = 0;
    for (let i = a; i <= b; i++) sum += f.thin[i] + f.mound[i];
    return f.y - sum / (b - a + 1) - ball.r * 0.86;
  }

  function fieldUnder(ball) {
    return covers(ledge, ball.x) && ball.y < ledge.y ? ledge : ground;
  }

  function hit(ball, speed) {
    if (speed > SHATTER) {
      shatter(ball);
      say('摔得太狠，碎了', 2);
      return false;
    }
    if (speed > CHIP) {
      const lost = ball.mass * lerp(0.05, 0.3, (speed - CHIP) / (SHATTER - CHIP));
      burst(ball, lost, 130);
      ball.mass -= lost;
      ball.r = radiusOf(ball.mass);
    }
    return true;
  }

  function stepBall(ball, dt) {
    if (ball.on) {
      const base = ball.on;
      const y = base.y - (base.r + ball.r) * 0.84;
      ball.x = lerp(ball.x, base.x, Math.min(1, dt * 14));
      ball.y = lerp(ball.y, y, Math.min(1, dt * 24));
      ball.field = base.field;
      ball.vx = ball.vy = 0;
      return;
    }
    if (Math.abs(ball.vx) > 3) {
      if (!roll(ball, ball.vx * dt)) return;
      ball.vx *= Math.exp(-dt * (ball.grounded ? 3.2 : 0.25));
    } else ball.vx = 0;

    ball.vy += GRAVITY * dt;
    ball.y += ball.vy * dt;
    ball.field = fieldUnder(ball);
    const rest = restY(ball.field, ball);
    if (ball.y >= rest) {
      const speed = ball.vy;
      const landed = !ball.grounded;
      ball.grounded = true;
      ball.vy = 0;
      ball.y = landed ? rest : lerp(ball.y, rest, Math.min(1, dt * 20));
      if (landed && speed > 160) {
        // 砸出一个小坑
        const f = ball.field;
        let dug = 0;
        for (let i = colAt(f, ball.x - ball.r * 0.7); i <= colAt(f, ball.x + ball.r * 0.7); i++) {
          dug += take(f, i, speed * 0.008) * COL;
        }
        spray(ball.x, surfaceY(f, ball.x), dug, 0, 220);
        if (!hit(ball, speed)) return;
      }
    } else if (ball.grounded && rest - ball.y < Math.max(8, ball.r)) {
      ball.y = lerp(ball.y, rest, Math.min(1, dt * 20));   // 下坡时贴着雪面走
      ball.vy = 0;
    } else ball.grounded = false;

    // 题板是实心的：从侧面和底下都撞得到
    if (ball.field !== ledge) {
      const cx = clamp(ball.x, panel.x0, panel.x1);
      const cy = clamp(ball.y, panel.y0, panel.y1);
      const dx = ball.x - cx;
      const dy = ball.y - cy;
      const d = Math.hypot(dx, dy);
      if (d < ball.r && d > 0.01) {
        const nx = dx / d;
        const ny = dy / d;
        const into = -(ball.vx * nx + ball.vy * ny);
        ball.x += nx * (ball.r - d);
        ball.y += ny * (ball.r - d);
        if (into > 0) {
          ball.vx += nx * into * 1.15;
          ball.vy += ny * into * 1.15;
          if (!hit(ball, into)) return;
        }
      }
    }
    if (ball.x < ball.r || ball.x > W - ball.r) {
      ball.x = clamp(ball.x, ball.r, W - ball.r);
      const speed = Math.abs(ball.vx);
      ball.vx *= -0.2;
      hit(ball, speed);
    }
  }

  const depthOf = (ball) => (ball.on ? 1 + depthOf(ball.on) : 1);

  function collide(pushed) {
    for (let i = 0; i < balls.length; i++) {
      for (let j = i + 1; j < balls.length; j++) {
        const a = balls[i];
        const b = balls[j];
        if (a === held || b === held || a.on === b || b.on === a) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const reach = (a.r + b.r) * 0.96;
        const d = Math.hypot(dx, dy) || 0.01;
        if (d >= reach) continue;

        const top = a.y < b.y ? a : b;
        const base = top === a ? b : a;
        const free = !top.on && !top.load && !base.load;
        const settled = base.grounded || base.on;
        const above = base.y - top.y > base.r * 0.55 && Math.abs(dx) < base.r * 0.75;
        if (free && settled && above && !top.grounded && top.r < base.r * 1.2 && depthOf(base) < 3) {
          if (!hit(top, top.vy * 0.8)) continue;
          top.on = base;
          base.load = top;
          top.touched = base.touched = clock;
          say(depthOf(top) === 3 ? '三层，雪人堆好了' : '叠上去了，再来一个小的', 3);
          continue;
        }
        // 叠着的不动，让另一个让开
        const fixedA = a.on || a.load || a === pushed;
        const fixedB = b.on || b.load || b === pushed;
        const gap = reach - d;
        if (a.grounded && b.grounded) {
          const side = Math.sign(dx) || 1;
          const push = Math.min(gap, 14);
          if (!fixedB) { if (!roll(b, side * push * (fixedA ? 1 : 0.5))) return; }
          if (!fixedA) { if (!roll(a, -side * push * (fixedB ? 1 : 0.5))) return; }
          continue;
        }
        const nx = dx / d;
        const ny = dy / d;
        if (!fixedA) { a.x -= nx * gap * 0.5; a.y -= ny * gap * 0.5; }
        if (!fixedB) { b.x += nx * gap * 0.5; b.y += ny * gap * 0.5; }
        const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (rel > 0) {
          if (!fixedA) { a.vx -= nx * rel * 0.6; a.vy -= ny * rel * 0.6; }
          if (!fixedB) { b.vx += nx * rel * 0.6; b.vy += ny * rel * 0.6; }
        }
      }
    }
  }

  /* ----- 碎雪与雪花 ------------------------------------------------------ */
  function newGrain(x, y, vx, vy, mass) {
    return { x, y, vx, vy, mass, r: clamp(Math.sqrt(mass / 5), 0.7, 3.4) };
  }

  // 从 x 处扬起 mass 这么多雪；dir 是往哪边飞，0 表示四散
  function spray(x, y, mass, dir, speed) {
    if (!(mass > 1)) return;
    const room = MAX_GRAINS - grains.length;
    const n = Math.min(room, clamp(Math.round(mass / 16), 2, 26));
    if (n < 1) {
      const f = covers(ledge, x) && y < ledge.y ? ledge : ground;
      heap(f, x, mass, 6);
      return;
    }
    const v = clamp(speed, 160, 900);
    for (let i = 0; i < n; i++) {
      grains.push(newGrain(
        x + rand(-6, 6), y - rand(0, 6),
        dir ? dir * v * rand(0.1, 0.5) : v * rand(-0.4, 0.4),
        -rand(0.12, 0.42) * v - 40, mass / n,
      ));
    }
  }

  function stepGrains(dt) {
    const drag = Math.exp(-dt * 1.4);
    const alive = [];
    const list = grains;
    grains = [];               // heap() 可能在这一帧里又放出新的碎雪
    for (const g of list) {
      const before = g.y;
      g.vy += 900 * dt;
      g.vx *= drag;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      if (g.x < 0 || g.x > W) { g.x = clamp(g.x, 0, W); g.vx *= -0.3; }
      const onLedge = covers(ledge, g.x) && before <= ledge.y;
      const f = onLedge ? ledge : ground;
      if (g.vy > 0 && g.y >= surfaceY(f, g.x)) heap(f, g.x, g.mass, 2);
      else alive.push(g);
    }
    grains = alive.concat(grains);
  }

  function newFlake(top, bottom) {
    const z = Math.random() ** 1.6;      // 远的多，近的少
    return {
      x: rand(-20, W + 20), y: rand(top, bottom), z,
      sway: rand(0, 6.28), pace: rand(0.5, 1.1), turn: rand(0, 6.28), twist: rand(-0.7, 0.7),
    };
  }

  function stepFlakes(dt) {
    const want = tuning.snowing ? Math.round(((W * H) / 5200) * tuning.amount) : 0;
    // 刚打开时满屏都有；中途加大雪量或重新下雪，新的从画面上方陆续进来
    while (flakes.length < want) flakes.push(seeded ? newFlake(-H, -4) : newFlake(0, H));
    seeded = true;
    const wind = (noise(clock / 9) - 0.5) * 34;
    const next = [];
    for (const f of flakes) {
      f.y += (24 + 52 * f.z) * dt;
      f.x += (wind * (0.4 + f.z) + Math.sin(clock * f.pace + f.sway) * 9) * dt;
      f.turn += f.twist * dt;
      const onLedge = covers(ledge, f.x) && f.y > surfaceY(ledge, f.x);
      const done = f.y > H || f.y > surfaceY(ground, f.x) || (onLedge && f.y < panel.y1 + 30);
      if (!done) next.push(f);
      else if (flakes.length <= want) next.push(newFlake(-30, -4));
    }
    flakes = next;
  }

  /* ----- 指针 ------------------------------------------------------------ */
  let last = null;             // 上一个指针位置
  let speedNow = 0;
  let pushedNow = null;

  const pointIn = (event) => {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top, t: event.timeStamp / 1000 };
  };

  function ballAt(p) {
    let best = null;
    for (const b of balls) {
      if (Math.hypot(b.x - p.x, b.y - p.y) < b.r + 5 && (!best || b.y < best.y)) best = b;
    }
    return best;
  }

  // 指针是不是碰着某一片雪
  function snowAt(p, slack) {
    for (const f of [ledge, ground]) {
      const h = heightAt(f, p.x);
      if (covers(f, p.x) && h > 1.5 && p.y > f.y - h - slack && p.y < f.y + 9) return f;
    }
    return null;
  }

  function dropBank() {
    if (bank) heap(bank.field, bank.x, bank.mass, 7);
    bank = null;
  }

  // 指针从 a 扫到 b
  function sweep(a, b, speed) {
    const dx = b.x - a.x;
    const dir = Math.sign(dx);

    // 1. 前面有球就推着走
    if (dir) {
      for (const ball of balls) {
        if (ball === held || ball.on || ball.load || !ball.field) continue;
        if (!ball.grounded && restY(ball.field, ball) - ball.y > ball.r) continue;
        const rear = ball.x - dir * ball.r * 0.75;
        const contact = (b.x - rear) * dir;
        const behind = (ball.x - a.x) * dir > -2;
        const level = b.y > ball.y - ball.r - 14 && b.y < ball.field.y + 10;
        if (contact <= 0 || !behind || !level) continue;
        ball.touched = clock;
        if (speed > 1100) {    // 猛地一挥只是把它碰开
          ball.vx = dir * 340;
          continue;
        }
        dropBank();
        ball.vx = 0;
        pushedNow = ball;
        if (roll(ball, dir * contact)) {
          say(`直径 ${Math.round(ball.r * 2)} px，质量 ${Math.round(ball.mass)}`, 0.8);
        }
        return;
      }
    }

    // 2. 否则把经过的雪挖开
    const f = snowAt(b, 5) || snowAt(a, 5);
    if (!f) return;
    const lo = colAt(f, Math.min(a.x, b.x) - BRUSH);
    const hi = colAt(f, Math.max(a.x, b.x) + BRUSH);
    let dug = 0;
    for (let i = lo; i <= hi; i++) {
      const x = f.x0 + i * COL;
      const t = dx ? clamp((x - a.x) / dx, 0, 1) : 1;
      const off = Math.max(0, Math.min(a.x, b.x) - x, x - Math.max(a.x, b.x));
      const reach = Math.sqrt(Math.max(0, BRUSH * BRUSH - off * off));
      const keep = Math.max(0, f.y - lerp(a.y, b.y, t) - reach);
      const h = f.thin[i] + f.mound[i];
      if (h > keep) dug += take(f, i, h - keep) * COL;
    }
    if (dug <= 0) return;

    if (speed > FAST) {
      dropBank();
      spray(b.x + dir * BRUSH, Math.min(b.y, surfaceY(f, b.x)), dug, dir, speed);
      say('划得太快，只会扬雪；慢一点就能滚成球', 1.6);
      return;
    }
    if (!dir) {
      heap(f, b.x - BRUSH - 8, dug / 2, 4);
      heap(f, b.x + BRUSH + 8, dug / 2, 4);
      return;
    }
    if (bank && (bank.dir !== dir || bank.field !== f)) dropBank();
    if (!bank) bank = { dir, field: f, mass: 0, travel: 0, x: b.x, t: clock };
    bank.mass += dug;
    bank.travel += Math.abs(dx);
    bank.x = b.x + dir * (BRUSH + 4);
    bank.t = clock;
    if (bank.travel >= START_TRAVEL && bank.mass >= START_MASS) {
      const mass = Math.min(bank.mass, 420);
      const extra = bank.mass - mass;
      const r = radiusOf(mass);
      const ball = newBall(b.x + dir * r * 0.75, 0, mass, f);
      ball.y = restY(f, ball);
      ball.grounded = true;
      bank = null;
      heap(f, ball.x + dir * (r + 10), extra, 6);
      pushedNow = ball;
    }
  }

  function grab(ball) {
    unlink(ball);
    held = ball;
    ball.vx = ball.vy = 0;
    ball.grounded = false;
    ball.touched = clock;
  }

  // 在雪面上按下：抓一把
  function scoop(p, f) {
    let mass = 0;
    const c = colAt(f, p.x);
    for (let d = 0; d <= 9 && mass < 460; d++) {
      for (const i of d ? [c - d, c + d] : [c]) {
        if (i >= 0 && i < f.n) mass += take(f, i, 18 - d) * COL;
      }
    }
    if (mass < 60) return heap(f, p.x, mass, 4);
    grab(newBall(p.x, p.y, mass, f));
  }

  // 手里的球跟着指针走，插进雪里会粘雪
  function carry(p, dt) {
    const ball = held;
    const fx = clamp(p.x, ball.r, W - ball.r);
    const fy = clamp(p.y, ball.r, H - ball.r * 0.6);
    const vx = (fx - ball.x) / Math.max(dt, 0.004);
    const vy = (fy - ball.y) / Math.max(dt, 0.004);
    ball.vx = lerp(ball.vx, clamp(vx, -1700, 1700), 0.4);
    ball.vy = lerp(ball.vy, clamp(vy, -1700, 1700), 0.4);
    ball.spin += (fx - ball.x) / Math.max(8, ball.r) / 3;
    ball.x = fx;
    ball.y = fy;
    ball.field = fieldUnder(ball);
    for (const f of [ledge, ground]) {
      if (f === ledge && ball.y > ledge.y + ball.r) continue;
      let dug = 0;
      for (let i = colAt(f, fx - ball.r); i <= colAt(f, fx + ball.r); i++) {
        const off = f.x0 + i * COL - fx;
        if (Math.abs(off) >= ball.r) continue;
        const keep = Math.max(0, f.y - fy - Math.sqrt(ball.r * ball.r - off * off));
        const h = f.thin[i] + f.mound[i];
        if (h > keep) dug += take(f, i, h - keep) * COL;
      }
      if (dug <= 0) continue;
      const stick = Math.min(dug * 0.5, Math.max(0, MAX_MASS * 0.985 - ball.mass));
      ball.mass += stick;
      ball.r = radiusOf(ball.mass);
      heap(f, fx - ball.r - 10, (dug - stick) / 2, 5);
      heap(f, fx + ball.r + 10, (dug - stick) / 2, 5);
    }
    say(`手里的雪球，直径 ${Math.round(ball.r * 2)} px。松手放下，甩手扔出`, 0.8);
  }

  canvas.addEventListener('pointermove', (event) => {
    const p = pointIn(event);
    if (held) {
      if (last) carry(p, p.t - last.t);
      last = p;
      return wake();
    }
    canvas.style.cursor = ballAt(p) ? 'grab' : '';
    if (last && p.t > last.t) {
      const now = Math.hypot(p.x - last.x, p.y - last.y) / Math.max(0.004, p.t - last.t);
      speedNow = lerp(speedNow, now, p.t - last.t > 0.12 ? 1 : 0.35);
      ghost = null;
      sweep(last, p, speedNow);
    }
    last = p;
    wake();
  });

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button) return;
    const p = pointIn(event);
    const ball = ballAt(p);
    const snow = snowAt(p, 3);
    ghost = null;
    last = p;
    speedNow = 0;
    if (ball) grab(ball);
    else if (snow && event.pointerType !== 'touch') scoop(p, snow);
    if (!held) return;
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = 'grabbing';
    wake();
  });

  function release() {
    if (held) {
      // 停了一会儿才松手就是放下，不是扔
      if (last && performance.now() / 1000 - last.t > 0.09) held.vx = held.vy = 0;
      held.touched = clock;
      held = null;
    }
    dropBank();
    canvas.style.cursor = '';
  }
  canvas.addEventListener('pointerup', (event) => {
    release();
    if (event.pointerType === 'touch') last = null;
  });
  canvas.addEventListener('pointercancel', () => { release(); last = null; });
  canvas.addEventListener('pointerleave', () => { if (!held) { dropBank(); last = null; } });

  // 手指按在雪或球上时由画布接管，按在别处照常滚动页面
  canvas.addEventListener('touchstart', (event) => {
    const t = event.touches[0];
    const box = canvas.getBoundingClientRect();
    const p = { x: t.clientX - box.left, y: t.clientY - box.top };
    if (ballAt(p) || snowAt(p, 12)) event.preventDefault();
  }, { passive: false });

  // “替我滚一个”和方向键：一只看不见的手沿题板扫过去
  let ghost = null;
  function sendGhost(dir) {
    const x = dir > 0 ? ledge.x0 + 34 : ledge.x1 - 34;
    ghost = { x, y: Math.min(ledge.y - 3, surfaceY(ledge, x + dir * 20) + 7), dir };
    wake();
  }
  function stepGhost(dt) {
    if (!ghost) return;
    const a = { x: ghost.x, y: ghost.y };
    ghost.x += ghost.dir * 230 * dt;
    sweep(a, { x: ghost.x, y: ghost.y }, 230);
    if (ghost.x < ledge.x0 - 40 || ghost.x > ledge.x1 + 40) {
      ghost = null;
      dropBank();
    }
  }

  canvas.addEventListener('keydown', (event) => {
    const dir = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!dir) return;
    event.preventDefault();
    if (!ghost) sendGhost(dir);
    ghost.dir = dir;
  });
  canvas.addEventListener('keyup', (event) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { ghost = null; dropBank(); }
  });

  /* ----- 绘制 ------------------------------------------------------------ */
  let look = null;

  function readLook() {
    const css = getComputedStyle(stage);
    const v = (name) => css.getPropertyValue(name).trim();
    look = {
      lit: v('--snow-lit'), shade: v('--snow-shade'), speck: v('--snow-speck'), line: v('--snow-line'),
      flake: v('--snow-flake'), ink: v('--ink'), soft: v('--fig-soft'), accent: v('--fig-accent'),
      carrot: v('--snow-carrot'), font: css.fontFamily, size: parseFloat(css.fontSize) || 14,
    };
    look.stipple = makeStipple();
    look.grain = makeBallGrain();
    look.dusk = makeBallShade();
    look.star = makeStar();
  }

  function sheet(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(w * dpr);
    c.height = Math.ceil(h * dpr);
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    return [c, g];
  }

  // 雪面的点刻纹理：疏密跟着一张可以平铺的二维噪声走
  function makeStipple() {
    const w = 512;
    const h = 128;
    const [c, g] = sheet(w, h);
    const cell = (x, y) => hash(((x + 8) % 8) + ((y + 4) % 4) * 57);
    g.fillStyle = look.speck;
    for (let n = 0; n < 11000; n++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const gx = x / 64;
      const gy = y / 32;
      const ix = Math.floor(gx);
      const iy = Math.floor(gy);
      const tx = smooth(0, 1, gx - ix);
      const ty = smooth(0, 1, gy - iy);
      const v = lerp(lerp(cell(ix, iy), cell(ix + 1, iy), tx), lerp(cell(ix, iy + 1), cell(ix + 1, iy + 1), tx), ty);
      if (Math.random() > smooth(0.3, 0.85, v)) continue;
      const s = rand(0.5, 1.15);
      g.fillRect(x, y, s, s);
    }
    return c;
  }

  // 跟着球转的颗粒，看得出它在滚
  function makeBallGrain() {
    const [c, g] = sheet(80, 80);
    g.fillStyle = look.speck;
    g.strokeStyle = look.speck;
    g.lineCap = 'round';
    g.lineWidth = 1.5;
    for (let n = 0; n < 190; n++) {
      const a = rand(0, 6.283);
      const d = 37 * Math.sqrt(Math.random());
      g.fillRect(40 + Math.cos(a) * d, 40 + Math.sin(a) * d, 1.3, 1.3);
    }
    for (const [a, d, len] of [[0.4, 26, 0.8], [2.2, 15, 1.2], [3.6, 30, 0.6], [5.1, 20, 0.9]]) {
      g.beginPath();
      g.arc(40, 40, d, a, a + len);
      g.stroke();
    }
    return c;
  }

  // 不跟着转的背光面，也是点出来的
  function makeBallShade() {
    const [c, g] = sheet(80, 80);
    g.fillStyle = look.speck;
    for (let n = 0; n < 2600; n++) {
      const x = rand(-1, 1);
      const y = rand(-1, 1);
      const d = Math.hypot(x, y);
      if (d > 0.97 || Math.random() > smooth(0.15, 1.15, x * 0.55 + y * 0.8 + d * 0.25)) continue;
      g.fillRect(40 + x * 38, 40 + y * 38, 1.3, 1.3);
    }
    return c;
  }

  // 近处的雪花：六瓣发丝线
  function makeStar() {
    const [c, g] = sheet(32, 32);
    g.translate(16, 16);
    g.scale(2, 2);
    g.strokeStyle = look.flake;
    g.lineWidth = 0.7;
    g.lineCap = 'round';
    g.beginPath();
    for (let k = 0; k < 6; k++) {
      g.rotate(Math.PI / 3);
      g.moveTo(0, 0);
      g.lineTo(0, -6.4);
      g.moveTo(-1.9, -5.4);
      g.lineTo(0, -3.6);
      g.lineTo(1.9, -5.4);
    }
    g.stroke();
    return c;
  }

  function drawFlakes() {
    ctx.fillStyle = look.flake;
    for (const f of flakes) {
      ctx.globalAlpha = (0.35 + 0.6 * f.z) * smooth(0, 46, f.y);
      if (f.z < 0.5) {
        const r = 0.7 + f.z * 1.5;
        ctx.beginPath();
        ctx.arc(f.x, f.y, r, 0, 6.283);
        ctx.fill();
      } else {
        const s = 6 + f.z * 8;
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.turn);
        ctx.drawImage(look.star, -s / 2, -s / 2, s, s);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  // 画之前先抹平一点；只影响画面，不动数据
  function soften(f) {
    const R = 3;
    for (let i = 0; i < f.n; i++) f.tmp[i] = f.thin[i] + f.mound[i];
    let src = f.tmp;
    let dst = f.view;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < f.n; i++) {
        let sum = 0;
        let count = 0;
        for (let k = Math.max(0, i - R); k <= Math.min(f.n - 1, i + R); k++) { sum += src[k]; count++; }
        dst[i] = sum / count;
      }
      [src, dst] = [dst, src];
    }
    if (src !== f.view) f.view.set(src);
    if (f.kind !== 'ledge') return;
    for (let i = 0; i < 9; i++) {        // 板沿收圆
      const t = Math.sqrt(1 - (1 - i / 9) ** 2);
      f.view[i] *= t;
      f.view[f.n - 1 - i] *= t;
    }
  }

  function drawField(f) {
    soften(f);
    let i = 0;
    while (i < f.n) {          // 一段一段画：挖空的地方断开
      while (i < f.n && f.view[i] < 0.6) i++;
      const from = i;
      while (i < f.n && f.view[i] >= 0.6) i++;
      if (i - from > 2) drawBank(f, from, i - 1);
    }
  }

  function drawBank(f, from, to) {
    const xAt = (i) => f.x0 + i * COL;
    // 题板上的雪略微垂过板沿
    const lip = (i) => (f.kind === 'ledge'
      ? Math.min(6, f.view[i] * 0.22) * (0.35 + 0.65 * noise(seed + i / 24))
      : 2);
    ctx.beginPath();
    ctx.moveTo(xAt(from), f.y + lip(from));
    for (let i = from; i <= to; i++) ctx.lineTo(xAt(i), f.y - f.view[i]);
    for (let i = to; i >= from; i--) ctx.lineTo(xAt(i), f.y + lip(i));
    ctx.closePath();
    ctx.fillStyle = look.lit;
    ctx.fill();
    ctx.save();
    ctx.clip();
    const fade = ctx.createLinearGradient(0, f.y - 46, 0, f.y + 6);
    fade.addColorStop(0, look.lit);
    fade.addColorStop(1, look.shade);
    ctx.fillStyle = fade;
    ctx.fillRect(xAt(from), f.y - 46, xAt(to) - xAt(from), 54);
    for (let x = Math.floor(xAt(from) / 512) * 512; x < xAt(to); x += 512) {
      ctx.drawImage(look.stipple, x, f.y - 118, 512, 128);
    }
    ctx.restore();
    ctx.beginPath();
    if (from <= 1) ctx.moveTo(xAt(from), f.y);
    for (let i = from; i <= to; i++) ctx.lineTo(xAt(i), f.y - f.view[i]);
    if (to >= f.n - 2) ctx.lineTo(xAt(to), f.y);
    ctx.strokeStyle = look.line;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawBall(b) {
    const { x, y, r } = b;
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 6.283);
    ctx.fillStyle = look.lit;
    ctx.fill();
    ctx.drawImage(look.dusk, -r * 1.05, -r * 1.05, r * 2.1, r * 2.1);
    ctx.rotate(b.spin);
    ctx.drawImage(look.grain, -r, -r, r * 2, r * 2);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 6.283);
    ctx.strokeStyle = look.line;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // 叠起来以后：最上面的是头，它下面那个长手
  function drawFace(head) {
    const g = smooth(0, 1, head.grown);
    if (g <= 0) return;
    const body = head.on;
    const { x, y, r } = head;
    const gaze = last ? clamp((last.x - x) / 160, -1, 1) : 0.5;
    ctx.strokeStyle = look.ink;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.1, body.r * 0.06);
    ctx.beginPath();
    for (const side of [-1, 1]) {
      const sx = body.x + side * body.r * 0.86;
      const sy = body.y - body.r * 0.28;
      const len = body.r * 0.95 * g;
      const ex = sx + side * len;
      const ey = sy - len * 0.62;
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      const mx = lerp(sx, ex, 0.62);
      const my = lerp(sy, ey, 0.62);
      ctx.moveTo(mx, my);
      ctx.lineTo(mx + side * len * 0.08, my - len * 0.34);
    }
    ctx.stroke();
    ctx.fillStyle = look.ink;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(x + side * r * 0.3 + gaze * r * 0.16, y - r * 0.18, Math.max(1, r * 0.09) * g, 0, 6.283);
      ctx.fill();
    }
    const nx = x + gaze * r * 0.16;
    const tip = (gaze >= 0 ? 1 : -1) * r * 0.62 * g;
    ctx.fillStyle = look.carrot;
    ctx.beginPath();
    ctx.moveTo(nx, y - r * 0.02);
    ctx.lineTo(nx + tip, y + r * 0.14);
    ctx.lineTo(nx, y + r * 0.2);
    ctx.closePath();
    ctx.fill();
  }

  // 剖面：不抹平、不上色，直接画出每一列存的两个数
  function drawSection(f) {
    const GROUP = 3;           // 三列合成一根，画得开
    const w = GROUP * COL - 2;
    for (let i = 0; i + GROUP <= f.n; i += GROUP) {
      let a = 0;
      let b = 0;
      for (let k = i; k < i + GROUP; k++) { a += f.thin[k] / GROUP; b += f.mound[k] / GROUP; }
      const x = f.x0 + i * COL;
      ctx.fillStyle = look.soft;
      ctx.fillRect(x, f.y - b, w, b);
      ctx.fillStyle = look.accent;
      ctx.fillRect(x, f.y - b - a, w, a);
    }
    ctx.beginPath();
    for (let i = 0; i < f.n; i += 2) ctx.lineTo(f.x0 + i * COL, f.y - f.thinCap[i] - f.moundCap[i]);
    ctx.setLineDash([2, 5]);
    ctx.strokeStyle = look.ink;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  function drawBallSection(b) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, 6.283);
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x + Math.cos(b.spin) * b.r, b.y + Math.sin(b.spin) * b.r);
    ctx.strokeStyle = look.ink;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    if (b.load) return;
    ctx.fillStyle = look.ink;
    ctx.font = `${look.size}px ${look.font}`;
    ctx.textAlign = 'center';
    ctx.fillText(`m = ${Math.round(b.mass)}`, clamp(b.x, 40, W - 40), b.y - b.r - 8);
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!look) readLook();
    drawFlakes();
    const paint = tuning.section ? drawBallSection : drawBall;
    const still = balls.filter((b) => b !== held).sort((a, b) => b.y - a.y);
    if (tuning.section) {
      drawSection(ledge);
      drawSection(ground);
      still.forEach(paint);
    } else {
      still.filter((b) => !b.on).forEach(paint);
      if (bank) drawBall({ x: bank.x, y: surfaceY(bank.field, bank.x) - radiusOf(bank.mass) * 0.5, r: radiusOf(bank.mass), spin: 0 });
      drawField(ledge);
      drawField(ground);
      still.filter((b) => b.on).sort((a, b) => depthOf(a) - depthOf(b)).forEach(paint);
      for (const b of still) if (b.on && !b.load) drawFace(b);
    }
    ctx.fillStyle = tuning.section ? look.accent : look.lit;
    ctx.strokeStyle = look.line;
    ctx.lineWidth = 0.6;
    for (const g of grains) {
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.r, 0, 6.283);
      ctx.fill();
      if (!tuning.section) ctx.stroke();
    }
    if (held) paint(held);
  }

  /* ----- 帧循环 ---------------------------------------------------------- */
  let frame = 0;
  let before = 0;
  let visible = true;

  function step(dt) {
    clock += dt;
    pushedNow = null;
    stepGhost(dt);
    if (bank && clock - bank.t > 0.6) dropBank();
    for (const f of [ledge, ground]) {
      buildUp(f, dt);
      for (let k = 0; k < 3; k++) slide(f, dt);
    }
    for (const b of [...balls]) {
      if (b === held || !balls.includes(b)) continue;
      stepBall(b, dt);
      if (b.on && !b.load) b.grown = Math.min(1, b.grown + dt * 1.8);
      else b.grown = 0;
    }
    collide(pushedNow);
    stepGrains(dt);
    stepFlakes(dt);
  }

  function tick(now) {
    frame = 0;
    const dt = before ? Math.min(0.05, (now - before) / 1000) : 1 / 60;
    before = now;
    // 大步长拆成小步，掉帧时球也不会穿过雪面
    const parts = Math.ceil(dt / 0.017);
    for (let k = 0; k < parts; k++) step(dt / parts);
    draw();
    showStatus();
    if (busy()) schedule();
    else before = 0;
  }

  // 停雪以后等一切落定就不再重画
  function busy() {
    return tuning.snowing || held || ghost || bank || grains.length > 0 || flakes.length > 0 ||
      clock < quietAt || balls.some((b) => !b.on && (!b.grounded || b.vx));
  }
  let quietAt = 0;
  // 有人碰了它：至少再画 1.5 秒，让滑落的雪停稳
  function wake() {
    quietAt = clock + 1.5;
    schedule();
  }
  function schedule() {
    if (!frame && visible && !document.hidden) frame = requestAnimationFrame(tick);
  }

  function fill(share) {
    for (const f of [ledge, ground]) {
      for (let i = 0; i < f.n; i++) {
        f.thin[i] = Math.max(f.thin[i], f.thinCap[i] * Math.min(1, share * 2));
        f.mound[i] = Math.max(f.mound[i], f.moundCap[i] * share);
      }
    }
  }

  function clear() {
    held = bank = ghost = null;
    balls = [];
    grains = [];
    for (const f of [ledge, ground]) { f.thin.fill(0); f.mound.fill(0); }
  }

  function layout() {
    const box = stage.getBoundingClientRect();
    const inner = ledgeBox.getBoundingClientRect();
    if (!box.width || (Math.round(box.width) === W && Math.round(box.height) === H)) return;
    const first = !ledge;
    const oldW = W;
    const oldH = H;
    W = Math.round(box.width);
    H = Math.round(box.height);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    const x0 = inner.left - box.left;
    const y0 = inner.top - box.top;
    panel = { x0, x1: x0 + inner.width, y0, y1: y0 + inner.height };
    ledge = makeField('ledge', panel.x0 - 5, panel.x1 + 5, panel.y0 + 1, ledge);
    ground = makeField('ground', 0, W, H, ground);
    if (first) fill(0.42);     // 一进来就有得玩
    for (const b of balls) {
      b.x *= W / oldW;
      b.y *= H / oldH;
      b.field = fieldUnder(b);
    }
    flakes = [];
    seeded = false;
    look = null;
    wake();
  }

  /* ----- 控件 ------------------------------------------------------------ */
  const status = document.getElementById('snow-status');
  const HINT = status.textContent;
  let message = null;
  function say(text, seconds) { message = { text, until: clock + seconds }; }
  function showStatus() {
    if (message && clock > message.until) message = null;
    const text = message ? message.text : HINT;
    if (status.textContent !== text) status.textContent = text;
  }

  const byId = (id) => document.getElementById(id);
  const press = (button, on) => button.setAttribute('aria-pressed', String(on));

  const snowing = byId('snow-toggle');
  const showSnowing = () => { snowing.textContent = tuning.snowing ? '停雪' : '下雪'; };
  snowing.addEventListener('click', () => { tuning.snowing = !tuning.snowing; showSnowing(); wake(); });
  showSnowing();

  const section = byId('snow-section');
  section.addEventListener('click', () => {
    tuning.section = !tuning.section;
    press(section, tuning.section);
    byId('snow-legend').hidden = !tuning.section;
    wake();
  });

  byId('snow-roll').addEventListener('click', () => {
    if (heightAt(ledge, ledge.x0 + 60) < 6) fill(0.3);
    sendGhost(1);
  });
  byId('snow-fill').addEventListener('click', () => { fill(1); wake(); });
  byId('snow-clear').addEventListener('click', () => { clear(); wake(); });

  for (const [id, key, unit] of [['snow-amount', 'amount', 100], ['snow-speed', 'speed', 1]]) {
    const input = byId(id);
    const out = byId(`${id}-value`);
    const read = () => {
      tuning[key] = Number(input.value) / unit;
      out.textContent = unit === 100 ? `${input.value}%` : `${input.value}×`;
      wake();
    };
    input.addEventListener('input', read);
    read();
  }

  // theme.js 换的是整张样式表，等它载入以后再重读颜色
  document.addEventListener('dsh:themechange', () => {
    const reread = () => { look = null; wake(); };
    reread();
    [80, 300, 900].forEach((ms) => setTimeout(reread, ms));
  });

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    before = 0;
    if (visible && ledge) wake();
  }).observe(stage);
  document.addEventListener('visibilitychange', () => { before = 0; if (!document.hidden) wake(); });
  new ResizeObserver(layout).observe(stage);
  layout();
})();
