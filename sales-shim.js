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
/* 存好以後：先問要不要轉發，再把有「修改」「轉發」的卡片放進對話框。用到原頁的 STATE、collect、buildText、startEditRecord */
window.STAFF_SALES = (function () {
  'use strict';
  var STORE = window.SALES_STORE, HOOK = 'https://sales.invalid/';
  var SENT = false;
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function box(title, text, btns) {   /* btns：[文字, 值, 是否次要] */
    return new Promise(function (done) {
      var m = document.createElement('div'), c = document.createElement('div'), h = document.createElement('h3'), p = document.createElement('p'); m.id = 'shareBox';
      m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:2100;display:flex;align-items:center;justify-content:center;padding:24px';
      c.style.cssText = 'background:#fff;border-radius:18px;padding:24px;width:100%;max-width:340px;text-align:center';
      h.style.cssText = 'margin:0 0 8px;font-size:20px'; h.textContent = title; p.style.cssText = 'margin:0 0 18px;font-size:16px;line-height:1.6;white-space:pre-wrap'; p.textContent = text; c.append(h, p);
      btns.forEach(function (b) { var e = document.createElement('button'); e.type = 'button'; e.textContent = b[0]; e.style.cssText = 'display:block;width:100%;min-height:50px;margin-top:10px;border-radius:12px;border:0;font:inherit;font-size:17px;font-weight:700;cursor:pointer;' + (b[2] ? 'background:#e8ece9;color:#222' : 'background:#2f8a5b;color:#fff'); e.onclick = function () { m.remove(); done(b[1]); }; c.append(e); });
      m.append(c); document.body.append(m);
    });
  }
  function link(iso, act) { return 'https://liff.line.me/' + window.STAFF_CFG.liffId + '?p=sales&store=' + encodeURIComponent(STORE) + '&day=' + iso + '&do=' + act; }
  function stamp(t) { return t ? Number(t.slice(5, 7)) + '/' + Number(t.slice(8, 10)) + ' ' + t.slice(11, 16) : ''; }
  function card(iso, date, text, at) {
    var parts = [], cur = ''; text.split('\n').forEach(function (l) { if (cur.length + l.length > 900) { parts.push(cur); cur = ''; } cur += (cur ? '\n' : '') + (l || ' '); }); parts.push(cur);
    function btn(t, act, style) { return { type: 'button', style: style, height: 'sm', color: style === 'primary' ? '#2f8a5b' : '#e3e9e4', action: { type: 'uri', label: t, uri: link(iso, act) } }; }
    return { type: 'flex', altText: STORE + '業績 ' + date + (at ? '（已轉發）' : '（還沒轉發）'), contents: { type: 'bubble',
      header: { type: 'box', layout: 'vertical', backgroundColor: at ? '#e0f2e4' : '#fff0d2', contents: [{ type: 'text', text: STORE + '業績 ' + date, weight: 'bold', wrap: true }, { type: 'text', text: at ? '已轉發 ' + stamp(at) : '還沒轉發到群組', size: 'sm', color: at ? '#1f6040' : '#8a4b00' }] },
      body: { type: 'box', layout: 'vertical', spacing: 'none', contents: parts.map(function (t) { return { type: 'text', text: t, wrap: true, size: 'sm' }; }) },
      footer: { type: 'box', layout: 'horizontal', spacing: 'sm', contents: at ? [btn('修改', 'edit', 'secondary')] : [btn('修改', 'edit', 'secondary'), btn('轉發', 'share', 'primary')] } } };
  }
  function mark(iso) {
    return fetch(HOOK, { method: 'POST', body: JSON.stringify({ action: 'shared', ym: STATE.ym, iso: iso }) }).then(function (r) { return r.json(); }).then(function (j) { return j.ok ? j.at : ''; }, function () { return ''; });
  }
  /* 選群組轉發。回傳轉發時間；沒轉就是空的 */
  async function forward(iso, text) {
    if (!(liff.isApiAvailable && liff.isApiAvailable('shareTargetPicker'))) { await box('這裡不能選群組', '請用手機的 LINE 打開。業績已經存好，不用重填。', [['知道了', 1]]); return ''; }
    var r; try { r = await liff.shareTargetPicker([{ type: 'text', text: text }], { isMultiple: true }); } catch (e) { console.error(e); await box('沒有轉發成功', '請再按一次轉發。業績已經存好，不用重填。', [['知道了', 1]]); return ''; }
    if (!r) return ''; SENT = true;
    return (await mark(iso)) || new Date(Date.now() + 288e5).toISOString().slice(0, 19).replace('T', ' ');   /* 真的轉出去了，記錄沒寫到也不要叫他再轉一次 */
  }
  async function choose(d, text, before) {
    var iso = STATE.iso, at = '';
    for (;;) {
      var y = await box(before ? '這天已經轉發過' : '業績已存好', d.date + (before ? '\n' + stamp(before) + ' 已經轉發過，要再轉一次嗎？' : '\n要現在轉發到群組嗎？'), [[before ? '再轉一次' : '轉發到群組', true], ['先不要', false, true]]);
      if (y) at = await forward(iso, text);
      if (!y || at) return card(iso, d.date, text, at || before);
    }
  }
  function loaded() { return serverMonthCache != null && (STORE !== '鴻海' || (stmtCache != null && serverDatesCache != null)); }
  async function until() { for (var i = 0; i < 100 && !loaded(); i++) await wait(200); return loaded(); }
  /* 從卡片進來：修改＝帶入那天的資料；轉發＝用那天存的資料重組文字 */
  async function open() {
    var q = new URLSearchParams(location.search), day = q.get('day') || '', act = q.get('do'); if (!/^\d{4}-\d\d-\d\d$/.test(day) || (act !== 'edit' && act !== 'share')) return;
    if (STATE.iso !== day) updateDate(new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))));
    var j = await fetch(HOOK + '?action=list&userId=me&ym=' + STATE.ym).then(function (r) { return r.json(); }, function () { return { ok: false }; });
    if (!j.ok) return box('讀不到資料', '請關掉再開一次。', [['知道了', 1]]);
    var it = (j.items || []).filter(function (x) { return x.iso === day; })[0]; if (!it) return box('找不到這天的回報', '可能已經刪掉，或不是你填的。', [['知道了', 1]]);
    startEditRecord(it); if (act === 'edit') return;
    await wait(100); var ok = await until(), d = collect(), t;
    if (!ok || d.dayAmt !== Number(it.dayAmt) || Math.abs(d.dayHours - Number(it.dayHours)) > 0.01) return box('先不要轉發', '畫面的數字跟存的不一樣，請看過以後按「送出修改」。', [['知道了', 1]]);
    t = buildText(d); var c = await choose(d, t, it.shared); cancelEdit();
    if (SENT) { try { await liff.sendMessages([c]); } catch (e) { console.error(e); } }
    try { liff.closeWindow(); } catch (e) {}
  }
  return { choose: choose, open: open, card: card };
})();
