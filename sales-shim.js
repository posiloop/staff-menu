/* 讓原本的業績頁接到新後端：每次都帶 LINE 憑證，由伺服器認人 */
(function () {
  'use strict';
  var C = window.STAFF_CFG, STORE = window.SALES_STORE, real = window.fetch.bind(window), go, fail;
  var ready = new Promise(function (a, b) { go = a; fail = b; }); ready.catch(function () {});
  if (window.liff) {
    var init = liff.init.bind(liff);
    liff.init = function (o) { return init(o).then(function (x) { if (liff.isLoggedIn()) go(); return x; }, function (e) { fail(e); throw e; }); };
  } else fail(new Error('LIFF'));
  function json(o) { return { ok: true, json: function () { return Promise.resolve(o); } }; }
  window.fetch = function (url, opt) {
    url = String(url); opt = opt || {};
    var staff = /^employees\.json/.test(url);
    if (!staff && url.indexOf('https://sales.invalid/') !== 0) return real(url, opt);
    var d = {};
    if (opt.method === 'POST') { d = JSON.parse(opt.body); d.op = d.action; }
    else if (staff) d.op = 'staff';
    else { new URL(url).searchParams.forEach(function (v, k) { d[k] = v; }); d.op = d.action || 'month'; d.own = !!d.userId; }
    delete d.userId; delete d.reporter;
    return ready.then(function () {
      d.action = 'sales'; d.store = STORE; d.token = liff.getAccessToken();
      return real(C.api, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(d), signal: opt.signal });
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok && staff) throw new Error(j.error);
      if (!j.ok && /權限|身分/.test(j.error || '')) { var e = document.getElementById('errBox'); if (e) e.textContent = j.error; }
      return json(j);
    });
  };
})();
