/**
 * Theme bootstrap — light ("Paper & Ink") / dark ("Night Study").
 *
 * Load this synchronously in <head>, immediately AFTER the base stylesheet
 * link, so the correct sheet is in place before first paint.
 *
 * A first visit follows the system setting, and keeps following it until the
 * reader picks a theme. The choice is then remembered in localStorage. It can
 * also be set with ?theme=light or ?theme=dark (handy for previews).
 */
(function () {
  'use strict';

  var KEY = 'dsh-theme';
  var LIGHT_HREF = '/assets/site/base-light.css';
  var DARK_HREF = '/assets/site/base.css';

  function paramTheme() {
    var m = /[?&]theme=(light|dark)(?:&|$)/.exec(window.location.search);
    return m ? m[1] : null;
  }

  function storedTheme() {
    try {
      var theme = localStorage.getItem(KEY);
      return theme === 'light' || theme === 'dark' ? theme : null;
    } catch (e) {
      return null;
    }
  }

  // Dark when the browser cannot say.
  var systemLight = window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: light)')
    : null;

  function systemTheme() {
    return systemLight && systemLight.matches ? 'light' : 'dark';
  }

  function baseLink() {
    var links = document.querySelectorAll('link[rel="stylesheet"]');
    for (var i = 0; i < links.length; i++) {
      var href = links[i].getAttribute('href') || '';
      if (/\/base(-light)?\.css(\?|$)/.test(href)) return links[i];
    }
    return null;
  }

  function persist(theme) {
    try {
      localStorage.setItem(KEY, theme);
    } catch (e) {}
  }

  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'light'
      ? 'light'
      : 'dark';
  }

  function apply(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    var link = baseLink();
    if (link) link.setAttribute('href', theme === 'light' ? LIGHT_HREF : DARK_HREF);
    document.documentElement.style.colorScheme = theme;
  }

  function dispatch(theme) {
    try {
      document.dispatchEvent(
        new CustomEvent('dsh:themechange', { detail: { theme: theme } })
      );
    } catch (e) {
      /* CustomEvent unsupported — the toggle reads state directly anyway */
    }
  }

  // Resolve and apply before the first paint.
  var forced = paramTheme();
  var initial = forced || storedTheme() || systemTheme();
  apply(initial);
  if (forced) persist(forced);

  // The system changed while the page is open: follow it, unless a choice is stored.
  if (systemLight && systemLight.addEventListener) {
    systemLight.addEventListener('change', function () {
      if (storedTheme()) return;
      apply(systemTheme());
      dispatch(systemTheme());
    });
  }

  window.DSHTheme = {
    get: currentTheme,
    set: function (theme) {
      apply(theme);
      persist(theme);
      dispatch(theme);
      return theme;
    },
    toggle: function () {
      return this.set(currentTheme() === 'dark' ? 'light' : 'dark');
    }
  };
})();
