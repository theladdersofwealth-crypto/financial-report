import { DurableObject } from 'cloudflare:workers';
import { collectKisIntraday, issueKisToken, kisConfigured, koreaSessionOpen } from './kis.js';
import { briefingWindow, buildKoreaBriefing, koreaBriefingQuotes } from './briefing.js';
import { collectLiveFutures, withFuturesChanges } from './live-futures.js';
import { FUTURES_FRESHNESS_MS } from '../public/futures-config.js';

export { default, DeskRoom } from './worker.js';

const KOREA_BRIEFING_KEY = 'korea-briefing-v1';

export class MarketBriefing extends DurableObject {
  #refreshing = null;
  #quoteCache = null;
  #quoting = null;
  #koreaCache = null;
  #koreaPending = null;
  #flowReferences = new Map();
  #futuresReferences = new Map();

  async latestKorea() {
    const now = Date.now();
    if (!koreaSessionOpen(now)) return {quotes:[]};
    if (this.#koreaCache?.expiresAt > now) return this.#koreaCache.snapshot;
    this.#koreaPending ||= this.#loadKorea();
    const pending = this.#koreaPending;
    try { return await pending; } finally { if (this.#koreaPending === pending) this.#koreaPending = null; }
  }

  async #loadKorea() {
    const issues = [];
    const quotes = await collectKisIntraday(this.env, event => issues.push(event), this.#flowReferences);
    const snapshot = {quotes, issues};
    this.#koreaCache = {snapshot, expiresAt:Date.now() + 20_000};
    return snapshot;
  }

  async latestFutures(scope = 'indices') {
    const now = Date.now();
    if (this.#quoteCache?.scope === scope && this.#quoteCache.expiresAt > now) {
      return {...this.#quoteCache.snapshot,
        quotes:this.#quoteCache.snapshot.quotes.filter(quote => now - Date.parse(quote.observedAt) <= FUTURES_FRESHNESS_MS)};
    }
    if (this.#quoting?.scope !== scope) this.#quoting = {scope, promise:this.#readFutures(scope)};
    const pending = this.#quoting;
    try { return await pending.promise; } finally { if (this.#quoting === pending) this.#quoting = null; }
  }

  async #readFutures(scope) {
    const issues = [];
    const books = await collectLiveFutures(this.env, issue => issues.push(issue), Date.now, scope);
    const quotes = (await withFuturesChanges(books, this.env, this.#futuresReferences))
      .filter(quote => Date.now() - Date.parse(quote.observedAt) <= FUTURES_FRESHNESS_MS);
    const snapshot = {quotes, issues, reason:quotes.length ? null : 'network'};
    this.#quoteCache = {scope, snapshot, expiresAt:Date.now()+(scope === 'indices' ? 4000 : 10000)};
    return snapshot;
  }

  #currentWindow(saved) {
    const now = Date.now();
    if (!saved?.insight) return false;
    const age = now - Date.parse(saved.generatedAt);
    // During active KRX trading hours, refresh every 30 minutes instead of freezing for 4 hours.
    if (koreaSessionOpen(now) && age >= 30 * 60_000) return false;
    return saved.windowStart === briefingWindow(now).windowStart
      && (!saved.missing.length || age < 5 * 60_000);
  }

  async getAiCache(cacheKey) {
    if (typeof cacheKey !== 'string' || !cacheKey) return null;
    const saved = await this.ctx.storage.get(`ai-cache:${cacheKey}`);
    return saved?.expiresAt > Date.now() ? saved : null;
  }

  async putAiCache(cacheKey, value) {
    if (typeof cacheKey !== 'string' || !cacheKey || !value) return;
    await this.ctx.storage.put(`ai-cache:${cacheKey}`, value);
  }

  async needsRefresh() {
    return !this.#currentWindow(await this.ctx.storage.get(KOREA_BRIEFING_KEY));
  }

  async current(quotes) {
    const saved = await this.ctx.storage.get(KOREA_BRIEFING_KEY);
    if (this.#currentWindow(saved)) return saved;
    if (!this.#refreshing) this.#refreshing = this.#publish(quotes);
    const pending = this.#refreshing;
    try { return await pending; } finally { if (this.#refreshing === pending) this.#refreshing = null; }
  }

  async #publish(quotes) {
    const [futures, intraday] = await Promise.all([
      this.latestFutures().catch(() => ({quotes:[]})),
      koreaSessionOpen() ? this.latestKorea().catch(() => ({quotes:[]})) : Promise.resolve({quotes:[]}),
    ]);
    const merged = new Map(quotes.map(q => [q.id, q]));
    for (const q of koreaBriefingQuotes(intraday.quotes)) merged.set(q.id, q);
    for (const q of koreaBriefingQuotes(futures.quotes)) merged.set(q.id, q);
    const briefing = buildKoreaBriefing([...merged.values()], Date.now());
    await this.ctx.storage.put(KOREA_BRIEFING_KEY, briefing);
    console.info('Korea market briefing refreshed', {
      generatedAt:briefing.generatedAt, nextUpdateAt:briefing.nextUpdateAt,
      headline:briefing.headline, missing:briefing.missing,
      metrics:briefing.items.map(({id, observedAt}) => ({id, observedAt})),
    });
    return briefing;
  }
}

// This binding has no HTTP route. All callers share one provider session per deployed app.
export class KisTokenBroker extends DurableObject {
  #issuing = null;

  async getToken(rejectedToken = null) {
    if (!kisConfigured(this.env)) return {session: null, events: [{reason: 'missing_configuration'}]};
    const credentials = JSON.stringify([this.env.KIS_APP_KEY, this.env.KIS_APP_SECRET]);
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(credentials));
    const fingerprint = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
    const stored = await this.ctx.storage.get('kis-session');
    if (stored?.fingerprint === fingerprint) {
      if (stored.session?.expiresAt > Date.now() && stored.session.token !== rejectedToken) {
        return {session: stored.session, events: []};
      }
      if (stored.retryAt > Date.now()) return {session: null, events: stored.events};
    }
    if (!this.#issuing) this.#issuing = this.#issue(fingerprint);
    const pending = this.#issuing;
    try { return await pending; } finally { if (this.#issuing === pending) this.#issuing = null; }
  }

  async #issue(fingerprint) {
    const events = [];
    const session = await issueKisToken(this.env, event => events.push(event));
    await this.ctx.storage.put('kis-session', session ? {fingerprint, session} : {
      fingerprint, events, retryAt: Date.now() + (events.some(event => event.code === 'EGW00133') ? 65000 : 10000),
    });
    return {session, events};
  }
}
