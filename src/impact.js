// Global-to-Korea overseas-market environment checklist.
// This is not a calibrated forecast, trading signal, or domestic fund-flow estimate.
import { latestUsSession, matchesUsClose, US_CASH_INDEXES } from './us-session.js';

const FACTORS = {
  kospi: [
    ['sox', 3, 1, '미국 반도체'], ['nasdaq', 2, 1, '나스닥 100'],
    ['sp500', 1, 1, 'S&P 500'], ['usdkrw', 2, -1, '달러/원'],
    ['us10y', 1, -1, '미 국채 10년'], ['vix', 1, -1, 'VIX'],
  ],
  kosdaq: [
    ['nasdaq', 3, 1, '나스닥 100'], ['sox', 2, 1, '미국 반도체'],
    ['usreal10y', 2, -1, '미 실질금리 10년'], ['vix', 2, -1, 'VIX'],
    ['usdkrw', 1, -1, '달러/원'], ['sp500', 1, 1, 'S&P 500'],
  ],
};
const STATUS_OK = new Set(['daily', 'delayed', 'live']);
const MAX_AGE_MS = 7 * 86400000;
const LABEL = { positive: '우호', negative: '부담', neutral: '중립' };
const THRESHOLDS = {
  equity: { deadband: 0.08, strong: 1.5 },
  fx: { deadband: 0.08, strong: 0.8 },
  rates: { deadband: 0.8, strong: 8.0 },
  risk: { deadband: 0.8, strong: 6.0 },
  energy: { deadband: 0.15, strong: 2.5 },
};
function valid(quote, now) {
  if (!quote || !STATUS_OK.has(quote.status) || quote.deploymentBackup) return false;
  if (typeof quote.value !== 'number' || !Number.isFinite(quote.value)) return false;
  if (typeof quote.change !== 'number' || !Number.isFinite(quote.change)) return false;
  const age = now - Date.parse(quote.observedAt);
  if (!Number.isFinite(age) || age < -5 * 60000 || age > MAX_AGE_MS) return false;
  return quote.changeUnit === (quote.group === 'rates' || quote.id === 'hyspread' ? 'bp' : '%');
}
function magnitudeFor(quote) {
  const abs = Math.abs(quote.change);
  const { deadband, strong } = THRESHOLDS[quote.group] || THRESHOLDS.equity;
  if (abs < deadband) return 0;
  if (abs >= strong) return 1.35;
  if (abs < strong * 0.4) return 0.65;
  return 1;
}
function direction(quote, inverse = false) {
  if (magnitudeFor(quote) === 0) return 'neutral';
  const sign = Math.sign(quote.change) * (inverse ? -1 : 1);
  return sign > 0 ? 'positive' : sign < 0 ? 'negative' : 'neutral';
}
function describe(quote, label) {
  const move = quote.change > 0 ? '상승' : quote.change < 0 ? '하락' : '보합';
  const amount = quote.change.toLocaleString('en-US', {maximumFractionDigits:2, signDisplay:'exceptZero'});
  return `${label} ${move} (${amount}${quote.changeUnit})`;
}
function marketImpact(name, factors, indexed, now) {
  const totalWeight = factors.reduce((sum, [, weight]) => sum + weight, 0);
  let validWeight = 0, score = 0;
  const drivers = [];
  for (const [id, weight, polarity, label] of factors) {
    const quote = indexed.get(id);
    if (!valid(quote, now)) continue;
    const magnitude = magnitudeFor(quote);
    const stance = direction(quote, polarity < 0);
    validWeight += weight;
    score += weight * magnitude * (stance === 'positive' ? 1 : stance === 'negative' ? -1 : 0);
    drivers.push({
      id, name: label, stance: LABEL[stance], weight, magnitude,
      text: describe(quote, label), observedAt: quote.observedAt,
      source: quote.source || null, changeBasis: quote.changeBasis || null,
    });
  }
  const coverage = Number((validWeight / totalWeight).toFixed(2));
  const rawStrength = validWeight ? score / validWeight : 0;
  const strength = Number(Math.max(-1, Math.min(1, rawStrength)).toFixed(3));
  const enough = drivers.length >= 3 && coverage >= 0.55;
  const state = !enough ? '판단 보류' : strength >= 0.3 ? '우호' : strength <= -0.3 ? '부담' : '혼재';
  return {
    name, state, strength, coverage, available: drivers.length, total: factors.length, drivers,
    summary: state === '판단 보류'
      ? '해외 지표 부족'
      : state === '혼재'
        ? '해외 지표 신호 혼재'
        : `${name}에 ${state === '우호' ? '우호적인' : '부담이 되는'} 해외 여건`,
  };
}
function theme(indexed, id, title, positive, negative, now, inverse = false) {
  const quote = indexed.get(id);
  if (!valid(quote, now)) return { title, state: '판단 보류', reason: '관측 자료 부족' };
  const stance = direction(quote, inverse);
  return {
    title, state: LABEL[stance],
    reason: stance === 'positive' ? positive : stance === 'negative' ? negative : '보합으로 영향 판단 유보',
    evidence: describe(quote, quote.name || quote.id), source: quote.source || null,
  };
}
// Domestic closes and net purchases are observed results, never forecast inputs.
function domesticQuote(quote, now) {
  if (!quote || !STATUS_OK.has(quote.status) || quote.deploymentBackup) return null;
  if (typeof quote.value !== 'number' || !Number.isFinite(quote.value)) return null;
  const age = now - Date.parse(quote.observedAt);
  if (!Number.isFinite(age) || age < -5 * 60000 || age > MAX_AGE_MS) return null;
  const expectedUnit = quote.id?.startsWith('kr_foreign_') ? '억원' : '%';
  if (quote.change !== null && quote.change !== undefined &&
      (typeof quote.change !== 'number' || !Number.isFinite(quote.change) || quote.changeUnit !== expectedUnit)) return null;
  return {
    id: quote.id, name: quote.name, value: quote.value, unit: quote.unit,
    change: quote.change ?? null, changeUnit: quote.changeUnit,
    changeBasis: quote.changeBasis || null, observedAt: quote.observedAt,
    source: quote.source || null, status: quote.status, timestampPrecision: quote.timestampPrecision,
    basis: quote.basis || null,
  };
}
export function buildImpact(market, now = Date.now()) {
  const session = latestUsSession(now);
  const indexed = new Map((Array.isArray(market?.quotes) ? market.quotes : [])
    .filter(quote => quote && typeof quote.id === 'string'
      && (!US_CASH_INDEXES.has(quote.id) || matchesUsClose(quote, session))).map(quote => [quote.id, quote]));
  const domestic = {
    kospi: domesticQuote(indexed.get('kospi'), now),
    kosdaq: domesticQuote(indexed.get('kosdaq'), now),
    foreignKospi: domesticQuote(indexed.get('kr_foreign_kospi'), now),
    foreignKosdaq: domesticQuote(indexed.get('kr_foreign_kosdaq'), now),
  };
  const kospi = marketImpact('코스피', FACTORS.kospi, indexed, now);
  const kosdaq = marketImpact('코스닥', FACTORS.kosdaq, indexed, now);
  const rate = valid(indexed.get('usreal10y'), now) ? 'usreal10y' : 'us10y';
  const themes = [
    theme(indexed, 'sox', '반도체·수출주',
      '미국 반도체 강세는 국내 관련 업종의 외부 투자심리에 우호적일 수 있습니다.',
      '미국 반도체 약세는 국내 관련 업종의 외부 투자심리에 부담일 수 있습니다.', now),
    theme(indexed, rate, '성장주·할인율',
      '미국 금리 하락은 성장주 가치평가 부담을 완화할 가능성이 있습니다.',
      '미국 금리 상승은 성장주 가치평가 부담을 키울 가능성이 있습니다.', now, true),
    theme(indexed, 'usdkrw', '원화·외국인 수급 환경',
      '원화 강세는 외국인 투자심리에 우호적인 여건입니다.',
      '원화 약세는 외국인 투자심리에 부담이 될 수 있습니다.', now, true),
    theme(indexed, 'wti', '에너지·원가',
      '유가 하락은 에너지 수입 비용에 우호적일 수 있으나 업종 영향은 기업별로 다릅니다.',
      '유가 상승은 에너지 수입 비용에 부담일 수 있으나 업종 영향은 기업별로 다릅니다.', now, true),
  ];
  const dated = [...kospi.drivers, ...kosdaq.drivers].map(d => d.observedAt.slice(0, 10));
  return {
    method: 'weighted_directional_checklist_v1', asOf: new Date(now).toISOString(),
    kospi, kosdaq, domestic, themes, mixedDates: new Set(dated).size > 1,
    cautions: [
      ...(domestic.foreignKospi || domestic.foreignKosdaq ? ['국내 수급은 시장별 일별 관측값과 장중 집계를 사용합니다.'] : []),
      '해외 시장 지표에는 규칙 기반 가중치를 적용합니다.',
    ],
  };
}
