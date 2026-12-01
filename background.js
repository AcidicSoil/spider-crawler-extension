// Spider Crawler: background service worker.
// Calls the Jev decision model (TypeSafe or a compatible provider) on behalf of
// the content script, so the request is not subject to the page's CORS policy.
// Remote API keys stay in chrome.storage.local; local System One requests use
// an explicitly selected model and an approved loopback endpoint without a key.

const PROVIDERS = {
  typesafe: { url: 'https://api.typesafe.ai/v1/systemone', model: 'jev-latest' },
  openrouter: { url: 'https://openrouter.ai/api/alpha/decisions', model: '~typesafe/jev-latest' },
  venice: { url: 'https://api.venice.ai/api/v1/decisions', model: 'jev-latest' },
  zen: { url: 'https://opencode.ai/zen/v1/systemone', model: 'jev-1.13-free' },
};
const TIMEOUT_MS = 8000;
const LOCAL_TIMEOUT_MS = 30000;
const MAX_LINKS = 24;
const DEFAULT_LOCAL_URL = 'http://127.0.0.1:8775/v1';

// A configured port is allowed; arbitrary origins and paths are not.
function localApiBase(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' ||
        !['127.0.0.1', 'localhost'].includes(url.hostname) ||
        !url.port || url.username || url.password || url.search || url.hash ||
        !['/', '/v1', '/v1/'].includes(url.pathname)) {
      throw new Error('Invalid endpoint');
    }
    return url.origin + '/v1';
  } catch {
    throw new Error('Invalid local endpoint: use http://127.0.0.1:<port>/v1');
  }
}

async function discoverLocalModels(baseUrl) {
  let base;
  try { base = localApiBase(baseUrl); }
  catch { return { ok: false, error: 'invalid_endpoint' }; }
  try {
    const res = await fetch(base + '/models', { cache: 'no-store', headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5000) });
    if (!res.ok) return { ok: false, error: `http_${res.status}` };
    let data = await res.json();
    const nativeList = !Array.isArray(data.data) && Array.isArray(data.models);
    if (!nativeList && !Array.isArray(data.data)) return { ok: false, error: 'malformed_models' };
    let stale = false;
    // A llama.cpp router caches its inventory until /models?reload=1. Other
    // System One servers may not support that path, so probe it only for routers.
    if (!nativeList && data.data.some(model => model?.status && typeof model.status.value === 'string')) {
      try {
        const fresh = await fetch(new URL('/models?reload=1', base), {
          cache: 'no-store', headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(5000),
        });
        if (fresh.ok) {
          const refreshed = await fresh.json();
          if (Array.isArray(refreshed.data)) data = refreshed;
          else stale = true;
        } else stale = true;
      } catch { stale = true; /* retain cached inventory */ }
    }
    const models = [];
    const labels = {};
    const unverifiedModels = [];
    const seen = new Set();
    for (const model of nativeList ? data.models : data.data) {
      const id = nativeList ? model?.name : model?.id;
      if (typeof id !== 'string' || !id || id.length > 256 || seen.has(id)) continue;
      seen.add(id);
      if (typeof model.display_name === 'string') labels[id] = model.display_name.slice(0, 160);
      const modalities = model.architecture?.output_modalities;
      // Text describes the output format, not whether this model can make decisions.
      if (nativeList || Array.isArray(modalities) && modalities.includes('decisions')) models.push(id);
      else unverifiedModels.push(id);
    }
    return { ok: true, models, unverifiedModels, stale, labels };
  } catch {
    return { ok: false, error: 'local_unavailable' };
  }
}

const MODEL_READY_MS = 240000;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function localInventory(base) {
  try {
    const res = await fetch(base + '/models', { cache: 'no-store', redirect: 'error',
      signal: AbortSignal.timeout(5000) });
    const data = res.ok ? await res.json() : null;
    return Array.isArray(data?.data) ? data : null;
  } catch { return null; }
}

// The existing loopback router owns model loading. A bounded, separate
// preparation phase keeps individual worker fetches below Chrome's deadline.
async function prepareLocalModel(base, model, force = false) {
  const inventory = await localInventory(base);
  const gateway = inventory?.gateway === 'jev-droid';
  let card = inventory?.data.find(item => item.id === model);
  if (!card?.status || (!gateway &&
      !card.architecture?.output_modalities?.includes('decisions'))) return { ok: true };
  let state = card.status.value;
  if (!force && ['loaded', 'sleeping'].includes(state)) return { ok: true, gateway };
  const deadline = Date.now() + MODEL_READY_MS;
  if (state !== 'loading') {
    try {
      const load = await fetch(new URL('/models/load', base), {
        method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model }), signal: AbortSignal.timeout(10000),
      });
      if (!load.ok) return { ok: false, error: 'model_load_http_' + load.status };
    } catch (error) {
      // Native router requests may outlive the caller's short HTTP deadline.
      // Poll actual state instead of submitting a second load.
      if (error?.name !== 'TimeoutError' && error?.name !== 'AbortError') {
        return { ok: false, error: 'model_load_unavailable' };
      }
    }
  }
  while (Date.now() < deadline) {
    card = (await localInventory(base))?.data.find(item => item.id === model);
    state = card?.status?.value;
    if (['loaded', 'sleeping'].includes(state)) return { ok: true, gateway };
    if (state === 'failed' || card?.status?.failed) {
      return { ok: false, error: card.status.error || 'model_load_failed' };
    }
    await delay(1000);
  }
  return { ok: false, error: 'model_readiness_timeout' };
}

function buildRequest(hunt, page, links, model) {
  const state = {
    hunt,
    page_title: String(page.title || '').slice(0, 200),
    page_url: String(page.url || '').slice(0, 300),
    links: {},
  };
  const questions = {};
  links.slice(0, MAX_LINKS).forEach((l, i) => {
    const id = `l${i}`;
    state.links[id] = { text: String(l.text || '').slice(0, 160), url: String(l.href || '').slice(0, 300) };
    questions[id] = {
      type: 'noul',
      instructions: `The link \`links.${id}\` (its text and URL) leads to what the reader is hunting for, described in \`hunt\`.`,
      criteria: {
        true: 'The link text or URL is clearly about the hunted topic.',
        false: 'The link is about something else, is navigation, or is unrelated.',
      },
    };
  });
  return { state, model, questions };
}

async function judge({ hunt, page, links }) {
  const cfg = await chrome.storage.local.get({
    jevKey: '', jevProvider: 'typesafe',
    jevLocalUrl: DEFAULT_LOCAL_URL, jevLocalModel: '',
  });
  const local = cfg.jevProvider === 'local';
  if (local && !cfg.jevLocalModel) return { ok: false, error: 'no_model' };
  if (!local && !cfg.jevKey) return { ok: false, error: 'no_key' };
  let prov;
  if (local) {
    let base;
    try { base = localApiBase(cfg.jevLocalUrl); }
    catch { return { ok: false, error: 'invalid_endpoint' }; }
    prov = { url: base + '/systemone', model: cfg.jevLocalModel };
  } else {
    prov = PROVIDERS[cfg.jevProvider] || PROVIDERS.typesafe;
  }
  const body = buildRequest(hunt, page, links, prov.model);
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(!local ? { Authorization: `Bearer ${cfg.jevKey}` } : {}),
  };
  if (cfg.jevProvider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://github.com/AlungranPJ/spider-crawler-extension';
    headers['X-Title'] = 'Spider Crawler';
  }
  const base = local ? localApiBase(cfg.jevLocalUrl) : null;
  let preparation = local ? await prepareLocalModel(base, prov.model) : { ok: true };
  if (!preparation.ok) return preparation;
  const t0 = performance.now();
  const request = () => fetch(prov.url, { method: 'POST', headers, body: JSON.stringify(body),
    redirect: 'error', signal: AbortSignal.timeout(local ? LOCAL_TIMEOUT_MS : TIMEOUT_MS) });
  try {
    let res = await request();
    if (local && preparation.gateway && res.status === 409) {
      preparation = await prepareLocalModel(base, prov.model, true);
      if (!preparation.ok) return preparation;
      res = await request();
    }
    const latency = Math.round(performance.now() - t0);
    if (res.status === 401 || res.status === 403) return { ok: false, error: 'auth_failed' };
    if (res.status === 429) return { ok: false, error: 'rate_limited' };
    if (!res.ok) return { ok: false, error: `http_${res.status}` };
    const data = await res.json();
    const answers = data && data.answers;
    if (!answers || typeof answers !== 'object') return { ok: false, error: 'malformed' };
    if (local && data.model !== prov.model) return { ok: false, error: 'model_mismatch' };
    const n = Math.min(links.length, MAX_LINKS);
    const probs = [];
    for (let i = 0; i < n; i++) {
      const a = answers[`l${i}`];
      if (local && (a?.type !== 'noul' || !Number.isFinite(a.noul) || a.noul < 0 || a.noul > 1)) {
        return { ok: false, error: 'invalid_decision_response' };
      }
      const p = a && typeof a.noul === 'number' && isFinite(a.noul) ? Math.max(0, Math.min(1, a.noul)) : null;
      probs.push(p);
    }
    return { ok: true, probs, latency, perLink: n ? Math.round(latency / n) : latency,
      model: data.model || prov.model, ...(data.provider_model ? { providerModel: data.provider_model } : {}) };
  } catch (e) {
    return { ok: false, error: ['AbortError', 'TimeoutError'].includes(e?.name) ? 'timeout' : 'network' };
  }
}

const SPIDER_BACKEND = 'http://127.0.0.1:5195';

async function spiderBackend(path, body) {
  try {
    const response = await fetch(SPIDER_BACKEND + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(3000),
    });
    const data = await response.json();
    return response.ok ? { ok: true, data } : { ok: false, error: data.error || 'backend_error' };
  } catch {
    return { ok: false, error: 'backend_offline' };
  }
}

chrome.tabs.onRemoved.addListener(tabId => {
  void chrome.storage.session.remove(`spider-tab-${tabId}`);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'spider-tab-state') {
    const tabId = sender.tab?.id;
    if (!Number.isInteger(tabId)) return false;
    const key = `spider-tab-${tabId}`;
    chrome.storage.session.get(key)
      .then(values => sendResponse({ enabled: values[key] === true }))
      .catch(() => sendResponse({ enabled: false }));
    return true;
  }
  if (msg?.type === 'jev-models') {
    if (!sender.url?.startsWith(`chrome-extension://${chrome.runtime.id}/`)) return false;
    discoverLocalModels(msg.baseUrl).then(sendResponse);
    return true;
  }
  if (msg?.type === 'spider-health') {
    if (!sender.url?.startsWith(`chrome-extension://${chrome.runtime.id}/`)) return false;
    spiderBackend('/api/health').then(sendResponse);
    return true;
  }
  if (msg && ['spider-next', 'spider-action'].includes(msg.type)) {
    // Only a content script from its own page may send animation events.
    if (!sender.tab || !/^https?:\/\//.test(sender.url || '') || sender.url !== msg.pageUrl) return false;
    const path = msg.type === 'spider-next' ? '/api/next' : '/api/actions';
    const { type, ...payload } = msg;
    spiderBackend(path, payload).then(sendResponse);
    return true;
  }
  if (msg && msg.type === 'jev-judge') {
    judge(msg).then(sendResponse);
    return true; // async response
  }
  if (msg && msg.type === 'jev-test') {
    judge({
      hunt: 'spiders',
      page: { title: 'Key test', url: 'about:test' },
      links: [{ text: 'Jumping spider anatomy', href: 'https://en.wikipedia.org/wiki/Jumping_spider' },
        { text: 'Privacy policy', href: 'https://example.com/privacy' }],
    }).then(sendResponse);
    return true;
  }
  return false;
});
