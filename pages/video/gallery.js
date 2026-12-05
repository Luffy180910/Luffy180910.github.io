/* Video gallery — renders the poster grid and plays clips on demand.
   Behaviour: nothing is downloaded until a card is clicked, and playback
   position is remembered per clip in localStorage. */
(function () {
  'use strict';

  var list = window.VIDEOS || [];
  var grid = document.getElementById('vgrid');
  var countEl = document.getElementById('v-count');
  var player = document.getElementById('vplayer');
  var video = document.getElementById('v');
  var titleEl = document.getElementById('v-title');
  var closeBtn = document.getElementById('v-close');

  if (!grid || !player || !video || !list.length) return;

  var POS_PREFIX = 'video-pos:';
  var current = -1;
  var lastSaved = 0;

  function clock(seconds) {
    var total = Math.round(seconds);
    var m = Math.floor(total / 60);
    var s = total % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function readPos(item) {
    try {
      var v = parseFloat(localStorage.getItem(POS_PREFIX + item.src));
      return isFinite(v) && v > 0 ? v : 0;
    } catch (e) {
      return 0;
    }
  }

  function writePos(item, seconds) {
    if (!item) return;
    try {
      if (seconds > 3) {
        localStorage.setItem(POS_PREFIX + item.src, String(seconds));
      } else {
        localStorage.removeItem(POS_PREFIX + item.src);
      }
    } catch (e) {
      /* storage unavailable — playback still works */
    }
  }

  function buildCard(item, index) {
    var card = document.createElement('button');
    card.type = 'button';
    card.className = 'vcard';
    card.setAttribute('aria-label', '播放 ' + item.title);

    var thumb = document.createElement('span');
    thumb.className = 'vthumb';

    // blurred fill + contained frame: portrait clips stay uncropped
    var backdrop = document.createElement('img');
    backdrop.className = 'vthumb-bg';
    backdrop.src = item.poster;
    backdrop.alt = '';
    backdrop.loading = 'lazy';
    backdrop.decoding = 'async';
    backdrop.setAttribute('aria-hidden', 'true');

    var img = document.createElement('img');
    img.className = 'vthumb-fg';
    img.src = item.poster;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';

    var play = document.createElement('span');
    play.className = 'vplay';
    play.setAttribute('aria-hidden', 'true');

    thumb.appendChild(backdrop);
    thumb.appendChild(img);
    thumb.appendChild(play);

    var cap = document.createElement('span');
    cap.className = 'vcap';

    var title = document.createElement('span');
    title.className = 'vtitle';
    title.textContent = item.title;
    cap.appendChild(title);

    if (item.dur) {
      var dur = document.createElement('span');
      dur.className = 'vdur';
      dur.textContent = clock(item.dur);
      cap.appendChild(dur);
    }

    card.appendChild(thumb);
    card.appendChild(cap);
    card.addEventListener('click', function () {
      open(index);
    });

    return card;
  }

  function markActive(index) {
    var cards = grid.children;
    for (var i = 0; i < cards.length; i++) {
      cards[i].classList.toggle('is-active', i === index);
    }
  }

  function open(index) {
    var item = list[index];
    if (!item) return;

    // already loaded: don't restart the clip, just bring the player into view
    if (index === current && !player.hidden) {
      player.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    if (current !== -1) {
      writePos(list[current], video.currentTime);
    }
    current = index;
    lastSaved = 0;

    player.hidden = false;
    titleEl.textContent = item.title;
    video.poster = item.poster;

    var start = readPos(item);
    video.src = item.src;

    video.addEventListener('loadedmetadata', function onMeta() {
      video.removeEventListener('loadedmetadata', onMeta);
      if (start > 3 && start < video.duration - 3) {
        video.currentTime = start;
      }
      video.play().catch(function () {
        /* autoplay blocked — the native controls are visible anyway */
      });
    });

    video.load();

    markActive(index);
    player.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function close() {
    if (current !== -1) {
      writePos(list[current], video.currentTime);
    }
    video.pause();
    video.removeAttribute('src');
    video.load();
    player.hidden = true;
    markActive(-1);
    current = -1;
  }

  video.addEventListener('timeupdate', function () {
    if (current === -1) return;
    if (Math.abs(video.currentTime - lastSaved) < 5) return;
    lastSaved = video.currentTime;
    writePos(list[current], video.currentTime);
  });

  video.addEventListener('pause', function () {
    if (current !== -1) writePos(list[current], video.currentTime);
  });

  video.addEventListener('ended', function () {
    if (current !== -1) writePos(list[current], 0);
    markActive(-1);
  });

  closeBtn.addEventListener('click', close);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !player.hidden) close();
  });

  list.forEach(function (item, i) {
    grid.appendChild(buildCard(item, i));
  });

  if (countEl) countEl.textContent = String(list.length);
})();
