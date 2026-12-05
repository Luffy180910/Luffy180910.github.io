/**
 * Navigation Bar Injector
 * Injects a fixed monograph top bar into every page, highlights current section.
 */
(function() {
  'use strict';

  // Top-level entries mirror the four groups on the home page.
  // `paths` lists every URL prefix that belongs to an entry, so nested pages
  // under 笔记 (maths / algorithms) and 玩乐 (video / genshin / texas)
  // still highlight the right tab.
  var sections = [
    { name: '首页', url: '/' },
    { num: '§1', name: '文章', url: '/pages/blog/index.html',  paths: ['/pages/blog/'] },
    { num: '§2', name: '笔记', url: '/pages/notes/index.html', paths: ['/pages/notes/', '/pages/mathematics/', '/pages/algorithm/'] },
    { num: '§3', name: '作品', url: '/projects/webgl-coursework/WebGL.html', paths: ['/projects/'] },
    { num: '§4', name: '玩乐', url: '/pages/play/index.html', paths: ['/pages/play/', '/pages/video/', '/pages/genshin/', '/pages/texas/'] }
  ];

  var currentPath = window.location.pathname;
  var activeIndex = -1;
  var bestLength = -1;

  // Home lives at the site root; /pages/home/ is the legacy redirect stub.
  if (currentPath === '/' || currentPath === '/index.html' ||
      currentPath === '/pages/home/' || currentPath === '/pages/home/index.html') {
    activeIndex = 0;
  } else {
    sections.forEach(function(s, i) {
      (s.paths || []).forEach(function(prefix) {
        if (currentPath.indexOf(prefix) !== -1 && prefix.length > bestLength) {
          bestLength = prefix.length;
          activeIndex = i;
        }
      });
    });
  }

  function renderLabel(s) {
    return s.num
      ? '<span class="nav-num">' + s.num + '</span>' + s.name
      : s.name;
  }

  var linksHtml = '';
  sections.forEach(function(s, i) {
    var cls = (i === activeIndex) ? ' class="active"' : '';
    linksHtml += '<a href="' + s.url + '"' + cls + '>' + renderLabel(s) + '</a>';
  });

  var navHtml =
    '<a href="/" class="nav-brand">Luffy&#39;s Space</a>' +
    '<div class="nav-right">' +
      '<div class="nav-links">' + linksHtml + '</div>' +
      '<button class="nav-theme" id="nav-theme" type="button" aria-label="切换亮/暗主题" title="切换亮/暗主题">&#9790;</button>' +
      '<button class="nav-hamburger" id="nav-hamburger" type="button" aria-label="菜单">&#9776;</button>' +
    '</div>';

  var nav = document.createElement('nav');
  nav.id = 'cyber-nav';
  nav.innerHTML = navHtml;

  var overlay = document.createElement('div');
  overlay.className = 'nav-overlay';
  overlay.id = 'nav-overlay';
  var overlayLinks = '';
  sections.forEach(function(s, i) {
    var cls = (i === activeIndex) ? ' class="active"' : '';
    overlayLinks += '<a href="' + s.url + '"' + cls + '>' + renderLabel(s) + '</a>';
  });
  overlay.innerHTML = overlayLinks;

  function mountNav() {
    document.body.insertBefore(overlay, document.body.firstChild);
    document.body.insertBefore(nav, document.body.firstChild);
    document.body.classList.add('has-cyber-nav');
  }

  if (document.body) {
    mountNav();
  } else {
    document.addEventListener('DOMContentLoaded', mountNav);
  }

  function setupHamburger() {
    var btn = document.getElementById('nav-hamburger');
    var ov = document.getElementById('nav-overlay');
    if (!btn || !ov) return;

    btn.addEventListener('click', function(e) {
      e.stopPropagation();
      ov.classList.toggle('open');
      btn.innerHTML = ov.classList.contains('open') ? '&#10005;' : '&#9776;';
    });

    ov.querySelectorAll('a').forEach(function(a) {
      a.addEventListener('click', function() {
        ov.classList.remove('open');
        btn.innerHTML = '&#9776;';
      });
    });

    document.addEventListener('click', function(e) {
      if (!ov.classList.contains('open')) return;
      if (!ov.contains(e.target) && e.target !== btn) {
        ov.classList.remove('open');
        btn.innerHTML = '&#9776;';
      }
    });
  }

  function setupThemeToggle() {
    var btn = document.getElementById('nav-theme');
    if (!btn) return;

    var api = window.DSHTheme;

    function paint(theme) {
      btn.innerHTML = theme === 'light' ? '&#9728;' : '&#9790;';
      btn.setAttribute('data-theme-state', theme);
    }

    paint(api ? api.get() : 'dark');

    btn.addEventListener('click', function(e) {
      e.stopPropagation();
      if (!api) return;
      paint(api.toggle());
    });

    document.addEventListener('dsh:themechange', function(e) {
      if (e && e.detail) paint(e.detail.theme);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupHamburger);
    document.addEventListener('DOMContentLoaded', setupThemeToggle);
  } else {
    setupHamburger();
    setupThemeToggle();
  }
})();
