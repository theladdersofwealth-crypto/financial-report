import { chartSeries, chartPeriod, chartPeriodChange, chartFrequency, candleSeries, minuteFrequencies, intradayMinutes, aggregateIndexMinutes } from './chart-data.js';
import {fxCurrencies, featuredFxCodes} from './fx-currencies.js';
import {usFutures, assetFutures, stockFutures, sectorFutures, futuresProducts, futuresPeriods,
  EXTENDED_FUTURES_REFRESH_MS, FUTURES_FRESHNESS_MS, FUTURES_REFRESH_MS} from './futures-config.js';

const app = document.querySelector('#app');
function readStore(key, fallback) {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
function writeStore(key, value) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
function preferredTheme() {
  const saved = readStore('marketdesk_theme_v1', null);
  if (saved === 'light' || saved === 'dark') return saved;
  try { return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch { return 'light'; }
}
function applyTheme(theme) {
  state.theme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement?.setAttribute('data-theme', state.theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', state.theme === 'dark' ? '#0b121e' : '#14283f');
  writeStore('marketdesk_theme_v1', state.theme);
  const btn = document.querySelector('.theme-toggle');
  if (btn) {
    const label = state.theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환';
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.replaceChildren(icon(state.theme === 'dark' ? 'sun' : 'moon'));
  }
}
function toggleTheme() { applyTheme(state.theme === 'dark' ? 'light' : 'dark'); }

const state = {
  user: null, demo: false, status: null, view: 'overview', horizon: 'day',
  theme: 'light', watchlist: readStore('marketdesk_watchlist_v1', []), recentSearches: readStore('marketdesk_recent_v1', []),
  calendarImportance: 0, fxCalcCode: 'USD', fxCalcAmount: '100', fxCalcReverse: false, chartShowMa: true,
  market: null, koreaQuotes: [], futuresQuotes: {}, futuresIssue: {}, marketFilter: '전체', marketSearch: '', fxRegion: '전체', fxSearch: '', users: [], activity: null,
  instrumentMarket: 'KR', instrumentQuery: '', instrumentResult: null, instrumentLoading: false,
  online: [], onlineCount: 0, threshold: 2, messages: [], chatDraft: '',
  ws: null, connected: false, reconnect: null, lastActivity: Date.now(),
  chatOpen: false, menuOpen: false, loading: false, sessionGeneration: 0,
};
applyTheme(preferredTheme());

function isWatched(id) { return state.watchlist.some(item => item.id === id); }
function toggleWatch(item) {
  if (!item?.id) return;
  const idx = state.watchlist.findIndex(x => x.id === item.id);
  if (idx >= 0) {
    state.watchlist.splice(idx, 1);
    toast(`${item.name || item.id} 관심종목에서 해제했습니다.`);
  } else {
    if (state.watchlist.length >= 15) { toast('관심종목은 최대 15개까지 등록할 수 있습니다.', true); return; }
    state.watchlist.unshift({ id: item.id, name: item.name || item.symbol || item.id, market: item.market || null, symbol: item.symbol || null, unit: item.unit || '' });
    toast(`${item.name || item.id} 관심종목에 추가했습니다.`);
  }
  writeStore('marketdesk_watchlist_v1', state.watchlist);
  refreshWatchlistUI();
}
function addRecentSearch(market, symbol, name) {
  if (!market || !symbol) return;
  const next = [{ market, symbol, name: name || symbol }, ...state.recentSearches.filter(x => !(x.market === market && x.symbol === symbol))].slice(0, 8);
  state.recentSearches = next;
  writeStore('marketdesk_recent_v1', next);
}

const paths = {
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  chart: 'M3 3v18h18 M6 15l4-5 4 3 7-8',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M3 12h18 M12 3c-5 5-5 13 0 18 M12 3c5 5 5 13 0 18',
  layers: 'm12 3 10 5-10 5L2 8z M2 12l10 5 10-5 M2 16l10 5 10-5',
  calendar: 'M8 2v4 M16 2v4 M3 10h18 M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2 M7 14h3 M14 14h3 M7 17h3',
  source: 'M12 3 3 8l9 5 9-5z M3 12l9 5 9-5 M3 16l9 5 9-5',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 3a4 4 0 0 1 0 8 M22 21v-2a4 4 0 0 0-3-3.87 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  activity: 'M2 12h4l3-9 6 18 3-9h4',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 7v5l3 2',
  refresh: 'M20 7v5h-5 M4 17v-5h5 M6.5 6a7 7 0 0 1 11.5 0l2 3 M4 15l2 3a7 7 0 0 0 11.5 0',
  chevron: 'm9 5 7 7-7 7', down: 'm6 9 6 6 6-6',
  arrow: 'M4 12h16 M14 6l6 6-6 6',
  menu: 'M3 6h18 M3 12h18 M3 18h18', close: 'm6 6 12 12 M6 18 18 6',
  chat: 'M21 11a8 8 0 0 1-8 8H6l-4 3V11a9 9 0 0 1 19 0 M7 10h10 M7 14h6',
  send: 'm22 2-7 20-4-9-9-4z M22 2 11 13',
  search: 'M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  lock: 'M6 10h12a2 2 0 0 1 2 2v9H4v-9a2 2 0 0 1 2-2 M8 10V6a4 4 0 0 1 8 0v4 M12 14v3',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 11v6 M12 7h.01',
  plus: 'M12 5v14 M5 12h14', external: 'M14 3h7v7 M21 3l-11 11 M10 3H3v18h18v-7',
  logout: 'M9 3H3v18h6 M10 12h12 M17 7l5 5-5 5',
  check: 'm5 12 4 4L19 6', brief: 'M4 3h16v18H4z M8 7h8 M8 11h8 M8 15h5',
  sun: 'M12 3v2 M12 19v2 M4.93 4.93l1.41 1.41 M17.66 17.66l1.41 1.41 M3 12h2 M19 12h2 M4.93 19.07l1.41-1.41 M17.66 6.34l1.41-1.41 M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  moon: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z',
  star: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
  copy: 'M9 9h11v11H9z M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
  swap: 'M7 16V4m0 0L3 8m4-4 4 4 M17 8v12m0 0 4-4m-4 4-4-4',
  trash: 'M3 6h18 M8 6V4h8v2 M19 6l-1 14H6L5 6',
};

function E(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'value') node.value = value;
    else if (key === 'disabled') node.disabled = Boolean(value);
    else node.setAttribute(key, String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}
function icon(name, extraClass = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const attrs = {viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: `icon ${extraClass}`};
  Object.entries(attrs).forEach(([key, value]) => svg.setAttribute(key, value));
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', paths[name] || paths.info);
  svg.append(path);
  return svg;
}
function B(label, action, style = '', iconName = null, attrs = {}) {
  return E('button', {type: 'button', class: `button ${style}`, onClick: action, ...attrs}, iconName ? icon(iconName) : null, label);
}
function iconButton(name, title, action, attrs = {}) {
  return E('button', {type: 'button', class: 'icon-button', title, 'aria-label': title, onClick: action, ...attrs}, icon(name));
}
function badge(text, type = '') { return E('span', {class: `badge ${type}`}, text); }
function brand() {
  return E('div', {class: 'brand'}, E('div', {class: 'brand-mark', 'aria-hidden': 'true'}, 'M'), E('div', {}, E('div', {class: 'brand-name'}, '마켓데스크'), E('div', {class: 'brand-caption'}, 'THE MARKET DESK')));
}
function empty(title, description, name = 'source') {
  return E('div', {class: 'empty-state'}, icon(name), E('strong', {}, title), description ? E('p', {}, description) : null);
}
function panelHead(title, subtitle = '', action = null, iconName = null) {
  return E('div', {class: 'panel-head'}, E('div', {}, E('h2', {class: 'panel-title'}, iconName ? icon(iconName) : null, title), subtitle ? E('p', {class: 'panel-subtitle'}, subtitle) : null), action);
}
function toast(message, error = false) {
  const node = E('div', {class: `toast ${error ? 'error' : ''}`}, message);
  document.querySelector('#toast-region').append(node);
  window.setTimeout(() => node.remove(), 5500);
}
function errorText(error) { return error instanceof Error ? error.message : '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.'; }
async function api(path, options = {}) {
  const response = await fetch(path, {credentials: 'same-origin', ...options, headers: {'Content-Type': 'application/json', ...options.headers}, body: options.body === undefined ? undefined : JSON.stringify(options.body)});
  let data;
  try { data = await response.json(); } catch { throw new Error('서버 응답을 확인할 수 없습니다. 연결 상태를 확인해 주세요.'); }
  if (!response.ok || data.error) {
    const error = new Error(typeof data.error === 'string' ? data.error : '요청을 처리하지 못했습니다.');
    error.status = response.status;
    throw error;
  }
  return data;
}
async function busy(button, callback) {
  if (button.disabled) return;
  button.disabled = true;
  try { await callback(); } catch (error) { toast(errorText(error), true); }
  finally { if (button.isConnected) button.disabled = false; }
}
function field(label, name, options = {}) {
  const id = `field-${name}-${Math.random().toString(36).slice(2, 7)}`;
  const input = E('input', {id, name, required: true, ...options});
  return {input, node: E('div', {class: 'field'}, E('label', {for: id}, label), input)};
}
const pinFields = {inputmode: 'numeric', pattern: '[0-9]{4}', minlength: 4, maxlength: 4};
function safeUrl(value) {
  try { const url = new URL(value); return url.protocol === 'https:' ? url.href : null; } catch { return null; }
}
function link(text, url) {
  const href = safeUrl(url);
  return href ? E('a', {href, target: '_blank', rel: 'noopener noreferrer', class: 'source-link'}, text, icon('external')) : E('span', {}, text);
}
function dateText(value, options = {}) {
  if (!value) return '관측시각 미제공';
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return `${value} · 일별`;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('ko-KR', {timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, ...options}).format(date);
}
function shortTime(value) {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return '시각 미정';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('ko-KR', {timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false}).format(date) : '';
}
function hasValue(quote) { return quote?.value !== null && quote?.value !== undefined && quote?.value !== '' && Number.isFinite(Number(quote.value)); }
function changeClass(change) { return Number(change) > 0 ? 'gain' : Number(change) < 0 ? 'loss' : 'neutral'; }
function formatValue(quote) {
  if (!hasValue(quote)) return '—';
  const value = Number(quote.value);
  let decimals = quote.decimals;
  if (!Number.isInteger(decimals)) decimals = quote.id?.startsWith('kr_foreign_') ? 2 : ['금리', 'rates', 'yields'].includes(quote.group) || quote.unit === '%' ? 2 : Math.abs(value) >= 10000 ? 0 : 2;
  return value.toLocaleString('en-US', {minimumFractionDigits: decimals, maximumFractionDigits: decimals});
}
function formatChange(quote) {
  if (quote.change === null || quote.change === undefined || !Number.isFinite(Number(quote.change))) return '변동 데이터 없음';
  const change = Number(quote.change);
  const unit = quote.changeUnit || '%';
  return `${change > 0 ? '+' : ''}${change.toFixed(unit.toLowerCase().includes('bp') ? 1 : 2)}${unit}`;
}
function flowChange(quote) {
  const label = formatChange(quote);
  return isInvestorFlow(quote.id) && quote.changeUnit === '억원'
    ? E('span', {'aria-label':label}, label.slice(0,-2), E('span',{class:'market-change-unit','aria-hidden':'true'},'억원'))
    : label;
}
const fxById = new Map(fxCurrencies.map(currency => [currency.id, currency]));
const futuresById = new Map(futuresProducts.map(product => [product.id, product]));
const rateLabels = [
  ['us2y', '미 국채 2년'], ['us10y', '미 국채 10년'],
  ['kr3y', '한국 국고채 3년'], ['kr10y', '한국 국고채 10년'],
];
const domesticLabels = [
  ['kospi','코스피','pt'], ['kosdaq','코스닥','pt'],
  ['kr_foreign_kospi','코스피 외국인','억원'], ['kr_foreign_kosdaq','코스닥 외국인','억원'],
  ['kr_pension_kospi','코스피 연기금','억원'], ['kr_pension_kosdaq','코스닥 연기금','억원'],
];
const isInvestorFlow = id => /^kr_(foreign|pension)_(kospi|kosdaq)$/.test(id);
const koreaRefreshMs = 30_000;
function koreaOpen(now = Date.now()) {
  const kst = new Date(now + 9*3600000);
  const day = kst.getUTCDay(), minute = kst.getUTCHours()*60 + kst.getUTCMinutes();
  return day >= 1 && day <= 5 && minute >= 540 && minute < 930;
}
const isKoreaIntraday = quote => quote.group === 'korea'
  && (quote.marketPhase === 'intraday' || quote.timestampPrecision === 'retrieval');
function freshKoreaIntraday(quote, now = Date.now()) {
  const age = now - Date.parse(quote.retrievedAt || quote.observedAt);
  return koreaOpen(now) && Number.isFinite(age) && age >= -5000 && age <= 2 * koreaRefreshMs;
}
const isOutdatedObservation = quote => quote.status === 'stale' || quote.deploymentBackup
  || (isKoreaIntraday(quote) && !freshKoreaIntraday(quote));
const isHealthyObservation = quote => Number.isFinite(quote.value)
  && ['daily', 'delayed', 'live', 'monthly'].includes(quote.status) && !isOutdatedObservation(quote);
const futuresIssueLabels = {
  configuration: '거래소 호가 연결 설정을 확인하는 중입니다', network: '거래소 호가 재연결 중',
};
function futuresRows(products = usFutures) {
  const now = Date.now();
  const fresh = Object.values(state.futuresQuotes).flat().filter(quote =>
    quote.status === 'live' && now - Date.parse(quote.observedAt) <= FUTURES_FRESHNESS_MS);
  const byId = new Map(fresh.map(quote => [quote.id, quote]));
  return products.map(product => {
    const scope = usFutures.includes(product) ? 'indices' : 'extended';
    return byId.get(product.id) || {id:product.id, name:product.liveName, group:product.group || 'futures',
      unit:'USDT', value:null, change:null, status:'missing', source:'공개 거래소 시세',
      reason:state.demo ? '체험 화면' : !Object.keys(product.markets).length ? '연결된 선물 없음'
        : !state.futuresQuotes[scope] ? '실시간 호가 확인 중'
        : futuresIssueLabels[state.futuresIssue[scope]] || '최근 30초 내 유효한 호가 대기'};
  });
}
function normalizedQuotes() {
  const quotes = state.market?.quotes?.length ? state.market.quotes : coreQuotes();
  const now = Date.now();
  const byId = new Map(quotes.map(quote=>[quote.id, quote]));
  const rates = rateLabels.map(([id, name]) => ({
    id, unit:'%', value:null, change:null, status:'missing', ...byId.get(id),
    group:'rates', name,
  }));
  const current = new Map(state.koreaQuotes.filter(quote => freshKoreaIntraday(quote, now)).map(quote=>[quote.id, quote]));
  const domestic = domesticLabels.map(([id,name,unit]) => ({
    id, unit, value:null, change:null, status:'missing', ...byId.get(id), ...current.get(id),
    name, group:'korea', ...(current.has(id) ? {savedFrom:null, deploymentBackup:false} : {}),
  }));
  return [...domestic, ...futuresRows([...usFutures, ...assetFutures]), ...rates,
    ...quotes.filter(quote => fxById.has(quote.id))];
}
function coreQuotes() {
  return [
    ['sp500', 'S&P 500', '주식', 'pt'], ['nasdaq', '나스닥 100', '주식', 'pt'], ['sox', '필라델피아 반도체', '주식', 'pt'],
    ['us10y', '미 국채 10년', '금리', '%'], ['us2y', '미 국채 2년', '금리', '%'], ['usdkrw', '미국 달러', '외환', '원'],
    ['dxy', '달러 인덱스', '변동성', 'pt'], ['wti', 'WTI 원유', '원자재', 'USD/bbl'], ['gold', '금', '원자재', 'USD/oz'],
    ['copper', '구리', '원자재', 'USD/lb'], ['vix', 'VIX', '변동성', 'pt'], ['btc', '비트코인', '디지털자산', 'USD'],
  ].map(([id, name, group, unit]) => ({id, name, group, unit, value: null, change: null, status: 'unconfigured', source: null}));
}
function defaultMarket() {
  return {asOf: null, mode: 'unconfigured', quotes: coreQuotes(), sectors: [], leaders: [], events: [], outlooks: [], summary: {headline: '시세 수신 대기', points: []}, sources: []};
}

function demoMarket() {
  const numbers = [6012.84, 19234.72, 4891.35, 4.32, 4.15, 1421.50, 106.24, 72.85, 2681.40, 4.23, 17.62, 97320];
  const changes = [0.82, 1.24, 2.16, -4.2, -2.8, -0.34, -0.28, 1.06, 0.67, 1.32, -4.08, 2.45];
  const wave = [0.1, 0.21, 0.16, 0.35, 0.3, 0.42, 0.34, 0.49, 0.67, 0.61, 0.76, 0.85];
  const quotes = coreQuotes().map((q, i) => ({...q, value: numbers[i], change: changes[i], changeUnit: q.group === '금리' ? 'bp' : '%', status: 'demo', source: '체험용 예시', observedAt: null, history: wave.map((x, j) => numbers[i] * (1 + (changes[i] > 0 ? x - 1 : 1 - x) * .015) + (j % 3) * numbers[i] * .0008)}));
  const extras = [['kospi', '코스피', 'korea', 'pt', 2540.72, .47], ['kosdaq', '코스닥', 'korea', 'pt', 738.42, .93], ['kr3y', '한국 국고채 3년', '금리', '%', 2.68, -1.2], ['kr10y', '한국 국고채 10년', '금리', '%', 2.94, -1.6]];
  extras.forEach(([id, name, group, unit, value, change]) => quotes.push({id, name, group, unit, value, change, changeUnit: group === '금리' ? 'bp' : '%', status: 'demo', source: '체험용 예시'}));
  const sampleFx = {JPY: 922.54, VND: 51.7, EUR: 1570.4, CNY: 199.2, THB: 41.3, TWD: 44.24, SGD: 1072.52};
  for (const [code, value] of Object.entries(sampleFx)) {
    const currency = fxById.get(`${code.toLowerCase()}krw`);
    quotes.push({...fxPlaceholder(currency), value, status: 'demo', source: '체험용 예시'});
  }
  const outlooks = [
    {horizon: 'day', title: '반도체 강세와 금리 하락, 국내 성장주에 우호적인 출발 여건', kospi: '반도체 대형주 중심의 상대적 강세를 가정합니다. 원화 강세와 외국인 선물 매수의 동행을 확인합니다.', kosdaq: '금리 부담 완화는 성장주에 긍정적입니다. 거래대금이 동반되는 업종 중심으로 상승 확산 여부를 봅니다.', evidence: ['미국 반도체 지수가 시장 대비 강세를 보이는 가상 상황', '미 국채 금리와 달러가 함께 하락하는 가상 상황'], counter: ['유가 상승이 장기화되면 물가 부담으로 해석될 수 있음', '국내 수급이 해외 흐름에 동행하지 않을 수 있음'], invalidation: ['달러·원 상승 전환과 외국인 선물 순매도가 함께 나타날 경우 재평가'], confidence: '예시 · 평가 없음'},
    {horizon: 'short', title: '첫날의 반응보다 수급과 주도 업종의 지속성을 확인할 구간', kospi: '해외 반도체 강세가 국내 실적 기대와 수급으로 이어지는지 관찰하는 예시입니다.', kosdaq: '주도주의 상승이 다른 성장 업종으로 확산되는지를 확인합니다.', evidence: ['미국 기술주의 연속 강세를 가정', '원화 안정이 유지되는 조건'], counter: ['단기 급등 이후 차익실현 가능성'], invalidation: ['반도체 상대강도 약화 또는 장중 원화 변동성 확대'], confidence: '예시 · 평가 없음'},
    {horizon: 'week', title: '경제지표 발표 이후 금리 기대가 유지되는지가 주간 방향의 핵심', kospi: '기업 실적과 글로벌 금리 방향을 함께 확인하는 주간 시나리오 예시입니다.', kosdaq: '이벤트 전후 변동성 확대와 거래대금 변화를 확인합니다.', evidence: ['물가 둔화가 확인된다는 가정', '미국 실적 발표의 시장 기대 충족을 가정'], counter: ['예상보다 강한 물가 지표가 금리 기대를 바꿀 수 있음'], invalidation: ['미 국채 금리 급등과 신용스프레드 확대가 동반될 때'], confidence: '예시 · 평가 없음'},
    {horizon: 'month', title: '금리와 이익 전망이 같은 방향으로 움직이는지 점검할 한 달', kospi: '기업 이익 추정치 상향과 수출 회복이 확인되는 업종의 상대적 우위를 가정합니다.', kosdaq: '금리 안정에 더해 실적 확인이 필요한 시나리오입니다.', evidence: ['실질금리 안정이 유지되는 가정', '이익 추정치의 개선을 가정'], counter: ['달러 강세 재개와 에너지 비용 상승 가능성'], invalidation: ['이익 전망 하향이 광범위하게 이어질 경우'], confidence: '예시 · 평가 없음'},
    {horizon: 'quarter', title: '3~6개월 · 경기와 기업 이익', kospi: '수출과 기업 이익의 동반 개선', kosdaq: '유동성·자금 조달·실적의 동반 개선', evidence: ['통화정책 경로의 불확실성이 줄어든다는 가정', '글로벌 수요 회복과 실적 개선의 동행을 가정'], counter: ['지정학적 공급 충격과 정책 전환 위험'], invalidation: ['경기 지표와 이익 전망이 함께 악화될 때'], confidence: '예시'},
  ];
  return {mode: 'demo', asOf: null, quotes, outlooks,
    summary: {headline: '코스피 +0.47% · 코스닥 +0.93%', points: ['두 시장이 함께 올랐고 코스닥 상승폭이 0.46%p 더 컸습니다.']},
    sectors: [['정보기술', 1.68], ['커뮤니케이션', 1.24], ['경기소비재', .92], ['금융', .38], ['산업재', .21], ['에너지', -.72], ['헬스케어', -.18], ['필수소비재', -.34]].map(([name, change]) => ({name, change, changeUnit: '%'})),
    leaders: [['NVDA', '엔비디아', 138.24, 3.12], ['AAPL', '애플', 228.42, 1.18], ['MSFT', '마이크로소프트', 421.84, .86], ['TSLA', '테슬라', 342.16, -1.42]].map(([symbol, name, value, change]) => ({symbol, name, value, change, changeUnit: '%', unit: 'USD'})),
    events: [{name: '미국 소비자물가지수', time: '22:30', country: 'US', importance: 3, description: '금리 기대 변화'}, {name: '한국은행 기준금리 결정', time: '10:00', country: 'KR', importance: 3, description: '국내 금리와 원화 흐름'}, {name: '미국 신규 실업수당 청구건수', time: '22:30', country: 'US', importance: 2, description: '고용 흐름'}],
    sources: [{name: '화면 체험용 생성 데이터', status: 'demo', note: '시세·전망·일정은 모두 화면 구성을 설명하기 위한 가상 예시입니다. 실제 시장 데이터 공급사에 연결되지 않았습니다.'}],
  };
}

function renderWelcome(mode = 'pin') {
  state.user = null;
  state.calendar = null;
  state.futuresQuotes = {};
  state.futuresIssue = {};
  const story = E('section', {class: 'welcome-story'}, brand(), E('div', {class: 'story-copy'}, E('p', {class: 'eyebrow'}, 'A WIDER VIEW. A CLEARER DECISION.'), E('h1', {}, '세계의 움직임을,', E('br'), E('span', {}, '투자의 시선으로.')), E('p', {class: 'story-description'}, '밤사이의 미국 증시부터 오늘의 한국시장까지.', E('br'), '흩어진 숫자와 흐름을 연결하는 당신의 금융 데스크.'), E('div', {class: 'story-visual'}, E('div', {class: 'story-line'}, E('span', {}, 'GLOBAL → KOREA'), E('span', {}, 'CONTEXT MATTERS')), storyIllustration(), E('div', {class: 'story-tags'}, ['글로벌 시장', '한국시장 영향', '기간별 시나리오'].map(x => E('span', {}, x))))), E('div', {class: 'story-foot'}, E('span', {}, 'A DESK FOR THE THOUGHTFUL INVESTOR'), E('span', {}, 'SEOUL · GLOBAL')), E('div', {class: 'story-decoration', 'aria-hidden': 'true'}));
  const setup = mode === 'setup';
  const pinMode = mode === 'pin';
  const heading = setup ? '첫 번째 관리자 만들기' : pinMode ? '마켓데스크 입장' : '관리자 로그인';
  const content = E('div', {class: 'welcome-form'}, E('h2', {}, heading));
  if (state.status?.error) content.append(E('p', {class: 'connection-note'}, '서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.'));
  if (!setup && !pinMode && state.status && !state.status.error && !state.status.initialized) {
    content.append(E('div', {class: 'setup-notice'}, '로그인하려면 먼저 관리자 계정을 설정해 주세요.'));
  }
  const form = E('form', {onSubmit: async event => {
    event.preventDefault();
    errorNode.textContent = '';
    if (setup && password.input.value !== confirm.input.value) { errorNode.textContent = '비밀번호가 서로 다릅니다.'; return; }
    await busy(submit, async () => {
      try {
        const payload = pinMode ? {nickname: username.input.value.trim(), pin: password.input.value}
          : {username: username.input.value.trim(), password: password.input.value};
        if (pinMode) Object.assign(payload, {age: age.input.value === '' ? null : Number(age.input.value), gender: gender.value});
        if (setup) Object.assign(payload, {token: token.input.value.trim(), name: name.input.value.trim()});
        const result = await api(setup ? '/api/setup' : pinMode ? '/api/pin-entry' : '/api/admin-login', {method: 'POST', body: payload});
        password.input.value = '';
        if (setup) { token.input.value = ''; confirm.input.value = ''; }
        if (!result.user) throw new Error('로그인 응답에 계정 정보가 없습니다.');
        state.demo = false;
        state.user = result.user;
        state.sessionGeneration++;
        state.market = defaultMarket();
        state.view = 'overview';
        renderDesk();
        await loadDashboard();
        if (state.user?.mustChangePassword) passwordModal(true);
      } catch (error) { errorNode.textContent = errorText(error); }
    });
  }});
  const token = setup ? field('초기 설정 토큰', 'token', {type: 'password', autocomplete: 'off', placeholder: '발급받은 토큰 입력'}) : null;
  const name = setup ? field('표시 이름', 'name', {autocomplete: 'name', placeholder: '대화방과 계정에 표시할 이름', maxlength: 40}) : null;
  const username = field(pinMode ? '닉네임' : '아이디', pinMode ? 'nickname' : 'username', {autocomplete: 'username', placeholder: pinMode ? '닉네임을 입력하세요' : '아이디를 입력하세요', maxlength: pinMode ? 24 : 40, minlength: setup ? 3 : 1, pattern: setup ? '[a-zA-Z0-9._-]{3,40}' : undefined, autocapitalize: 'none', spellcheck: 'false'});
  const password = field(pinMode ? '4자리 PIN' : '비밀번호', pinMode ? 'pin' : 'password', {type: 'password', autocomplete: setup ? 'new-password' : 'current-password', placeholder: pinMode ? '숫자 4자리' : setup ? '12~128자의 비밀번호' : '비밀번호를 입력하세요', minlength: setup ? 12 : 1, maxlength: 128, ...(pinMode ? pinFields : {})});
  const confirm = setup ? field('비밀번호 확인', 'confirmPassword', {type: 'password', autocomplete: 'new-password', placeholder: '비밀번호를 다시 입력하세요', minlength: 12, maxlength: 128}) : null;
  const gender = pinMode ? E('select', {id: 'entryGender', name: 'gender'},
    E('option', {value: '', selected: true}, '선택'), E('option', {value: '남'}, '남'), E('option', {value: '여'}, '여')) : null;
  const age = pinMode ? field('만 나이', 'age', {type: 'number', inputmode: 'numeric', min: 0, max: 120, step: 1,
    autocomplete: 'off', placeholder: '숫자만 입력', required: false}) : null;
  const errorNode = E('p', {class: 'form-error', role: 'alert'});
  const submit = E('button', {type: 'submit', class: 'button primary full'}, setup ? '관리자 계정 만들기' : pinMode ? '입장' : '로그인', icon('arrow'));
  if (setup) form.append(token.node, name.node);
  form.append(username.node);
  if (pinMode) form.append(E('div', {class: 'welcome-profile-fields'},
    E('div', {class: 'field'}, E('label', {for: 'entryGender'}, '성별'), gender), age.node));
  form.append(password.node);
  if (pinMode) form.append(E('p', {class: 'field-help'}, '처음 입장할 때는 성별과 만 나이를 입력해 주세요.'));
  if (setup) form.append(confirm.node);
  form.append(errorNode, submit);
  content.append(form);
  const switchMode = E('button', {type: 'button', class: 'text-button welcome-auth-switch', onClick: () => {
    if (submit.disabled) return;
    renderWelcome(pinMode ? 'admin' : 'pin');
    app.querySelector('.welcome-form input')?.focus();
  }}, pinMode ? '관리자 로그인' : '회원 로그인');
  content.append(E('div', {class: 'welcome-switch'}, switchMode));
  if (!pinMode && !setup && state.status?.setupAvailable && !state.status.initialized) {
    content.append(E('div', {class: 'welcome-switch'}, E('button', {type: 'button', class: 'text-button', onClick: () => renderWelcome('setup')}, '최초 관리자 설정')));
  }
  app.replaceChildren(E('div', {class: 'welcome'}, story, E('main', {class: 'welcome-form-area', id: 'main-content'}, content, E('div', {class: 'welcome-version'}, 'THE MARKET DESK'))));
}
function storyIllustration() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 410 95');
  svg.setAttribute('aria-hidden', 'true');
  const specs = [{d: 'M0 75H410 M0 42H410 M0 10H410', stroke: '#ffffff0d'}, {d: 'M1 75 25 65 51 69 77 50 103 56 129 36 155 47 181 29 207 37 233 18 259 26 285 12 311 22 337 8 363 17 388 2 409 10', stroke: '#d5b781'}, {d: 'M1 87 25 77 51 80 77 68 103 71 129 56 155 65 181 47 207 52 233 40 259 46 285 32 311 39 337 25 363 34 388 20 409 25', stroke: '#65829e'}];
  specs.forEach(attrs => { const path = document.createElementNS(svg.namespaceURI, 'path'); Object.entries({...attrs, fill: 'none', 'stroke-width': '1.5'}).forEach(([k,v]) => path.setAttribute(k, v)); svg.append(path); });
  return svg;
}
function enterDemo() {
  disconnect();
  state.demo = true;
  state.sessionGeneration++;
  state.user = {id: 'demo-self', username: 'demo', name: '체험 사용자', role: 'admin', mustChangePassword: false};
  state.market = demoMarket();
  state.view = 'overview'; state.horizon = 'day'; state.threshold = 2;
  state.online = [{id: 'demo-self', name: '체험 사용자', active: true}, {id: 'demo-a', name: '예시 회원 A', active: true}, {id: 'demo-b', name: '예시 회원 B', active: true}];
  state.onlineCount = 3;
  state.messages = [{id: 'demo-m1', name: '예시 회원 A', text: '화면 체험에 오신 것을 환영합니다. 이 대화와 접속자는 모두 가상 예시입니다.', createdAt: null}, {id: 'demo-m2', name: '예시 회원 B', text: '메시지를 남겨보세요. 전송 내용은 현재 브라우저 안에서만 보이고 서버에 저장되지 않습니다.', createdAt: null}];
  state.users = [{...state.user, createdAt: null, disabled: false}, {id: 'demo-a', username: 'sample_a', name: '예시 회원 A', role: 'member', disabled: false, mustChangePassword: true}, {id: 'demo-b', username: 'sample_b', name: '예시 회원 B', role: 'member', disabled: false, mustChangePassword: false}];
  state.activity = {sessions: state.users.map((user, i) => ({id: `demo-session-${i}`, name: user.name, username: user.username, active: true, loginAt: null, lastSeen: null, connectedSeconds: 1080, activeSeconds: 680})), totals: state.users.map(user => ({userId: user.id, name: user.name, username: user.username, loginCount: 1, connectedSeconds: 1080, activeSeconds: 680, lastSeen: null}))};
  const nowIso = new Date().toISOString();
  state.futuresQuotes = {
    indices: [
      {id:'fut_es', name:'S&P 500', group:'futures', unit:'USDT', value:6024.5, change:0.84, status:'live', observedAt:nowIso, timestampPrecision:'book'},
      {id:'fut_nq', name:'나스닥100', group:'futures', unit:'USDT', value:21480.25, change:1.22, status:'live', observedAt:nowIso, timestampPrecision:'book'},
      {id:'fut_ym', name:'다우', group:'futures', unit:'USDT', value:44120.0, change:0.42, status:'live', observedAt:nowIso, timestampPrecision:'book'},
      {id:'fut_rty', name:'러셀2000', group:'futures', unit:'USDT', value:2362.4, change:0.95, status:'live', observedAt:nowIso, timestampPrecision:'book'},
    ],
    extended: [
      {id:'wti', name:'WTI', group:'energy', unit:'USDT', value:72.85, change:1.06, status:'live', observedAt:nowIso, timestampPrecision:'book'},
      {id:'brent', name:'브렌트유', group:'energy', unit:'USDT', value:76.40, change:0.91, status:'live', observedAt:nowIso, timestampPrecision:'book'},
      {id:'gold', name:'금', group:'metals', unit:'USDT', value:2681.40, change:0.67, status:'live', observedAt:nowIso, timestampPrecision:'book'},
      {id:'silver', name:'은', group:'metals', unit:'USDT', value:31.24, change:1.12, status:'live', observedAt:nowIso, timestampPrecision:'book'},
      {id:'btc', name:'비트코인', group:'crypto', unit:'USDT', value:97320, change:2.45, status:'live', observedAt:nowIso, timestampPrecision:'book'},
      {id:'eth', name:'이더리움', group:'crypto', unit:'USDT', value:3640.5, change:1.82, status:'live', observedAt:nowIso, timestampPrecision:'book'},
      {id:'stock_nvda', name:'엔비디아', group:'us-stock', unit:'USDT', value:138.24, change:3.12, status:'live', observedAt:nowIso, timestampPrecision:'book'},
      {id:'stock_aapl', name:'애플', group:'us-stock', unit:'USDT', value:228.42, change:1.18, status:'live', observedAt:nowIso, timestampPrecision:'book'},
      {id:'stock_msft', name:'마이크로소프트', group:'us-stock', unit:'USDT', value:421.84, change:0.86, status:'live', observedAt:nowIso, timestampPrecision:'book'},
      {id:'stock_tsla', name:'테슬라', group:'us-stock', unit:'USDT', value:342.16, change:-1.42, status:'live', observedAt:nowIso, timestampPrecision:'book'},
      {id:'sector_xlk', name:'기술 ETF', group:'us-sector', unit:'USDT', value:236.4, change:1.68, status:'live', observedAt:nowIso, timestampPrecision:'book'},
      {id:'sector_xlf', name:'금융 ETF', group:'us-sector', unit:'USDT', value:49.82, change:0.38, status:'live', observedAt:nowIso, timestampPrecision:'book'},
      {id:'sector_xle', name:'에너지 ETF', group:'us-sector', unit:'USDT', value:91.15, change:-0.72, status:'live', observedAt:nowIso, timestampPrecision:'book'},
      {id:'sector_xlv', name:'헬스케어 ETF', group:'us-sector', unit:'USDT', value:144.3, change:-0.18, status:'live', observedAt:nowIso, timestampPrecision:'book'},
    ],
  };
  renderDesk();
}

const navigation = [
  {id: 'overview', title: '마켓데스크', icon: 'grid'},
  {id: 'markets', title: '자산별 시장', english: 'GLOBAL MARKETS', icon: 'globe', subtitle: '주식·금리·외환·원자재·가상자산의 같은 날, 다른 움직임.'},
  {id: 'fx', title: '원화 환율', english: 'EXCHANGE RATES IN KRW', icon: 'globe', subtitle: '국가·여행지·통화 코드로 찾고, 통화를 눌러 일별 환율을 확인하세요.'},
  {id: 'instrument', title: '개별 종목 검색', english: 'INSTRUMENT SEARCH', icon: 'search', subtitle: '국내 현물·미국 주식·코인 선물 시세와 차트를 직접 확인합니다.'},
  {id: 'outlooks', title: '기간별 전망', english: 'MARKET PERSPECTIVE', icon: 'chart', subtitle: '오늘부터 3~6개월까지, 근거와 조건을 함께 읽는 시나리오.'},
  {id: 'calendar', title: '경제 일정', english: 'WHAT TO WATCH', icon: 'calendar', subtitle: '시장의 다음 움직임을 바꿀 주요 이벤트를 확인하세요.'},
  {id: 'sources', title: '데이터 연결', icon: 'source'},
  {id: 'users', title: '회원 관리', english: 'MEMBER MANAGEMENT', icon: 'users', admin: true, subtitle: '계정 생성과 접근 권한을 관리합니다.'},
  {id: 'activity', title: '접속 현황', english: 'ACCESS & ACTIVITY', icon: 'activity', admin: true, subtitle: '로그인 세션과 대화방 운영 상태를 확인합니다.'},
];
const VIEW_PATHS = {
  overview: '/', markets: '/markets', fx: '/fx', instrument: '/instrument',
  outlooks: '/outlooks', calendar: '/calendar', sources: '/sources', users: '/users', activity: '/activity',
};
function viewFromPath(pathname) {
  const clean = String(pathname || '/').replace(/\/+$/, '') || '/';
  const match = Object.entries(VIEW_PATHS).find(([, p]) => p === clean);
  return match ? match[0] : 'overview';
}
function railWatchlist() {
  const box = E('section', {class: 'panel rail-watchlist', id: 'rail-watchlist', 'aria-label': '내 관심종목'});
  const head = E('div', {class: 'rail-watchlist-head'},
    E('h3', {}, icon('star'), '관심종목'),
    E('span', {class: 'tiny muted'}, `${state.watchlist.length}/15`));
  box.append(head);
  if (!state.watchlist.length) {
    box.append(E('p', {class: 'watchlist-empty'}, '지표 카드나 종목 검색의 ★ 버튼을 눌러 나만의 관심종목을 고정해 보세요.'));
    return box;
  }
  const allById = new Map([
    ...normalizedQuotes().map(q => [q.id, q]),
    ...futuresRows([...stockFutures, ...sectorFutures]).map(q => [q.id, q]),
    ...(state.market?.quotes || []).map(q => [q.id, q]),
  ]);
  const list = E('ul', {class: 'watchlist-items'});
  for (const item of state.watchlist) {
    const live = allById.get(item.id);
    const valText = live && hasValue(live) ? `${formatValue(live)} ${live.unit || ''}`.trim() : item.symbol || '조회하기';
    const chg = live && Number.isFinite(live.change) ? formatChange(live) : null;
    const onOpen = () => {
      if (live && hasIndexChart(live)) openIndexChart(live);
      else if (item.market && item.symbol) {
        state.instrumentMarket = item.market;
        state.instrumentQuery = item.symbol;
        navigate('instrument');
        submitInstrumentSearch();
      }
    };
    list.append(E('li', {class: 'watchlist-row'},
      E('button', {type: 'button', class: 'watchlist-row-main', onClick: onOpen},
        E('span', {class: 'watchlist-row-name'}, live?.name || item.name),
        E('span', {class: 'tiny muted'}, item.symbol || live?.unit || '')),
      E('div', {class: 'watchlist-row-val'},
        valText,
        chg ? E('small', {class: changeClass(live.change)}, chg) : null),
      E('button', {type: 'button', class: 'watch-pin pinned', title: '관심종목 해제', 'aria-label': `${item.name} 관심종목 해제`,
        onClick: event => { event.stopPropagation(); toggleWatch(item); }}, icon('close'))));
  }
  box.append(list);
  return box;
}
function refreshWatchlistUI() {
  const current = document.querySelector('#rail-watchlist');
  if (current) current.replaceWith(railWatchlist());
  document.querySelectorAll('.watch-pin[data-watch-id]').forEach(btn => {
    const pinned = isWatched(btn.dataset.watchId);
    btn.classList.toggle('pinned', pinned);
    btn.setAttribute('aria-pressed', String(pinned));
    btn.title = pinned ? '관심종목 해제' : '관심종목 등록';
  });
}
function mobileBottomNav() {
  const items = [
    ['overview', '홈', 'grid'],
    ['markets', '시장', 'globe'],
    ['instrument', '종목', 'search'],
    ['fx', '환율', 'swap'],
    ['outlooks', '전망', 'chart'],
  ];
  return E('nav', {class: 'mobile-bottom-nav', 'aria-label': '빠른 이동'},
    items.map(([id, label, ico]) => E('button', {
      type: 'button',
      class: `mobile-bottom-btn ${state.view === id ? 'active' : ''}`,
      'data-bottom-view': id,
      'aria-current': state.view === id ? 'page' : 'false',
      onClick: () => navigate(id),
    }, icon(ico), label)));
}
function renderDesk() {
  document.querySelector('#modal-root').replaceChildren();
  const sidebar = E('aside', {class: 'sidebar', id: 'sidebar', 'aria-label': '주 메뉴'}, brand(), E('p', {class: 'nav-section-title'}, 'YOUR MARKET DESK'));
  const publicNav = E('nav', {class: 'nav-list', 'aria-label': '시장 메뉴'});
  const groups=[
    ['시장 확인',['overview','markets','fx','instrument']],
    ['분석 · 일정',['outlooks','calendar']],
    ['데이터 검증',['sources']],
  ];
  for (const [name,views] of groups) {
    publicNav.append(E('p',{class:'nav-group-label'},name));
    views.forEach(id=>{
      const item=navigation.find(x=>x.id===id);
      if(item)publicNav.append(navButton(item));
    });
  }
  sidebar.append(publicNav);
  if (state.user.role === 'admin') {
    sidebar.append(E('p', {class: 'nav-section-title'}, 'WORKSPACE'), E('nav', {class: 'nav-list', 'aria-label': '관리 메뉴'}, navigation.filter(x => x.admin).map(navButton)));
  }
  sidebar.append(E('div', {class: 'sidebar-bottom'}, E('div', {class: 'sidebar-note'}, E('strong', {}, '숫자 너머의 맥락'), '등락의 이유와 시장 간의 연결을 함께 살펴보세요.'), E('div', {class: 'sidebar-legal'}, 'THE MARKET DESK', E('br'), 'GLOBAL CONTEXT. LOCAL PERSPECTIVE.')));
  const themeBtn = E('button', {
    type: 'button', class: 'icon-button theme-toggle',
    title: state.theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환',
    'aria-label': state.theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환',
    onClick: toggleTheme,
  }, icon(state.theme === 'dark' ? 'sun' : 'moon'));
  const topbar = E('header', {class: 'topbar'}, E('div', {class: 'topbar-left'}, iconButton('menu', '메뉴 열기', toggleMenu, {class: 'icon-button menu-button', 'aria-expanded': 'false'}), E('div', {class: 'breadcrumb'}, E('span', {}, 'Workspace'), E('span', {}, '/'), E('strong', {id: 'breadcrumb-current'}, '시황 데스크'))), E('div', {class: 'topbar-right'}, E('div', {class: 'kst-clock'}, icon('clock'), E('span', {id: 'kst-clock'})), themeBtn, E('div', {class: 'topbar-separator'}), E('button', {type: 'button', class: 'profile-button', onClick: profileModal, 'aria-label': '내 계정 관리'}, E('span', {class: 'avatar'}, String(state.user.name || state.user.username).slice(0, 1)), E('span', {class: 'profile-label'}, state.user.name || state.user.username, E('small', {}, state.demo ? 'DEMO WORKSPACE' : state.user.role === 'admin' ? 'ADMINISTRATOR' : 'MEMBER')), icon('down'))));
  const chatEnabled = !state.user.pinLogin;
  const rail = E('aside', {class: 'desk-rail', id: 'desk-rail', 'aria-label': chatEnabled ? '데스크 대화방' : '데스크 정보'}, railDate(), railWatchlist(), chatEnabled ? E('div', {class: 'panel chat-panel', id: 'chat-panel'}) : null, railNote());
  const main = E('main', {class: 'workspace', id: 'main-content', tabindex: '-1'}, E('div', {id: 'page-header'}), E('div', {class: 'content-layout'}, E('div', {class: 'main-column', id: 'main-column'}), rail), E('footer', {class: 'page-footer'}, '© THE MARKET DESK'));
  const body = E('div', {class: 'shell-body'}, topbar);
  if (state.demo) body.append(E('div', {class: 'demo-banner', role: 'note'}, E('strong', {}, '체험 모드 · 예시 데이터'), E('button', {type: 'button', class: 'text-button', onClick: exitDemo}, '체험 종료', icon('logout'))));
  body.append(main);
  app.replaceChildren(E('div', {class: 'app-shell'}, sidebar, body), mobileBottomNav());
  if (chatEnabled) app.append(E('button', {class: 'rail-close-overlay', id: 'chat-overlay', type: 'button', 'aria-label': '대화방 닫기', onClick: () => toggleChat(false)}), E('button', {class: 'chat-toggle', type: 'button', 'aria-expanded': 'false', onClick: () => toggleChat(true)}, icon('chat'), '데스크 라운지', E('span', {id: 'chat-toggle-count'}, state.onlineCount)));
  state.menuOpen = false;
  updateClock(); renderView(); renderChat();
}
function navButton(item) {
  return E('button', {type: 'button', class: `nav-button ${state.view === item.id ? 'active' : ''}`, 'data-view': item.id, 'aria-current': state.view === item.id ? 'page' : 'false', onClick: () => navigate(item.id)}, icon(item.icon), item.title);
}
function toggleMenu() {
  state.menuOpen = !state.menuOpen;
  document.querySelector('#sidebar')?.classList.toggle('mobile-open', state.menuOpen);
  document.querySelector('.menu-button')?.setAttribute('aria-expanded', String(state.menuOpen));
  document.querySelector('.nav-backdrop')?.remove();
  if (state.menuOpen) app.append(E('button', {type: 'button', class: 'nav-backdrop', 'aria-label': '메뉴 닫기', onClick: toggleMenu}));
}
function toggleChat(open) {
  state.chatOpen = open;
  document.querySelector('#desk-rail')?.classList.toggle('chat-open', open);
  document.querySelector('#chat-overlay')?.classList.toggle('visible', open);
  document.querySelector('.chat-toggle')?.setAttribute('aria-expanded', String(open));
  if (open) document.querySelector('#chat-input')?.focus();
}
function updateClock() {
  const clock = document.querySelector('#kst-clock');
  if (clock) clock.textContent = `${new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false}).format(new Date())} KST`;
}
function railDate() {
  return E('div', {class: 'rail-date'}, E('div', {}, E('p', {class: 'rail-date-title'}, 'YOUR DAILY PERSPECTIVE'), E('p', {class: 'rail-date-value'}, new Intl.DateTimeFormat('ko-KR', {timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'long'}).format(new Date()))), icon('calendar'));
}
function railNote() {
  return E('div', {class: 'rail-note'}, E('p', {class: 'eyebrow'}, 'A NOTE FROM THE DESK'), E('p', {}, E('strong', {}, '같은 상승, 다른 의미.'), E('br'), '금리 하락도 물가 안정과 경기 불안에 따라 해석이 달라집니다. 방향과 함께 이유를 확인하세요.'));
}
async function navigate(view, pushUrl = true) {
  const item = navigation.find(x => x.id === view);
  if (!item || (item.admin && state.user.role !== 'admin')) return;
  state.view = view;
  if (state.menuOpen) toggleMenu();
  if (pushUrl && !state.demo && location.protocol !== 'file:' && typeof history !== 'undefined' && history.pushState) {
    const nextPath = VIEW_PATHS[view] || '/';
    if (location.pathname !== nextPath) { try { history.pushState({ view }, '', nextPath); } catch {} }
  }
  document.querySelectorAll('.nav-button').forEach(node => { node.classList.toggle('active', node.dataset.view === view); node.setAttribute('aria-current', node.dataset.view === view ? 'page' : 'false'); });
  document.querySelectorAll('.mobile-bottom-btn').forEach(node => { node.classList.toggle('active', node.dataset.bottomView === view); node.setAttribute('aria-current', node.dataset.bottomView === view ? 'page' : 'false'); });
  renderView();
  try { window.scrollTo(0, 0); } catch {}
  if (view === 'users' || view === 'activity') await loadAdmin(view);
  if (view === 'outlooks') await autoRefreshMarket();
  if (view === 'overview' || view === 'markets') autoRefreshKorea();
}
function overviewSectionIntro(title,subtitle,iconName) {
  return E('div',{class:'overview-section-intro'},
    E('div',{class:'overview-section-mark'},icon(iconName)),
    E('div',{},E('h2',{},title),subtitle ? E('p',{},subtitle) : null));
}
function renderView() {
  if (!state.user) return;
  const item = navigation.find(x => x.id === state.view) || navigation[0];
  document.querySelector('#breadcrumb-current').textContent = item.title;
  const refresh = B(E('span', {class: 'button-label'}, '새로고침'), event => busy(event.currentTarget, refreshCurrent), 'small', 'refresh', {'aria-label': '현재 화면 새로고침'});
  document.querySelector('#page-header').replaceChildren(E('div', {class: `page-header${state.view === 'overview' ? ' page-header-overview' : ''}`},
    E('div', {}, item.english ? E('p', {class: 'eyebrow'}, item.english) : null, E('h1', {}, item.title),
      item.subtitle ? E('p', {class: 'page-subtitle'}, item.subtitle) : null),
    E('div', {class: 'header-actions'}, dataState(), refresh)));
  const main = document.querySelector('#main-column');
  if (state.view === 'overview') main.replaceChildren(
    renderBrief(main.querySelector('#desk-brief')?.hasAttribute('open')),
    renderQuotes(),
    overviewSectionIntro('미국 주식·업종 선물','','layers'),
    E('div', {class: 'section-pair'}, renderSectors(), renderLeaders()),
    overviewSectionIntro('앞으로 볼 변수','기간별 조건과 예정된 경제 이벤트를 분리해서 확인합니다.','calendar'),
    renderOutlook(), renderEvents(true));
  if (state.view === 'markets') main.replaceChildren(renderMarketTable(), E('div', {class:'section-pair'}, renderSectors(), renderLeaders()));
  if (state.view === 'fx') main.replaceChildren(renderFxView());
  if (state.view === 'instrument') main.replaceChildren(renderInstrumentSearch());
  if (state.view === 'outlooks') main.replaceChildren(renderImpact(), renderOutlook());
  if (state.view === 'calendar') main.replaceChildren(renderEvents(false));
  if (state.view === 'sources') main.replaceChildren(renderSources());
  if (state.view === 'users') main.replaceChildren(renderUsers());
  if (state.view === 'activity') main.replaceChildren(...renderActivity());
}
const searchSamples={
  KR:[['삼성전자','005930'],['SK하이닉스','000660'],['현대차','005380'],['네이버','035420']],
  US:[['엔비디아','NVDA'],['애플','AAPL'],['마이크로소프트','MSFT'],['테슬라','TSLA']],
  CRYPTO:[['비트코인','BTC'],['이더리움','ETH']],
};
function searchInstrument(market, symbol) {
  return api('/api/instrument?' + new URLSearchParams({market, symbol}).toString());
}
function instrumentQuoteResult(result) {
  const quote = result?.quote;
  if (result?.status !== 'ok' || !quote) {
    return E('p', {class:'instrument-search-feedback'}, result?.message || '시세를 확인하지 못했습니다.');
  }
  const book = quote.timestampPrecision === 'book';
  const watchId = quote.id || `search_${quote.market}_${quote.symbol}`;
  const pinned = isWatched(watchId);
  const canOpenChart = hasIndexChart(quote) || Boolean(quote.chartable);
  return E('div', {class:'instrument-result'},
    E('div', {class:'instrument-result-heading'}, E('div', {},
      E('h3', {}, quote.name || quote.symbol), quote.symbol !== quote.name ? E('p', {class:'instrument-code'}, quote.symbol) : null),
      badge(quote.market === 'KR' || quote.provider === 'kis' ? '현물' : '선물', quote.market === 'KR' || quote.provider === 'kis' ? 'blue' : 'green')),
    E('div', {class:'instrument-result-quote'}, E('strong', {}, `${formatValue(quote)} ${quote.unit}`),
      book ? null : E('span', {class:changeClass(quote.change)}, formatChange(quote))),
    E('p', {class:'tiny muted'}, `${quoteStatus(quote)[0]} · ${quoteTimestamp(quote)}`),
    E('div', {class:'instrument-result-actions'},
      canOpenChart ? B(quote.chartable ? '일봉 차트' : '선물 차트', () => openIndexChart(quote), 'small', 'chart') : null,
      B(pinned ? '관심 해제' : '관심 등록', event => {
        toggleWatch({ id: watchId, name: quote.name || quote.symbol, market: quote.market, symbol: quote.symbol, unit: quote.unit });
        const nowPinned = isWatched(watchId);
        event.currentTarget.replaceChildren(icon('star'), nowPinned ? '관심 해제' : '관심 등록');
      }, 'small', 'star')));
}
function openCoinSearch() {
  showModal('코인 선물 검색', '코인 이름이나 티커를 입력하세요.', body => {
    const input = E('input', {id:'coin-search-query', type:'search', placeholder:'솔라나 또는 SOL', required:true, maxlength:42, autocomplete:'off'});
    const result = E('div', {class:'coin-search-result', role:'status', 'aria-live':'polite'});
    const submit = E('button', {type:'submit', class:'button primary'}, icon('search'), '검색');
    const run = async value => {
      const query = value.trim();
      if (!query || submit.disabled) return;
      input.value = query;
      result.textContent = state.demo ? '로그인하면 실제 선물을 조회할 수 있습니다.' : '시세 확인 중';
      if (state.demo) return;
      submit.disabled = true;
      try {
        const data = await searchInstrument('CRYPTO', query);
        if (body.isConnected) result.replaceChildren(instrumentQuoteResult(data));
      } catch (error) {
        if (body.isConnected) result.textContent = errorText(error);
      } finally { submit.disabled = false; }
    };
    body.append(E('form', {class:'instrument-search-row', onSubmit:event=>{event.preventDefault(); run(input.value);}},
      E('div', {}, E('label', {for:'coin-search-query'}, '코인 이름 또는 티커'), input), submit),
    E('div', {class:'instrument-samples'}, ['SOL','XRP','DOGE','ADA'].map(ticker =>
      E('button', {type:'button', class:'instrument-sample', onClick:()=>run(ticker)}, ticker))), result);
    queueMicrotask(() => input.focus());
  }, {className:'coin-search-modal'});
}
function updateInstrumentResultNode() {
  const slot = document.querySelector('#instrument-result-slot');
  if (!slot) { if (state.view === 'instrument') renderView(); return; }
  const submitBtn = document.querySelector('#instrument-submit-btn');
  if (submitBtn) {
    submitBtn.disabled = state.instrumentLoading;
    submitBtn.replaceChildren(icon('search'), state.instrumentLoading ? '조회 중...' : '시세 조회');
  }
  const result = state.instrumentResult;
  if (state.instrumentLoading) slot.replaceChildren(E('div', {class:'instrument-search-feedback', 'aria-live':'polite'}, '해당 거래소 시세를 확인하는 중입니다.'));
  else if (result) slot.replaceChildren(instrumentQuoteResult(result));
  else slot.replaceChildren(E('div', {class:'instrument-search-feedback', 'aria-live':'polite'}, '종목을 선택하거나 검색어를 입력해 시세를 확인해 보세요.'));
}
async function submitInstrumentSearch() {
  if(state.instrumentLoading)return;
  const generation=state.sessionGeneration,market=state.instrumentMarket;
  const query=state.instrumentQuery.trim();
  if(!query){state.instrumentResult={status:'invalid',message:'종목명 또는 코드를 입력해 주세요.'};updateInstrumentResultNode();return;}
  if(state.demo){state.instrumentResult={status:'invalid',message:'시세 검색은 로그인 후 이용할 수 있습니다.'};updateInstrumentResultNode();return;}
  state.instrumentLoading=true;
  state.instrumentResult=null;
  updateInstrumentResultNode();
  try{
    const result=await searchInstrument(market,query);
    if(generation===state.sessionGeneration&&state.user&&market===state.instrumentMarket) {
      state.instrumentResult=result;
      if (result?.status === 'ok' && result.quote) addRecentSearch(market, result.quote.symbol || query, result.quote.name || query);
    }
  }catch(error){
    if(generation===state.sessionGeneration&&state.user)
      state.instrumentResult={status:'error',message:errorText(error)};
  }finally{
    if(generation===state.sessionGeneration && state.user) {
      state.instrumentLoading=false;
      if(state.view==='instrument') updateInstrumentResultNode();
    }
  }
}
function renderInstrumentSearch() {
  const active=state.instrumentMarket;
  const suggestList = E('ul', {class:'instrument-suggest', role:'listbox', hidden: true});
  let suggestTimer = null;
  const hideSuggest = () => { suggestList.hidden = true; suggestList.replaceChildren(); };
  const loadSuggest = query => {
    clearTimeout(suggestTimer);
    if (state.demo || !query.trim()) { hideSuggest(); return; }
    suggestTimer = setTimeout(async () => {
      try {
        const res = await api('/api/instrument?' + new URLSearchParams({ suggest: '1', market: active, q: query.trim() }).toString());
        if (!suggestList.isConnected || state.instrumentMarket !== active) return;
        const items = Array.isArray(res?.items) ? res.items : [];
        if (!items.length) { hideSuggest(); return; }
        suggestList.replaceChildren(...items.map(item => E('li', {role:'option'},
          E('button', {type:'button', onMouseDown: event => {
            event.preventDefault();
            state.instrumentQuery = item.symbol;
            input.value = item.symbol;
            hideSuggest();
            submitInstrumentSearch();
          }}, E('span', {}, item.name), E('small', {}, item.symbol)))));
        suggestList.hidden = false;
      } catch { hideSuggest(); }
    }, 180);
  };
  const form=E('form',{class:'instrument-form',onSubmit:event=>{
    event.preventDefault();
    hideSuggest();
    submitInstrumentSearch();
  }});
  const tabs=E('div',{class:'instrument-tabs',role:'group','aria-label':'조회 시장'},
    [['KR','국내 주식 현물'],['US','미국 주식·ETF'],['CRYPTO','코인 선물']].map(([id,label])=>
      E('button',{type:'button',class:`tab ${active===id?'active':''}`,
        'aria-pressed':String(active===id),
        onClick:()=>{
          if(state.instrumentLoading)return;
          state.instrumentMarket=id;state.instrumentQuery='';state.instrumentResult=null;renderView();
          document.querySelector('#instrument-symbol')?.focus();
        }},label)));
  const label=E('label',{for:'instrument-symbol'},
    active==='KR'?'종목명 또는 6자리 종목코드':active==='US'?'종목명 또는 티커':'코인명 또는 USDT 거래쌍');
  const input=E('input',{id:'instrument-symbol',type:'search',autocomplete:'off',
    maxlength:42,required:true,value:state.instrumentQuery,
    placeholder:active==='KR'?'삼성전자, KODEX 200 또는 005930':active==='US'?'엔비디아, SPY 또는 NVDA':'비트코인 또는 BTCUSDT',
    'aria-describedby':'instrument-hint',
    onInput:event=>{ state.instrumentQuery=event.target.value; loadSuggest(event.target.value); },
    onBlur:()=>{ setTimeout(hideSuggest, 150); }});
  const action=E('button',{id:'instrument-submit-btn',type:'submit',class:'button primary',disabled:state.instrumentLoading},
    icon('search'),state.instrumentLoading?'조회 중...':'시세 조회');
  form.append(tabs,E('div',{class:'instrument-search-row'},E('div',{class:'instrument-input-wrap'},label,input,suggestList),
    action),E('p',{id:'instrument-hint',class:'tiny muted'},active==='KR'
    ?'코스피·코스닥 개별 주식·ETF의 현물 시세와 일봉 차트를 확인합니다.'
    :active==='US'?'미국 주식·ETF를 종목명이나 티커로 조회합니다 (선물 우선, 미지원 시 KIS 현물).'
    :'코인 이름이나 티커로 USDT 선물을 찾습니다.'));
  const samples=E('div',{class:'instrument-samples'},E('span',{class:'tiny muted'},'빠른 조회'),
    searchSamples[active].map(([name,code])=>
      E('button',{type:'button',class:'instrument-sample',disabled:state.instrumentLoading,
        onClick:()=>{
          state.instrumentQuery=code;
          input.value=code;
          hideSuggest();
          submitInstrumentSearch();
        }},name,E('span',{class:'muted'},code))));
  const recentForMarket = state.recentSearches.filter(x => x.market === active);
  const recentBar = recentForMarket.length
    ? E('div', {class:'instrument-samples instrument-recent'}, E('span', {class:'tiny muted'}, '최근 검색'),
      recentForMarket.map(item => E('button', {type:'button', class:'instrument-sample', disabled: state.instrumentLoading,
        onClick: () => { state.instrumentQuery = item.symbol; input.value = item.symbol; hideSuggest(); submitInstrumentSearch(); }},
        item.name, item.name !== item.symbol ? E('span', {class:'muted'}, item.symbol) : null)))
    : null;
  const result=state.instrumentResult;
  const resultSlot = E('div', {id:'instrument-result-slot'});
  if(state.instrumentLoading) resultSlot.append(E('div',{class:'instrument-search-feedback','aria-live':'polite'},'해당 거래소 시세를 확인하는 중입니다.'));
  else if(result) resultSlot.append(instrumentQuoteResult(result));
  else resultSlot.append(E('div',{class:'instrument-search-feedback','aria-live':'polite'},
    '종목을 선택하거나 검색어를 입력해 시세를 확인해 보세요.'));
  return E('section',{class:'panel instrument-search-panel'},
    panelHead('개별 종목 검색','국내 현물 및 해외 주식·선물 시세',null,'search'),
    form,samples,recentBar,resultSlot);
}
function dataState() {
  if (state.demo) return E('span', {class: 'data-state partial'}, E('i', {class: 'dot'}), 'EXAMPLE');
  const quotes = state.market?.quotes ? normalizedQuotes() : [];
  const good = quotes.filter(isHealthyObservation);
  const delayed = quotes.filter(isOutdatedObservation);
  const missing = quotes.filter(q => !Number.isFinite(q.value));
  const complete = quotes.length > 0 && good.length === quotes.length;
  const summary = quotes.length ? `지표 ${good.length}/${quotes.length} 정상 수신` : '데이터 연결 필요';
  const issues = [...new Set([...missing, ...delayed].map(q => q.name).filter(Boolean))];
  const explanation = issues.length
    ? `수신 확인 필요: ${issues.slice(0, 4).join(', ')}${issues.length > 4 ? ` 외 ${issues.length - 4}개` : ''}`
    : '모든 지표의 최신 유효 관측값을 수신했습니다.';
  return E('button', {type: 'button', class: `data-state data-state-action ${complete ? 'live' : good.length ? 'partial' : ''}`,
    title: `${summary} · ${explanation} · 클릭하면 공급원별 수신 현황으로 이동합니다.`,
    'aria-label': `${summary}. 데이터 연결 현황 보기`,
    onClick: () => navigate('sources')}, E('i', {class: 'dot'}), summary);
}
function refreshDataState() {
  const status = document.querySelector('.data-state-action');
  if (status !== document.activeElement) status?.replaceWith(dataState());
}

async function refreshCurrent() {
  if (state.demo) { renderView(); return; }
  if (['users', 'activity'].includes(state.view)) { await loadAdmin(state.view); return; }
  const loadLatestMarket = async () => {
    if (state.user?.role === 'admin') {
      const generation = state.sessionGeneration;
      const data = await api('/api/admin/refresh', { method: 'POST', body: {} });
      if (generation === state.sessionGeneration && state.user && !state.demo) {
        state.market = {...defaultMarket(), ...data, briefing: data.briefing || state.market?.briefing || null};
        refreshKoreaChart?.();
      }
    } else await loadMarket();
  };
  if (state.view === 'calendar') await loadCalendar();
  else if (state.view === 'overview') await Promise.all([loadLatestMarket(), loadCalendar(), loadFutures(), autoRefreshKorea()]);
  else if (state.view === 'markets') await Promise.all([loadLatestMarket(), loadFutures(), autoRefreshKorea()]);
  else await loadLatestMarket();
  renderView();
  refreshWatchlistUI();
}
async function copyBriefingText() {
  const briefing = state.demo ? null : state.market?.briefing;
  const title = briefing?.insight?.title || (state.demo ? '코스피·코스닥 동반 상승' : briefing?.headline) || '마켓데스크 오늘의 브리핑';
  const summary = briefing?.insight?.summary || (state.demo ? state.market?.summary?.points?.[0] : '') || '';
  const watch = briefing?.insight?.watch ? `관전 포인트: ${briefing.insight.watch}` : '';
  const lines = [
    `[마켓데스크 브리핑${briefing?.session ? ` · ${briefing.session}` : ''}]`,
    title,
    summary,
    watch,
  ].filter(Boolean).join('\n');
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(lines);
      toast('브리핑 요약을 클립보드에 복사했습니다.');
    } else {
      toast('이 브라우저에서는 자동 복사를 지원하지 않습니다.', true);
    }
  } catch {
    toast('클립보드 복사에 실패했습니다.', true);
  }
}
function renderBrief(expanded = false) {
  const briefing = state.demo ? null : state.market?.briefing;
  const items = briefing?.items || [];
  const insight = briefing?.insight;
  const title = insight?.title || (state.demo ? '코스피·코스닥 동반 상승' : briefing?.headline)
    || '한국 증시 브리핑을 불러오는 중입니다';
  const summary = insight?.summary || (state.demo ? state.market?.summary?.points?.[0] : null);
  const points = briefing?.points || [];
  return E('details', {class: 'panel brief-panel', id: 'desk-brief', open: expanded || null,
    'data-brief-generation': briefing?.generatedAt || ''},
    E('summary', {class: 'brief-summary'},
      E('span', {class: 'brief-label'}, icon('brief'), '오늘의 브리핑 · 한국 증시', state.demo ? badge('예시', 'amber') : null),
      E('span', {class: 'brief-copy', 'aria-live': 'polite'},
        E('span', {class: 'brief-headline'}, title),
        briefing?.previousSession ? E('span', {class: 'brief-reference'}, briefing.session) : null,
        summary ? E('span', {class: 'brief-narrative'}, summary) : null,
        insight?.watch ? E('span', {class: 'brief-watch'}, E('strong', {}, '관전 포인트'), insight.watch) : null),
      E('span', {class: 'brief-more'}, E('span', {class: 'brief-more-closed'}, '근거·상세 보기'),
        E('span', {class: 'brief-more-open'}, '상세 접기'), icon('down'))),
    E('div', {class: 'brief-details'},
      E('div', {class: 'brief-content', hidden: !items.length && !points.length && !briefing?.missing?.length || null},
        E('h2', {}, '브리핑 근거'),
        points.map(point => E('p', {class: 'brief-context'}, point)),
        items.length ? E('ul', {class: 'brief-points'}, items.map(item => E('li', {},
            E('strong', {}, `${item.name} ${formatValue(item)} ${item.unit || ''}`),
            !Number.isFinite(item.change) || /^kr_(foreign|pension)_/.test(item.id) ? null
              : E('span', {class: changeClass(item.change)}, ` ${formatChange(item)}`)))) : null,
        briefing?.missing?.length ? E('p', {class: 'tiny muted'}, `자료 미수신 · ${briefing.missing.join(' · ')}`) : null),
      E('div', {class: 'brief-footer'},
        E('div', {class: 'brief-actions'},
          E('button', {type: 'button', class: 'text-button', onClick: copyBriefingText}, icon('copy'), '브리핑 복사')),
        E('button', {type: 'button', class: 'text-button', onClick: () => navigate('outlooks')}, '한국 증시 영향·전망', icon('chevron')))));
}
function updateBriefing() {
  const brief = document.querySelector('#desk-brief');
  if (!brief) return;
  const next = renderBrief(brief.hasAttribute('open'));
  if (brief.dataset.briefGeneration !== next.dataset.briefGeneration) {
    brief.dataset.briefGeneration = next.dataset.briefGeneration;
    for (const selector of ['.brief-copy', '.brief-content']) {
      brief.querySelector(selector).replaceWith(next.querySelector(selector));
    }
  }
}
function renderBacktest(review) {
  const outer = E('div', {class:'source-cards'});
  for (const [name,item] of [['KOSPI',review.kospi],['KOSDAQ',review.kosdaq]]) {
    const body = E('div',{class:'source-body'});
    body.append(E('h3',{class:'source-name'}, name));
    body.append(E('p',{class:'source-description'},item.agreementRate===null
      ? `표본 부족 · ${item.classifiedDays}/${review.minimumClassifiedDays}거래일`
      : `일치율 ${item.agreementRate}% · ${item.classifiedDays}거래일`));
    outer.append(E('div',{class:'source-card'},body));
  }
  return outer;
}
function renderImpact() {
  const impact = state.demo ? null : state.market?.impact;
  const section = E('section', {class: 'panel', id: 'korea-impact'},
    panelHead('글로벌 → 한국 증시 영향', '', null, 'globe'));
  if (!impact) {
    section.append(empty(state.demo ? '영향 분석은 로그인 후 확인' : '글로벌 영향 분석 대기', '', 'chart'));
    return section;
  }
  const stateTone = text => /우호|긍정|완화/.test(String(text || '')) ? 'green' : /주의|부담|비우호|위험|약세/.test(String(text || '')) ? 'amber' : 'blue';
  const cards = [['KOSPI', impact.kospi], ['KOSDAQ', impact.kosdaq]].map(([name, item]) => {
    const pctWidth = Number.isFinite(item.strength) ? Math.max(8, Math.round(Math.abs(item.strength) * 100)) : 0;
    const gaugeClass = item.state === '우호' ? 'gain' : item.state === '부담' ? 'loss' : 'neutral';
    return E('div', {class: 'source-card'},
      E('div', {class: 'source-body'},
        E('h3', {class: 'source-name'}, name, badge(item.state, stateTone(item.state))),
        E('p', {class: 'tiny muted'}, `근거 ${item.available}/${item.total}개`),
        Number.isFinite(item.strength) ? E('div', {class: 'impact-gauge', 'aria-hidden': 'true'},
          E('div', {class: `impact-gauge-fill ${gaugeClass}`, style: `width:${pctWidth}%`})) : null,
        E('ul', {class: 'reason-list'}, item.drivers.slice(0, 4).map(driver =>
          E('li', {}, `${driver.text} · ${driver.stance}`)))));
  });
  section.append(E('div', {class: 'impact-index-grid'}, cards));
  const domestic = impact.domestic || {};
  const domesticItems = [
    ['코스피 지수', domestic.kospi],
    ['코스닥 지수', domestic.kosdaq],
    ['코스피 외국인 순매수', domestic.foreignKospi],
    ['코스닥 외국인 순매수', domestic.foreignKosdaq],
  ];
  section.append(E('div', {class: 'panel-foot'}, E('strong', {}, '국내 지수와 수급')));
  const domesticCards = domesticItems.map(([name, quote])=>E('div', {class: 'source-card'}, E('div', {class: 'source-body'},
    E('h3', {class: 'source-name'}, name),
    E('p', {class: 'source-description'}, quote ? `${formatValue(quote)} ${quote.unit || ''}` : '자료 대기',
      Number.isFinite(quote?.change) ? E('span', {class: changeClass(quote.change), title:'전일 대비'}, ` · ${formatChange(quote)}`) : null))));
  section.append(E('div', {class: 'impact-domestic-grid'}, domesticCards));

  if (impact.validation) {
    section.append(E('div', {class:'panel-foot'}, '과거 종가 방향 일치'), renderBacktest(impact.validation));
  }
  const themes = (impact.themes || []).map(theme =>
    E('div', {class: 'source-card'},
      E('div', {class: 'source-body'},
        E('h3', {class: 'source-name'}, theme.title, badge(theme.state, stateTone(theme.state))),
        E('p', {class: 'source-description'}, theme.reason),
        theme.evidence ? E('p', {class: 'tiny muted'}, theme.evidence) : null)));
  section.append(E('div', {class: 'impact-themes-grid'}, themes));
  return section;
}
function fxPlaceholder({id, name, code, amount}) {
  return {id, name, group: 'fx', unit: '원', fxCurrency: code, fxAmount: amount, value: null, status: 'missing'};
}
function fxQuote(currency, quotesById) {
  const quote = quotesById.get(currency.id);
  return quote?.fxCurrency || state.demo && quote
    ? {...fxPlaceholder(currency), ...quote} : fxPlaceholder(currency);
}
function fxAmountLabel({code, amount}) {
  return `${amount.toLocaleString('ko-KR')} ${code}`;
}
function renderFxCalculator(quotes) {
  const select = E('select', {'aria-label': '환산할 통화 선택', onChange: event => { state.fxCalcCode = event.target.value; updateCalc(); }},
    fxCurrencies.map(c => E('option', {value: c.code, selected: c.code === state.fxCalcCode || null}, `${c.name} (${c.code})`)));
  const amountInput = E('input', {type: 'number', min: '0', step: 'any', value: state.fxCalcAmount, 'aria-label': '환산 금액 입력',
    onInput: event => { state.fxCalcAmount = event.target.value; updateCalc(); }});
  const resultBox = E('div', {class: 'fx-calc-result', role: 'status', 'aria-live': 'polite'});
  const dirLabel = E('span', {class: 'tiny muted'});
  const swapBtn = iconButton('swap', '원화·외화 방향 전환', () => { state.fxCalcReverse = !state.fxCalcReverse; updateCalc(); }, {class: 'icon-button fx-calc-swap'});
  function updateCalc() {
    const currency = fxCurrencies.find(c => c.code === state.fxCalcCode) || fxCurrencies[0];
    const q = quotes.get(currency.id);
    const num = Number(state.fxCalcAmount);
    dirLabel.textContent = state.fxCalcReverse ? `KRW → ${currency.code}` : `${currency.code} → KRW`;
    if (!q || !hasValue(q)) { resultBox.textContent = '환율 자료 대기'; return; }
    if (!Number.isFinite(num) || num < 0) { resultBox.textContent = '금액 입력'; return; }
    const krwPerUnit = Number(q.value) / (currency.amount || 1);
    if (state.fxCalcReverse) {
      const foreign = krwPerUnit > 0 ? num / krwPerUnit : 0;
      resultBox.textContent = `${foreign.toLocaleString('ko-KR', {maximumFractionDigits: 2})} ${currency.code}`;
    } else {
      const krw = num * krwPerUnit;
      resultBox.textContent = `${Math.round(krw).toLocaleString('ko-KR')} 원`;
    }
  }
  updateCalc();
  return E('div', {class: 'fx-calc'},
    E('div', {class: 'fx-calc-head'}, E('strong', {}, '간편 환율 계산기'), dirLabel),
    E('div', {class: 'fx-calc-grid'}, select, amountInput, swapBtn, resultBox));
}
function renderFxView() {
  const regions = ['전체', ...new Set(fxCurrencies.map(currency => currency.region))];
  const quotes = new Map(normalizedQuotes().map(quote => [quote.id, quote]));
  const list = E('div', {class: 'fx-list metric-sections'});
  const search = E('input', {type: 'search', value: state.fxSearch, placeholder: '베트남, 다낭, VND',
    'aria-label': '국가, 여행지 또는 통화 코드 검색', onInput: event => {
      state.fxSearch = event.target.value;
      showResults();
    }});
  const filters = E('div', {class: 'filter-list', role: 'group', 'aria-label': '여행 지역'});
  const filterButtons = regions.map(region => E('button', {type: 'button', class: 'filter-chip', onClick: () => {
    state.fxRegion = region;
    showResults();
  }}, region));
  filters.append(...filterButtons);
  function showResults() {
    const query = state.fxSearch.trim().toLowerCase().replace(/\s+/g, '');
    for (const [index, button] of filterButtons.entries()) {
      const pressed = regions[index] === state.fxRegion;
      button.setAttribute('aria-pressed', String(pressed));
      button.classList.toggle('active', pressed);
    }
    const visible = fxCurrencies.filter(currency => (state.fxRegion === '전체' || currency.region === state.fxRegion) &&
      `${currency.name} ${currency.code} ${currency.destinations}`.toLowerCase().replace(/\s+/g, '').includes(query));
    if (!visible.length) {
      list.replaceChildren(empty('검색 결과가 없습니다.', '지역 필터와 검색어를 확인하세요.', 'search'));
      return;
    }
    const sections = regions.slice(1).filter(region => visible.some(currency => currency.region === region));
    list.replaceChildren(...sections.map((region, index) => metricSection(String(index + 1).padStart(2, '0'),
      `fx-region-${index + 1}`, region, '', 'fx', visible.filter(currency => currency.region === region)
        .map(currency => fxQuote(currency, quotes)))));
  }
  showResults();
  return E('section', {class: 'panel fx-overview'},
    panelHead('국가·여행지별 원화 환율', '동일한 통화를 쓰는 여행지는 하나의 환율로 표시합니다.'),
    renderFxCalculator(quotes),
    E('div', {class: 'toolbar fx-toolbar'}, filters, E('div', {class: 'search-field'}, icon('search'), search)), list,
    E('p', {class: 'panel-foot'}, '일별 기준환율입니다. 현찰 환전이나 카드 결제 금액에는 수수료와 적용 환율이 반영됩니다.'));
}
function metricSection(number, id, title, subtitle, theme, quotes) {
  if (!quotes.length) return null;
  const observed=quotes.filter(quote=>hasValue(quote)).length;
  const time = theme === 'korea' && !state.demo ? marketObservation(quotes) : '';
  return E('section', {class:`metric-section metric-${theme}`, id,
    'aria-label':title},
    E('div', {class:'metric-section-heading'},
      E('span', {class:'metric-section-number','aria-hidden':'true'},number),
      E('div', {class:'metric-section-copy'},
        E('div',{class:'metric-title-row'},E('h3', {class:'metric-section-title'},title),
          time ? E('span',{class:'market-group-time'},time) : null),
        subtitle ? E('p', {class:'metric-section-description'},subtitle) : null),
      E('span', {class:'metric-section-coverage'},
        state.demo ? `예시 ${observed}개` : `수신 ${observed}/${quotes.length}`),
      id === 'metrics-crypto' ? B('코인 검색', openCoinSearch, 'small coin-search-button', 'search', {'data-coin-search':''}) : null,
      id === 'metrics-fx' ? E('button', {type: 'button', class: 'text-button fx-all-button', onClick: () => navigate('fx')}, `전체 ${fxCurrencies.length}개`, icon('chevron')) : null),
    E('div', {class:'market-grid'},quotes.map(quoteCard)));
}
function renderQuotes() {
  const allQuotes=normalizedQuotes();
  const take=predicate=>allQuotes.filter(predicate);
  const domestic = take(q=>q.group==='korea');
  const futures = take(q => q.group === 'futures');
  const rates = take(q => groupName(q.group) === '금리');
  const currencyQuotes = new Map(take(q => groupName(q.group) === '외환').map(quote => [quote.id, quote]));
  const featuredFx = featuredFxCodes.map(code => {
    const currency = fxById.get(`${code.toLowerCase()}krw`);
    return fxQuote(currency, currencyQuotes);
  });
  const commodities=take(q=>groupName(q.group)==='원자재');
  const crypto=take(q=>groupName(q.group)==='코인');
  const groups=[
    ['01','metrics-korea','한국 증시·수급','국내 현물 지수와 투자자 수급','korea',domestic],
    ['02','metrics-global','미국 지수선물','지수·ETF 연동 선물 호가','global',futures],
    ['03','metrics-macro','금리','미 국채와 한국 국고채 수익률','macro',rates],
    ['04','metrics-fx','원화 환율','원화 환산과 여행 환전을 위한 기준환율','fx',featuredFx],
    ['05','metrics-commodities','원자재 선물','WTI·브렌트유·금·은','commodities',commodities],
    ['06','metrics-crypto','코인 선물','비트코인·이더리움','crypto',crypto],
  ].filter(group=>group[5].length);
  const jump=E('nav',{class:'metric-jump','aria-label':'핵심 지표 주제 바로가기'},
    E('span',{class:'metric-jump-label'},'주제별 이동'),
    groups.map(([number,id,title])=>E('button',{type:'button',class:'metric-jump-button',
      onClick:()=>document.getElementById(id)?.scrollIntoView({behavior:'smooth',block:'start'})},
      E('span',{class:'metric-jump-number','aria-hidden':'true'},number),E('span',{},title))));
  const macroPulseIds = ['sox', 'vix', 'dxy', 'broadusd', 'sp500', 'nasdaq'];
  const rawById = new Map((state.market?.quotes || []).map(q => [q.id, q]));
  const pulseItems = macroPulseIds.map(id => rawById.get(id)).filter(q => q && hasValue(q));
  const pulseStrip = pulseItems.length ? E('div', {class: 'macro-pulse-strip', 'aria-label': '글로벌 매크로 참고 지표'},
    E('span', {class: 'tiny muted'}, '글로벌 현물·변동성'),
    pulseItems.map(q => E('button', {type: 'button', class: 'macro-pulse-chip',
      onClick: () => hasIndexChart(q) ? openIndexChart(q) : navigate('outlooks')},
      E('span', {}, q.name),
      E('strong', {}, formatValue(q)),
      Number.isFinite(q.change) ? E('span', {class: changeClass(q.change)}, formatChange(q)) : null))) : null;
  return E('section', {class:'panel quote-overview-panel'},
    panelHead('시장 지표', null,
      E('button',{type:'button',class:'text-button',onClick:()=>navigate('markets')},'전체 시장',icon('chevron'))),
    jump,
    E('div',{class:'metric-sections'},
      groups.map(([number,id,title,subtitle,theme,quotes])=>
        metricSection(number,id,title,subtitle,theme,quotes))),
    pulseStrip,
    E('div',{class:'panel-foot'},
      E('span',{class:'gain'},'● 상승·순매수'),'　',
      E('span',{class:'loss'},'● 하락·순매도'),
      '　수급은 순매수 금액을 표시합니다.'));
}
const CHART_INDEX_IDS = new Set(['kospi','kosdaq','us2y','us10y','kr3y','kr10y','sox','vix','sp500','nasdaq','dxy','broadusd']);
function hasIndexChart(quote) {
  const product = futuresById.get(quote?.id);
  return !state.demo && (product ? Object.keys(product.markets).length > 0
    : CHART_INDEX_IDS.has(quote?.id) || fxById.has(quote?.id));
}
function chartLabel(quote) { return fxById.has(quote.id) ? '일별 원화 환율' : futuresById.has(quote.id) ? '선물' : '과거 지수'; }
function quoteTimestamp(quote) {
  const value = quote.observedAt || quote.retrievedAt;
  if (!value) return '관측 시각 미제공';
  if (quote.timestampPrecision === 'book') return `${shortTime(value)} KST`;
  if (quote.timestampPrecision === 'provider_clock') return `${value} 기준`;
  if (quote.timestampPrecision === 'month') return `${String(value).slice(0, 7)} 기준`;
  if (quote.timestampPrecision === 'day') return `${String(value).slice(0, 10)} 기준`;
  if (quote.timestampPrecision === 'retrieval' || !quote.observedAt) return dateText(value);
  if (quote.timestampPrecision === 'window_end') return `${dateText(value)} KST 24시간 집계 종료`;
  return dateText(value);
}
function marketObservation(quotes) {
  const available = quotes.filter(q=>hasValue(q) && q.observedAt);
  const recent = available.filter(q=>q.status !== 'stale' && !q.savedFrom && !q.deploymentBackup);
  const visible = recent.length ? recent : available;
  const timed = visible.map(q=>q.observedAt).filter(date=>date.includes('T') && Number.isFinite(Date.parse(date)));
  if (timed.length) return `${shortTime(Math.max(...timed.map(Date.parse)))} KST`;
  const days = visible.map(q=>q.observedAt.slice(0,10)).sort();
  return days[0] === days.at(-1) ? days[0] || '' : `${days[0]}–${days.at(-1)}`;
}
function quoteStatus(quote, showFxDate = false) {
  if (quote.timestampPrecision === 'book') return ['실시간 호가', ''];
  if (showFxDate && fxById.has(quote.id) && quote.observedAt) {
    return [quote.observedAt.slice(0,10), quote.status === 'stale' ? 'saved' : ''];
  }
  const flow = isInvestorFlow(quote.id);
  if (flow && (quote.savedFrom || quote.status === 'stale')) return ['이전 집계', 'saved'];
  if (quote.savedFrom === 'cache') return ['최근 저장값', 'saved'];
  if (quote.savedFrom === 'build' || quote.deploymentBackup) return ['배포 저장값', 'saved'];
  if (quote.status === 'stale') return ['오래된 관측', 'saved'];
  if (quote.fallbackPeriod === '5min') return ['최근 5분봉 종가', 'saved'];
  if (quote.fallbackPeriod === 'D') return ['최근 일봉 종가', 'saved'];
  if (quote.status === 'monthly') return ['월간 평균', ''];
  if (quote.status === 'daily' && fxById.has(quote.id)) return ['일별 기준환율', ''];
  if (isKoreaIntraday(quote)) {
    if (!freshKoreaIntraday(quote)) return [flow ? '이전 집계' : '마지막 조회', 'saved'];
    return [flow ? '장중 집계' : '장중 조회', ''];
  }
  if (quote.status === 'daily') return [flow ? '일별 집계' : quote.group === 'equity' || ['kospi', 'kosdaq'].includes(quote.id) ? '일별 종가' : '일별', ''];
  if (quote.status === 'delayed') return ['지연 시세', 'saved'];
  return ['거래소 스냅샷', ''];
}
function quoteCard(quote) {
  const available = hasValue(quote);
  const currency = fxById.get(quote.id);
  const chartable = hasIndexChart(quote);
  const foreign = quote.id === 'kr_foreign_kospi' || quote.id === 'kr_foreign_kosdaq';
  const pension = quote.id === 'kr_pension_kospi' || quote.id === 'kr_pension_kosdaq';
  const flow = foreign || pension;
  const observed = quoteTimestamp(quote);
  const [statusLabel, statusTone] = quoteStatus(quote, true);
  const investor = pension ? '연기금' : '외국인';
  const changeText = Number.isFinite(quote.change) ? flowChange(quote)
    : flow ? Number(quote.value) < 0 ? `${investor} 순매도` : Number(quote.value) > 0 ? `${investor} 순매수` : `${investor} 순매수 0` : '—';
  const tone = changeClass(Number.isFinite(quote.change) || !flow ? quote.change : quote.value);
  const sharedKoreaTime = quote.group === 'korea' && statusTone !== 'saved';
  const value = formatValue(quote);
  return E('article', {class: `quote-card${chartable ? ' quote-card-clickable' : ''}${flow ? ' quote-card-flow' : ''}`,
    'data-quote-id':chartable ? quote.id : null,
    role: chartable ? 'button' : null,
    tabindex: chartable ? 0 : null,
    'aria-label': chartable ? `${quote.name} ${chartLabel(quote)} 차트 열기` : null,
    onClick: chartable ? () => openIndexChart(quote) : null,
    onKeydown: chartable ? event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openIndexChart(quote); }
    } : null,
    title: `${quote.name} · ${state.demo ? '체험용 예시 데이터' : available ? observed : '시세 확인 중'}`},
    E('div', {class: 'quote-top'}, E('h3', {class: 'quote-name'}, quote.name),
      E('span', {class: 'quote-top-actions'},
        E('button', {type: 'button', class: `watch-pin${isWatched(quote.id) ? ' pinned' : ''}`, 'data-watch-id': quote.id,
          'aria-pressed': String(isWatched(quote.id)), 'aria-label': `${quote.name} 관심종목 토글`,
          title: isWatched(quote.id) ? '관심종목 해제' : '관심종목 등록',
          onClick: event => { event.stopPropagation(); toggleWatch({ id: quote.id, name: quote.name, unit: quote.unit }); }}, icon('star')),
        chartable ? E('span', {class:'quote-drilldown','aria-hidden':'true'}, icon('chevron')) : null)),
    currency ? E('span', {class: 'fx-unit-label'}, `${fxAmountLabel(currency)} 기준`) : null,
    E('div', {class: 'quote-value-row' + (value.length >= 10 ? ' quote-value-row-long' : '')},
      E('span', {class: 'quote-value'}, value), E('span', {class: 'quote-unit'}, quote.unit || '')),
    E('div', {class: 'quote-bottom'}, !available ? E('span', {class: 'quote-missing'}, '시세 수신 대기')
      : E('span', {class: `quote-change ${tone}`, title:Number.isFinite(quote.change) ? '전일 대비' : null}, changeText),
      available && !state.demo && !sharedKoreaTime ? E('span', {class: `quote-status ${statusTone}`}, statusLabel) : null),
    state.demo || !available || currency || sharedKoreaTime ? null : E('div', {class: 'quote-provenance'},
      E('span', {}, quote.group === 'crypto' && quote.venue && quote.source ? `${observed} · ${quote.source}` : observed)));
}

let refreshFuturesChart = null;
let refreshKoreaChart = null;
function computeMa(series, period) {
  const out = [];
  let sum = 0;
  for (let i = 0; i < series.length; i++) {
    sum += series[i].value;
    if (i >= period) sum -= series[i - period].value;
    if (i >= period - 1) out.push({ i, value: sum / period });
  }
  return out;
}
const kstChartParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
function kstPartsOf(dateStr) {
  const raw = String(dateStr || '');
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/.test(raw)) return null;
  const ts = Date.parse(raw);
  if (!Number.isFinite(ts)) return null;
  const parts = Object.fromEntries(kstChartParts.formatToParts(ts).map(p => [p.type, p.value]));
  return {
    ymd: `${parts.year}-${parts.month}-${parts.day}`,
    md: `${parts.month}/${parts.day}`,
    hm: `${parts.hour === '24' ? '00' : parts.hour}:${parts.minute}`,
  };
}
function formatChartTimestamp(dateStr, intraday) {
  const raw = String(dateStr || '');
  const kst = kstPartsOf(raw);
  if (kst) return intraday ? `${kst.ymd} ${kst.hm} KST` : kst.ymd;
  if (intraday) {
    const m = raw.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
    if (m) return `${m[1]} ${m[2]}`;
  }
  return raw;
}
function formatCandleRange(dateStr, minutes) {
  const kst = kstPartsOf(dateStr);
  if (!kst || !Number.isFinite(minutes)) return null;
  const startMs = Date.parse(dateStr);
  if (!Number.isFinite(startMs)) return null;
  const endKst = kstPartsOf(new Date(startMs + minutes * 60_000).toISOString());
  return endKst ? `${kst.hm}~${endKst.hm}` : kst.hm;
}
function isFormingCandle(dateStr, minutes, nowMs) {
  if (!Number.isFinite(minutes) || !Number.isFinite(nowMs)) return false;
  const startMs = Date.parse(dateStr);
  return Number.isFinite(startMs) && nowMs >= startMs - 5000 && nowMs < startMs + minutes * 60_000;
}
function formatAxisTick(dateStr, intraday, timeframe, multiDay = false) {
  const raw = String(dateStr || '');
  if (intraday) {
    const kst = kstPartsOf(raw);
    if (kst) return multiDay ? `${kst.md} ${kst.hm}` : kst.hm;
    const match = raw.match(/[T ](\d{2}:\d{2})/);
    return match ? match[1] : raw.slice(-5);
  }
  if (timeframe === 'M' && raw.length >= 7) return raw.slice(2, 7).replace('-', '.');
  return raw.length >= 10 ? raw.slice(5, 10).replace('-', '/') : raw.slice(5);
}
function openIndexChart(quote) {
  const future = futuresById.get(quote.id);
  const currency = fxById.get(quote.id);
  const searchedStock = !future && !currency && Boolean(quote.chartable && quote.market && quote.symbol);
  const observationLabel = currency ? '기준환율' : future ? '마크 가격' : '종가';
  const domestic = ['kospi', 'kosdaq'].includes(quote.id);
  const hasOfficialCandles = q => domestic && q.provider === 'kis' && !!q.chartPeriods;
  showModal(`${quote.name} · ${future || searchedStock ? '캔들 차트' : currency ? '일별 원화 환율 차트' : '지수 차트'}`,
    future ? '마크 가격 캔들' : searchedStock ? `${quote.symbol} · KIS 일봉 OHLC` : currency ? `${fxAmountLabel(currency)}당 원화 · 일별 기준환율` : hasOfficialCandles(quote) ? '시가·고가·저가·종가' :
      '관측된 종가로 표시하는 추이 차트 · 실제 봉 시고저종 데이터 없음',
    body => {
      let chartQuote = quote;
      let retainedMinutes = false;
      let stockBars = null;
      let stockStatus = searchedStock ? 'loading' : null;
      const latestMinute = q => Date.parse(q.minuteCandles?.at(-1)?.date || '') || 0;
      const frequencies = future ? futuresPeriods : searchedStock ? [['D','일봉']] : [...(domestic ? minuteFrequencies : []), ['D','일봉'],['W','주봉'],['M','월봉']];
      const ranges = currency ? [['1m','1개월'],['3m','3개월'],['all','전체']] : [['1m','1개월'],['3m','3개월'],['1y','1년'],['all','전체']];
      const frequencyMenu = E('div',{class:'market-chart-ranges',role:'group','aria-label':'차트 봉 주기'});
      const periodMenu = E('div',{class:'market-chart-ranges market-chart-extent',role:'group','aria-label':'차트 조회 범위'});
      const toolsBar = E('div',{class:'market-chart-tools'});
      const maToggle = E('button',{type:'button',class:`market-chart-chip ${state.chartShowMa ? 'active' : ''}`,'aria-pressed':String(state.chartShowMa),
        onClick:()=>{ state.chartShowMa = !state.chartShowMa; maToggle.classList.toggle('active', state.chartShowMa); maToggle.setAttribute('aria-pressed', String(state.chartShowMa)); redraw(); }},
        '이동평균 (MA5/20)');
      const maLegend = E('span',{class:'market-chart-legend'},
        E('span',{},E('i',{style:'background:#f59e0b'}),'MA5'),
        E('span',{},E('i',{style:'background:#8b5cf6'}),'MA20'));
      toolsBar.append(E('div',{class:'market-chart-toggles'},maToggle), maLegend);
      const headline = E('div', {class:'market-chart-summary'});
      const plot = E('div', {class:'market-chart-container'});
      const foot = E('div', {class:'market-chart-footnote'});
      let activeTimeframe = future ? '5min' : 'D';
      let activePeriod = 'all';
      const futuresFrames = new Map();
      const futureLoads = new Set();
      async function loadStockChart() {
        try {
          const query = new URLSearchParams({ chart: '1', market: quote.market, symbol: quote.symbol });
          if (quote.exchange) query.set('exchange', quote.exchange);
          const result = await api(`/api/instrument?${query}`);
          stockBars = Array.isArray(result?.bars) ? result.bars : [];
          stockStatus = stockBars.length ? 'ready' : 'unavailable';
        } catch {
          stockBars = [];
          stockStatus = 'unavailable';
        }
        if (body.isConnected) redraw();
      }
      async function loadFuturesFrame() {
        const period = activeTimeframe;
        if (futureLoads.has(period) || !body.isConnected) return;
        futureLoads.add(period);
        try {
          const query = new URLSearchParams({id:quote.id, period});
          if (quote.venue) query.set('venue',quote.venue);
          const result = await api(`/api/futures?${query}`);
          const saved = futuresFrames.get(period);
          futuresFrames.set(period, !result.bars?.length && saved?.bars?.length && result.contract === saved.contract
            ? {...saved, status: 'stale'} : result);
        } catch {
          const saved = futuresFrames.get(period);
          futuresFrames.set(period, saved?.bars?.length ? {...saved, status: 'stale'} : {status: 'unavailable', bars: []});
        } finally {
          futureLoads.delete(period);
          if (activeTimeframe === period && body.isConnected) redraw();
        }
      }
      if (future) refreshFuturesChart = () => body.isConnected ? loadFuturesFrame() : (refreshFuturesChart = null);
      if (domestic) refreshKoreaChart = (failed = false) => {
        if (!body.isConnected) { refreshKoreaChart = null; return; }
        const latest = state.market?.quotes?.find(q => q.id === quote.id);
        if (failed || !latest || !hasValue(latest)) {
          retainedMinutes = latestMinute(chartQuote) > 0;
        } else {
          const savedBars = chartQuote.minuteCandles;
          retainedMinutes = latestMinute(latest) < latestMinute(chartQuote);
          chartQuote = retainedMinutes ? {...latest, minuteCandles:savedBars} : latest;
        }
        redraw();
      };
      const frequenciesButtons = frequencies.map(([value,label]) => E('button',{
        type:'button',class:'market-chart-range',onClick:()=>{activeTimeframe=value;redraw();if (future) loadFuturesFrame();}
      },label));
      const periodButtons = ranges.map(([value,label]) => E('button',{
        type:'button',class:'market-chart-range',onClick:()=>{activePeriod=value;redraw();}
      },label));
      frequencyMenu.append(...frequenciesButtons);
      periodMenu.append(...periodButtons);
      if (!currency && !searchedStock) body.append(frequencyMenu);
      body.append(periodMenu,toolsBar,headline,plot,foot);
      function redraw() {
        frequenciesButtons.forEach((button,i)=>{
          const selected=frequencies[i][0]===activeTimeframe;
          button.classList.toggle('active',selected);
          button.setAttribute('aria-pressed',String(selected));
        });
        periodButtons.forEach((button,i)=>{
          const selected=ranges[i][0]===activePeriod;
          button.classList.toggle('active',selected);
          button.setAttribute('aria-pressed',String(selected));
        });
        const minutes = intradayMinutes(activeTimeframe);
        const intraday = minutes !== null;
        periodMenu.hidden = intraday;
        const futureFrame = futuresFrames.get(activeTimeframe);
        const officialCandles = hasOfficialCandles(chartQuote);
        const all = future ? (futureFrame?.bars || []) : searchedStock ? (stockBars || []) : intraday ? aggregateIndexMinutes(chartQuote.minuteCandles, minutes) :
          officialCandles ? candleSeries(chartQuote.chartPeriods?.[activeTimeframe]) :
          chartFrequency(chartSeries(chartQuote.history),activeTimeframe);
        const series=intraday ? all : chartPeriod(all,activePeriod);
        const candleMode=Boolean(future) || searchedStock || intraday || officialCandles;
        const label=frequencies.find(x=>x[0]===activeTimeframe)?.[1]||'일봉';
        maLegend.hidden = !state.chartShowMa || series.length < 5;
        plot.replaceChildren();
        const change=chartPeriodChange(series);
        const last=series.at(-1);
        const changeText=change===null ? '기간 변동률 산출 불가' :
          `${change>0?'+':''}${change.toFixed(2)}% (첫 ${observationLabel} 대비)`;
        const obsIso = future ? (futureFrame?.observedAt || quote.observedAt || null) : null;
        const obsMs = obsIso ? Date.parse(obsIso) : Number.NaN;
        const lastForming = Boolean(last && intraday && future && isFormingCandle(last.date, minutes, obsMs));
        const lastRange = last && intraday ? formatCandleRange(last.date, minutes) : null;
        let lastDateText = '해당 주기의 관측값 없음';
        if (last) {
          if (intraday && lastForming && obsIso) {
            lastDateText = `${formatChartTimestamp(obsIso, true)} 기준 · ${label} (${lastRange} 진행 중)`;
          } else if (intraday && domestic && last.lastDate) {
            const actualStamp = formatChartTimestamp(last.lastDate, true);
            lastDateText = lastRange && minutes > 1 ? `${actualStamp} · ${label} (${lastRange})` : `${actualStamp} · ${label} ${observationLabel}`;
          } else {
            lastDateText = `${formatChartTimestamp(last.date, intraday)} · ${currency ? observationLabel : `${label} ${observationLabel}`}`;
          }
        }
        headline.replaceChildren(
          E('div',{},
            E('strong',{class:'market-chart-current'},last ?
              `${last.value.toLocaleString('ko-KR',{maximumFractionDigits:2})} ${quote.unit||'pt'}`:'—'),
            E('p',{class:'market-chart-date'},lastDateText)),
          E('span',{class:`market-chart-change ${changeClass(change)}`},changeText));
        if (!series.length || (!candleMode && series.length<2)) {
          plot.append(E('div',{class:'market-chart-empty'}, future ? (futureFrame ? '거래소에서 해당 주기의 마크 가격 봉을 기다리는 중입니다.' : '선물 봉을 불러오는 중입니다.') : searchedStock ? (stockStatus === 'loading' ? '일봉 차트를 불러오는 중입니다.' : '해당 종목의 일봉 차트 데이터를 확인하지 못했습니다.') : candleMode ?
            `${label} 자료 수신 대기` :
            `해당 기간의 ${observationLabel} 관측값이 2개 미만입니다.`));
        } else {
          const compact = (window.innerWidth || 1024) <= 600;
          const dims = compact ? {w:500,h:270,left:64,right:18,top:22,bottom:36} : {w:760,h:310,left:76,right:24,top:22,bottom:42};
          const width=dims.w-dims.left-dims.right,height=dims.h-dims.top-dims.bottom;
          const lows=series.map(p=>candleMode?p.low:p.value);
          const highs=series.map(p=>candleMode?p.high:p.value);
          const min=Math.min(...lows),max=Math.max(...highs);
          const padding=Math.max((max-min)*0.1,Math.abs(max)*0.002,0.01);
          const low=min-padding,high=max+padding;
          const xx=i=>dims.left+(series.length===1?width/2:i/(series.length-1)*width);
          const yy=value=>dims.top+(high-value)/(high-low)*height;
          const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
          svg.setAttribute('viewBox',`0 0 ${dims.w} ${dims.h}`);
          svg.setAttribute('role','img');
          const firstKst = intraday ? kstPartsOf(series[0].date) : null;
          const lastKst = intraday ? kstPartsOf(series.at(-1).date) : null;
          const multiDay = Boolean(intraday && firstKst && lastKst && firstKst.ymd !== lastKst.ymd);
          svg.setAttribute('aria-label',`${quote.name} ${label}: ${formatChartTimestamp(series[0].date, intraday)}부터 ${formatChartTimestamp(series.at(-1).date, intraday)}까지 ${future?'마크 가격 OHLC 봉':candleMode?'실제 OHLC 봉':`확인된 ${observationLabel} 추이`}`);
          svg.setAttribute('class',`market-chart-svg ${changeClass(change)}`);
          const draw=(tag,attributes={},content=null)=>{
            const node=document.createElementNS(svg.namespaceURI,tag);
            for(const [key,value] of Object.entries(attributes))node.setAttribute(key,String(value));
            if(content!==null)node.textContent=String(content);
            svg.append(node);
            return node;
          };
          for(let tick=0;tick<=4;tick++) {
            const value=low+(high-low)*tick/4,y=yy(value);
            draw('line',{x1:dims.left,x2:dims.w-dims.right,y1:y,y2:y,class:'market-chart-gridline'});
            draw('text',{x:dims.left-8,y:y+4,'text-anchor':'end',class:'market-chart-axis'},
              value.toLocaleString('ko-KR',{maximumFractionDigits:2}));
          }
          if (candleMode) {
            const bodyWidth=Math.max(2,Math.min(18,width/Math.max(series.length,1)*0.64));
            series.forEach((bar,i)=>{
              const x=xx(i),isUp=bar.close>=bar.open;
              const color=isUp?'market-candle-up':'market-candle-down';
              const yOpen=yy(bar.open),yClose=yy(bar.close);
              draw('line',{x1:x,x2:x,y1:yy(bar.high),y2:yy(bar.low),class:`market-chart-wick ${color}`});
              draw('rect',{x:x-bodyWidth/2,y:Math.min(yOpen,yClose),
                width:bodyWidth,height:Math.max(1.8,Math.abs(yOpen-yClose)),
                rx:0.6,class:`market-chart-body ${color}`});
            });
          } else {
            const path=series.map((bar,i)=>`${i?'L':'M'}${xx(i).toFixed(1)},${yy(bar.value).toFixed(1)}`).join(' ');
            draw('path',{d:path,class:'market-chart-path',fill:'none',
              'stroke-linecap':'round','stroke-linejoin':'round'});
          }
          if (state.chartShowMa) {
            for (const [period, cls] of [[5, 'market-chart-ma5'], [20, 'market-chart-ma20']]) {
              const ma = computeMa(series, period);
              if (ma.length >= 2) {
                const d = ma.map((p, idx) => `${idx ? 'L' : 'M'}${xx(p.i).toFixed(1)},${yy(p.value).toFixed(1)}`).join(' ');
                draw('path', {d, class: cls});
              }
            }
          }
          const labelIndices=series.length >= 5
            ? [0, Math.floor((series.length-1)*0.33), Math.floor((series.length-1)*0.66), series.length-1]
            : [0, Math.floor((series.length-1)/2), series.length-1];
          [...new Set(labelIndices)].forEach((i, idx, arr)=>{
            const isLastTick = idx === arr.length - 1;
            const tickDate = isLastTick && lastForming && obsIso ? obsIso
              : isLastTick && intraday && domestic && series[i].lastDate ? series[i].lastDate
              : series[i].date;
            draw('text',{x:xx(i),y:dims.h-10,
              'text-anchor':idx===0?'start':isLastTick?'end':'middle',
              class:'market-chart-axis'},formatAxisTick(tickDate, intraday, activeTimeframe, multiDay));
          });
          const vertical=draw('line',{class:'market-chart-crosshair'});
          const horizontal=draw('line',{class:'market-chart-crosshair-h'});
          const dot=draw('circle',{r:4,class:'market-chart-marker'});
          const tipGroup=draw('g',{class:'market-chart-tooltip'});
          const tipRect=document.createElementNS(svg.namespaceURI,'rect');
          tipRect.setAttribute('rx','6'); tipRect.setAttribute('height','22'); tipRect.setAttribute('class','market-chart-tooltip-bg');
          const tipText=document.createElementNS(svg.namespaceURI,'text');
          tipText.setAttribute('class','market-chart-tooltip-text');
          tipGroup.append(tipRect, tipText);
          const reading=E('div',{class:'market-chart-reading','aria-live':'polite'});
          const selector=E('input',{type:'range',class:'market-chart-scrubber',
            min:0,max:series.length-1,value:series.length-1,step:1,
            'aria-label':`${label} 날짜별 시세 확인`,
            onInput:event=>highlight(Number(event.target.value))});
          function formatPrice(value){return value.toLocaleString('ko-KR',{maximumFractionDigits:2});}
          function highlight(index){
            const i=Math.max(0,Math.min(series.length-1,index));
            const bar=series[i],x=xx(i),y=yy(bar.value);
            for(const [key,value] of Object.entries({x1:x,x2:x,y1:dims.top,y2:dims.h-dims.bottom}))vertical.setAttribute(key,String(value));
            for(const [key,value] of Object.entries({x1:dims.left,x2:dims.w-dims.right,y1:y,y2:y}))horizontal.setAttribute(key,String(value));
            dot.setAttribute('cx',String(x));dot.setAttribute('cy',String(y));
            const isLast = i === series.length - 1;
            const forming = Boolean(isLast && lastForming);
            const barRange = intraday ? formatCandleRange(bar.date, minutes) : null;
            const kstBar = intraday ? kstPartsOf(bar.date) : null;
            const tipTime = forming && obsIso
              ? `${formatAxisTick(obsIso, true, activeTimeframe, false)} (${barRange})`
              : formatAxisTick(bar.date, intraday, activeTimeframe, multiDay);
            const tipLabel = `${tipTime} · ${formatPrice(bar.value)}`;
            tipText.textContent = tipLabel;
            const tipW = Math.max(88, tipLabel.length * 6.8 + 16);
            const tipX = Math.max(dims.left, Math.min(dims.w - dims.right - tipW, x - tipW / 2));
            const tipY = Math.max(2, y - 30 < dims.top ? y + 10 : y - 30);
            tipRect.setAttribute('x', String(tipX)); tipRect.setAttribute('y', String(tipY)); tipRect.setAttribute('width', String(tipW));
            tipText.setAttribute('x', String(tipX + 8)); tipText.setAttribute('y', String(tipY + 15));
            const barStamp = forming && obsIso
              ? `${formatChartTimestamp(obsIso, true)} 기준 (${barRange} 봉 진행 중)`
              : intraday && kstBar && barRange
                ? `${kstBar.ymd} ${barRange} KST`
                : formatChartTimestamp(bar.date, intraday);
            reading.textContent=candleMode ?
              `${barStamp} · 시 ${formatPrice(bar.open)} / 고 ${formatPrice(bar.high)} / 저 ${formatPrice(bar.low)} / 종 ${formatPrice(bar.close)} ${quote.unit||'pt'}` :
              `${barStamp} · ${observationLabel} ${formatPrice(bar.value)} ${quote.unit||'pt'}`;
            selector.value=String(i);
            selector.setAttribute('aria-valuetext',reading.textContent);
          }
          svg.addEventListener('pointermove',event=>{
            const rect=svg.getBoundingClientRect();
            if(!rect.width)return;
            const x=(event.clientX-rect.left)/rect.width*dims.w;
            let best=0,distance=Infinity;
            series.forEach((bar,i)=>{const diff=Math.abs(xx(i)-x);if(diff<distance){best=i;distance=diff;}});
            highlight(best);
          });
          plot.append(svg,selector,reading);
          highlight(series.length-1);
        }
        foot.replaceChildren(
          future ? null : E('p',{},currency ? `${fxAmountLabel(currency)}당 원화` : searchedStock ? `${quote.symbol} · KIS 일봉 ${all.length}개` : candleMode ?
            `${label} ${all.length}개${intraday ? ' · 첫 봉과 마지막 봉은 일부 구간일 수 있습니다.' : ''}` :
            '주간·월간은 각 기간의 마지막 관측 종가입니다.'),
          (future ? futureFrame?.status === 'stale' : chartQuote.status === 'stale' || chartQuote.deploymentBackup || (intraday && retainedMinutes))
            ? E('p',{class:'market-chart-stale'},'최근 저장한 관측값입니다.') : null);
      }
      redraw();
      if (future) loadFuturesFrame();
      if (searchedStock) loadStockChart();
    },{className:'market-history-modal'});
}

function sparkline(quote) {
  const values = (Array.isArray(quote.history) ? quote.history : []).map(x => typeof x === 'number' ? x : Number(x.value ?? x.close)).filter(Number.isFinite);
  if (values.length < 2) return null;
  const low = Math.min(...values), high = Math.max(...values), spread = high - low || 1;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 80 26'); svg.setAttribute('class', `quote-spark ${changeClass(quote.change)}`); svg.setAttribute('aria-label', state.demo ? '예시 추이' : '관측 추이');
  const line = document.createElementNS(svg.namespaceURI, 'polyline');
  line.setAttribute('points', values.map((value, index) => `${(index / (values.length - 1) * 78 + 1).toFixed(2)},${(23 - (value - low) / spread * 19).toFixed(2)}`).join(' '));
  line.setAttribute('stroke', 'currentColor'); line.setAttribute('fill', 'none'); line.setAttribute('stroke-width', '1.5'); svg.append(line);
  return svg;
}
function groupName(group) {
  return ({rates: '금리', fx: '외환', energy: '원자재', metals: '원자재',
    korea: '한국시장', crypto: '코인', futures: '미국 선물'})[group] || group || '기타';
}
function renderSectors() {
  return renderFuturesPanel('us-sector-panel','미국 업종 ETF 선물',sectorFutures, state.market?.sectors || []);
}
function renderLeaders() {
  return renderFuturesPanel('us-stock-panel','미국 대표주 선물',stockFutures, state.market?.leaders || []);
}
function renderFuturesPanel(id, title, products, spotFallbacks = []) {
  const liveRows = futuresRows(products).filter(hasValue);
  const liveIds = new Set(liveRows.map(q => q.id));
  const fallbackBySymbol = new Map(spotFallbacks.filter(q => q && hasValue(q) && (q.symbol || q.id))
    .map(q => [String(q.symbol || q.id).toUpperCase(), q]));
  const extraRows = [];
  for (const product of products) {
    if (liveIds.has(product.id) || !product.symbol) continue;
    const spot = fallbackBySymbol.get(product.symbol.toUpperCase());
    if (spot) extraRows.push({...spot, id: product.id, name: product.liveName, symbol: product.symbol, isSpotFallback: true});
  }
  const rows = [...liveRows, ...extraRows];
  return E('section',{class:'panel futures-list-panel',id},
    panelHead(title, rows.length ? (extraRows.length ? '실시간 호가 · 현물 보완' : '실시간 호가 · USDT') : ''),
    rows.length ? E('ul',{class:'futures-list'}, rows.map(quote => {
      const product = futuresById.get(quote.id);
      const clickable = !quote.isSpotFallback && hasIndexChart(quote);
      return E('li',{}, E('button',{class:'futures-list-row',type:'button','data-quote-id':quote.id,
        'aria-label': clickable ? `${quote.name} 차트 열기` : `${quote.name} 시세`,
        onClick:()=>{ if (clickable) openIndexChart(quote); else if (product?.symbol) { state.instrumentMarket='US'; state.instrumentQuery=product.symbol; navigate('instrument'); submitInstrumentSearch(); } }},
      E('span',{class:'futures-list-name'},quote.name.replace(/ ETF$/,''),
        E('small',{},product.symbol)),
      E('span',{class:'futures-list-values'},E('strong',{class:'futures-list-price'},formatValue(quote)),
        Number.isFinite(quote.change) ? E('small',{class:changeClass(quote.change),title:'전일 대비'},formatChange(quote)) : null),
      icon('chevron')));
    })) : E('p',{class:'futures-list-empty'}, state.demo ? '체험 모드' : '호가 수신 대기'));
}
const horizons = [{id: 'day', label: '오늘', aliases: ['day', 'today', 'daily']}, {id: 'short', label: '2~3일', aliases: ['short', '2-3d', '2-3days']}, {id: 'week', label: '이번 주', aliases: ['week', 'weekly']}, {id: 'month', label: '1개월', aliases: ['month', 'monthly']}, {id: 'quarter', label: '3~6개월', aliases: ['quarter', '3-6m', 'medium']}];
function renderOutlook() {
  const active = horizons.find(x => x.id === state.horizon) || horizons[0];
  const outlook = (state.market?.outlooks || []).find(item => active.aliases.includes(item.horizon));
  const selectHorizon = id => { state.horizon = id; section.replaceWith(renderOutlook()); document.querySelector(`#tab-${id}`)?.focus(); };
  const section = E('section', {class: 'panel', id: 'outlook-panel'}, panelHead('한국시장 전망', '', state.demo ? badge('예시', 'amber') : null), E('div', {class: 'outlook-tabs', role: 'tablist', 'aria-label': '전망 기간'}, horizons.map((item, idx) => E('button', {
    type: 'button', class: `tab ${item.id === state.horizon ? 'active' : ''}`, role: 'tab',
    'aria-selected': item.id === state.horizon, tabindex: item.id === state.horizon ? 0 : -1,
    id: `tab-${item.id}`, 'aria-controls': 'outlook-content',
    onClick: () => selectHorizon(item.id),
    onKeydown: event => {
      if (event.key === 'ArrowRight') { event.preventDefault(); selectHorizon(horizons[(idx + 1) % horizons.length].id); }
      else if (event.key === 'ArrowLeft') { event.preventDefault(); selectHorizon(horizons[(idx - 1 + horizons.length) % horizons.length].id); }
      else if (event.key === 'Home') { event.preventDefault(); selectHorizon(horizons[0].id); }
      else if (event.key === 'End') { event.preventDefault(); selectHorizon(horizons[horizons.length - 1].id); }
    },
  }, item.label))));
  if (!outlook) {
    section.append(E('div', {id: 'outlook-content', role: 'tabpanel', 'aria-labelledby': `tab-${active.id}`}, empty(`${active.label} 전망 자료 대기`, '', 'chart')));
    return section;
  }
  section.append(E('div', {class: 'outlook-body', id: 'outlook-content', role: 'tabpanel', 'aria-labelledby': `tab-${active.id}`},
    E('h3', {class: 'outlook-headline'}, outlook.title),
    E('div', {class: 'outlook-markets'}, [['KOSPI',outlook.kospi], ['KOSDAQ',outlook.kosdaq]].map(([name, text])=>
      E('div', {class:'outlook-market'}, E('strong', {}, name), E('p', {}, text || '근거 부족')))),
    E('div', {class: 'outlook-reason-grid'},
      E('div', {class: 'outlook-reason-box'}, E('h3', {class: 'reason-title'}, E('i', {class: 'dot'}), '근거'), reasonList(outlook.evidence, '자료 대기')),
      E('div', {class: 'outlook-reason-box risk'}, E('h3', {class: 'reason-title risk'}, E('i', {class: 'dot'}), '변수'), reasonList(outlook.counter, '자료 대기'))),
    E('div', {class: 'invalidation'}, E('strong', {}, '판단 변경 조건'), E('span', {}, arrayText(outlook.invalidation) || '자료 대기')),
    outlook.confidence && !state.demo ? E('div', {class:'outlook-confidence'}, `근거 수준 · ${outlook.confidence}`) : null));
  return section;
}
function arrayText(value) { return Array.isArray(value) ? value.map(x => typeof x === 'string' ? x : x.text || x.title || '').join(' · ') : typeof value === 'string' ? value : ''; }
function reasonList(values, fallback) { const rows = Array.isArray(values) ? values : values ? [values] : []; return E('ul', {class: 'reason-list'}, (rows.length ? rows : [fallback]).map(value => E('li', {}, typeof value === 'string' ? value : value.text || value.title || ''))); }
const calendarProviderLabels = {
  bls: '미국 노동통계국 · CPI·고용·PPI·JOLTS',
  fed: '미국 연방준비제도 · FOMC',
};
const calendarRouteLabels = {
  primary: '공식 일정 수신', alternate: '공식 대체 일정', limited: '공식 회의 날짜만 확인',
  cache: '최근 저장 일정', build: '배포 시 저장한 일정', unavailable: '일정 조회 실패',
};
function renderCalendarProviders(providers) {
  const rows = providers || [];
  if (!rows.length) return null;
  return E('ul', {class: 'calendar-providers'}, rows.map(provider => {
    return E('li', {}, E('strong', {}, calendarProviderLabels[provider.id]),
      E('span', {}, provider.periods.map(period => {
        const checked = ['cache', 'build'].includes(period.route) && period.checkedAt ? ` (${dateText(period.checkedAt)} 확인)` : '';
        return `${period.month} ${calendarRouteLabels[period.route]}${checked}`;
      }).join(' · ')));
  }));
}
function eventCountdown(rawTime) {
  if (!rawTime) return null;
  const ts = /^\d{4}-\d{2}-\d{2}$/.test(String(rawTime)) ? Date.parse(`${rawTime}T00:00:00Z`) : Date.parse(rawTime);
  if (!Number.isFinite(ts)) return null;
  const diffHours = (ts - Date.now()) / 3600000;
  if (diffHours < 0) return null;
  if (diffHours < 24) return diffHours < 2 ? '곧 발표' : `${Math.ceil(diffHours)}시간 후`;
  const days = Math.floor(diffHours / 24);
  return days <= 14 ? `D-${days}` : null;
}
function renderEvents(compact = false) {
  const calendar = state.calendar;
  const rawEvents = (state.demo ? state.market?.events : calendar?.events) || [];
  const events = compact || !state.calendarImportance ? rawEvents
    : rawEvents.filter(item => (Number(item.importance) || (item.impact === 'high' ? 3 : 1)) >= state.calendarImportance);
  const section = E('section', {class: 'panel'}, panelHead(compact ? '다음으로 볼 이벤트' : '주요 경제 일정', state.demo ? '화면 체험용 예시' : compact ? '한국시간 · 가까운 발표 일정' : '앞으로 35일간 예정된 주요 미국 지표와 FOMC', compact ? E('button', {type: 'button', class: 'text-button', onClick: () => navigate('calendar')}, '전체 일정', icon('chevron')) : badge('한국 시간 KST')));
  if (!compact && rawEvents.length) {
    const filterBar = E('div', {class: 'toolbar'},
      E('div', {class: 'filter-list', role: 'group', 'aria-label': '중요도 필터'},
        [[0, '전체'], [3, '핵심 ★★★'], [2, '보통 이상 ★★']].map(([lvl, label]) =>
          E('button', {type: 'button', class: `filter-chip ${state.calendarImportance === lvl ? 'active' : ''}`,
            'aria-pressed': String(state.calendarImportance === lvl),
            onClick: () => { state.calendarImportance = lvl; renderView(); }}, label))));
    section.append(filterBar);
  }
  const providerStatus = state.demo || compact ? null : renderCalendarProviders(calendar?.providers);
  if (providerStatus) section.append(providerStatus);
  if (!events.length) {
    const message = !calendar ? '공식 일정을 불러오는 중입니다.' : rawEvents.length ? '선택한 중요도에 해당하는 일정이 없습니다.' : calendar.status === 'ready' ? '확인된 예정 일정이 없습니다.' : '예정 일정을 확인하지 못했습니다.';
    section.append(empty(message, '', 'calendar'));
  }
  else section.append(E('div', {class: 'event-list'}, (compact ? events.slice(0, 3) : events).map(item => {
    const rawTime = item.at || item.dateTime || item.datetime || item.startsAt || item.date;
    const dateOnly = item.date && !item.at;
    const actualTime = item.time || (dateOnly ? '시간 미정' : rawTime ? shortTime(rawTime) : '미정');
    const importance = Number(item.importance) || (item.impact === 'high' ? 3 : 1);
    const dayLabel = state.demo ? '가상 일정' : dateOnly ? `${item.date.slice(5).replace('-','/')} ET`
      : rawTime ? dateText(rawTime, {hour: undefined, minute: undefined}) : 'KST';
    const cd = state.demo ? null : eventCountdown(rawTime);
    return E('div', {class: 'event-row'}, E('div', {class: 'event-time'}, E('span', {}, actualTime), E('small', {}, dayLabel)), E('div', {class: 'event-country'}, item.country || item.region || 'GL'), E('div', {class: 'event-info'}, E('div', {class: 'event-name'}, item.name || item.title, cd ? E('span', {class: 'event-countdown'}, cd) : null), E('p', {class: 'event-description'}, item.description || item.note || ''), !state.demo && item.sourceUrl ? link(item.source, item.sourceUrl) : null, ['cache', 'build'].includes(item.route) ? E('small', {class: 'event-saved'}, calendarRouteLabels[item.route]) : null), E('div', {class: 'event-importance', 'aria-label': `중요도 ${Math.min(3, importance)}/3`}, [1, 2, 3].map(x => E('i', {class: x <= importance ? '' : 'dim'}))));
  })));
  if (!state.demo && calendar?.status === 'partial') section.append(E('div', {class: 'panel-foot'}, '일부 일정 확인 중'));
  return section;
}

function renderMarketTable() {
  const search = E('input', {type: 'search', placeholder: '지표 이름으로 검색', value: state.marketSearch, 'aria-label': '자산 검색', onInput: event => { state.marketSearch = event.target.value; renderMarketRows(); }});
  const groups = ['전체', ...new Set(normalizedQuotes().map(q => groupName(q.group)))];
  const filters = E('div', {class: 'filter-list'});
  groups.forEach(group => filters.append(E('button', {type: 'button', class: `filter-chip ${state.marketFilter === group ? 'active' : ''}`, onClick: () => { state.marketFilter = group; filters.querySelectorAll('button').forEach(node => node.classList.toggle('active', node.textContent === group)); renderMarketRows(); }}, group)));
  const panel = E('section', {class: 'panel'}, panelHead('자산별 전체 시세'),
    E('div', {class: 'toolbar'}, filters, E('div', {class: 'search-field'}, icon('search'), search)),
    E('div', {class: 'table-wrap'}, E('table', {class:'market-prices-table'}, E('caption', {class: 'sr-only'}, '자산별 시세와 전일 대비'),
      E('thead', {}, E('tr', {}, E('th', {}, '지표'), E('th', {class: 'num'}, '최근 관측값'),
        E('th', {class: 'num'}, '전일 대비'))),
      E('tbody', {id: 'market-table-body'}))),
    E('div', {class: 'panel-foot'}, '수급은 순매수액 차이 · 선물은 직전 UTC 일봉 종가 대비 · 금리 1bp = 0.01%p'));
  queueMicrotask(renderMarketRows);
  return panel;
}
function renderMarketRows() {
  const tbody = document.querySelector('#market-table-body');
  if (!tbody) return;
  const rows = normalizedQuotes().filter(q => (state.marketFilter === '전체' || groupName(q.group) === state.marketFilter) && `${q.name || ''} ${q.fxCurrency || ''} ${fxById.get(q.id)?.destinations || ''}`.toLowerCase().includes(state.marketSearch.toLowerCase()));
  const order=['한국시장','미국 선물','금리','외환','원자재','코인'];
  const content=order.flatMap(name=>{
    const group=rows.filter(q=>groupName(q.group)===name);
    if (!group.length) return [];
    const time=state.demo ? '' : marketObservation(group);
    return [
      E('tr',{class:'market-table-section'},
        E('td',{colspan:3},
          E('div',{class:'market-table-section-inner'},
            E('strong',{},name),
            time ? E('span',{class:'market-group-time'},time) : null))),
      ...group.map(q=>{
        const available = hasValue(q);
        const currency = fxById.get(q.id);
        const previous = available && (q.status==='stale' || q.savedFrom || q.deploymentBackup);
        const comparable = available && Number.isFinite(q.change);
        return E('tr', {},
          E('td', {title:available && !state.demo ? quoteTimestamp(q) : null},
            E('strong', {class:'data-table-name'}, hasIndexChart(q)
              ? E('button', {type:'button',class:'market-table-chart-link',
                'aria-label':`${q.name} ${chartLabel(q)} 차트 열기`,onClick:()=>openIndexChart(q)},q.name,icon('chart'))
              : q.name),
            currency ? E('small', {}, `${fxAmountLabel(currency)} 기준`) : null,
            previous ? E('small',{class:'market-prior-value'},'이전 관측') : null),
          E('td',{class:'num mono'},E('span',{class:'market-table-value'},E('strong',{},formatValue(q)),
            E('small',{class:'market-table-unit'},q.unit||''))),
          E('td',{class:`num mono ${changeClass(q.change)}`,title:q.comparisonAt ? `${q.comparisonAt} 대비` : null},
            comparable ? flowChange(q) : '—'));
      }),
    ];
  });
  tbody.replaceChildren(...(content.length ? content : [
    E('tr', {}, E('td', {colspan:3}, E('div', {class:'empty-state'}, '검색 조건에 맞는 지표가 없습니다.'))),
  ]));
}
function failureLabel(code) {
  if (/^HTTP_429$/.test(code)) return '호출 제한(429)';
  if (/^HTTP_40[13]$/.test(code)) return '인증·접근 거부';
  if (/^HTTP_5\d\d$/.test(code)) return '공급자 서버 오류';
  if (/^HTTP_\d+$/.test(code)) return '공급자 응답 ' + code.slice(5);
  return ({
    timeout: '응답 시간 초과', dns_error: 'DNS 연결 오류',
    tls_error: '보안 연결 오류', outbound_denied: '외부 연결 거부',
    request_context: '요청 컨텍스트 오류', fetch_error: '요청 실패',
    invalid_json: '응답 형식 불일치', response_too_large: '응답 크기 초과',
    connection_lost: '연결 끊김',
  })[code] || '수신 오류';
}
function renderSources() {
  const sources = state.market?.sources || [];
  const quotes = normalizedQuotes();
  const good = quotes.filter(isHealthyObservation);
  const missing = quotes.filter(q => !hasValue(q));
  const outdated = quotes.filter(isOutdatedObservation);
  const panel = E('section', {class: 'panel'},
    panelHead('데이터 연결 현황', '설정 여부와 실제 수신, 오래된 값, API 장애를 구분합니다.',
      badge(state.demo ? '체험용 데이터' : `${good.length} / ${quotes.length} 지표 정상 수신`, state.demo ? 'amber' : 'blue')));
  if (!state.demo && state.market?.providerBudgetReached) {
    panel.append(E('div', {class: 'source-disclaimer'}, '무료 플랜의 외부 조회 한도에 도달했습니다. 핵심 지표와 대체 공급원을 먼저 조회했습니다.'));
  }
  if (sources.length) {
    panel.append(E('div', {class: 'source-cards'}, sources.map(source => {
      const details = [];
      if (source.expected != null) details.push(`정상 수신 ${source.received || 0}/${source.expected}`);
      if (source.stale) details.push(`오래된 값 ${source.stale}개`);
      if (source.monthly) details.push(`월간 평균 ${source.monthly}개`);
      if (source.backup) details.push(`백업 값 ${source.backup}개`);
      if (source.missing) details.push(`미수신 ${source.missing}개`);
      const errors = (source.failures || []).filter(x => x.count > 0)
        .map(x => `${failureLabel(x.code)} ${x.count}건`);
      return E('article', {class: 'source-card'},
        E('div', {class: 'source-icon'}, icon('source')),
        E('div', {class: 'source-body'},
          E('h3', {class: 'source-name'}, source.name || '데이터 공급자', badge(sourceStatus(source.status).label, sourceStatus(source.status).type)),
          E('p', {class: 'source-description'}, source.note || source.description || source.delay || '관측 기준을 확인하세요.'),
          details.length ? E('p', {class: 'source-description'}, details.join(' · ')) : null,
          errors.length ? E('p', {class: 'source-description'}, '요청 진단: ' + errors.join(' · ')) : null,
          source.url ? E('div', {class: 'source-description'}, link('공식 출처 확인', source.url)) : null));
    })));
  } else {
    panel.append(empty('시세 공급사 연결 상태를 확인할 수 없습니다.',
      '실제 수신 상태는 인증 후 시장 데이터를 조회해야 확인할 수 있습니다.'));
  }
  if (outdated.length && !state.demo) panel.append(E('div', {class: 'source-disclaimer'},
    E('strong', {}, '오래된 관측 또는 저장값'),
    E('p', {}, outdated.map(q => q.name).join(' · '))));
  if (missing.length && !state.demo) panel.append(E('div', {class: 'source-disclaimer'},
    E('strong', {}, '연결 또는 수신 확인이 필요한 항목'),
    E('p', {}, missing.map(q => q.name).join(' · '))));
  if (state.market?.asOf) panel.append(E('div', {class: 'panel-foot'}, `최근 갱신 ${dateText(state.market.asOf)}`));
  return panel;
}
function sourceStatus(status) {
  if (status === 'backup') return {label: '백업값만 존재', type: 'amber'};
  return ({
    connected: {label: '정상 수신', type: 'green'},
    partial: {label: '일부만 수신', type: 'amber'},
    stale: {label: '관측값 오래됨', type: 'amber'},
    live: {label: '정상 수신', type: 'green'},
    standby: {label: '대체 공급원 대기', type: ''},
    no_data: {label: '수신 실패 · 확인 필요', type: 'amber'},
    unconfigured: {label: '인증·설정 필요', type: ''},
    demo: {label: '예시 · 미연결', type: 'amber'},
  })[status] || {label: status || '상태 미제공', type: ''};
}

function adminTable(caption, headings, rows) {
  return E('div', {class:'table-wrap'}, E('table', {class:'admin-records-table', role:'table'},
    E('caption', {class:'sr-only'}, caption),
    E('thead', {role:'rowgroup'}, E('tr', {role:'row'}, headings.map(label=>E('th', {role:'columnheader', scope:'col'}, label)))),
    E('tbody', {role:'rowgroup'}, rows.map(row=>E('tr', {role:'row'}, row.map((value,index)=>
      E('td', {role:'cell', 'data-label':headings[index]}, value)))))));
}

function renderUsers() {
  const section = E('section', {class: 'panel'}, panelHead(state.demo ? '가상 회원 관리' : '회원 계정', state.demo ? '추가·수정 내용은 이 브라우저의 체험 상태에만 반영됩니다.' : 'PIN 계정과 초대 계정을 관리합니다.', B('회원 추가', () => userModal(), 'primary small', 'plus')));
  if (!state.users.length) { section.append(E('div', {class: 'admin-empty'}, state.loading ? '회원 목록을 불러오는 중입니다.' : '회원 목록을 새로고침해 주세요.')); return section; }
  section.append(adminTable('회원 계정 관리', ['이름 / 아이디', '권한', '계정 상태', '최근 접속', '관리'], state.users.map(user=>[
    E('div', {}, E('strong', {}, user.name), E('div', {class:'tiny muted'}, user.username)),
    badge(user.role === 'admin' ? '관리자' : user.pinLogin ? 'PIN 열람' : '회원', user.role === 'admin' ? 'blue' : ''),
    E('div', {}, E('span', {class:`status-dot ${user.disabled ? 'disabled' : ''}`},
      E('i', {class:'dot'}), user.disabled ? '이용 정지' : '이용 가능'),
      user.mustChangePassword ? E('div', {class:'tiny muted'}, '비밀번호 변경 필요') : null),
    E('span', {class:'tiny muted'}, state.demo ? '가상 접속' : user.lastSeen ? dateText(user.lastSeen) : '접속 기록 없음'),
    E('div', {class:'row-actions'}, B('수정', () => userModal(user), 'small'),
      B(user.disabled ? '이용 허용' : '이용 정지', () => userStatusModal(user), 'small', null,
        {disabled:user.id === state.user.id, title:user.id === state.user.id ? '내 계정은 이 화면에서 정지할 수 없습니다.' : ''})),
  ])));
  section.append(E('div', {class: 'panel-foot'}, state.demo ? '가상 계정에는 실제 비밀번호가 저장되지 않습니다.' : '계정을 정지하거나 비밀번호를 재설정하면 해당 계정의 기존 로그인 세션이 종료됩니다.'));
  return section;
}
function duration(value) {
  if (!Number.isFinite(Number(value))) return '—';
  const seconds = Math.max(0, Number(value));
  return seconds >= 3600 ? `${Math.floor(seconds / 3600)}시간 ${Math.floor(seconds % 3600 / 60)}분` : seconds >= 60 ? `${Math.floor(seconds / 60)}분 ${Math.floor(seconds % 60)}초` : `${Math.floor(seconds)}초`;
}
function renderActivity() {
  const activity = state.activity;
  const sessions = activity?.sessions || [];
  const totals = Array.isArray(activity?.totals) ? activity.totals : [];
  const prefix = state.demo ? '가상 ' : '';
  const onlineCount = activity?.online?.length ?? state.onlineCount;
  const summary = E('div', {class: 'summary-grid'}, statBox(`${prefix}현재 접속`, String(onlineCount), '회원 기준 · 여러 탭은 한 명'), statBox(`${prefix}기록된 세션`, activity ? String(sessions.length) : '—', '최근 로그인 기록 최대 500개'), statBox(`${prefix}활동 추정 시간`, totals.length ? duration(totals.reduce((sum, item) => sum + Number(item.activeSeconds || 0), 0)) : state.demo ? '34분' : '—', '회원별 중복 접속 시간 제외'));
  const note = E('div', {class: 'admin-note'}, state.demo ? '체험 모드 · 가상 접속 기록' : activity?.measurement || '화면 표시·최근 활동을 기준으로 집계한 이용 시간');
  const settings = E('section', {class: 'panel'}, panelHead('데스크 라운지 운영', '동시에 접속한 회원이 기준 인원 이상이면 대화할 수 있습니다.', null, 'chat'));
  const threshold = field('대화 가능한 최소 접속 인원', 'chatThreshold', {type: 'number', min: 1, max: 100, step: 1, value: state.threshold});
  const save = E('button', {type: 'submit', class: 'button primary small'}, state.demo ? '가상 설정 적용' : '설정 저장');
  settings.append(E('form', {class: 'settings-form', onSubmit: async event => {
    event.preventDefault();
    const value = Number(threshold.input.value);
    if (!Number.isInteger(value) || value < 1 || value > 100) { toast('접속 인원은 1~100명으로 입력해 주세요.', true); return; }
    await busy(save, async () => { if (!state.demo) await api('/api/admin/settings', {method: 'PATCH', body: {chatThreshold: value}}); state.threshold = value; renderChat(); toast(state.demo ? '가상 대화 기준이 이 브라우저에만 적용됐습니다.' : '대화 기준 인원을 저장했습니다.'); });
  }}, threshold.node, save));
  const sessionPanel = E('section', {class: 'panel'}, panelHead(`${prefix}로그인 세션`, '로그인·최근 확인·연결 시간과 활동 추정 시간을 구분합니다.', badge(state.demo ? '가상 기록' : '관리자 전용', state.demo ? 'amber' : 'blue')));
  if (!sessions.length) sessionPanel.append(E('div', {class: 'admin-empty'}, state.loading ? '접속 기록을 불러오는 중입니다.' : '표시할 접속 기록이 없습니다.'));
  else sessionPanel.append(adminTable('최근 로그인 세션 기록', ['회원', '로그인', '최근 확인', '연결 시간', '활동 추정', '상태'], sessions.map(session=>[
    E('div', {}, E('strong', {}, session.name || session.username), E('div', {class:'tiny muted'}, session.username||'')),
    E('time', {class:'tiny'}, state.demo ? '가상 로그인' : dateText(session.loginAt||session.createdAt)),
    E('time', {class:'tiny'}, state.demo ? '가상 접속' : dateText(session.lastSeen||session.lastSeenAt)),
    state.demo ? '18분' : duration(session.connectedSeconds),
    state.demo ? '11분 20초' : duration(session.activeSeconds),
    badge(state.demo ? '가상 접속 중' : session.logoutAt ? '종료' : '유효 세션', session.logoutAt ? '' : 'green'),
  ])));
  sessionPanel.append(E('div', {class: 'panel-foot'}, `접속 기록 보관: ${activity?.retentionDays?.activity ?? 90}일 · 대화 기록 보관: ${activity?.retentionDays?.chat ?? 30}일. 유효 세션은 현재 화면을 보고 있다는 의미와 다릅니다.`));
  const result = [summary, note, settings, sessionPanel];
  if (totals.length) result.push(E('section', {class:'panel'}, panelHead('회원별 누적 이용', '여러 탭·기기에서 겹친 시간을 한 번만 계산합니다.'),
    adminTable('회원별 누적 이용', ['회원', '로그인 횟수', '연결 시간', '활동 추정', '최근 확인'], totals.map(item=>[
      E('div', {}, E('strong', {}, item.name), E('div', {class:'tiny muted'}, item.username)),
      item.loginCount, duration(item.connectedSeconds), duration(item.activeSeconds),
      E('time', {class:'tiny'}, item.lastSeen ? dateText(item.lastSeen) : '기록 없음'),
    ]))));
  return result;
}
function statBox(label, value, caption) { return E('div', {class: 'stat-box'}, E('p', {class: 'stat-label'}, label), E('p', {class: 'stat-value'}, value), E('p', {class: 'stat-caption'}, caption)); }
async function loadAdmin(view) {
  if (state.demo) { renderView(); return; }
  const generation = state.sessionGeneration;
  state.loading = true; renderView();
  try {
    const data = await api(view === 'users' ? '/api/admin/users' : '/api/admin/activity');
    if (generation !== state.sessionGeneration) return;
    if (view === 'users') state.users = data.users || [];
    else state.activity = data;
  } catch (error) { toast(errorText(error), true); }
  finally { if (generation === state.sessionGeneration) { state.loading = false; if (state.view === view) renderView(); } }
}

let closeCurrentModal = null;
function showModal(title, description, build, options = {}) {
  closeCurrentModal?.();
  const root = document.querySelector('#modal-root');
  const previous = document.activeElement;
  const body = E('div', {class: 'modal-body'});
  const dialog = E('section', {class: `modal ${options.className || ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'modal-title'}, E('div', {class: 'modal-head'}, E('div', {}, E('h2', {id: 'modal-title'}, title), description ? E('p', {}, description) : null), options.required ? null : iconButton('close', '창 닫기', () => close())), body);
  const overlay = E('div', {class: 'modal-backdrop', onClick: event => { if (event.target === overlay && !options.required) close(); }, onKeydown: event => {
    if (event.key === 'Escape' && !options.required) close();
    if (event.key === 'Tab') { const focusable = [...dialog.querySelectorAll('button:not(:disabled),input:not(:disabled),select,textarea,a[href]')]; const first = focusable[0], last = focusable.at(-1); if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); } }
  }}, dialog);
  function close() { root.replaceChildren(); closeCurrentModal = null; document.body.style.overflow = ''; if (previous?.isConnected) previous.focus(); }
  closeCurrentModal = close;
  root.replaceChildren(overlay);
  document.body.style.overflow = 'hidden';
  build(body, close);
  queueMicrotask(() => dialog.querySelector('input,select,textarea,button')?.focus());
  return close;
}
function profileModal() {
  const credential = state.user.pinLogin ? 'PIN' : '비밀번호';
  showModal('내 계정', state.demo ? '가상 체험 계정입니다.' : state.user.pinLogin ? '가입 정보는 본인에게만 표시되며, PIN으로 변경을 확인합니다.' : '계정 정보를 확인하고 비밀번호를 변경할 수 있습니다.', (body, close) => {
    const info=E('div', {class: 'profile-info'},
      E('div', {}, E('span', {}, '닉네임 / 이름'), E('strong', {}, state.user.name)),
      E('div', {}, E('span', {}, '아이디'), E('strong', {}, state.user.username)),
      E('div', {}, E('span', {}, '권한'), E('strong', {}, state.user.role === 'admin' ? '관리자' : '회원')));
    if (state.user.pinLogin) info.append(
      E('div', {}, E('span', {}, '만 나이'), E('strong', {}, Number.isInteger(state.user.age) ? `${state.user.age}세` : '미등록')),
      E('div', {}, E('span', {}, '성별'), E('strong', {}, state.user.gender || '미등록')));
    body.append(info);
    if(state.user.pinLogin && !state.demo) body.append(B('나이·성별 수정',()=>{close();profileDetailsModal();},'full','info'));
    body.append(B(credential + ' 변경', () => { close(); passwordModal(); }, 'full', 'lock'),
      E('div', {class: 'modal-actions'}, B(state.demo ? '체험 종료' : '로그아웃', () => { close(); state.demo ? exitDemo() : logout(); }, 'danger', 'logout')));
  });
}
function profileDetailsModal() {
  if(!state.user?.pinLogin || state.demo)return;
  showModal('내 가입 정보', '나이와 성별을 수정하려면 현재 PIN을 입력해 주세요.',(body,close)=>{
    const age = field('만 나이', 'profileAge', {type: 'number', inputmode: 'numeric', min: 0, max: 120, step: 1,
      value: state.user.age ?? '', autocomplete: 'off'});
    const gender=E('select',{id:'profileGender',name:'profileGender',required:true},
      E('option',{value:'',disabled:true,selected:!state.user.gender},'성별 선택'),
      E('option',{value:'남',selected:state.user.gender==='남'},'남'),
      E('option',{value:'여',selected:state.user.gender==='여'},'여'));
    const pin=field('현재 PIN 4자리','profilePin',{type:'password',autocomplete:'current-password',required:true,...pinFields});
    const error=E('p',{class:'form-error',role:'alert'});
    const submit=E('button',{type:'submit',class:'button primary'},'정보 저장');
    body.append(E('form',{onSubmit:async event=>{
      event.preventDefault();error.textContent='';
      await busy(submit,async()=>{
        try{
          const data=await api('/api/profile',{method:'PATCH',body:{age: Number(age.input.value),gender:gender.value,pin:pin.input.value}});
          pin.input.value='';
          if(data.user)state.user={...state.user,...data.user};
          close();toast('가입 정보를 저장했습니다.');
        }catch(e){error.textContent=errorText(e);}
      });
    }},age.node,E('div',{class:'field'},E('label',{for:'profileGender'},'성별'),gender),
      pin.node,error,E('div',{class:'modal-actions'},B('취소',close),submit)));
  });
}
function passwordModal(required = false) {
  const pinLogin = state.user.pinLogin;
  const credential = pinLogin ? 'PIN' : '비밀번호';
  const newFields = pinLogin ? pinFields : {minlength: 10, maxlength: 128};
  showModal(required ? '비밀번호 변경이 필요합니다' : credential + ' 변경', required ? '임시 비밀번호를 본인만 아는 새 비밀번호로 바꾼 후 이용할 수 있습니다.' : state.demo ? '실제 비밀번호를 변경하지 않는 체험 기능입니다.' : '변경 후 새 ' + credential + '로 로그인할 수 있습니다.', (body, close) => {
    const current = field('현재 ' + credential, 'currentPassword', {type: 'password', autocomplete: 'current-password', maxlength: 128, ...(pinLogin ? pinFields : {})});
    const next = field('새 ' + credential, 'newPassword', {type: 'password', autocomplete: 'new-password', ...newFields, placeholder: pinLogin ? '숫자 4자리' : '10~128자의 비밀번호'});
    const confirm = field('새 ' + credential + ' 확인', 'confirmNewPassword', {type: 'password', autocomplete: 'new-password', ...newFields});
    const errorNode = E('p', {class: 'form-error', role: 'alert'});
    const submit = E('button', {type: 'submit', class: 'button primary'}, state.demo ? '가상 변경 체험' : credential + ' 변경');
    body.append(E('form', {onSubmit: async event => {
      event.preventDefault(); errorNode.textContent = '';
      if (next.input.value !== confirm.input.value) { errorNode.textContent = '새 ' + credential + ' 입력이 서로 다릅니다.'; return; }
      await busy(submit, async () => {
        try {
          if (!state.demo) await api('/api/password', {method: 'POST', body: {currentPassword: current.input.value, newPassword: next.input.value}});
          state.user.mustChangePassword = false;
          current.input.value = ''; next.input.value = ''; confirm.input.value = '';
          close();
          toast(state.demo ? '비밀번호 변경 흐름을 체험했습니다. 실제 비밀번호는 저장되지 않았습니다.' : credential + ' 변경을 완료했습니다.');
          if (!state.demo) { disconnect(); await loadDashboard(); }
        } catch (error) { errorNode.textContent = errorText(error); }
      });
    }}, state.demo ? E('p', {class: 'modal-notice'}, '가상의 문자열을 입력해 주세요. 실제 사용 중인 비밀번호는 입력하지 마세요.') : null, current.node, next.node, confirm.node, errorNode, E('div', {class: 'modal-actions'}, required ? B('로그아웃', () => { close(); logout(); }) : B('취소', close), submit)));
  }, {required});
}
function userModal(user = null) {
  showModal(user ? '회원 정보 수정' : '새 회원 추가', state.demo ? '가상 계정만 변경합니다. 실제 비밀번호를 입력하지 마세요.' : user?.pinLogin ? '표시 이름을 수정하거나 숫자 4자리 PIN을 재설정합니다.' : user ? '표시 이름을 수정하거나 임시 비밀번호를 새로 발급합니다.' : '추가한 회원에게 아이디와 임시 비밀번호를 안전하게 전달해 주세요.', (body, close) => {
    const name = field('표시 이름', 'memberName', {value: user?.name || '', maxlength: 50, autocomplete: 'off'});
    const username = field('아이디', 'memberUsername', {value: user?.username || '', pattern: '[a-zA-Z0-9._-]{3,40}', minlength: 3, maxlength: 40, placeholder: '영문·숫자·점·밑줄·하이픈 3~40자', autocomplete: 'off'});
    const password = field(user?.pinLogin ? 'PIN 재설정 (선택)' : user ? '임시 비밀번호 재설정 (선택)' : '임시 비밀번호', 'memberPassword', {type: 'password', autocomplete: 'new-password', minlength: 10, maxlength: 128, required: !user, placeholder: user ? '기존 값 유지 시 비워두세요' : '10~128자의 임시 비밀번호', ...(user?.pinLogin ? pinFields : {})});
    const own = user?.id === state.user.id;
    const role = E('select', {name: 'role', id: 'member-role'}, E('option', {value: 'member'}, '일반 회원'), E('option', {value: 'admin'}, '관리자'));
    const errorNode = E('p', {class: 'form-error', role: 'alert'});
    const submit = E('button', {type: 'submit', class: 'button primary'}, state.demo ? '가상 계정에 적용' : user ? '변경 저장' : '회원 추가');
    const form = E('form', {onSubmit: async event => {
      event.preventDefault(); errorNode.textContent = '';
      await busy(submit, async () => {
        try {
          const payload = {name: name.input.value.trim()};
          if (password.input.value && !own) payload.password = password.input.value;
          if (!user) Object.assign(payload, {username: username.input.value.trim(), role: role.value});
          if (state.demo) {
            if (!user && state.users.some(item => item.username === payload.username)) throw new Error('이미 사용하는 가상 아이디입니다.');
            const safe = {name: payload.name, ...(user ? {} : {username: payload.username, role: payload.role})};
            if (user) state.users = state.users.map(item => item.id === user.id ? {...item, ...safe, mustChangePassword: payload.password ? true : item.mustChangePassword} : item);
            else state.users.push({...safe, id: `demo-${crypto.randomUUID()}`, disabled: false, mustChangePassword: true});
          } else await api(user ? `/api/admin/users/${encodeURIComponent(user.id)}` : '/api/admin/users', {method: user ? 'PATCH' : 'POST', body: payload});
          password.input.value = '';
          if (own) state.user.name = payload.name;
          close(); await loadAdmin('users'); toast(state.demo ? '가상 회원 정보를 이 브라우저에만 반영했습니다.' : user ? '회원 정보를 변경했습니다.' : '회원을 추가했습니다.');
        } catch (error) { errorNode.textContent = errorText(error); }
      });
    }});
    form.append(name.node);
    if (!user) form.append(username.node, E('div', {class: 'field'}, E('label', {for: 'member-role'}, '권한'), role));
    if (!own) form.append(password.node);
    else form.append(E('p', {class: 'modal-notice'}, '내 비밀번호는 우측 상단 계정 메뉴에서 변경할 수 있습니다.'));
    form.append(errorNode, E('div', {class: 'modal-actions'}, B('취소', close), submit)); body.append(form);
  });
}
function userStatusModal(user) {
  showModal(user.disabled ? '계정 이용을 허용할까요?' : '계정 이용을 정지할까요?', `${user.name} (${user.username})${state.demo ? ' · 가상 계정' : ''}`, (body, close) => {
    body.append(E('p', {class: 'modal-notice'}, user.disabled ? '이 계정으로 다시 로그인할 수 있게 됩니다.' : '기존 로그인 세션이 종료되고 새 로그인이 차단됩니다. 이후 이용 허용으로 되돌릴 수 있습니다.'), E('div', {class: 'modal-actions'}, B('취소', close), B(user.disabled ? '이용 허용' : '이용 정지', event => busy(event.currentTarget, async () => {
      if (state.demo) { state.users = state.users.map(item => item.id === user.id ? {...item, disabled: !item.disabled} : item); if (!user.disabled) { state.online = state.online.filter(item => item.id !== user.id); state.onlineCount = state.online.length; } }
      else await api(`/api/admin/users/${encodeURIComponent(user.id)}`, {method: 'PATCH', body: {disabled: !user.disabled}});
      close(); await loadAdmin('users'); renderChat(); toast(state.demo ? '가상 계정 상태를 변경했습니다.' : '계정 상태를 변경했습니다.');
    }), user.disabled ? 'primary' : 'danger')));
  });
}

function chatMessageNode(message) {
  const isOwn = message.userId === state.user.id || message.id?.startsWith('demo-own-');
  const canDelete = !state.demo && state.user?.role === 'admin' && message.id && /^[a-f0-9-]{36}$/.test(message.id);
  return E('article', {class: `chat-message ${isOwn ? 'own' : ''}`, 'data-msg-id': message.id || ''},
    E('div', {class: 'avatar'}, String(message.name || '회원').slice(0, 1)),
    E('div', {class: 'chat-message-body'},
      E('div', {class: 'chat-message-header'},
        E('span', {}, message.name || '회원'),
        E('time', {datetime: message.createdAt || ''}, message.createdAt ? shortTime(message.createdAt) : '예시'),
        canDelete ? E('button', {type: 'button', class: 'chat-delete-btn', title: '메시지 삭제', 'aria-label': '메시지 삭제',
          onClick: async () => {
            try {
              await api(`/api/admin/messages/${encodeURIComponent(message.id)}`, { method: 'DELETE' });
              state.messages = state.messages.filter(m => m.id !== message.id);
              renderChat();
            } catch (error) { toast(errorText(error), true); }
          }}, '삭제') : null),
      E('p', {class: 'chat-text'}, message.text || '')));
}
function renderChat(forceScroll = false) {
  const panel = document.querySelector('#chat-panel');
  if (!panel || !state.user) return;
  const canChat = (state.demo || state.connected) && state.onlineCount >= state.threshold && !state.user.mustChangePassword;
  const status = state.demo ? `가상 접속 ${state.onlineCount}명` : state.connected ? `${state.onlineCount}명 접속 중` : '연결 대기';
  const count = document.querySelector('#chat-toggle-count');
  if (count) count.textContent = state.onlineCount;

  // Incremental update when chat panel is already mounted to preserve Korean IME composition & scroll position.
  const existingInput = panel.querySelector('#chat-input');
  const existingMessages = panel.querySelector('#chat-messages');
  if (existingInput && existingMessages) {
    const statusEl = panel.querySelector('.chat-status');
    if (statusEl) statusEl.replaceChildren(E('i', {class: 'dot'}), status);
    const avatarsEl = panel.querySelector('.online-avatars');
    if (avatarsEl) {
      avatarsEl.replaceChildren(
        ...state.online.slice(0, 4).map(user => E('span', {class: 'online-avatar', title: `${user.name}${user.active ? ' · 최근 활동' : ' · 대기'}`}, String(user.name || '?').slice(0, 1))),
        E('span', {class: 'online-names'}, state.onlineCount ? state.online.slice(0, 2).map(x => x.name).join(', ') + (state.onlineCount > 2 ? ` 외 ${state.onlineCount - 2}명` : '') : '함께 시장을 읽는 공간'));
    }
    const discNote = panel.querySelector('.disconnected-note');
    if (!state.demo && !state.connected) {
      if (!discNote) existingMessages.before(E('div', {class: 'disconnected-note'}, state.user.mustChangePassword ? '비밀번호 변경 후 대화방을 이용할 수 있습니다.' : '실시간 연결을 기다리고 있습니다. 연결 후 메시지를 보낼 수 있습니다.'));
    } else discNote?.remove();
    const nearBottom = forceScroll || (existingMessages.scrollHeight - existingMessages.scrollTop - existingMessages.clientHeight < 64);
    const prevTop = existingMessages.scrollTop;
    const recent = state.messages.slice(-100);
    if (!recent.length) {
      existingMessages.replaceChildren(E('div', {class: 'chat-empty'}, icon('chat'), E('p', {}, '오늘의 흐름, 함께 이야기해요.', E('br'), '첫 번째 메시지를 남겨보세요.')));
    } else {
      existingMessages.replaceChildren(...recent.map(chatMessageNode));
    }
    existingMessages.scrollTop = nearBottom ? existingMessages.scrollHeight : prevTop;
    existingInput.disabled = !canChat;
    existingInput.placeholder = canChat ? state.demo ? '가상 메시지를 남겨보세요' : '오늘의 시장을 이야기해보세요' : `${state.threshold}명 이상 접속하면 대화할 수 있어요`;
    const sendBtn = panel.querySelector('.chat-compose button[type="submit"]');
    if (sendBtn) sendBtn.disabled = !canChat;
    const help = panel.querySelector('.chat-compose-help');
    if (help) help.textContent = state.demo ? `예시 회원 ${state.threshold}명 이상일 때 활성화 · 현재 브라우저 전용` : `접속 ${state.threshold}명 이상일 때 활성화 · Enter 전송 · 최대 1,000자`;
    return;
  }

  panel.replaceChildren(E('div', {class: 'panel-head'}, E('div', {}, E('h2', {class: 'panel-title'}, icon('chat'), '데스크 라운지'), E('div', {class: 'chat-status'}, E('i', {class: 'dot'}), status)), E('div', {class: 'chat-header-meta'}, badge(state.demo ? '가상 대화' : 'MEMBERS', state.demo ? 'amber' : ''), iconButton('close', '대화방 닫기', () => toggleChat(false), {class: 'icon-button chat-close'}))), E('div', {class: 'online-avatars'}, state.online.slice(0, 4).map(user => E('span', {class: 'online-avatar', title: `${user.name}${user.active ? ' · 최근 활동' : ' · 대기'}`}, String(user.name || '?').slice(0, 1))), E('span', {class: 'online-names'}, state.onlineCount ? state.online.slice(0, 2).map(x => x.name).join(', ') + (state.onlineCount > 2 ? ` 외 ${state.onlineCount - 2}명` : '') : '함께 시장을 읽는 공간')));
  if (!state.demo && !state.connected) panel.append(E('div', {class: 'disconnected-note'}, state.user.mustChangePassword ? '비밀번호 변경 후 대화방을 이용할 수 있습니다.' : '실시간 연결을 기다리고 있습니다. 연결 후 메시지를 보낼 수 있습니다.'));
  const messages = E('div', {class: 'chat-messages', id: 'chat-messages', role: 'log', 'aria-live': 'polite', 'aria-label': state.demo ? '가상 대화 기록' : '회원 대화 기록'});
  if (!state.messages.length) messages.append(E('div', {class: 'chat-empty'}, icon('chat'), E('p', {}, '오늘의 흐름, 함께 이야기해요.', E('br'), '첫 번째 메시지를 남겨보세요.')));
  else state.messages.slice(-100).forEach(message => messages.append(chatMessageNode(message)));
  const textarea = E('textarea', {id: 'chat-input', 'aria-label': state.demo ? '가상 대화 입력' : '대화 메시지', placeholder: canChat ? state.demo ? '가상 메시지를 남겨보세요' : '오늘의 시장을 이야기해보세요' : `${state.threshold}명 이상 접속하면 대화할 수 있어요`, maxlength: 1000, rows: 1, disabled: !canChat, onInput: event => { state.chatDraft = event.target.value; }, onKeydown: event => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); sendChat(); } }});
  textarea.value = state.chatDraft;
  const form = E('form', {class: 'chat-compose', onSubmit: event => { event.preventDefault(); sendChat(); }}, E('div', {class: 'chat-compose-row'}, textarea, E('button', {type: 'submit', class: 'icon-button', 'aria-label': state.demo ? '가상 메시지 보내기' : '메시지 보내기', disabled: !canChat}, icon('send'))), E('p', {class: 'chat-compose-help'}, state.demo ? `예시 회원 ${state.threshold}명 이상일 때 활성화 · 현재 브라우저 전용` : `접속 ${state.threshold}명 이상일 때 활성화 · Enter 전송 · 최대 1,000자`));
  panel.append(messages, form);
  if (state.demo) panel.append(E('div', {class: 'chat-mode-label'}, '가상 대화 · 다른 사용자에게 전달되거나 서버에 저장되지 않습니다.'));
  messages.scrollTop = messages.scrollHeight;
}
function sendChat() {
  const text = state.chatDraft.trim();
  if (!text) return;
  if (state.onlineCount < state.threshold) { toast(`${state.threshold}명 이상 접속해야 대화할 수 있습니다.`, true); return; }
  if (state.demo) {
    state.messages.push({id: `demo-own-${crypto.randomUUID()}`, userId: state.user.id, name: state.user.name, text, createdAt: new Date().toISOString()});
    state.chatDraft = ''; const input = document.querySelector('#chat-input'); if (input) input.value = '';
    renderChat(true); return;
  }
  if (state.ws?.readyState !== WebSocket.OPEN) { toast('실시간 연결을 확인해 주세요.', true); return; }
  state.ws.send(JSON.stringify({type: 'chat', text}));
  state.chatDraft = ''; const input = document.querySelector('#chat-input'); if (input) input.value = '';
}
function heartbeat() {
  if (!state.demo && state.ws?.readyState === WebSocket.OPEN) state.ws.send(JSON.stringify({type: 'heartbeat', visible: !document.hidden, active: Date.now() - state.lastActivity < 300000}));
}
function connectChat() {
  if (!state.user || state.demo || state.user.pinLogin || state.user.mustChangePassword) return;
  if (state.ws && [WebSocket.CONNECTING, WebSocket.OPEN].includes(state.ws.readyState)) return;
  const generation = state.sessionGeneration;
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/api/ws`);
  state.ws = ws;
  ws.addEventListener('open', () => { if (generation !== state.sessionGeneration) { ws.close(); return; } state.connected = true; heartbeat(); renderChat(); });
  ws.addEventListener('message', event => {
    if (generation !== state.sessionGeneration) return;
    let data; try { data = JSON.parse(event.data); } catch { return; }
    if (data.type === 'state') { state.online = Array.isArray(data.online) ? data.online : []; state.onlineCount = Number.isFinite(data.count) ? data.count : state.online.length; state.threshold = Number.isInteger(data.threshold) ? data.threshold : state.threshold; if (Array.isArray(data.messages)) state.messages = data.messages; renderChat(); }
    if (data.type === 'message' && data.message) { if (!state.messages.some(item => item.id === data.message.id)) state.messages.push(data.message); renderChat(data.message.userId === state.user?.id); }
    if (data.type === 'message_deleted' && data.id) { state.messages = state.messages.filter(item => item.id !== data.id); renderChat(); }
    if (data.type === 'error' || data.error) toast(data.error || data.message || '메시지를 보내지 못했습니다.', true);
  });
  ws.addEventListener('close', event => {
    if (generation !== state.sessionGeneration || state.ws !== ws) return;
    state.connected = false; state.ws = null; state.online = []; state.onlineCount = 0; renderChat();
    if (event.code === 4001 || event.code === 1008) { expireSession(); return; }
    clearTimeout(state.reconnect); state.reconnect = setTimeout(connectChat, 7000);
  });
  ws.addEventListener('error', () => { state.connected = false; renderChat(); });
}
function disconnect() {
  clearTimeout(state.reconnect); state.reconnect = null;
  const ws = state.ws; state.ws = null; state.connected = false;
  if (ws) ws.close();
}
async function loadMarket() {
  const generation = state.sessionGeneration;
  const data = await api('/api/market');
  if (generation !== state.sessionGeneration || !state.user || state.demo) return;
  state.market = {...defaultMarket(), ...data, briefing: data.briefing || state.market?.briefing || null};
  refreshKoreaChart?.();
}
const futuresRequests = new Map();
async function loadFutures(scope) {
  if (!scope) return Promise.all([loadFutures('indices'),loadFutures('extended')]);
  if (!state.user || state.demo || state.user.mustChangePassword) return;
  const generation = state.sessionGeneration;
  if (futuresRequests.get(scope) === generation) return;
  futuresRequests.set(scope,generation);
  try {
    const data = await api(scope === 'indices' ? '/api/futures' : '/api/futures?scope=extended');
    if (generation === state.sessionGeneration) {
      state.futuresQuotes[scope] = Array.isArray(data.quotes) ? data.quotes : [];
      state.futuresIssue[scope] = data.reason;
    }
  } catch {
    if (generation === state.sessionGeneration) {
      state.futuresIssue[scope] = 'network';
      state.futuresQuotes[scope] ||= [];
    }
  } finally {
    if (futuresRequests.get(scope) === generation) futuresRequests.delete(scope);
  }
}
function replaceFuturesSection(current, next) {
  if (!current || !next) return;
  const active = document.activeElement;
  const focused = active && current.contains(active);
  const quoteId = focused ? active.closest('[data-quote-id]')?.dataset.quoteId : null;
  const coinSearch = focused && active.hasAttribute('data-coin-search');
  current.replaceWith(next);
  if (quoteId) [...next.querySelectorAll('[data-quote-id]')].find(card=>card.dataset.quoteId===quoteId)?.focus({preventScroll:true});
  if (coinSearch) next.querySelector('[data-coin-search]')?.focus({preventScroll:true});
}
async function autoRefreshFutures(scope = 'indices') {
  if (navigator.onLine === false || document.hidden || !state.user || state.demo || !['overview','markets'].includes(state.view)) return;
  const generation = state.sessionGeneration;
  await loadFutures(scope);
  if (generation !== state.sessionGeneration) return;
  if (state.view === 'overview') {
    const panel = renderQuotes();
    const sections = scope === 'indices' ? ['metrics-global'] : ['metrics-commodities','metrics-crypto'];
    for (const id of sections) {
      if (id === 'metrics-crypto' && document.querySelector('.coin-search-modal')) continue;
      replaceFuturesSection(document.getElementById(id),panel.querySelector('#'+id));
    }
  } else if (state.view === 'markets' && !document.querySelector('[role="dialog"]')) renderMarketRows();
  if (scope === 'extended' && ['overview','markets'].includes(state.view)) {
    replaceFuturesSection(document.getElementById('us-sector-panel'),renderSectors());
    replaceFuturesSection(document.getElementById('us-stock-panel'),renderLeaders());
  }
  refreshDataState();
  refreshWatchlistUI();
}
let koreaRequest = null;
async function autoRefreshKorea() {
  if (navigator.onLine === false || document.hidden || !state.user || state.demo || state.user.mustChangePassword
    || !['overview','markets'].includes(state.view) || !koreaOpen()) return;
  const generation = state.sessionGeneration;
  if (koreaRequest === generation) return;
  koreaRequest = generation;
  try {
    const data = await api('/api/korea');
    if (generation !== state.sessionGeneration) return;
    const current = new Map(state.koreaQuotes.map(quote=>[quote.id, quote]));
    for (const quote of data.quotes || []) current.set(quote.id, quote);
    state.koreaQuotes = [...current.values()];
  } catch { /* Keep the preceding observations until their age limit. */ }
  finally { if (koreaRequest === generation) koreaRequest = null; }
  if (generation !== state.sessionGeneration) return;
  if (state.view === 'overview') replaceFuturesSection(document.querySelector('#metrics-korea'),
    renderQuotes().querySelector('#metrics-korea'));
  if (state.view === 'markets' && !document.querySelector('[role="dialog"]')) renderMarketRows();
  refreshDataState();
  refreshWatchlistUI();
}
async function loadCalendar() {
  const generation = state.sessionGeneration;
  const data = await api('/api/calendar');
  if (generation === state.sessionGeneration && state.user && !state.demo) state.calendar = data;
}
async function loadDashboard() {
  const generation = state.sessionGeneration;
  const requests = [api('/api/market'), api('/api/calendar')];
  if (!state.user?.pinLogin) requests.push(api('/api/chat/history'), api('/api/settings'));
  autoRefreshFutures();
  autoRefreshFutures('extended');
  autoRefreshKorea();
  const results = await Promise.allSettled(requests);
  if (generation !== state.sessionGeneration || !state.user || state.demo) return;
  const [market, calendar, history, settings] = results;
  if (market.status === 'fulfilled') state.market = {...defaultMarket(), ...market.value};
  else { state.market = defaultMarket(); toast(`시황 조회: ${errorText(market.reason)}`, true); }
  state.calendar = calendar.status === 'fulfilled' ? calendar.value : {status: 'unavailable', events: []};
  if (history?.status === 'fulfilled') state.messages = history.value.messages || [];
  if (settings?.status === 'fulfilled' && Number.isInteger(settings.value.chatThreshold)) state.threshold = settings.value.chatThreshold;
  if (results.some(result => result.status === 'rejected' && result.reason.status === 401)) { await expireSession(); return; }
  renderView(); renderChat(); connectChat();
}
async function expireSession() {
  if (!state.user || state.demo) return;
  disconnect(); state.sessionGeneration++; state.user = null; state.messages = []; state.chatDraft = ''; state.online = []; state.onlineCount = 0;
  closeCurrentModal?.(); renderWelcome(); toast('로그인 세션이 종료됐습니다. 다시 로그인해 주세요.');
}
async function logout() {
  try { await api('/api/logout', {method: 'POST', body: {}}); }
  catch (error) { toast(errorText(error), true); return; }
  disconnect(); state.sessionGeneration++; state.user = null; state.messages = []; state.chatDraft = ''; state.online = []; state.onlineCount = 0;
  closeCurrentModal?.(); renderWelcome();
}
function exitDemo() {
  disconnect(); state.sessionGeneration++; state.demo = false; state.user = null; state.messages = []; state.chatDraft = ''; state.online = []; state.onlineCount = 0; state.users = []; state.activity = null; state.market = null; state.chatOpen = false;
  closeCurrentModal?.(); renderWelcome();
}
async function initialize() {
  if (location.protocol === 'file:') { enterDemo(); return; }
  const results = await Promise.allSettled([api('/api/status'), api('/api/me')]);
  state.status = results[0].status === 'fulfilled' ? results[0].value : {error: true};
  if (results[1].status === 'fulfilled' && results[1].value.user) {
    state.user = results[1].value.user; state.market = defaultMarket(); state.sessionGeneration++;
    const initialView = viewFromPath(location.pathname);
    const navItem = navigation.find(x => x.id === initialView);
    state.view = navItem && (!navItem.admin || state.user.role === 'admin') ? initialView : 'overview';
    renderDesk(); await loadDashboard();
    if (state.user?.mustChangePassword) passwordModal(true);
  } else renderWelcome(location.pathname === '/setup' && state.status.setupAvailable && !state.status.initialized ? 'setup' : 'pin');
  if (typeof navigator !== 'undefined' && navigator.serviceWorker && location.protocol !== 'file:') {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}
window.addEventListener('popstate', () => {
  if (!state.user || state.demo) return;
  const target = viewFromPath(location.pathname);
  if (target !== state.view) navigate(target, false);
});
document.addEventListener('visibilitychange', heartbeat);
['pointerdown', 'keydown', 'touchstart'].forEach(event => document.addEventListener(event, () => { state.lastActivity = Date.now(); }, {passive: true}));
document.addEventListener('keydown', event => { if (event.key === 'Escape') { if (state.chatOpen) toggleChat(false); if (state.menuOpen) toggleMenu(); } });
window.addEventListener('pagehide', () => { if (state.ws?.readyState === WebSocket.OPEN) state.ws.send(JSON.stringify({type: 'heartbeat', visible: false, active: false})); });
// Refresh the visible market cards every five minutes without resetting the page.
let marketAutoRefreshBusy=false;
async function autoRefreshMarket() {
  if (navigator.onLine === false || marketAutoRefreshBusy || document.hidden || !state.user || state.demo) return;
  if (!['overview','markets','outlooks'].includes(state.view)) return;
  marketAutoRefreshBusy=true;
  try {
    await loadMarket();
    if(state.view==='overview') {
      replaceFuturesSection(document.querySelector('.quote-overview-panel'), renderQuotes());
      updateBriefing();
      refreshOutlookPanel();
    } else if(state.view==='outlooks') {
      const impact = document.querySelector('#korea-impact');
      if (impact && !impact.contains(document.activeElement)) impact.replaceWith(renderImpact());
      refreshOutlookPanel();
    } else if(state.view==='markets') {
      // Patch rows only so the active search input is never destroyed mid-typing.
      if(!document.querySelector('[role="dialog"]')) {
        renderMarketRows();
        replaceFuturesSection(document.getElementById('us-sector-panel'), renderSectors());
        replaceFuturesSection(document.getElementById('us-stock-panel'), renderLeaders());
      }
    }
  } catch (_) { refreshKoreaChart?.(true); /* Keep the last observed data. */ }
  finally { refreshDataState(); refreshWatchlistUI(); marketAutoRefreshBusy=false; }
}
function refreshOutlookPanel() {
  const panel = document.querySelector('#outlook-panel');
  if (!panel) return;
  const active = document.activeElement;
  const focusedTab = panel.contains(active) && active.getAttribute('role') === 'tab' ? active.id : '';
  if (panel.contains(active) && !focusedTab) return;
  panel.replaceWith(renderOutlook());
  if (focusedTab) document.getElementById(focusedTab)?.focus({preventScroll: true});
}
document.addEventListener('visibilitychange', () => {
  if (state.view === 'outlooks' || (state.view === 'overview' && Date.now() >= Date.parse(state.market?.briefing?.nextUpdateAt))) autoRefreshMarket();
  if (!document.hidden) {
    autoRefreshFutures();
    autoRefreshFutures('extended');
    autoRefreshKorea();
  }
});
window.setInterval(autoRefreshMarket, 5*60*1000);
window.setInterval(autoRefreshKorea, koreaRefreshMs);
window.setInterval(autoRefreshFutures, FUTURES_REFRESH_MS);
window.setInterval(() => autoRefreshFutures('extended'), EXTENDED_FUTURES_REFRESH_MS);
window.setInterval(() => { if (!document.hidden) refreshFuturesChart?.(); },25000);
window.setInterval(() => { updateClock(); heartbeat(); }, 20000);
initialize().catch(error => { state.status = {error: true}; renderWelcome(); toast(errorText(error), true); });
