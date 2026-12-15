/* Newsfeed (pages/newsfeed/index.html).
   Renders ./data.json. Schema, documented in ./README.md:
   { updated: string,
     sections: [ { id, name, note?, items: [ { title, date, url, why, via? } ] } ] }
   Every value is text: it is escaped before it joins the page, and only
   https:// links are kept. */
(function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function safeUrl(u) {
    return /^https:\/\/[^\s"'<>]+$/.test(u || '') ? u : '';
  }

  function item(i) {
    var u = safeUrl(i.url);
    var title = u
      ? '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(i.title) + '</a>'
      : esc(i.title);
    var meta = esc(i.date) + (i.via ? ' · <span class="nf-via">' + esc(i.via) + '</span>' : '');
    return '<article class="nf-item"><h3>' + title + '</h3>' +
      '<p class="nf-meta">' + meta + '</p>' +
      '<p class="nf-why">' + esc(i.why) + '</p></article>';
  }

  function section(s) {
    var items = (s.items || []).map(item).join('');
    var note = s.note ? '<p class="nf-note">' + esc(s.note) + '</p>' : '';
    return '<section class="nf-section" id="' + esc(s.id) + '">' +
      '<h2>' + esc(s.name) + '<small>' + (s.items || []).length + ' 条</small></h2>' +
      items + note + '</section>';
  }

  function render(d) {
    var sections = d.sections || [];
    var total = sections.reduce(function (n, s) { return n + (s.items || []).length; }, 0);
    document.getElementById('nf-updated').textContent =
      '更新于 ' + (d.updated || '') + ' · 今天 ' + total + ' 条';
    document.getElementById('nf-jump').innerHTML = sections.map(function (s) {
      return '<a href="#' + esc(s.id) + '">' + esc(s.name) + '</a>';
    }).join('');
    document.getElementById('nf-feed').innerHTML = sections.map(section).join('');
  }

  fetch('/pages/newsfeed/data.json', { cache: 'no-cache' })
    .then(function (r) { return r.json(); })
    .then(render)
    .catch(function () {
      document.getElementById('nf-updated').textContent = '新闻没能载入，请稍后刷新。';
    });
})();
