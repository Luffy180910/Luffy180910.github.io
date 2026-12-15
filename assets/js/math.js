/**
 * KaTeX Auto-Render Bootstrap
 * Renders inline ($...$, \(...\)) and display ($$...$$, \[...\]) math formulas.
 *
 * Pages that build their content in JS (e.g. /pages/hots/) call
 * window.DSHMath.render(el) after each render; it is a no-op until KaTeX
 * has loaded.
 */
(function () {
  'use strict';

  var OPTIONS = {
    delimiters: [
      { left: '$$', right: '$$', display: true },
      { left: '\\[', right: '\\]', display: true },
      { left: '$', right: '$', display: false },
      { left: '\\(', right: '\\)', display: false }
    ],
    ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'],
    throwOnError: false
  };

  function render(el) {
    if (typeof window.renderMathInElement !== 'function') return;
    window.renderMathInElement(el || document.body, OPTIONS);
  }

  window.DSHMath = { render: render };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { render(); });
  } else {
    render();
  }
})();
