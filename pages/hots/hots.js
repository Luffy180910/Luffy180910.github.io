/* Quant interview notes — renders /pages/hots/data.json into #view.

   Routes (URL hash):
     #/            contents: opening puzzle, topics, first problems
     #/all         problem index, filterable by difficulty and topic
     #/tp/<topic>  the same index, starting on one topic
     #/p/<id>      one problem: hints one at a time, reference answer, my notes

   One item per problem in data.json (tests/test_hots_data.py checks this):
     n id ("P01")   t title       tp topic key   tpn topic name
     d difficulty 1–3              q question     h hints[]
     a answer       w worked solution
     cm my comment  note my notes  pin show among the opening puzzles
   Any text may hold $…$ math; /assets/js/math.js typesets it. */
(function () {
  'use strict';

  var DATA_URL = '/pages/hots/data.json';
  var BOOK = '量化面试题手记';
  var SITE = "Luffy's Space";
  var LEVEL = { 1: '易', 2: '中', 3: '难' };
  var ROMAN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ'];
  var HOME_LIST = 12;   // problems listed on the contents page
  var FEATURED = 8;     // opening puzzles when none is pinned

  var view = document.getElementById('view');
  var problems = [];
  var byId = {};
  var current = '';                       // 'home' | 'index' | 'entry'
  var filter = { tp: 'all', d: 'all' };
  var puzzle = { i: 0, hints: 0, open: false };
  var opened = {};                        // hints opened per problem, for this visit

  /* ---- helpers ---- */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function href(n) { return '#/p/' + n; }
  function pad(k) { return String(k).padStart(2, '0'); }
  function roman(k) { return ROMAN[k] || String(k + 1); }
  function firstLine(s) { return String(s).split('\n')[0]; }
  // The stylesheet sizes the column from body[data-view].
  function enter(name) {
    current = name;
    document.body.setAttribute('data-view', name);
  }
  function setTitle(t) { document.title = (t ? t + ' · ' + BOOK : BOOK) + ' · ' + SITE; }
  function typeset(el) { if (window.DSHMath) window.DSHMath.render(el); }
  // base.css turns on smooth scrolling; jumping between views should not glide.
  function toTop() { window.scrollTo({ top: 0, behavior: 'instant' }); }

  function topics() {
    var list = [];
    var seen = {};
    problems.forEach(function (q) {
      if (!seen[q.tp]) list.push(seen[q.tp] = { key: q.tp, name: q.tpn, items: [] });
      seen[q.tp].items.push(q);
    });
    return list;
  }

  function hero(eyebrow, title, subtitle) {
    return '<header class="page-hero"><span class="eyebrow">' + eyebrow + '</span>' +
      '<h1>' + esc(title) + '</h1>' +
      (subtitle ? '<p class="subtitle">' + subtitle + '</p>' : '') + '</header>';
  }

  function level(q) {
    return '<span class="hots-level hots-level--' + q.d + '">' + LEVEL[q.d] + '</span>';
  }

  function row(q) {
    return '<li><a class="hots-row" href="' + href(q.n) + '">' +
      '<span class="hots-row__num">' + q.n + '</span>' +
      '<span class="hots-row__title">' + esc(q.t) + '<small>' + esc(q.tpn) + '</small>' +
        (q.cm ? '<span class="hots-row__note">' + esc(firstLine(q.cm)) + '</span>' : '') + '</span>' +
      level(q) + '</a></li>';
  }

  function hintItem(text, k) {
    return '<li><span class="hots-hints__num">Q.' + roman(k) + '</span><span>' + esc(text) + '</span></li>';
  }

  /* ---- routing ---- */

  function route() {
    var h = location.hash || '#/';
    var m = h.match(/^#\/p\/(P\d+)$/);
    if (m && byId[m[1]]) return showEntry(m[1]);
    m = h.match(/^#\/tp\/(\w+)$/);
    if (m && problems.some(function (q) { return q.tp === m[1]; })) return showIndex(m[1]);
    if (h === '#/all') return showIndex('all');
    showHome();
  }

  /* ---- contents: opening puzzle ---- */

  function featured() {
    var pinned = problems.filter(function (q) { return q.pin; });
    return pinned.length ? pinned : problems.slice(0, FEATURED);
  }

  function puzzleHTML() {
    var list = featured();
    if (!list.length) return '';
    if (puzzle.i >= list.length) puzzle.i = 0;
    var q = list[puzzle.i];
    var hints = q.h.slice(0, puzzle.hints).map(hintItem).join('');
    var dots = list.map(function (p, k) {
      return '<button type="button" data-go="' + k + '" aria-current="' + (k === puzzle.i) + '" title="' + esc(p.t) + '">' + pad(k + 1) + '</button>';
    }).join('');
    return '<div class="hots-puzzle__head">' +
        '<span>PUZZLE ' + pad(puzzle.i + 1) + ' / ' + pad(list.length) + ' · 开场题</span>' +
        '<nav class="hots-puzzle__dots" aria-label="选择开场题">' + dots + '</nav>' +
      '</div>' +
      '<div class="hots-puzzle__body">' +
        '<h2 class="hots-puzzle__title">' + esc(q.t) + '</h2>' +
        '<p class="hots-puzzle__q">' + esc(q.q) + '</p>' +
        (hints ? '<ol class="hots-hints">' + hints + '</ol>' : '') +
        (puzzle.open ? '<div class="hots-puzzle__ans"><span class="env-num">ANSWER</span><p>' + esc(q.a) + '</p></div>' : '') +
        '<div class="hots-puzzle__actions">' +
          (puzzle.hints < q.h.length && !puzzle.open
            ? '<button type="button" class="btn" data-act="hint">' + (puzzle.hints ? '再给一点提示' : '给个提示') + '</button>' : '') +
          '<button type="button" class="btn' + (puzzle.open ? ' hots-btn--quiet' : '') + '" data-act="ans">' + (puzzle.open ? '收起答案' : '揭晓答案') + '</button>' +
          '<a href="' + href(q.n) + '">完整解析和我的点评 →</a>' +
          '<button type="button" class="hots-puzzle__next" data-act="next">下一道 →</button>' +
        '</div>' +
      '</div>';
  }

  function puzzleAct(act, k) {
    var list = featured();
    if (!list.length) return;
    var q = list[puzzle.i];
    if (act === 'hint' && puzzle.hints < q.h.length) puzzle.hints++;
    else if (act === 'ans') puzzle.open = !puzzle.open;
    else if (act === 'next' || act === 'prev' || act === 'go') {
      puzzle.i = act === 'go' ? k : (puzzle.i + (act === 'next' ? 1 : -1) + list.length) % list.length;
      puzzle.hints = 0;
      puzzle.open = false;
    } else return;

    var box = document.getElementById('hots-puzzle');
    if (!box) return;
    box.innerHTML = puzzleHTML();
    typeset(box);
    var target = act === 'go' ? '[data-go="' + k + '"]' : '[data-act="' + act + '"]';
    var focus = box.querySelector(target) || box.querySelector('[data-act="ans"]');
    if (focus) focus.focus({ preventScroll: true });
  }

  /* ---- views ---- */

  function showHome() {
    enter('home');
    setTitle('');
    var tps = topics();
    if (!problems.length) {
      view.innerHTML = hero('§ 2.C · Quant Interview', BOOK, '') + '<p class="hots-empty">这里还没有公开的题目。</p>';
      return;
    }

    var entries = tps.map(function (t, i) {
      var spread = [1, 2, 3].map(function (d) {
        var c = t.items.filter(function (q) { return q.d === d; }).length;
        return c ? LEVEL[d] + ' ' + c : '';
      }).filter(Boolean).join(' · ');
      return '<li><a href="#/tp/' + t.key + '">' +
        '<span class="hots-topic__row"><span class="hots-topic__sec">§ ' + pad(i + 1) + '</span>' +
        '<span class="hots-topic__title">' + esc(t.name) + '</span>' +
        '<span class="hots-topic__meta">' + t.items.length + ' 题</span></span>' +
        '<span class="hots-topic__desc">' + spread + '</span></a></li>';
    }).join('');

    var noted = problems.filter(function (q) { return q.cm; }).slice(0, 6).map(function (q) {
      return '<li><a href="' + href(q.n) + '"><span class="hots-noted__num">' + q.n + '</span>' +
        '<span class="hots-noted__title">' + esc(q.t) + '</span>' +
        '<span class="hots-noted__say">' + esc(firstLine(q.cm)) + '</span></a></li>';
    }).join('');

    view.innerHTML =
      hero('§ 2.C · Quant Interview', BOOK, tps.map(function (t) { return esc(t.name); }).join(' · ')) +
      '<section class="hots-puzzle" id="hots-puzzle" aria-label="开场题">' + puzzleHTML() + '</section>' +
      '<p class="hots-jump"><a href="#hots-contents" data-scroll>目录 ↓</a>' +
        '<a href="#/all">全部 ' + problems.length + ' 道题 →</a>' +
        '<a href="#/" data-random>随机来一道 →</a></p>' +
      '<div class="hots-spread" id="hots-contents">' +
        '<div>' +
          '<p class="hots-intro">我刷量化面试题时挑出来的题，按题型整理。每道题可以一条条打开提示，再看参考解析和我的点评。</p>' +
          '<span class="hots-kick">Contents · 按题型</span>' +
          '<ul class="hots-topics">' + entries + '</ul>' +
        '</div>' +
        '<div>' +
          (noted ? '<span class="hots-kick">Notes · 我的点评</span><ol class="hots-noted">' + noted + '</ol>' : '') +
          '<span class="hots-kick">Problems · 全部题目</span>' +
          '<ul class="hots-list">' + problems.slice(0, HOME_LIST).map(row).join('') + '</ul>' +
          (problems.length > HOME_LIST ? '<p class="hots-more"><a href="#/all">看全部 ' + problems.length + ' 道 →</a></p>' : '') +
        '</div>' +
      '</div>';
    typeset(view);
    toTop();
  }

  function showIndex(tp) {
    var stay = current === 'index';
    filter = { tp: tp, d: stay ? filter.d : 'all' };
    enter('index');
    var tps = topics();
    var topic = tps.filter(function (t) { return t.key === tp; })[0];
    var title = topic ? topic.name : '全部题目';
    setTitle(title);

    function chips(key, options) {
      return options.map(function (o) {
        return '<button type="button" class="hots-chip" data-k="' + key + '" data-v="' + o[0] + '" aria-pressed="' + (filter[key] === o[0]) + '">' + esc(o[1]) + '</button>';
      }).join('');
    }

    view.innerHTML =
      '<nav class="hots-crumbs"><span><a href="#/">' + BOOK + '</a>' + (topic ? ' · <a href="#/all">全部题目</a>' : '') + '</span></nav>' +
      hero(topic ? '§ 2.C · Topic' : '§ 2.C · Problem Index', title, '<span id="hots-count"></span>') +
      '<div class="hots-filters">' +
        '<div class="hots-filters__group"><span class="hots-filters__label">难度</span>' +
          chips('d', [['all', '全部'], ['1', '易'], ['2', '中'], ['3', '难']]) + '</div>' +
        '<div class="hots-filters__group"><span class="hots-filters__label">题型</span>' +
          chips('tp', [['all', '全部']].concat(tps.map(function (t) { return [t.key, t.name]; }))) + '</div>' +
      '</div>' +
      '<ul class="hots-list" id="hots-list"></ul>';
    renderList();
    if (!stay) toTop();
  }

  function renderList() {
    var list = problems.filter(function (q) {
      return (filter.tp === 'all' || q.tp === filter.tp) && (filter.d === 'all' || String(q.d) === filter.d);
    });
    document.getElementById('hots-count').textContent = list.length + ' 题';
    var ul = document.getElementById('hots-list');
    ul.innerHTML = list.length ? list.map(row).join('') : '<li><p class="hots-empty">没有符合条件的题。</p></li>';
    typeset(ul);
  }

  function showEntry(n) {
    var again = current === 'entry' && view.dataset.problem === n;
    var ref = document.getElementById('hots-ref');
    var refOpen = again && ref && ref.open;
    enter('entry');
    view.dataset.problem = n;

    var q = byId[n];
    var shown = opened[n] || 0;
    var i = problems.indexOf(q);
    var prev = problems[i - 1];
    var next = problems[i + 1];
    setTitle(q.t);

    var ladder = q.h.map(function (h, k) {
      return k < shown ? hintItem(h, k)
        : '<li class="is-locked"><span class="hots-hints__num">Q.' + roman(k) + '</span><span>第 ' + (k + 1) + ' 条提示还没打开</span></li>';
    }).join('');

    view.innerHTML =
      '<nav class="hots-crumbs"><span><a href="#/">' + BOOK + '</a> · <a href="#/tp/' + q.tp + '">' + esc(q.tpn) + '</a></span>' +
        '<span>' + (i + 1) + ' / ' + problems.length + (next ? ' · <a href="' + href(next.n) + '">下一题 →</a>' : '') + '</span></nav>' +
      hero('§ 2.C · ' + esc(q.tpn) + ' · Problem ' + q.n, q.t, esc(q.tpn) + ' · 难度 ' + level(q)) +
      '<section class="math-env">' +
        '<span class="math-env__head"><span class="env-num">PROBLEM ' + q.n + '</span>题目</span>' +
        '<p class="hots-question">' + esc(q.q) + '</p>' +
      '</section>' +
      '<section class="hots-sec">' +
        '<span class="hots-kick">Hints · 思路提示 ' + shown + '/' + q.h.length + '</span>' +
        '<ol class="hots-hints">' + ladder + '</ol>' +
        (shown < q.h.length ? '<button type="button" class="hots-more-hint" data-act="hint">打开第 ' + (shown + 1) + ' 条提示 →</button>' : '') +
      '</section>' +
      '<details class="hots-sec hots-ref" id="hots-ref"' + (refOpen ? ' open' : '') + '>' +
        '<summary><span class="hots-kick">Reference · 参考解析</span><span class="hots-ref__toggle">' + (refOpen ? '收起' : '展开') + '</span></summary>' +
        '<section class="math-env"><span class="math-env__head"><span class="env-num">ANSWER</span>答案</span>' +
          '<p class="hots-answer">' + esc(q.a) + '</p></section>' +
        '<div class="proof"><p><span class="proof__head">解析.</span>' + esc(q.w) + '<span class="proof__qed">&#8718;</span></p></div>' +
      '</details>' +
      (q.cm || q.note
        ? '<section class="hots-sec hots-mine"><span class="hots-kick">My Notes · 我的点评</span>' +
            (q.cm ? '<p class="hots-mine__say">' + esc(q.cm) + '</p>' : '') +
            (q.note ? '<span class="hots-mine__label">笔记</span><p class="hots-mine__note">' + esc(q.note) + '</p>' : '') +
          '</section>'
        : '') +
      '<nav class="hots-pager">' +
        (prev ? '<a href="' + href(prev.n) + '"><span>← ' + prev.n + '</span><b>' + esc(prev.t) + '</b></a>' : '<span></span>') +
        (next ? '<a class="hots-pager__next" href="' + href(next.n) + '"><span>' + next.n + ' →</span><b>' + esc(next.t) + '</b></a>' : '') +
      '</nav>' +
      '<p class="hots-keys">Keys · <kbd>H</kbd> 下一条提示 · <kbd>A</kbd> 展开或收起解析 · <kbd>→</kbd> 下一题 · <kbd>←</kbd> 上一题</p>';
    typeset(view);
    if (!again) toTop();
  }

  function entryAct(act) {
    var q = byId[view.dataset.problem];
    if (!q) return;
    var i = problems.indexOf(q);
    if (act === 'hint') {
      if ((opened[q.n] || 0) >= q.h.length) return;
      opened[q.n] = (opened[q.n] || 0) + 1;
      showEntry(q.n);
      var b = view.querySelector('[data-act="hint"]');
      if (b) b.focus({ preventScroll: true });
    } else if (act === 'ans') {
      var d = document.getElementById('hots-ref');
      if (d) d.open = !d.open;
    } else if (act === 'next' && problems[i + 1]) {
      location.hash = href(problems[i + 1].n);
    } else if (act === 'prev' && problems[i - 1]) {
      location.hash = href(problems[i - 1].n);
    }
  }

  /* ---- events ---- */

  function setup() {
    view.addEventListener('click', function (e) {
      var t = e.target.closest('[data-go], [data-act], [data-k], [data-scroll], [data-random]');
      if (!t) return;
      if (t.hasAttribute('data-go')) {
        puzzleAct('go', +t.getAttribute('data-go'));
      } else if (t.hasAttribute('data-act')) {
        if (current === 'home') puzzleAct(t.getAttribute('data-act'));
        else if (current === 'entry') entryAct(t.getAttribute('data-act'));
      } else if (t.hasAttribute('data-k')) {
        var key = t.getAttribute('data-k');
        var v = t.getAttribute('data-v');
        if (key === 'tp') {
          // A topic is a route of its own, so the URL and heading follow it.
          location.hash = v === 'all' ? '#/all' : '#/tp/' + v;
          return;
        }
        filter[key] = v;
        view.querySelectorAll('[data-k="' + key + '"]').forEach(function (c) {
          c.setAttribute('aria-pressed', c.getAttribute('data-v') === v);
        });
        renderList();
      } else if (t.hasAttribute('data-scroll')) {
        e.preventDefault();
        var target = document.getElementById('hots-contents');
        var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (target) target.scrollIntoView({ behavior: still ? 'auto' : 'smooth' });
      } else if (t.hasAttribute('data-random')) {
        e.preventDefault();
        location.hash = href(problems[Math.floor(Math.random() * problems.length)].n);
      }
    });

    // <details> toggle does not bubble, so listen in the capture phase.
    view.addEventListener('toggle', function (e) {
      if (e.target.id !== 'hots-ref') return;
      var label = e.target.querySelector('.hots-ref__toggle');
      if (label) label.textContent = e.target.open ? '收起' : '展开';
    }, true);

    document.addEventListener('keydown', function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      var key = e.key.toLowerCase();
      var act;
      if (current === 'home') {
        act = { h: 'hint', a: 'ans', n: 'next', arrowright: 'next', arrowleft: 'prev' }[key];
        if (act) { e.preventDefault(); puzzleAct(act); }
      } else if (current === 'entry') {
        act = { h: 'hint', a: 'ans', j: 'next', k: 'prev', arrowright: 'next', arrowleft: 'prev' }[key];
        if (act) { e.preventDefault(); entryAct(act); }
      }
    });

    window.addEventListener('hashchange', route);
  }

  /* ---- boot ---- */

  fetch(DATA_URL)
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (d) {
      problems = d.items || [];
      problems.forEach(function (q) { byId[q.n] = q; });
      var updated = document.getElementById('hots-updated');
      if (d.updated && updated) updated.textContent = '更新于 ' + d.updated;
      setup();
      route();
    })
    .catch(function () {
      view.innerHTML = hero('§ 2.C · Quant Interview', BOOK, '') +
        '<p class="hots-empty">题目没能载入，刷新页面再试一次。</p>';
    });
})();
