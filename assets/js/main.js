/*
 * Progressive enhancements for the academic site template.
 * All content is readable without this file. It adds:
 *   1. Theme switching (System / Light / Dark) with a remembered choice
 *   2. The compact menu and top bar on phones and tablets
 *   3. Highlighting of the current section in the navigation
 *   4. Expandable panels (abstracts, BibTeX) and the BibTeX copy button
 *   5. News (last 12 months) and Publications (latest five), with the rest on request
 *   6. Desktop sidebar that stays fully reachable in short windows
 *   7. Visitor summary and cities on the map, from the analytics endpoint
 *      (the data-analytics attribute) or the snapshot in
 *      assets/data/visitors.json, and the page-view count sent to that
 *      endpoint; all of it after the page has loaded, and none of it needed
 *      for the page to work
 *   8. Content that fades in and rises as it first scrolls into view
 *   9. Choosing which research animation shows (cards, arrows, swipes) and pausing them
 * Motion (panels sliding, totals counting up, map dots growing in) uses GSAP,
 * which this script loads in the background (the data-gsap attribute on its
 * script tag) for visitors who have not asked for reduced motion. Until it
 * arrives, or without it, everything shows and hides at once.
 */
(function () {
  'use strict';

  var root = document.documentElement;
  var THEME_KEY = 'site-theme';

  // Optional visitor analytics: where its endpoints are (worker/README.md),
  // from the data-analytics attribute on this script's tag. Either a path on
  // this site, such as /analytics (for /analytics/collect and
  // /analytics/stats), or an https address, such as a test Worker on
  // workers.dev (http only for a test server on this computer). Empty,
  // missing or malformed: analytics is off, no page views are sent, and the
  // map reads assets/data/visitors.json.
  var ANALYTICS = ((document.currentScript && document.currentScript.getAttribute('data-analytics')) || '').trim().replace(/\/+$/, '');
  if (!/^(https:\/\/[a-z0-9.-]+(:\d+)?|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)?(\/[a-z0-9_-]+)*$/i.test(ANALYTICS)) ANALYTICS = '';
  // Match --bg in assets/css/style.css; used for the mobile browser toolbar.
  var THEME_COLORS = { light: '#fcfcfa', dark: '#11161d' };

  // Read at the moment of each animation, so a change of setting applies at once.
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  function animated() {
    return !!window.gsap && !reduceMotion.matches;
  }

  // GSAP loads asynchronously, so it never holds up the page; visitors who
  // asked for reduced motion never download it. withMotion(callback) calls
  // back once it has arrived, or once it is clear it will not (an error, or
  // still nothing after a few seconds on a slow connection).
  var gsapLoading = false;
  var gsapWaiting = [];

  function settleMotion() {
    gsapWaiting.splice(0).forEach(function (callback) { callback(animated()); });
  }

  function withMotion(callback) {
    if (gsapLoading) gsapWaiting.push(callback);
    else callback(animated());
  }

  (function loadGsap() {
    var source = document.currentScript && document.currentScript.getAttribute('data-gsap');
    if (window.gsap || !source || reduceMotion.matches) return;
    gsapLoading = true;
    var script = document.createElement('script');
    script.src = source;
    script.async = true;
    script.onload = script.onerror = function () {
      gsapLoading = false;
      // GSAP replaces the stylesheet's quick fade-in for panels.
      if (window.gsap) root.classList.add('has-gsap');
      settleMotion();
    };
    document.head.appendChild(script);
    window.setTimeout(function () {
      gsapLoading = false;
      settleMotion();
    }, 4000);
  })();

  // Run once the element first comes into view (at once without IntersectionObserver).
  function whenSeen(element, run, threshold) {
    if (!element || !('IntersectionObserver' in window)) {
      run();
      return;
    }
    var observer = new IntersectionObserver(function (entries) {
      if (!entries[0].isIntersecting) return;
      observer.disconnect();
      run();
    }, { threshold: threshold === undefined ? 0.4 : threshold });
    observer.observe(element);
  }

  // Longer moves take a little longer, as they would for a real object, but
  // never long enough to keep a reader waiting.
  function durationFor(distance) {
    return Math.min(0.55, Math.max(0.25, 0.22 + Math.abs(distance) / 1500));
  }

  // The animation running on each panel or list, so a second click turns it
  // round from wherever it is instead of starting over.
  var running = new WeakMap();
  function stopMotion(element) {
    var timeline = running.get(element);
    if (timeline) timeline.kill();
    running.delete(element);
  }

  /* 1. Theme --------------------------------------------------------------- */

  function readTheme() {
    try {
      var value = localStorage.getItem(THEME_KEY);
      return value === 'light' || value === 'dark' ? value : 'system';
    } catch (e) {
      return 'system';
    }
  }

  function saveTheme(value) {
    try {
      if (value === 'system') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, value);
    } catch (e) {
      // Storage blocked (e.g. private mode): the choice lasts for this visit only.
    }
  }

  function applyTheme(value) {
    // Switch colors in one step rather than letting each element animate:
    // disable transitions, apply the theme, force a style update, re-enable.
    root.classList.add('theme-switching');
    if (value === 'light' || value === 'dark') root.setAttribute('data-theme', value);
    else root.removeAttribute('data-theme');
    window.getComputedStyle(document.body).color;
    setTimeout(function () { root.classList.remove('theme-switching'); }, 1);

    document.querySelectorAll('meta[name="theme-color"]').forEach(function (meta) {
      var systemValue = /dark/.test(meta.media) ? THEME_COLORS.dark : THEME_COLORS.light;
      meta.content = THEME_COLORS[value] || systemValue;
    });

    // Keep every theme control (sidebar and menu) showing the same choice.
    document.querySelectorAll('[data-theme-switch] input').forEach(function (input) {
      input.checked = input.value === value;
    });
  }

  applyTheme(readTheme());

  document.addEventListener('change', function (event) {
    var input = event.target;
    if (!input.matches('[data-theme-switch] input')) return;
    applyTheme(input.value);
    saveTheme(input.value);
  });

  /* 2. Compact menu -------------------------------------------------------- */

  var menuButton = document.querySelector('[data-menu-button]');
  var menuPanel = menuButton && document.getElementById(menuButton.getAttribute('aria-controls'));

  function isMenuOpen() {
    return menuButton.getAttribute('aria-expanded') === 'true';
  }

  function setMenu(open, restoreFocus) {
    menuButton.setAttribute('aria-expanded', String(open));
    menuPanel.classList.toggle('is-open', open);
    if (!open && restoreFocus) menuButton.focus();
  }

  if (menuButton && menuPanel) {
    menuButton.addEventListener('click', function () {
      setMenu(!isMenuOpen());
    });

    // Close after choosing a section.
    menuPanel.addEventListener('click', function (event) {
      if (event.target.closest('a')) setMenu(false);
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && isMenuOpen()) setMenu(false, true);
    });

    document.addEventListener('click', function (event) {
      if (isMenuOpen() && !event.target.closest('.topbar')) setMenu(false);
    });

    // The menu is not used on the desktop layout.
    var desktop = window.matchMedia('(min-width: 64em)');
    var closeOnDesktop = function () {
      if (desktop.matches && isMenuOpen()) setMenu(false);
    };
    if (desktop.addEventListener) desktop.addEventListener('change', closeOnDesktop);
    else if (desktop.addListener) desktop.addListener(closeOnDesktop);
  }

  // Show the name in the top bar only after the profile name scrolls away.
  var topbar = document.querySelector('.topbar');
  var profileName = document.querySelector('.profile__name');
  if (topbar && profileName && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      var entry = entries[0];
      var past = !entry.isIntersecting && entry.boundingClientRect.top < 0;
      topbar.classList.toggle('is-past-profile', past);
    }, { rootMargin: '-56px 0px 0px 0px' }).observe(profileName);
  } else if (topbar) {
    topbar.classList.add('is-past-profile');
  }

  /* 3. Current section in the navigation ----------------------------------- */

  var navLinks = Array.prototype.slice.call(document.querySelectorAll('[data-nav] a[href^="#"]'));
  var sections = [];
  navLinks.forEach(function (link) {
    var target = document.getElementById(link.getAttribute('href').slice(1));
    if (target && sections.indexOf(target) === -1) sections.push(target);
  });

  var scheduled = false;
  var shownSection;

  function updateCurrentSection() {
    scheduled = false;
    var marker = window.innerHeight * 0.35;
    var current = null;

    sections.forEach(function (section) {
      if (section.getBoundingClientRect().top <= marker) current = section.id;
    });

    // At the very bottom, the last section counts as current even if short.
    var atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
    if (atBottom && sections.length) current = sections[sections.length - 1].id;

    // Touch the links only when the section changes, not on every frame.
    if (current === shownSection) return;
    shownSection = current;
    navLinks.forEach(function (link) {
      if (link.getAttribute('href') === '#' + current) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    });
  }

  function scheduleUpdate() {
    if (scheduled) return;
    scheduled = true;
    window.requestAnimationFrame(updateCurrentSection);
  }

  if (sections.length) {
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate);
    updateCurrentSection();
  }

  // Smooth scrolling for in-page links (the stylesheet's .smooth-scroll) starts
  // only once the page has loaded and the browser has put it at its starting
  // point, so opening a link to a section, or reloading, lands at once
  // instead of gliding there from the top.
  function smoothFromNowOn() {
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () { root.classList.add('smooth-scroll'); });
    });
  }
  if (document.readyState === 'complete') smoothFromNowOn();
  else window.addEventListener('load', smoothFromNowOn);

  /* 4. Expandable panels and copy buttons ---------------------------------- */

  // Open or close a panel. With motion the box eases open and its contents
  // fade in a beat later, sliding down a few pixels; closing fades the
  // contents first and then eases the box shut. A click mid-way turns the
  // motion round from where it is.
  function setPanel(panel, open) {
    if (!animated()) {
      panel.classList.toggle('is-open', open);
      return;
    }
    var parts = Array.prototype.slice.call(panel.children);
    var all = [panel].concat(parts);
    stopMotion(panel);
    var done = function () {
      running.delete(panel);
      gsap.set(all, { clearProps: 'all' });
    };
    var timeline;
    if (open) {
      var start = panel.classList.contains('is-open') ? panel.offsetHeight : 0;
      gsap.set(all, { clearProps: 'all' });
      panel.classList.add('is-open');
      var box = window.getComputedStyle(panel);
      var time = durationFor(panel.offsetHeight - start);
      var keepPadding = start > 0;
      timeline = gsap.timeline({ onComplete: done });
      timeline
        .fromTo(panel, {
          height: start, overflow: 'hidden',
          paddingTop: keepPadding ? box.paddingTop : 0, paddingBottom: keepPadding ? box.paddingBottom : 0,
          marginTop: keepPadding ? box.marginTop : 0
        }, {
          height: 'auto', paddingTop: box.paddingTop, paddingBottom: box.paddingBottom, marginTop: box.marginTop,
          duration: time, ease: 'power3.out'
        }, 0)
        .fromTo(panel, { autoAlpha: keepPadding ? 1 : 0 }, { autoAlpha: 1, duration: time * 0.4, ease: 'power1.out' }, 0)
        .fromTo(parts, { autoAlpha: 0, y: -6 }, {
          autoAlpha: 1, y: 0, duration: time * 0.8, ease: 'power2.out', stagger: 0.05
        }, time * 0.15);
    } else {
      var shutTime = durationFor(panel.offsetHeight) * 0.85;
      gsap.set(panel, { overflow: 'hidden' });
      timeline = gsap.timeline({
        onComplete: function () {
          panel.classList.remove('is-open');
          done();
        }
      });
      timeline
        .to(parts, { autoAlpha: 0, duration: shutTime * 0.35, ease: 'power1.in' }, 0)
        .to(panel, { height: 0, paddingTop: 0, paddingBottom: 0, marginTop: 0, duration: shutTime, ease: 'power2.inOut' }, shutTime * 0.1)
        .to(panel, { autoAlpha: 0, duration: shutTime * 0.25, ease: 'power1.in' }, shutTime * 0.75);
    }
    running.set(panel, timeline);
  }

  document.querySelectorAll('[data-toggle]').forEach(function (button) {
    var panel = document.getElementById(button.getAttribute('aria-controls'));
    if (!panel) return;
    button.addEventListener('click', function () {
      var open = button.getAttribute('aria-expanded') !== 'true';
      button.setAttribute('aria-expanded', String(open));
      setPanel(panel, open);
    });
  });

  document.querySelectorAll('[data-copy]').forEach(function (button) {
    var source = document.getElementById(button.getAttribute('data-copy'));
    var label = button.querySelector('[data-copy-label]');
    if (!source || !label) return;
    var resetTimer;

    function showLabel(text) {
      label.textContent = text;
      clearTimeout(resetTimer);
      resetTimer = setTimeout(function () { label.textContent = 'Copy'; }, 1800);
    }

    // Fallback: select the text so it can be copied with the keyboard.
    function selectSource() {
      var range = document.createRange();
      range.selectNodeContents(source);
      var selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      showLabel('Selected');
    }

    button.addEventListener('click', function () {
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(source.textContent).then(function () {
          showLabel('Copied');
        }, selectSource);
      } else {
        selectSource();
      }
    });
  });

  /* 5. Folded lists: News and Publications -------------------------------- */

  // Show or hide a list's older items. With motion the list's height eases
  // between its two lengths: opening, the older items rise and fade in one
  // after another; closing, they fade out first. A click mid-way turns the
  // motion round from where it is.
  function setFolded(list, older, collapsed) {
    if (!animated()) {
      list.classList.toggle('is-collapsed', collapsed);
      return;
    }
    var all = [list].concat(older);
    stopMotion(list);
    var from = list.offsetHeight;
    gsap.set(all, { clearProps: 'all' });
    list.classList.toggle('is-collapsed', collapsed);
    var to = list.offsetHeight;
    var time = durationFor(to - from);
    var done = function () {
      running.delete(list);
      if (collapsed) list.classList.add('is-collapsed');
      gsap.set(all, { clearProps: 'all' });
    };
    var timeline = gsap.timeline({ onComplete: done });
    gsap.set(list, { height: from, overflow: 'hidden' });
    if (collapsed) {
      // Keep the older items in place while the list closes over them.
      list.classList.remove('is-collapsed');
      timeline
        .to(older, { autoAlpha: 0, duration: time * 0.35, ease: 'power1.in' }, 0)
        .to(list, { height: to, duration: time, ease: 'power2.inOut' }, time * 0.1);
    } else {
      timeline
        .to(list, { height: to, duration: time, ease: 'power3.out' }, 0)
        .fromTo(older, { autoAlpha: 0, y: 8 }, {
          autoAlpha: 1, y: 0, duration: time * 0.8, ease: 'power2.out',
          stagger: Math.min(0.06, 0.3 / older.length)
        }, time * 0.1);
    }
    running.set(list, timeline);
  }

  // Hide the given items of a list behind the list's own toggle button
  // ("Earlier news (N)", "Earlier publications (N)").
  function foldList(list, older) {
    var toggle = document.querySelector('[data-fold-toggle][aria-controls="' + list.id + '"]');
    if (!toggle || !older.length) return;
    older.forEach(function (item) { item.classList.add('is-older'); });
    list.classList.add('is-collapsed');
    toggle.querySelector('[data-fold-count]').textContent = older.length;
    toggle.hidden = false;
    toggle.addEventListener('click', function () {
      var open = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', String(open));
      setFolded(list, older, !open);
    });
  }

  // News: only the last 12 months. Months are counted as year * 12 + month;
  // the current month and the 11 before it are recent, judged by each item's
  // <time datetime="YYYY-MM">.
  var newsList = document.querySelector('[data-news]');
  if (newsList) {
    var today = new Date();
    var firstRecentMonth = today.getFullYear() * 12 + today.getMonth() - 11;
    var newsItems = Array.prototype.slice.call(newsList.children);
    var olderNews = newsItems.filter(function (item) {
      var time = item.querySelector('time[datetime]');
      var match = time && /^(\d{4})-(\d{2})/.exec(time.getAttribute('datetime'));
      return match && Number(match[1]) * 12 + Number(match[2]) - 1 < firstRecentMonth;
    });
    // If nothing is recent, still show the newest item so the section is not empty.
    if (olderNews.length && olderNews.length === newsItems.length) olderNews.shift();
    foldList(newsList, olderNews);
  }

  // Publications: the five most recent (the list is kept newest first).
  var pubList = document.querySelector('[data-pubs]');
  if (pubList) foldList(pubList, Array.prototype.slice.call(pubList.children, 5));

  /* 6. Desktop sidebar ------------------------------------------------------- */

  // A sticky sidebar taller than the window would have its bottom cut off.
  // Lower its sticky offset instead, so it scrolls with the page until its
  // bottom (the theme control) is in view and then stays in place.
  var profile = document.querySelector('.profile');
  var desktopLayout = window.matchMedia('(min-width: 64em)');

  function placeSidebar() {
    if (!profile) return;
    if (!desktopLayout.matches) {
      profile.style.removeProperty('--profile-top');
      return;
    }
    var gap = 1.5 * parseFloat(getComputedStyle(root).fontSize);   // --space-5
    var overflow = profile.offsetHeight + 2 * gap - window.innerHeight;
    profile.style.setProperty('--profile-top', (overflow > 0 ? gap - overflow : gap) + 'px');
  }

  placeSidebar();
  window.addEventListener('resize', placeSidebar);
  window.addEventListener('load', placeSidebar);
  // Also re-measure when the sidebar itself changes size (fonts, layout switch).
  if (profile && 'ResizeObserver' in window) new ResizeObserver(placeSidebar).observe(profile);
  if (desktopLayout.addEventListener) desktopLayout.addEventListener('change', placeSidebar);
  else if (desktopLayout.addListener) desktopLayout.addListener(placeSidebar);

  /* 7. Visitor map --------------------------------------------------------- */

  // The land is drawn by tools/make_visitor_map.py on a flat map (longitude
  // and latitude in proportion) cropped to 84 N .. 58 S; MAP is its size in
  // the SVG viewBox, the same as in that script.
  var MAP = { width: 400, height: 157.8, north: 84, south: -58 };
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var DOT_GAP = 0.6;   // dots closer than this (viewBox units) share one dot
  var visitorMap = document.querySelector('[data-visitor-map]');

  function mapPoint(lon, lat) {
    var y = Math.min(MAP.north, Math.max(MAP.south, lat));
    return [((lon + 180) / 360) * MAP.width, ((MAP.north - y) / (MAP.north - MAP.south)) * MAP.height];
  }

  // Dot radius for a number of page views, against the busiest dot on the map.
  function radiusFor(visits, most) {
    return 1.6 + 2.4 * Math.sqrt(visits / most);
  }

  // Cities whose dots would touch share one dot, at the busiest of them and
  // sized by their total, so no city hides under another. Merging can grow a
  // dot, so repeat until no two dots touch.
  function mergeNearby(cities) {
    var spots = cities.map(function (city) {
      return { at: mapPoint(city.lon, city.lat), cities: [city], visits: city.visits };
    });
    var merged = true;
    while (merged) {
      merged = false;
      spots.sort(function (a, b) { return b.visits - a.visits; });
      var most = spots[0].visits;
      for (var i = 0; i < spots.length && !merged; i++) {
        for (var j = i + 1; j < spots.length && !merged; j++) {
          var apart = Math.hypot(spots[i].at[0] - spots[j].at[0], spots[i].at[1] - spots[j].at[1]);
          if (apart < radiusFor(spots[i].visits, most) + radiusFor(spots[j].visits, most) + DOT_GAP) {
            spots[i].cities = spots[i].cities.concat(spots[j].cities);
            spots[i].visits += spots[j].visits;
            spots.splice(j, 1);
            merged = true;
          }
        }
      }
    }
    return spots;
  }

  // The figures count page views (each time the page is loaded), not
  // visitors; the wording says so.
  function visitsText(visits) {
    return visits + (visits === 1 ? ' page view' : ' page views');
  }

  function svgNode(name, attributes) {
    var node = document.createElementNS(SVG_NS, name);
    Object.keys(attributes).forEach(function (key) { node.setAttribute(key, attributes[key]); });
    return node;
  }

  // "City, Country" for each city, with the region added ("Springfield,
  // Illinois, United States") when another city of the same name in the
  // same country is listed.
  function placeNames(cities) {
    var named = Object.create(null);
    cities.forEach(function (city) {
      var key = city.city + '|' + city.country;
      named[key] = (named[key] || 0) + 1;
    });
    return cities.map(function (city) {
      var parts = [city.city];
      if (named[city.city + '|' + city.country] > 1 && city.region) parts.push(city.region);
      if (city.country) parts.push(city.country);
      return parts.join(', ');
    });
  }

  function longDate(text) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || '');
    if (!match) return '';
    var date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function countText(value) {
    return Number(value).toLocaleString('en-US');
  }

  function isCount(value) {
    return typeof value === 'number' && isFinite(value) && value >= 0;
  }

  function isWhole(value) {
    return isCount(value) && Math.floor(value) === value;
  }

  // Figures worth showing: an update date, a total of page views, and whole,
  // non-negative counts. A total of zero is a genuine count (a quiet period,
  // or a database just set up) and shows as 0. Anything else (an error page,
  // malformed figures, or the snapshot before it is filled in, with no date
  // and no counts) keeps the unavailable state: zero is never made up for
  // figures that are missing.
  function usableStats(data) {
    if (!data || typeof data !== 'object' || !longDate(data.updated)) return false;
    var totals = data.totals;
    if (!totals || typeof totals !== 'object' || !isWhole(totals.visits)) return false;
    var others = ['countries', 'cities', 'last30Days'].every(function (key) {
      return totals[key] === null || totals[key] === undefined || isWhole(totals[key]);
    });
    return others && (data.cities === undefined || Array.isArray(data.cities));
  }

  // The all-time figures the endpoint adds (worker/README.md): usable with a
  // first day, a total of page views, and whole counts, as above. Older
  // endpoints and the snapshot file have none, and the page shows only the
  // reporting period.
  function usableAllTime(all) {
    if (!all || typeof all !== 'object' || !longDate(all.since)) return false;
    var totals = all.totals;
    if (!totals || typeof totals !== 'object' || !isWhole(totals.visits)) return false;
    var others = ['countries', 'cities'].every(function (key) {
      return totals[key] === null || totals[key] === undefined || isWhole(totals[key]);
    });
    return others && (all.cities === undefined || Array.isArray(all.cities));
  }

  // The period as the footnote names it: "the last 12 months" becomes
  // "Last 12 months".
  function periodLabel(period) {
    var text = String(period).replace(/^the\s+/i, '');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  // The periods the figures can be shown for: the reporting period (the last
  // 12 months), and all time when the figures include it. Each has its
  // totals, its cities and the words for the footnote.
  function periodViews(data) {
    var views = [{
      key: 'year', totals: data.totals || {}, cities: data.cities || [],
      label: periodLabel(data.period || 'the last 12 months')
    }];
    if (usableAllTime(data.allTime)) {
      views.push({
        key: 'all', totals: data.allTime.totals, cities: data.allTime.cities || [],
        label: 'Since ' + longDate(data.allTime.since)
      });
    }
    return views;
  }

  // The summary beside the map: the totals for the period shown, the last
  // 30 days and what the figures cover. Missing numbers keep their dash.
  // `instant` (switching periods) sets the figures without counting up.
  function showSummary(data, view, instant) {
    var totals = view.totals;
    var counting = [];
    var motionWanted = !instant && !reduceMotion.matches && (gsapLoading || animated());
    document.querySelectorAll('[data-visitor-total]').forEach(function (cell) {
      var value = totals[cell.getAttribute('data-visitor-total')];
      if (!isCount(value)) return;
      if (!motionWanted) {
        cell.textContent = countText(value);
        return;
      }
      // With motion the figure counts up from 0 once the summary comes into
      // view; screen readers get the final value from the start.
      cell.innerHTML = '<span aria-hidden="true">0</span><span class="visually-hidden">' + countText(value) + '</span>';
      counting.push({ shown: cell.firstChild, value: value });
    });
    if (counting.length) {
      whenSeen(document.querySelector('.visitor-stats'), function () {
        withMotion(function (motion) {
          counting.forEach(function (figure) {
            if (!motion) {
              figure.shown.textContent = countText(figure.value);
              return;
            }
            var state = { n: 0 };
            // Fast at first, then settling onto the final figure.
            gsap.to(state, {
              n: figure.value, duration: 1, ease: 'power3.out',
              onUpdate: function () { figure.shown.textContent = countText(Math.round(state.n)); }
            });
          });
        });
      }, 0.6);
    }

    var recent = document.querySelector('[data-visitor-recent]');
    var last30 = (data.totals || {}).last30Days;
    if (recent && isCount(last30)) {
      recent.textContent = visitsText(last30).replace(/^\d+/, countText(last30)) + ' in the last 30\u00a0days';
    }

    // Footnote: the period and the update date on one line ("Last 12 months
    // · Updated 15 December 2026"), and on the next which cities the map
    // leaves off (hidden when it shows every city).
    var note = document.querySelector('[data-visitor-note]');
    if (note) {
      var updated = longDate(data.updated);
      note.textContent = view.label + (updated ? ' \u00b7 Updated ' + updated : '');
    }
    var minimumNote = document.querySelector('[data-visitor-minimum]');
    if (minimumNote) {
      minimumNote.hidden = !(data.minimum > 1);
      if (data.minimum > 1) {
        minimumNote.textContent = 'Only cities with at least ' + data.minimum + ' page views are shown on the\u00a0map.';
      }
    }
  }

  // Draw each city of the period shown as a dot sized by its page views,
  // replacing any dots already drawn. Cities under the figures' minimum, or
  // with a malformed entry, are dropped here too. Once there are figures
  // (they have an update date), the empty-state badge goes.
  function showCities(data, view, instant) {
    var minimum = Math.max(1, data.minimum || 1);
    var layer = visitorMap.querySelector('.visitor-map__cities');
    while (layer.firstChild) layer.removeChild(layer.firstChild);
    var cities = view.cities.filter(function (city) {
      return city && typeof city.city === 'string' && city.city && isWhole(city.visits) && city.visits >= minimum &&
        typeof city.lat === 'number' && typeof city.lon === 'number' && isFinite(city.lat) && isFinite(city.lon);
    });
    var names = placeNames(cities);
    cities = cities.map(function (city, i) {
      return { name: names[i], lat: city.lat, lon: city.lon, visits: city.visits };
    });
    var empty = visitorMap.querySelector('.visitor-map__empty');
    if (empty && (data.updated || cities.length)) empty.hidden = true;
    if (!cities.length) return;

    var spots = mergeNearby(cities);
    var most = spots[0].visits;
    var groups = [];
    // Busiest last, so their dots sit on top. The tooltip names every city in
    // the dot, busiest first, one per line.
    spots.slice().reverse().forEach(function (spot) {
      var radius = radiusFor(spot.visits, most);
      var cx = spot.at[0].toFixed(1);
      var cy = spot.at[1].toFixed(1);
      var group = svgNode('g', { 'class': 'visitor-map__city' });
      var title = svgNode('title', {});
      title.textContent = spot.cities.map(function (city) {
        return city.name + ': ' + visitsText(city.visits);
      }).join('\n');
      group.appendChild(title);
      group.appendChild(svgNode('circle', { 'class': 'visitor-map__halo', cx: cx, cy: cy, r: (radius * 2.2).toFixed(1) }));
      group.appendChild(svgNode('circle', { cx: cx, cy: cy, r: radius.toFixed(1) }));
      layer.appendChild(group);
      groups.push(group);
    });

    // With motion the dots fade in and settle to size once the map comes
    // into view, busiest first, all within about half a second however many
    // there are. They wait hidden (.is-waiting) until then.
    if (instant) {
      visitorMap.classList.remove('is-waiting');
    } else if (!reduceMotion.matches && (gsapLoading || animated())) {
      visitorMap.classList.add('is-waiting');
      whenSeen(visitorMap, function () {
        withMotion(function (motion) {
          if (motion) gsap.set(groups, { scale: 0.6, autoAlpha: 0, transformOrigin: '50% 50%' });
          visitorMap.classList.remove('is-waiting');
          if (!motion) return;
          gsap.to(groups.slice().reverse(), {
            scale: 1, autoAlpha: 1, duration: 0.45, ease: 'power3.out',
            stagger: Math.min(0.04, 0.3 / groups.length), clearProps: 'all'
          });
        });
      });
    }
  }

  // Shows the period whose button is checked in the markup (the last 12
  // months), and offers the switch only when the figures include all time.
  function showVisitors(data) {
    if (!data) return;
    var views = periodViews(data);
    var picker = document.querySelector('[data-visitor-period]');
    var inputs = picker ? Array.prototype.slice.call(picker.querySelectorAll('input')) : [];
    var show = function (key, instant) {
      var view = views.filter(function (v) { return v.key === key; })[0] || views[0];
      showSummary(data, view, instant);
      showCities(data, view, instant);
    };
    var checked = inputs.filter(function (input) { return input.checked; })[0];
    show(checked ? checked.value : 'year', false);
    if (views.length < 2 || !inputs.length) return;
    picker.hidden = false;
    inputs.forEach(function (input) {
      input.addEventListener('change', function () {
        if (input.checked) show(input.value, true);
      });
    });
  }

  // Requests for the figures give up after this long, so a blocked or
  // hanging endpoint costs nothing but the wait for the map's figures.
  var STATS_TIMEOUT_MS = 6000;
  var COLLECT_TIMEOUT_MS = 5000;

  // Fetch JSON without cookies, giving up after `ms` (and aborting the
  // request where the browser allows it).
  function getJson(url, ms) {
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        if (controller) controller.abort();
        reject(new Error('timed out'));
      }, ms);
      fetch(url, { credentials: 'omit', signal: controller ? controller.signal : undefined })
        .then(function (response) {
          if (!response.ok) throw new Error('HTTP ' + response.status);
          return response.json();
        })
        .then(function (data) { clearTimeout(timer); resolve(data); },
          function (error) { clearTimeout(timer); reject(error); });
    });
  }

  // The first usable figures from a list of addresses, each tried once, in
  // turn.
  function firstUsable(urls) {
    if (!urls.length) return Promise.reject(new Error('no usable figures'));
    return getJson(urls[0], STATS_TIMEOUT_MS).then(function (data) {
      if (!usableStats(data)) throw new Error('unusable figures');
      return data;
    }).catch(function () {
      return firstUsable(urls.slice(1));
    });
  }

  // Without figures the map keeps its badge, which says "unavailable" rather
  // than "not connected" once analytics is configured.
  function showUnavailable() {
    var text = visitorMap.querySelector('[data-visitor-empty]');
    if (text && ANALYTICS) text.textContent = 'Visitor statistics unavailable.';
  }

  // The figures come from the analytics endpoint or, when there is none or
  // it fails, hangs or answers with something unusable, from the snapshot
  // in assets/data/visitors.json, shown with its own update date. Without
  // either (or on a file:// preview) the empty state stays.
  function loadVisitors() {
    var urls = [visitorMap.getAttribute('data-visitor-map')];
    if (ANALYTICS) {
      urls.unshift(ANALYTICS + '/stats');
      var text = visitorMap.querySelector('[data-visitor-empty]');
      if (text) text.textContent = 'Loading visitor statistics\u2026';
    }
    firstUsable(urls).then(showVisitors, showUnavailable).catch(function () {});
  }

  // Count this page view: one small request to the analytics endpoint, sent
  // once and forgotten. It is a fetch with keepalive (so it can finish after
  // the visitor moves on) and without cookies (credentials: 'omit'), sending
  // only {"v":1} as plain text, with no more than the site's address as
  // referrer. It is never retried, gives up after COLLECT_TIMEOUT_MS, and
  // nothing that happens to it can affect the page. Visitors whose browser
  // asks not to be tracked (Global Privacy Control or Do Not Track) are not
  // counted.
  function countPageView() {
    if (!ANALYTICS || !window.fetch || !/^https?:$/.test(location.protocol)) return;
    if (navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1') return;
    try {
      var controller = typeof AbortController === 'function' ? new AbortController() : null;
      var timer = controller ? setTimeout(function () { controller.abort(); }, COLLECT_TIMEOUT_MS) : 0;
      var finish = function () { clearTimeout(timer); };
      fetch(ANALYTICS + '/collect', {
        method: 'POST',
        body: '{"v":1}',
        headers: { 'Content-Type': 'text/plain' },
        keepalive: true,
        credentials: 'omit',
        referrerPolicy: 'strict-origin',
        signal: controller ? controller.signal : undefined
      }).then(finish, finish);
    } catch (error) {
      // Analytics never interrupts the page.
    }
  }

  // Both wait until the page has finished loading.
  function afterLoad(task) {
    if (document.readyState === 'complete') setTimeout(task, 0);
    else window.addEventListener('load', function () { setTimeout(task, 0); });
  }

  if (visitorMap && window.fetch && window.Promise) afterLoad(loadVisitors);
  afterLoad(countPageView);

  /* 8. Reveal on scroll ---------------------------------------------------- */

  // Sections enter gently: each block of a section below the first screen
  // (its heading, a note, a list, a project) fades in and rises a little the
  // first time it comes into view (the stylesheet's [data-reveal]); blocks
  // that arrive together follow one another by a moment. Whole lists and
  // projects move as one, so nothing cascades item by item. What is on screen
  // when the page opens shows at once, nothing animates twice, and with
  // reduced motion (or without IntersectionObserver) nothing is hidden.
  var REVEAL_TARGETS = 'main > section > *';
  var REVEAL_STEP = 50;    // ms between blocks arriving together
  var REVEAL_STEPS = 2;    // at most this many steps of delay in one go
  var REVEAL_TIME = 800;   // ms until the fade and the heading rule have finished

  function revealed(element) {
    element.removeAttribute('data-reveal');
    element.classList.remove('is-revealed');
    element.style.transitionDelay = '';
  }

  (function revealOnScroll() {
    if (reduceMotion.matches || !('IntersectionObserver' in window)) return;
    var screenBottom = window.innerHeight;
    var waiting = Array.prototype.filter.call(document.querySelectorAll(REVEAL_TARGETS), function (element) {
      if (element.hidden || element.classList.contains('is-older')) return false;
      return element.getBoundingClientRect().top >= screenBottom;
    });
    if (!waiting.length) return;

    var observer = new IntersectionObserver(function (entries) {
      var arriving = entries
        .filter(function (entry) { return entry.isIntersecting; })
        .map(function (entry) { return entry.target; })
        .sort(function (a, b) {
          return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
        });
      arriving.forEach(function (element, index) {
        observer.unobserve(element);
        var delay = Math.min(index, REVEAL_STEPS) * REVEAL_STEP;
        element.style.transitionDelay = delay ? delay + 'ms' : '';
        element.classList.add('is-revealed');
        window.setTimeout(function () { revealed(element); }, delay + REVEAL_TIME);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0 });

    waiting.forEach(function (element) {
      element.setAttribute('data-reveal', '');
      observer.observe(element);
    });

    // When the page opens part-way down (a link to a section, or a reload),
    // content above that point is shown at once rather than animating when
    // the visitor scrolls back up to it.
    window.addEventListener('load', function () {
      window.requestAnimationFrame(function () {
        waiting.forEach(function (element) {
          if (element.hasAttribute('data-reveal') && element.getBoundingClientRect().bottom <= 0) {
            observer.unobserve(element);
            revealed(element);
          }
        });
      });
    });
  })();

  /* 9. Research animations ------------------------------------------------- */

  // The panel above the papers shows one paper's animation at a time, and
  // both the papers' cards and the panel's arrows choose which, so the two
  // always agree. Each card with an animation is a radio button whose value
  // is the id of its frame; the arrows (or a sideways swipe across the
  // animation) check the previous or next card's radio button, wrapping
  // round at the ends. Without this script every frame shows, one under the
  // other.
  var mapFrames = document.querySelectorAll('.maps__frame');
  var mapPicks = Array.prototype.slice.call(document.querySelectorAll('input[name="domain-map"]'));
  var mapCount = document.querySelector('[data-maps-count]');
  var mapStatus = document.querySelector('[data-maps-status]');

  function showMap(input, announce) {
    var position = mapPicks.indexOf(input) + 1;
    Array.prototype.forEach.call(mapFrames, function (frame) {
      frame.classList.toggle('is-current', frame.id === input.value);
    });
    if (mapCount) mapCount.textContent = position + ' / ' + mapPicks.length;
    // The arrows say nothing by themselves, so name the paper now shown.
    // (Choosing a card needs no message: it is a radio button.)
    if (announce && mapStatus) {
      var name = document.getElementById(input.getAttribute('aria-labelledby'));
      mapStatus.textContent = (name ? name.textContent + ', ' : '') + position + ' of ' + mapPicks.length;
    }
  }

  function stepMap(step) {
    var current = mapPicks.filter(function (input) { return input.checked; })[0];
    var index = Math.max(0, mapPicks.indexOf(current));
    var next = mapPicks[(index + step + mapPicks.length) % mapPicks.length];
    next.checked = true;
    showMap(next, true);
  }

  mapPicks.forEach(function (input) {
    input.addEventListener('change', function () {
      if (input.checked) showMap(input, false);
    });
  });
  var pickedMap = mapPicks.filter(function (input) { return input.checked; })[0] || mapPicks[0];
  if (pickedMap) showMap(pickedMap, false);

  // With fewer than two animations there is nothing to step through.
  Array.prototype.forEach.call(document.querySelectorAll('[data-maps-step], [data-maps-count]'), function (element) {
    if (mapPicks.length < 2) element.hidden = true;
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-maps-step]'), function (button) {
    button.addEventListener('click', function () {
      stepMap(Number(button.getAttribute('data-maps-step')));
    });
  });

  var mapsPanel = document.querySelector('.maps');
  if (mapsPanel && mapPicks.length > 1) {
    var swipeStart = null;
    mapsPanel.addEventListener('pointerdown', function (event) {
      if (event.pointerType === 'mouse' || !event.target.closest('.maps__media')) return;
      swipeStart = { x: event.clientX, y: event.clientY };
    });
    mapsPanel.addEventListener('pointerup', function (event) {
      if (!swipeStart) return;
      var dx = event.clientX - swipeStart.x;
      var dy = event.clientY - swipeStart.y;
      swipeStart = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(dy)) stepMap(dx < 0 ? 1 : -1);
    });
    mapsPanel.addEventListener('pointercancel', function () {
      swipeStart = null;
    });
  }

  // The hidden frames' images are lazy, so they would only start loading
  // when chosen and show blank for a moment. Once the shown one has loaded,
  // fetch the rest as well.
  function loadOtherMaps() {
    Array.prototype.forEach.call(document.querySelectorAll('.maps__media img[loading="lazy"]'), function (img) {
      img.loading = 'eager';
    });
  }
  var shownMap = document.querySelector('.maps__frame.is-current img');
  if (shownMap) {
    if (shownMap.complete && shownMap.naturalWidth) loadOtherMaps();
    else shownMap.addEventListener('load', loadOtherMaps);
  }

  // The Pause button swaps every animation for its still version (the one
  // shown with reduced motion, which hides the button) and back.
  var pauseButton = document.querySelector('[data-maps-pause]');
  if (pauseButton) {
    var mapImages = Array.prototype.filter.call(document.querySelectorAll('.maps__media img'), function (img) {
      return !!img.parentNode.querySelector('source');
    });
    var moving = mapImages.map(function (img) { return img.getAttribute('src'); });
    var still = mapImages.map(function (img) {
      return img.parentNode.querySelector('source').getAttribute('srcset');
    });
    pauseButton.addEventListener('click', function () {
      var paused = pauseButton.getAttribute('aria-pressed') !== 'true';
      pauseButton.setAttribute('aria-pressed', String(paused));
      mapImages.forEach(function (img, index) {
        img.setAttribute('src', paused ? still[index] : moving[index]);
      });
    });
  }
})();
