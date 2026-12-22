/* ===========================================================
   صدقة جارية — منطق الصفحة
   العدّاد المشترك: خدمة abacus (مجانية، من غير سيرفر خاص بيك)
   =========================================================== */
(function () {
  'use strict';

  /* ⚙️ إعدادات العدّاد — عدّلها من هنا لو حبيت.
     مهم: لو غيّرت ns أو key، العدّاد يبدأ من صفر من جديد. */
  var COUNTER = {
    base: 'https://abacus.jasoncameron.dev',
    ns: 'sadaqa-jareya-mgad',
    key: 'estghfar'
  };

  var KEYS = {
    total: 'estghfar.total.v1',
    mine: 'estghfar.mine.v1',
    pending: 'estghfar.pending.v1'
  };

  var SYNC_EVERY_MS = 25000;   // تحديث المجموع من السيرفر كل شوية
  var RETRY_MS = 6000;         // إعادة محاولة لو النت قطع
  var MIN_GAP_MS = 340;        // أقصى سرعة إرسال (الخدمة ليها حد 30 طلب / 10 ثواني)

  var state = {
    total: 0,
    mine: 0,
    pending: 0,      // ضغطات لسه متبعتتش للسيرفر
    online: true,
    flushing: false,
    tries: 0
  };

  var el = {
    names: document.getElementById('names'),
    dedication: document.querySelector('.dedication'),
    rahma: document.querySelector('.rahma'),
    btn: document.getElementById('tasbeehBtn'),
    total: document.getElementById('total'),
    note: document.getElementById('totalNote'),
    mine: document.getElementById('mineCount'),
    share: document.getElementById('shareBtn'),
    copy: document.getElementById('copyBtn')
  };

  /* ---------- تخزين محلي آمن (بيشتغل حتى لو المتصفح مانع التخزين) ---------- */
  var memory = {};
  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      localStorage.setItem(key, String(value));
      return String(value);
    } catch (e) {
      if (value === undefined) return memory[key] === undefined ? null : String(memory[key]);
      memory[key] = String(value);
      return String(value);
    }
  }

  function loadState() {
    state.total = toInt(store(KEYS.total));
    state.mine = toInt(store(KEYS.mine));
    state.pending = toInt(store(KEYS.pending));
  }

  function saveState() {
    store(KEYS.total, state.total);
    store(KEYS.mine, state.mine);
    store(KEYS.pending, state.pending);
  }

  function toInt(v) {
    var n = parseInt(v, 10);
    return isFinite(n) && n > 0 ? n : 0;
  }

  /* ---------- العرض ---------- */
  function fmt(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function render(bump) {
    el.total.textContent = fmt(state.total);
    el.mine.textContent = fmt(state.mine);
    if (bump) {
      el.total.classList.remove('bump');
      void el.total.offsetWidth;
      el.total.classList.add('bump');
    }
  }

  function setOnline(online) {
    if (state.online === online) return;
    state.online = online;
    el.note.textContent = online
      ? 'مجموع استغفار كل اللي فتحوا الصفحة'
      : 'النت واقف دلوقتي — الاستغفار بيتسجل على جهازك وهيتزامن لوحده أول ما يرجع';
    el.note.classList.toggle('offline', !online);
  }

  /* ---------- نداء الخدمة ---------- */
  function api(path) {
    var ctrl = ('AbortController' in window) ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 7000) : null;
    return fetch(COUNTER.base + path, {
      method: 'GET',
      cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      if (timer) clearTimeout(timer);
      var retryAfter = parseInt(res.headers.get('Retry-After') || '0', 10) || 0;
      if (res.status === 404) return { value: 0, missing: true };
      if (!res.ok) {
        var err = new Error('http ' + res.status);
        err.status = res.status;
        err.retryAfter = retryAfter;
        throw err;
      }
      return res.json();
    }, function (e) {
      if (timer) clearTimeout(timer);
      throw e;
    });
  }

  function counterPath(action) {
    return '/' + action + '/' + encodeURIComponent(COUNTER.ns) + '/' + encodeURIComponent(COUNTER.key);
  }

  /* ---------- إرسال الضغطات المعلّقة ---------- */
  var flushTimer = null;

  function scheduleFlush(delay) {
    clearTimeout(flushTimer);
    flushTimer = setTimeout(flush, delay || 0);
  }

  function flush() {
    if (state.flushing || state.pending <= 0) return;
    state.flushing = true;

    api(counterPath('hit')).then(function (res) {
      state.flushing = false;
      state.tries = 0;
      state.pending = Math.max(0, state.pending - 1);
      if (typeof res.value === 'number' && res.value > state.total) state.total = res.value;
      setOnline(true);
      saveState();
      render();
      if (state.pending > 0) scheduleFlush(MIN_GAP_MS);
      else sync();
    }).catch(function (err) {
      state.flushing = false;
      if (err && err.status === 429) {
        scheduleFlush(Math.max(1500, err.retryAfter || 0));
        return;
      }
      setOnline(false);
      state.tries += 1;
      if (state.tries < 25) scheduleFlush(RETRY_MS);
    });
  }

  /* ---------- قراءة المجموع المشترك ---------- */
  function sync() {
    api(counterPath('get')).then(function (res) {
      if (typeof res.value === 'number' && res.value > state.total) {
        state.total = res.value;
        saveState();
        render();
      }
      setOnline(true);
    }).catch(function (err) {
      if (err && err.status === 404) { setOnline(true); return; }  // لسه محدش استغفر
      setOnline(false);
    });
  }

  /* ---------- الضغط ---------- */
  function tap() {
    state.mine += 1;
    state.total += 1;
    state.pending += 1;
    saveState();
    render(true);

    el.btn.classList.remove('pulse');
    void el.btn.offsetWidth;
    el.btn.classList.add('pulse');

    if (navigator.vibrate) { try { navigator.vibrate(8); } catch (e) {} }

    if (state.online) scheduleFlush(MIN_GAP_MS);
    else scheduleFlush(800);
  }

  /* ---------- المشاركة ---------- */
  function namesText() {
    var parts = [].map.call(document.querySelectorAll('.name-line'), function (n) {
      return (n.textContent || '').replace(/\s+/g, ' ').trim();
    }).filter(function (t) { return t && t.indexOf('NAME_PLACEHOLDER') === -1; });
    return parts.join(' و');
  }

  function lineText(node) {
    return node ? (node.textContent || '').replace(/\s+/g, ' ').trim() : '';
  }

  function pageUrl() {
    if (location.protocol === 'file:') return location.href.split('#')[0];
    return location.origin + location.pathname;
  }

  function shareText() {
    var names = namesText();
    var head = names ? ('صدقة جارية لروح ' + names) : 'صدقة جارية';
    var lines = [head + ' 🤍'];
    var dedication = lineText(el.dedication);
    if (dedication) lines.push(dedication);
    lines.push((lineText(el.rahma) || 'استغفر الله وارحمهما') + ' — كل ضغطة بتتضاف لمجموع كل اللي فتحوا الصفحة:');
    lines.push(pageUrl());
    return lines.join('\n');
  }

  function shareWhatsapp() {
    var text = encodeURIComponent(shareText());
    var url = 'https://wa.me/?text=' + text;
    var win = window.open(url, '_blank');
    if (!win) location.href = url;
  }

  function copyLink() {
    var text = pageUrl();
    var done = function () { toast('اتنسخ اللينك'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallbackCopy);
    } else {
      fallbackCopy();
    }
    function fallbackCopy() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, 99999);
        document.execCommand('copy');
        document.body.removeChild(ta);
        done();
      } catch (e) {
        toast('انسخ اللينك من فوق');
      }
    }
  }

  /* ---------- رسالة صغيرة ---------- */
  var toastEl = null;
  var toastTimer = null;
  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1800);
  }

  /* ---------- التشغيل ---------- */
  function init() {
    var names = namesText();
    if (names) document.title = 'صدقة جارية — استغفار لروح ' + names;

    loadState();
    render();
    setOnline(true);

    el.btn.addEventListener('click', tap);
    el.share.addEventListener('click', shareWhatsapp);
    el.copy.addEventListener('click', copyLink);

    // أول ما الصفحة تفتح: ابعت أي ضغطات قديمة، وبعدين اقرأ المجموع
    if (state.pending > 0) flush();
    else sync();

    setInterval(function () {
      if (document.visibilityState === 'visible') {
        if (state.pending > 0) flush();
        else sync();
      }
    }, SYNC_EVERY_MS);

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') {
        if (state.pending > 0) flush();
        else sync();
      }
    });

    window.addEventListener('online', function () {
      if (state.pending > 0) flush();
      else sync();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
