(function () {
  var usdInput = document.getElementById('usd');
  var resultEl = document.getElementById('result');
  var rateEl = document.getElementById('rate');
  var retryBtn = document.getElementById('retry');
  var rate = null; // pesos por dólar, siempre traída del servicio en esta sesión

  var fmtCOP = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
  var fmtRate = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var fmtDate = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });
  var fmtHora = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' });

  function withTimeout(url, ms) {
    var ctrl = new AbortController();
    var t = setTimeout(function () { ctrl.abort(); }, ms);
    return fetch(url, { signal: ctrl.signal, cache: 'no-store' })
      .then(function (r) { clearTimeout(t); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }

  // Fuente 1: actualiza una vez al día. Fuente 2: respaldo.
  function fetchRate() {
    return withTimeout('https://open.er-api.com/v6/latest/USD', 8000).then(function (d) {
      var v = d && d.rates && d.rates.COP;
      if (!v) throw new Error('sin COP');
      return { value: v, date: d.time_last_update_unix ? new Date(d.time_last_update_unix * 1000) : new Date(), hora: !!d.time_last_update_unix };
    }).catch(function () {
      return withTimeout('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json', 8000).then(function (d) {
        var v = d && d.usd && d.usd.cop;
        if (!v) throw new Error('sin COP');
        return { value: v, date: d.date ? new Date(d.date + 'T12:00:00') : new Date(), hora: false };
      });
    });
  }

  function parseAmount(text) {
    var s = String(text).trim().replace(/\s/g, '');
    if (!s) return NaN;
    // Acepta "1.234,56", "1,234.56", "12,5" y "12.5"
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

  function render() {
    if (rate === null) { resultEl.textContent = '—'; return; }
    var usd = parseAmount(usdInput.value);
    resultEl.textContent = isNaN(usd) ? '—' : fmtCOP.format(usd * rate.value);
  }

  function load() {
    rateEl.className = 'rate';
    rateEl.textContent = 'Consultando la tasa de hoy…';
    retryBtn.hidden = true;
    fetchRate().then(function (r) {
      rate = r;
      rateEl.innerHTML = '1 dólar = <strong>' + fmtRate.format(r.value) + ' pesos</strong><br>' + (r.hora ? 'Tasa actualizada: ' + fmtHora.format(r.date) : 'Tasa del ' + fmtDate.format(r.date));
      render();
    }).catch(function () {
      rate = null;
      render();
      rateEl.className = 'rate error';
      rateEl.textContent = 'No se pudo traer la tasa de hoy. Conéctate a internet y vuelve a intentar.';
      retryBtn.hidden = false;
    });
  }

  usdInput.addEventListener('input', render);
  usdInput.addEventListener('focus', function () { usdInput.select(); });
  retryBtn.addEventListener('click', load);
  // Cada vez que abres la app o vuelves a ella, se pide la tasa otra vez.
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });

  load();
})();
