import {kisConfigured, lookupKisInstrument, lookupKisInstrumentChart} from './kis.js';
import {lookupLiveFuture} from './live-futures.js';

// A convenience catalog for quick Korean/English autocomplete & alias lookup.
// Any KRX six-digit code or US ticker is accepted beyond this list.
const CATALOG = [
  // KR major equities & ETFs
  ['KR','005930','삼성전자',['삼성','삼전']],
  ['KR','005935','삼성전자우',[]],
  ['KR','000660','SK하이닉스',['에스케이하이닉스','하이닉스']],
  ['KR','005380','현대차',['현대자동차']],
  ['KR','000270','기아',['기아차']],
  ['KR','035420','NAVER',['네이버']],
  ['KR','035720','카카오',[]],
  ['KR','068270','셀트리온',[]],
  ['KR','373220','LG에너지솔루션',['엘지에너지솔루션','엘엔솔']],
  ['KR','105560','KB금융',['국민은행']],
  ['KR','005490','POSCO홀딩스',['포스코홀딩스','포스코']],
  ['KR','012450','한화에어로스페이스',['한화에어로']],
  ['KR','207940','삼성바이오로직스',['삼바']],
  ['KR','006400','삼성SDI',['삼성sdi']],
  ['KR','051910','LG화학',['엘지화학']],
  ['KR','055550','신한지주',[]],
  ['KR','086790','하나금융지주',['하나금융']],
  ['KR','012330','현대모비스',[]],
  ['KR','028260','삼성물산',[]],
  ['KR','000810','삼성화재',[]],
  ['KR','032830','삼성생명',[]],
  ['KR','066570','LG전자',['엘지전자']],
  ['KR','034020','두산에너빌리티',['두산에너']],
  ['KR','329180','HD현대중공업',['현대중공업']],
  ['KR','042700','한미반도체',[]],
  ['KR','196170','알테오젠',[]],
  ['KR','247540','에코프로비엠',[]],
  ['KR','086520','에코프로',[]],
  ['KR','028300','HLB',['에이치엘비']],
  ['KR','259960','크래프톤',[]],
  ['KR','009540','HD한국조선해양',['한국조선해양']],
  ['KR','010130','고려아연',[]],
  ['KR','017670','SK텔레콤',['에스케이텔레콤']],
  ['KR','030200','KT',['케이티']],
  ['KR','069500','KODEX 200',['코덱스200']],
  ['KR','360750','TIGER 미국S&P500',['타이거S&P500']],
  ['KR','133690','TIGER 미국나스닥100',['타이거나스닥100']],
  ['KR','379800','KODEX 미국S&P500',[]],
  ['KR','379810','KODEX 미국나스닥100',[]],
  ['KR','458730','TIGER 미국배당다우존스',['미배당']],
  // US equities & ETFs
  ['US','NVDA','엔비디아',['엔비디아 NVDA']],
  ['US','AAPL','애플',[]],
  ['US','MSFT','마이크로소프트',['마소']],
  ['US','AMZN','아마존',[]],
  ['US','GOOGL','알파벳',['구글']],
  ['US','META','메타',['페이스북']],
  ['US','TSLA','테슬라',[]],
  ['US','BRK.B','버크셔해서웨이',['버크셔']],
  ['US','AMD','AMD',['에이엠디']],
  ['US','AVGO','브로드컴',[]],
  ['US','TSM','TSMC',['대만반도체']],
  ['US','PLTR','팔란티어',[]],
  ['US','NFLX','넷플릭스',[]],
  ['US','ARM','ARM',['암홀딩스']],
  ['US','MU','마이크론',[]],
  ['US','INTC','인텔',[]],
  ['US','QCOM','퀄컴',[]],
  ['US','ORCL','오라클',[]],
  ['US','LLY','일라이릴리',['릴리']],
  ['US','JPM','JP모건',[]],
  ['US','V','비자',[]],
  ['US','COST','코스트코',[]],
  ['US','COIN','코인베이스',[]],
  ['US','MSTR','스트래티지',['마이크로스트래티지']],
  ['US','IONQ','아이온큐',[]],
  ['US','SPY','SPY (S&P 500 ETF)',['스파이']],
  ['US','QQQ','QQQ (나스닥100 ETF)',['큐큐큐']],
  ['US','SOXL','SOXL (반도체 3배)',['속슬']],
  ['US','TQQQ','TQQQ (나스닥 3배)',['티큐']],
  ['US','SCHD','SCHD (미국배당 ETF)',['슈드']],
  ['US','TLT','TLT (미국채 20년 ETF)',[]],
  // Crypto
  ['CRYPTO','BTC','비트코인',['비코']],
  ['CRYPTO','ETH','이더리움',['이더']],
  ['CRYPTO','SOL','솔라나',[]],
  ['CRYPTO','XRP','리플',['엑스알피']],
  ['CRYPTO','DOGE','도지코인',['도지']],
  ['CRYPTO','BNB','바이낸스코인',[]],
  ['CRYPTO','ADA','에이다',['카르다노']],
  ['CRYPTO','LINK','체인링크',[]],
  ['CRYPTO','AVAX','아발란체',[]],
  ['CRYPTO','SUI','수이',[]],
  ['CRYPTO','TRX','트론',[]],
  ['CRYPTO','TON','톤코인',[]],
  ['CRYPTO','PEPE','페페',[]],
  ['CRYPTO','ARB','아비트럼',[]],
  ['CRYPTO','OP','옵티미즘',[]],
];

const ALIASES = new Map();
for (const [market, symbol, name, extras] of CATALOG) {
  for (const label of [name, ...extras]) {
    ALIASES.set(label.replace(/\s/g, '').toUpperCase(), [market, symbol]);
  }
}

export function suggestInstruments(market, query = '', limit = 8) {
  const type = String(market || '').trim().toUpperCase();
  if (!['KR', 'US', 'CRYPTO'].includes(type)) return [];
  const raw = String(query || '').trim().replace(/\s/g, '').toUpperCase();
  const items = CATALOG.filter(([m]) => m === type);
  if (!raw) return items.slice(0, limit).map(([, symbol, name]) => ({ market: type, symbol, name }));
  const scored = [];
  for (const [, symbol, name, extras] of items) {
    const symUp = symbol.toUpperCase();
    const nameUp = name.replace(/\s/g, '').toUpperCase();
    const extraUps = extras.map(x => x.replace(/\s/g, '').toUpperCase());
    let score = 0;
    if (symUp === raw || nameUp === raw || extraUps.includes(raw)) score = 100;
    else if (symUp.startsWith(raw) || nameUp.startsWith(raw) || extraUps.some(x => x.startsWith(raw))) score = 70;
    else if (symUp.includes(raw) || nameUp.includes(raw) || extraUps.some(x => x.includes(raw))) score = 40;
    if (score > 0) scored.push({ score, market: type, symbol, name });
  }
  return scored.sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol)).slice(0, limit)
    .map(({ market: m, symbol, name }) => ({ market: m, symbol, name }));
}

const recent=new Map();
const windowMs=20_000;

export function normalizeSearch(market,query,exchange=''){
  const type=String(market||'').trim().toUpperCase(),raw=String(query||'').trim();
  if(!['KR','US','CRYPTO'].includes(type)||raw.length<1||raw.length>42)return null;
  const aliases=ALIASES.get(raw.replace(/\s/g,'').toUpperCase());
  // Do not silently search an unrelated market for an alias.
  const symbol=aliases?.[0]===type?aliases[1]:raw.toUpperCase();
  if(type==='KR'&&!/^[0-9]{6}$/.test(symbol))return null;
  if(type==='US'&&!/^[A-Z][A-Z0-9.\-]{0,10}$/.test(symbol))return null;
  if(type==='CRYPTO'&&!/^[A-Z0-9/\- ]{2,24}$/.test(symbol))return null;
  if(!['','NAS','NYS','AMS'].includes(exchange) || (type!=='US' && exchange))return null;
  return {market:type,symbol,exchange:type==='US'?exchange:''};
}

export async function searchInstrument(env,market,query,exchange=''){
  const normalized=normalizeSearch(market,query,exchange);
  if(!normalized)return {status:'invalid',message:'국내 종목은 6자리 코드 또는 종목명, 미국 종목은 영문 티커, 코인은 BTC 또는 BTCUSDT 형식으로 입력해 주세요.'};
  const key=[normalized.market,normalized.symbol,normalized.exchange].join(':');
  const cached=recent.get(key);
  if(cached && Date.now()-cached.time<windowMs
    && (normalized.market==='KR' || cached.result.quote?.provider==='kis' || !cached.result.quote || Date.now()-Date.parse(cached.result.quote.observedAt)<30000)) {
    return structuredClone(cached.result);
  }
  const domestic = normalized.market==='KR';
  const ticker = normalized.market==='CRYPTO'
    ? normalized.symbol.replace(/[-\/ ]/g,'').replace(/USDT$/,'') : normalized.symbol;
  let quote = domestic
    ? await lookupKisInstrument(env,'KR',ticker)
    : await lookupLiveFuture(env,normalized.market,ticker);
  // Fall back to KIS spot quote for US stocks/ETFs that have no perpetual contract.
  if (!quote && normalized.market==='US' && kisConfigured(env)) {
    quote = await lookupKisInstrument(env,'US',ticker,normalized.exchange);
  }
  const isKisSpot = quote?.provider === 'kis';
  const result=quote
    ? {status:'ok',quote:{...quote,market:normalized.market,symbol:isKisSpot ? quote.symbol : quote.contract,
      productType:domestic ? '국내 현물' : isKisSpot ? '미국 현물' : quote.productType,
      chartable: isKisSpot}}
    : {status:'unavailable',message:domestic ? '해당 국내 현물 종목의 시세를 확인하지 못했습니다.'
      : '해당 종목의 최신 시세를 확인하지 못했습니다.'};
  if(recent.size>80)recent.clear();
  recent.set(key,{time:Date.now(),result});
  return structuredClone(result);
}

export async function searchInstrumentChart(env, market, query, exchange = '') {
  const normalized = normalizeSearch(market, query, exchange);
  if (!normalized || normalized.market === 'CRYPTO') return { status: 'invalid', bars: [] };
  return lookupKisInstrumentChart(env, normalized.market, normalized.symbol, normalized.exchange);
}
