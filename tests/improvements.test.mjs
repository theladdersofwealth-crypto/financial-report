import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { parseHTML } from 'linkedom';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { buildImpact } from '../src/impact.js';
import { enrichAnalysis } from '../src/analysis.js';
import { suggestInstruments, searchInstrument, searchInstrumentChart } from '../src/instrument-search.js';
import { loadLiveFuturesChart } from '../src/live-futures.js';
import { chartSeries, chartPeriod, chartPeriodChange, chartFrequency, candleSeries, minuteFrequencies, intradayMinutes, aggregateIndexMinutes } from '../public/chart-data.js';
import { fxCurrencies, featuredFxCodes } from '../public/fx-currencies.js';
import { usFutures, assetFutures, stockFutures, sectorFutures, futuresProducts, futuresPeriods, EXTENDED_FUTURES_REFRESH_MS, FUTURES_FRESHNESS_MS, FUTURES_REFRESH_MS } from '../public/futures-config.js';

const now = Date.parse('2026-11-22T02:00:00Z');
const q = (id, change, group = 'equity', unit = group === 'rates' ? 'bp' : '%') => ({
  id, name: id, change, changeUnit: unit, group, status: 'daily', observedAt: '2026-11-20', value: 100, source: 'test',
});

test('impact model suppresses tiny equity noise when macro FX/rates/VIX shock occurs', () => {
  const impact = buildImpact({ quotes: [
    q('sox', 0.02), q('nasdaq', 0.01), q('sp500', 0.01),
    q('usdkrw', 1.8, 'fx'), q('us10y', 15, 'rates'), q('vix', 20, 'risk'),
  ] }, now);
  assert.equal(impact.kospi.state, '부담');
  assert.ok(impact.kospi.strength <= -0.3 && impact.kospi.strength >= -1);
  assert.equal(impact.kospi.drivers.find(d => d.id === 'sox').stance, '중립');
});

test('AI analysis injects upcoming calendar events and filters out travel currencies', async t => {
  const original = globalThis.fetch;
  let capturedBody = null;
  globalThis.fetch = async (_url, init) => {
    capturedBody = JSON.parse(init.body);
    return Response.json({
      choices: [{
        finish_reason: 'stop',
        message: { content: JSON.stringify({
          summary: { headline: '관측 요약', points: ['금리 및 일정 확인'] },
          outlooks: ['day', 'short', 'week', 'month', 'quarter'].map(horizon => ({
            horizon, title: '전망', kospi: '코스피 점검', kosdaq: '코스닥 점검',
            evidence: ['미 국채 10년'], counter: ['일정 경계'], invalidation: ['방향 전환 시'], confidence: '보통',
          })),
        }) },
      }],
    });
  };
  t.after(() => { globalThis.fetch = original; });
  const market = {
    asOf: '2026-11-20T00:00:00.000Z', mode: 'live',
    quotes: [
      { id: 'us10y', name: '미 국채 10년', group: 'rates', value: 4.2, change: -3, unit: '%', changeUnit: 'bp', observedAt: '2026-11-19', status: 'daily' },
      { id: 'usdkrw', name: '미국 달러', group: 'fx', value: 1400, change: 0.2, unit: '원', changeUnit: '%', observedAt: '2026-11-19', status: 'daily' },
      { id: 'vndkrw', name: '베트남 동', group: 'fx', value: 51.8, change: 0.1, unit: '원', changeUnit: '%', observedAt: '2026-11-19', status: 'daily' },
    ],
    summary: { headline: '원본', points: ['원본'] },
    outlooks: [],
  };
  const futureEventAt = new Date(Date.now() + 2 * 86_400_000).toISOString();
  const calendar = {
    status: 'ready',
    events: [{ name: '미국 소비자물가지수 (CPI)', at: futureEventAt, country: 'US', importance: 3, description: 'CPI 발표' }],
  };
  const res = await enrichAnalysis(market, { OPENAI_API_KEY: 'test-calendar-key' }, calendar);
  assert.equal(res.analysis.kind, 'ai');
  const promptInput = JSON.parse(capturedBody.messages[1].content);
  assert.equal(promptInput.events.length, 1);
  assert.equal(promptInput.events[0].name, '미국 소비자물가지수 (CPI)');
  assert.ok(promptInput.quotes.some(x => x.id === 'usdkrw'));
  assert.ok(!promptInput.quotes.some(x => x.id === 'vndkrw'));
});

test('instrument search supports autocomplete, KIS US fallback, and KIS stock daily chart', async t => {
  const krSugg = suggestInstruments('KR', '코덱스');
  assert.ok(krSugg.some(x => x.symbol === '069500'));
  const usSugg = suggestInstruments('US', '슈드');
  assert.ok(usSugg.some(x => x.symbol === 'SCHD'));

  const original = globalThis.fetch;
  globalThis.fetch = async input => {
    const u = new URL(String(input));
    if (u.hostname === 'openapi.koreainvestment.com') {
      if (u.pathname === '/oauth2/tokenP') return Response.json({ access_token: 'TOKEN', expires_in: 86000 });
      if (u.pathname.endsWith('/overseas-price/v1/quotations/price')) return Response.json({ rt_cd: '0', output: { last: '28.50', rate: '0.45', rsym: 'DNASSCHD' } });
      if (u.pathname.endsWith('/overseas-price/v1/quotations/search-info')) return Response.json({ rt_cd: '0', output: { pdno: 'SCHD', ovrs_item_name: 'SCHWAB US DIVIDEND EQUITY' } });
      if (u.pathname.endsWith('/domestic-stock/v1/quotations/inquire-daily-itemchartprice')) {
        return Response.json({ rt_cd: '0', output2: [
          { stck_bsop_date: '20261119', stck_oprc: '80000', stck_hgpr: '81500', stck_lwpr: '79500', stck_clpr: '81000' },
          { stck_bsop_date: '20261120', stck_oprc: '81000', stck_hgpr: '82500', stck_lwpr: '80800', stck_clpr: '82000' },
        ] });
      }
    }
    return new Response(null, { status: 404 });
  };
  t.after(() => { globalThis.fetch = original; });
  const env = { KIS_APP_KEY: 'K1', KIS_APP_SECRET: 'S1' };
  const us = await searchInstrument(env, 'US', 'SCHD');
  assert.equal(us.status, 'ok');
  assert.equal(us.quote.productType, '미국 현물');
  assert.equal(us.quote.chartable, true);
  assert.equal(us.quote.value, 28.5);

  const chart = await searchInstrumentChart(env, 'KR', '005930');
  assert.equal(chart.status, 'ready');
  assert.equal(chart.bars.length, 2);
  assert.equal(chart.bars[1].close, 82000);
});

test('room clears stale birth_ymd on age update, deletes chat messages, and avoids heartbeat history spam', async t => {
  const origin = 'https://desk.test';
  const setupToken = 'bootstrap-token-improvements-test-999111';
  const workerModules = ['worker-entry','worker','room','market','kis','briefing','live-futures','impact','us-session','validation','market-deploy-snapshot','analysis','calendar','calendar-deploy-snapshot','instrument-search']
    .map(name => ({ type: 'ESModule', path: resolve(`src/${name}.js`) }))
    .concat(['fx-currencies','futures-config'].map(name => ({ type: 'ESModule', path: resolve(`public/${name}.js`) })));
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: workerModules,
    compatibilityDate: '2026-11-01',
    durableObjects: { DESK: { className: 'DeskRoom', useSQLite: true } },
    bindings: { BOOTSTRAP_TOKEN_SHA256: createHash('sha256').update(setupToken).digest('hex') },
    serviceBindings: { ASSETS: () => new Response('ok') },
  }));
  t.after(() => mf.dispose());
  const req = (path, { method = 'GET', body, cookie, headers = {} } = {}) => mf.dispatchFetch(origin + path, {
    method,
    headers: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const setup = await req('/api/setup', { method: 'POST', body: { token: setupToken, username: 'admin', name: '관리자', password: 'Admin-password-2026!' } });
  assert.equal(setup.status, 200);
  assert.match(setup.headers.get('Strict-Transport-Security') || '', /max-age=31536000/);
  const adminCookie = setup.headers.get('Set-Cookie').split(';')[0];

  // Legacy birth6 user updates profile using age -> birth6 should be cleared to null.
  const reg = await req('/api/pin-register', { method: 'POST', body: { nickname: '레거시회원', pin: '1234', birth6: '950705', gender: '남' } });
  const pinCookie = reg.headers.get('Set-Cookie').split(';')[0];
  const upd = await req('/api/profile', { method: 'PATCH', cookie: pinCookie, body: { age: 31, gender: '남', pin: '1234' } });
  const updBody = await upd.json();
  assert.equal(updBody.user.age, 31);
  assert.equal(updBody.user.birth6, null);

  // Admin lowers chat threshold to 1, connects WS, sends chat, then deletes message.
  await req('/api/admin/settings', { method: 'PATCH', cookie: adminCookie, body: { chatThreshold: 1 } });
  const wsRes = await req('/api/ws', { cookie: adminCookie, headers: { Upgrade: 'websocket' } });
  const ws = wsRes.webSocket;
  const events = [];
  ws.addEventListener('message', e => events.push(JSON.parse(e.data)));
  ws.accept();
  t.after(() => { try { ws.close(); } catch {} });
  const waitFor = async pred => {
    const end = Date.now() + 3000;
    while (Date.now() < end) { const v = pred(); if (v) return v; await new Promise(r => setTimeout(r, 20)); }
    assert.fail('WS timeout');
  };
  await waitFor(() => events.some(e => e.type === 'state' && Array.isArray(e.messages)));
  ws.send(JSON.stringify({ type: 'chat', text: '삭제 테스트 메시지' }));
  const msgEv = await waitFor(() => events.find(e => e.type === 'message'));
  const beforeHeartbeats = events.length;
  // Unchanged heartbeat should not trigger redundant full-history state broadcasts.
  ws.send(JSON.stringify({ type: 'heartbeat', visible: false, active: false }));
  await new Promise(r => setTimeout(r, 60));
  assert.equal(events.length, beforeHeartbeats);

  const del = await req(`/api/admin/messages/${msgEv.message.id}`, { method: 'DELETE', cookie: adminCookie });
  assert.equal(del.status, 200);
  await waitFor(() => events.some(e => e.type === 'message_deleted' && e.id === msgEv.message.id));
});

test('frontend upgrades: dark mode, watchlist, FX calculator, bottom nav, and IME-safe chat', async () => {
  const { window: domWindow } = parseHTML(await readFile('public/index.html', 'utf8'));
  const { document } = domWindow;
  const store = new Map();
  const localStorage = {
    getItem: k => store.has(k) ? store.get(k) : null,
    setItem: (k, v) => store.set(k, String(v)),
  };
  const location = { protocol: 'file:', pathname: '/', hash: '', href: 'file:///preview.html' };
  const window = { document, location, localStorage, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, scrollTo() {}, addEventListener: domWindow.addEventListener.bind(domWindow), matchMedia: () => ({ matches: false, addEventListener() {} }), innerWidth: 390 };
  const context = {
    document, window, localStorage, Node: domWindow.Node, HTMLElement: domWindow.HTMLElement, Element: domWindow.Element,
    chartSeries, chartPeriod, chartPeriodChange, chartFrequency, candleSeries, minuteFrequencies, intradayMinutes, aggregateIndexMinutes,
    fxCurrencies, featuredFxCodes, usFutures, assetFutures, stockFutures, sectorFutures, futuresProducts, futuresPeriods, EXTENDED_FUTURES_REFRESH_MS, FUTURES_FRESHNESS_MS, FUTURES_REFRESH_MS,
    location, navigator: { onLine: true, clipboard: { writeText: async () => {} } }, console, Intl, Date, URL, URLSearchParams, TextEncoder, queueMicrotask,
    setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {},
    requestAnimationFrame: fn => setTimeout(fn, 0), cancelAnimationFrame: clearTimeout,
    fetch: async () => Response.json({}), WebSocket: class { static OPEN = 1; }, FormData,
  };
  domWindow.HTMLElement.prototype.focus = function () {};
  domWindow.HTMLElement.prototype.scrollIntoView = function () {};
  const ctx = vm.createContext(context);
  const code = await readFile('public/app.js', 'utf8');
  vm.runInContext(code.slice(code.indexOf('const app = ')), ctx, { filename: 'app.js' });
  await new Promise(r => setTimeout(r, 20));
  if (!document.querySelector('.demo-banner')) vm.runInContext('enterDemo()', ctx);

  // Dark mode toggle
  assert.equal(document.documentElement.getAttribute('data-theme'), 'light');
  document.querySelector('.theme-toggle').click();
  assert.equal(document.documentElement.getAttribute('data-theme'), 'dark');

  // Mobile bottom navigation present with 5 items
  assert.equal(document.querySelectorAll('.mobile-bottom-btn').length, 5);

  // Watchlist pin toggles & populates rail watchlist
  const firstPin = document.querySelector('.watch-pin[data-watch-id]');
  assert.ok(firstPin);
  firstPin.click();
  assert.equal(document.querySelectorAll('#rail-watchlist .watchlist-row').length, 1);

  // Incremental chat preserves the exact #chat-input DOM instance (IME-safe)
  const inputBefore = document.querySelector('#chat-input');
  vm.runInContext('state.onlineCount = 3; renderChat();', ctx);
  assert.strictEqual(document.querySelector('#chat-input'), inputBefore);

  // FX calculator renders and converts
  document.querySelector('[data-view="fx"]').click();
  await new Promise(r => setTimeout(r, 10));
  assert.ok(document.querySelector('.fx-calc'));
  assert.match(document.querySelector('.fx-calc-result').textContent, /원/);

  // UTC intraday futures timestamps convert to KST (+9h) consistently across 5min and 240min timeframes
  const obsIso = '2026-12-10T13:34:00.000Z';
  ctx.fetch = async path => {
    const is4h = String(path).includes('period=240min');
    return Response.json({
      status: 'ready', contract: 'SPX500_USDT', source: 'Gate', observedAt: obsIso,
      bars: is4h ? [
        { date: '2026-12-10T08:00:00.000Z', open: 6990, high: 7005, low: 6985, close: 7000, value: 7000 },
        { date: '2026-12-10T12:00:00.000Z', open: 7000, high: 7015, low: 6995, close: 7012, value: 7012 },
      ] : [
        { date: '2026-12-10T13:25:00.000Z', open: 7000, high: 7010, low: 6995, close: 7005, value: 7005 },
        { date: '2026-12-10T13:30:00.000Z', open: 7005, high: 7015, low: 7002, close: 7012, value: 7012 },
      ],
    });
  };
  vm.runInContext('state.demo = false; openIndexChart(futuresRows()[0]);', ctx);
  await new Promise(r => setTimeout(r, 20));
  assert.match(document.querySelector('.market-chart-date').textContent, /2026-12-10 22:34 KST 기준.*22:30~22:35 진행 중/);
  assert.match(document.querySelector('.market-chart-reading').textContent, /2026-12-10 22:34 KST 기준/);
  const btn4h = [...document.querySelectorAll('.market-chart-range')].find(el => el.textContent === '4시간봉');
  btn4h.click();
  await new Promise(r => setTimeout(r, 20));
  assert.match(document.querySelector('.market-chart-date').textContent, /2026-12-10 22:34 KST 기준.*21:00~01:00 진행 중/);
  const chartAxes = [...document.querySelectorAll('.market-chart-axis')].map(el => el.textContent).join(' ');
  assert.match(chartAxes, /22:34/);
  // Backend loadLiveFuturesChart itself emits KST (+09:00) for intraday bars so even cached clients never show UTC
  const kstServerChart = await loadLiveFuturesChart({
    fetchProvider: async () => Response.json([
      { t: Math.floor(Date.parse('2026-12-10T14:25:00Z') / 1000), o: '7000', h: '7010', l: '6995', c: '7005' },
    ]),
  }, 'fut_es', '5min', 'gate', Date.parse('2026-12-10T14:28:00Z'));
  assert.equal(kstServerChart.bars[0].date, '2026-12-10T23:25:00+09:00');
  assert.equal(kstServerChart.observedAt, '2026-12-10T23:28:00+09:00');
});
