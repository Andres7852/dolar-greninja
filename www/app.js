(function () {
  var CACHE_K = 'dolar-v1', COOLDOWN_MS = 5 * 60 * 1000;
  var usdInput = document.getElementById('usd');
  var resultEl = document.getElementById('result');
  var rateEl = document.getElementById('rate');
  var retryBtn = document.getElementById('retry');
  var swapBtn = document.getElementById('swap');
  var lblIn = document.getElementById('lbl-in');
  var symIn = document.getElementById('sym-in');
  var lblOut = document.getElementById('lbl-out');
  var chipsEl = document.getElementById('chips');
  var copiedEl = document.getElementById('copied');
  var invEl = document.getElementById('inv');

  var rate = loadCache();
  var dir = 'usd2cop';
  var lastFetch = 0;
  var copyTimer = null;

  var fmtCOP = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
  var fmtUSD = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var fmtRate = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var fmtDate = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });
  var fmtHora = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' });

  function validRate(v) { return typeof v === 'number' && isFinite(v) && v > 100 && v < 100000; }
  function loadCache() {
    try {
      var d = JSON.parse(localStorage.getItem(CACHE_K));
      if (d && validRate(d.value) && d.date) {
        var dt = new Date(d.date);
        if (!isNaN(dt.getTime())) return { value: d.value, prev: validRate(d.prev) ? d.prev : null, date: dt, hora: !!d.hora };
      }
    } catch (e) {}
    return null;
  }
  function saveCache(r) {
    try { localStorage.setItem(CACHE_K, JSON.stringify({ value: r.value, prev: r.prev || null, date: r.date.toISOString(), hora: r.hora })); } catch (e) {}
  }

  function withTimeout(url, ms) {
    var ctrl = new AbortController();
    var t = setTimeout(function () { ctrl.abort(); }, ms);
    return fetch(url, { signal: ctrl.signal, cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .finally(function () { clearTimeout(t); });
  }

  // Fuente 1: actualiza una vez al día. Fuente 2: respaldo.
  function fetchRate() {
    return withTimeout('https://open.er-api.com/v6/latest/USD', 8000).then(function (d) {
      var v = d && d.rates && d.rates.COP;
      if (!validRate(v)) throw new Error('COP inválido');
      var dt = d.time_last_update_unix ? new Date(d.time_last_update_unix * 1000) : new Date();
      return { value: v, date: isNaN(dt.getTime()) ? new Date() : dt, hora: !!d.time_last_update_unix && !isNaN(dt.getTime()) };
    }).catch(function () {
      return withTimeout('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json', 8000).then(function (d) {
        var v = d && d.usd && d.usd.cop;
        if (!validRate(v)) throw new Error('COP inválido');
        var dt2 = d.date ? new Date(d.date + 'T12:00:00') : new Date();
        return { value: v, date: isNaN(dt2.getTime()) ? new Date() : dt2, hora: false };
      });
    });
  }

  function parseAmount(text) {
    var s = String(text).trim().replace(/\s/g, '');
    if (!s) return NaN;
    var lastComma = s.lastIndexOf(','), lastDot = s.lastIndexOf('.');
    if (lastComma > -1 && lastDot > -1) {
      var dec = lastComma > lastDot ? ',' : '.';
      var thou = dec === ',' ? /\./g : /,/g;
      s = s.replace(thou, '').replace(dec, '.');
    } else if (lastComma > -1) {
      s = s.replace(',', '.');
    }
    return parseFloat(s);
  }

  function renderChips() {
    var list = dir === 'usd2cop'
      ? [['1', 'US$1'], ['10', 'US$10'], ['50', 'US$50'], ['100', 'US$100']]
      : [['50000', '$50k'], ['100000', '$100k'], ['200000', '$200k'], ['500000', '$500k']];
    chipsEl.innerHTML = list.map(function (c) {
      return '<button type="button" class="chip" data-val="' + c[0] + '">' + c[1] + '</button>';
    }).join('');
  }

  function render() {
    if (rate === null) { resultEl.textContent = '—'; invEl.textContent = ''; return; }
    var amt = parseAmount(usdInput.value);
    if (isNaN(amt)) { resultEl.textContent = '—'; invEl.textContent = ''; return; }
    resultEl.textContent = dir === 'usd2cop' ? fmtCOP.format(amt * rate.value) : fmtUSD.format(amt / rate.value);
    invEl.textContent = dir === 'usd2cop'
      ? 'Toca el resultado para copiar · $1.000 COP ≈ ' + fmtUSD.format(1000 / rate.value)
      : 'Toca el resultado para copiar · 1 USD = ' + fmtCOP.format(rate.value);
  }

  function showRate(r, offline) {
    var fechaTxt = r.hora ? fmtHora.format(r.date) : fmtDate.format(r.date);
    var deltaHtml = '';
    if (r.prev && Math.abs(r.value - r.prev) >= 0.5) {
      var diff = r.value - r.prev;
      deltaHtml = '<span class="delta ' + (diff > 0 ? 'up' : 'dn') + '">' + (diff > 0 ? '▲ +' : '▼ ') + fmtRate.format(diff) + '</span>';
    }
    rateEl.className = offline ? 'rate error' : 'rate';
    rateEl.innerHTML = '1 dólar = <strong>' + fmtRate.format(r.value) + ' pesos</strong>' + deltaHtml + '<br>'
      + (offline ? 'Sin conexión · usando última tasa (' + fechaTxt + ')' : (r.hora ? 'Tasa actualizada: ' + fechaTxt : 'Tasa del ' + fechaTxt));
  }

  function load(force) {
    if (!force && rate && (Date.now() - lastFetch) < COOLDOWN_MS) return;
    if (!rate) {
      rateEl.className = 'rate';
      rateEl.textContent = 'Consultando la tasa de hoy…';
    }
    retryBtn.hidden = true;
    fetchRate().then(function (r) {
      if (rate && rate.value && Math.abs(rate.value - r.value) >= 0.5) r.prev = rate.value;
      else if (rate && rate.prev) r.prev = rate.prev;
      rate = r;
      lastFetch = Date.now();
      saveCache(r);
      showRate(r, false);
      render();
    }).catch(function () {
      if (rate) {
        showRate(rate, true);
        render();
      } else {
        render();
        rateEl.className = 'rate error';
        rateEl.textContent = 'No se pudo traer la tasa de hoy. Conéctate a internet y vuelve a intentar.';
      }
      retryBtn.hidden = false;
    });
  }

  swapBtn.addEventListener('click', function () {
    swapBtn.classList.toggle('rot');
    dir = dir === 'usd2cop' ? 'cop2usd' : 'usd2cop';
    if (dir === 'usd2cop') {
      lblIn.textContent = 'Dólares (USD)';
      symIn.textContent = 'US$';
      lblOut.textContent = 'Pesos colombianos (COP)';
      usdInput.value = '1';
    } else {
      lblIn.textContent = 'Pesos colombianos (COP)';
      symIn.textContent = '$';
      lblOut.textContent = 'Dólares (USD)';
      usdInput.value = '100000';
    }
    renderChips();
    render();
  });

  chipsEl.addEventListener('click', function (e) {
    var v = e.target.dataset && e.target.dataset.val;
    if (!v) return;
    usdInput.value = v;
    render();
  });

  resultEl.addEventListener('click', function () {
    var txt = resultEl.textContent;
    if (!txt || txt === '—') return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () {
        copiedEl.hidden = false;
        clearTimeout(copyTimer);
        copyTimer = setTimeout(function () { copiedEl.hidden = true; }, 1800);
      }).catch(function () {});
    }
  });

  usdInput.addEventListener('input', render);
  usdInput.addEventListener('focus', function () { usdInput.select(); });
  retryBtn.addEventListener('click', function () { load(true); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(false); });

  renderChips();
  if (rate) { showRate(rate, false); render(); }
  load(true);
})();
