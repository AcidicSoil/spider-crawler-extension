import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../background.js', import.meta.url), 'utf8');

async function serve(handler) {
  const requests = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const part of req) body += part;
    requests.push({ method: req.method, path: req.url, auth: req.headers.authorization, body });
    await handler(req, res, body);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { baseUrl: `http://127.0.0.1:${server.address().port}/v1`, requests,
    close: () => new Promise(resolve => server.close(resolve)) };
}

function worker(config = {}, fetchImpl = fetch) {
  const handlers = [];
  const state = { ...config };
  const chrome = {
    runtime: { id: 'test-extension', onMessage: { addListener: handler => handlers.push(handler) } },
    tabs: { onRemoved: { addListener() {} } },
    storage: {
      local: {
        get: async defaults => ({ ...defaults, ...state }),
        set: async updates => Object.assign(state, updates),
      },
      session: {
        get: async () => ({}),
        remove: async () => {},
      },
    },
  };
  runInNewContext(source, {
    chrome,
    fetch: fetchImpl, AbortController, AbortSignal, URL, setTimeout, clearTimeout, performance,
  });
  async function message(payload, sender = { url: 'chrome-extension://test-extension/options.html' }) {
    return new Promise(resolve => {
      const keep = handlers[0](payload, sender, resolve);
      if (!keep) resolve({ rejected: true });
    });
  }
  return { message, state };
}

test('discovers only decision-capable installed models; never selects a default', async () => {
  const service = await serve((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
      data: [
        { id: 'laya', architecture: { output_modalities: ['decisions'] } },
        { id: 'kev-0.8b', architecture: { output_modalities: ['text', 'decisions'] } },
        { id: 'regular-chat', architecture: { output_modalities: ['text'] } },
        { id: 'unknown' },
        { id: 'laya', architecture: { output_modalities: ['decisions'] } },
      ],
    }));
  });
  try {
    const { message } = worker();
    const response = await message({ type: 'jev-models', baseUrl: service.baseUrl });
    assert.equal(response.ok, true);
    assert.deepEqual(JSON.parse(JSON.stringify(response.models)), ['laya', 'kev-0.8b']);
    assert.deepEqual(JSON.parse(JSON.stringify(response.unverifiedModels)), ['regular-chat', 'unknown']);
    assert.equal(Object.hasOwn(response, 'unavailableModels'), false);
    assert.equal(Object.hasOwn(response, 'selectedModel'), false);
    assert.deepEqual(service.requests.map(req => [req.method, req.path, req.auth]), [['GET', '/v1/models', undefined]]);
  } finally { await service.close(); }
});

test('refreshes llama router inventory without mistaking text output for incompatible decisions', async () => {
  const service = await serve((req, res) => {
    const data = req.url === '/models?reload=1'
      ? [
          { id: 'laya', status: { value: 'unloaded' }, architecture: { output_modalities: ['decisions'] } },
          { id: 'mradermacher/StartLux-Decision-v1-4B-GGUF:Q4_K_S',
            status: { value: 'unloaded' }, architecture: { output_modalities: ['text'] } },
        ]
      : [{ id: 'laya', status: { value: 'unloaded' }, architecture: { output_modalities: ['decisions'] } }];
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data }));
  });
  try {
    const response = await worker().message({ type: 'jev-models', baseUrl: service.baseUrl });
    assert.equal(response.ok, true);
    assert.deepEqual(JSON.parse(JSON.stringify(response.models)), ['laya']);
    assert.deepEqual(JSON.parse(JSON.stringify(response.unverifiedModels)), [
      'mradermacher/StartLux-Decision-v1-4B-GGUF:Q4_K_S',
    ]);
    assert.equal(Object.hasOwn(response, 'unavailableModels'), false);
    assert.deepEqual(service.requests.map(request => request.path), ['/v1/models', '/models?reload=1']);
  } finally { await service.close(); }
});

test('unloaded GGUF file presets stay testable despite missing offline capability metadata', async () => {
  const service = await serve((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
      data: [
        { id: 'local-alias', status: { value: 'unloaded', args: ['--model', '/cache/native.gguf'] },
          architecture: { output_modalities: ['text'] } },
        { id: 'loaded-text', status: { value: 'loaded', args: ['--model', '/cache/text.gguf'] },
          architecture: { output_modalities: ['text'] } },
      ],
    }));
  });
  try {
    const response = await worker().message({ type: 'jev-models', baseUrl: service.baseUrl });
    assert.deepEqual(JSON.parse(JSON.stringify(response.unverifiedModels)), ['local-alias', 'loaded-text']);
    assert.equal(Object.hasOwn(response, 'unavailableModels'), false);
  } finally { await service.close(); }
});

test('refresh failures retain previously discovered router models', async () => {
  const service = await serve((req, res) => {
    if (req.url === '/models?reload=1') { res.writeHead(503).end('offline'); return; }
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
      data: [{ id: 'laya', status: { value: 'unloaded' }, architecture: { output_modalities: ['decisions'] } }],
    }));
  });
  try {
    const response = await worker().message({ type: 'jev-models', baseUrl: service.baseUrl });
    assert.deepEqual(JSON.parse(JSON.stringify(response.models)), ['laya']);
    assert.equal(response.ok, true);
    assert.equal(response.stale, true);
  } finally { await service.close(); }
});

test('rejects discovery from webpage senders and non-loopback model endpoints', async () => {
  let fetchCount = 0;
  const { message } = worker({}, async () => { fetchCount++; throw Error('not expected'); });
  assert.deepEqual(await message({ type: 'jev-models', baseUrl: 'http://127.0.0.1:8800/v1' },
    { url: 'https://en.wikipedia.org/wiki/Spider' }), { rejected: true });
  for (const baseUrl of [
    'http://example.com:8800/v1',
    'https://127.0.0.1:8800/v1',
    'http://127.0.0.1:8800/other',
    'http://user:pass@127.0.0.1:8800/v1',
  ]) {
    const response = await message({ type: 'jev-models', baseUrl });
    assert.equal(response.ok, false, baseUrl);
    assert.match(response.error, /endpoint/i);
  }
  assert.equal(fetchCount, 0);
});

test('keyless local Jev uses the exact user-selected model and System One payload', async () => {
  const service = await serve((_req, res) => res.writeHead(200, { 'content-type': 'application/json' })
    .end(JSON.stringify({ model: 'kev-0.8b', answers: {
      l0: { type: 'noul', noul: 0.91 }, l1: { type: 'noul', noul: 0.12 },
    } })));
  try {
    const { message } = worker({ jevProvider: 'local', jevLocalUrl: service.baseUrl,
      jevLocalModel: 'kev-0.8b', jevKey: '' });
    const result = await message({ type: 'jev-test' });
    assert.equal(result.ok, true);
    assert.deepEqual(JSON.parse(JSON.stringify(result.probs)), [0.91, 0.12]);
    assert.equal(result.model, 'kev-0.8b');
    assert.deepEqual(service.requests.map(r=>r.path), ['/v1/models','/v1/systemone']);
    assert.equal(service.requests[1].auth, undefined);
    const body = JSON.parse(service.requests[1].body);
    assert.equal(body.model, 'kev-0.8b');
    assert.equal(body.questions.l0.type, 'noul');
  } finally { await service.close(); }
});

test('missing preferred model prevents guessing or sending a request', async () => {
  let fetchCount = 0;
  const { message } = worker({ jevProvider: 'local', jevLocalModel: '',
    jevLocalUrl: 'http://127.0.0.1:8800/v1' }, async () => { fetchCount++; });
  const result = await message({ type: 'jev-test' });
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { ok: false, error: 'no_model' });
  assert.equal(fetchCount, 0);
});

test('local discovery outage reports failure without changing stored model', async () => {
  const service = await serve((_req, res) => res.writeHead(503).end('temporarily unavailable'));
  try {
    const { message, state } = worker({ jevProvider: 'local', jevLocalModel: 'laya' });
    const result = await message({ type: 'jev-models', baseUrl: service.baseUrl });
    assert.equal(result.ok, false);
    assert.equal(state.jevLocalModel, 'laya');
  } finally { await service.close(); }
});

test('remote Jev still requires its key and uses bearer authorization', async () => {
  let actualUrl, actualAuth;
  const fetchImpl = async (url, init) => {
    actualUrl = url; actualAuth = init.headers.Authorization;
    return { ok: true, status: 200, json: async () => ({ answers: { l0: { noul: 0.7 }, l1: { noul: 0.3 } } }) };
  };
  const missing = worker({ jevProvider: 'typesafe', jevKey: '' }, fetchImpl);
  assert.equal((await missing.message({ type: 'jev-test' })).error, 'no_key');
  const configured = worker({ jevProvider: 'typesafe', jevKey: 'example-key' }, fetchImpl);
  const result = await configured.message({ type: 'jev-test' });
  assert.equal(result.ok, true);
  assert.equal(actualUrl, 'https://api.typesafe.ai/v1/systemone');
  assert.equal(actualAuth, 'Bearer example-key');
});

test('discovers native System One model lists without output modality metadata', async () => {
  const service = await serve((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
      models: [
        { name: 'model-v1-4b', description: 'typed decision model' },
        { name: 'another-decision-model' },
        { name: 'model-v1-4b' },
      ],
    }));
  });
  try {
    const result = await worker().message({ type: 'jev-models', baseUrl: service.baseUrl });
    assert.equal(result.ok, true);
    assert.deepEqual(JSON.parse(JSON.stringify(result.models)), ['model-v1-4b', 'another-decision-model']);
    assert.deepEqual(JSON.parse(JSON.stringify(result.unverifiedModels)), []);
    assert.deepEqual(service.requests.map(req => req.path), ['/v1/models']);
  } finally { await service.close(); }
});

test('live router discovery includes every cached model without reloading weights', {
  skip: !process.env.SPIDER_LIVE_ROUTER_URL, timeout: 20000,
}, async () => {
  const baseUrl = process.env.SPIDER_LIVE_ROUTER_URL;
  // Router reload may wake/download models; the mock test separately exercises refresh.
  const cachedFetch = (url, options) => {
    const target = new URL(url);
    if (target.pathname === '/models' && target.searchParams.get('reload') === '1') {
      target.search = '';
      return fetch(target, options);
    }
    return fetch(url, options);
  };
  const inventory = await worker({}, cachedFetch).message({ type: 'jev-models', baseUrl });
  assert.equal(inventory.ok, true, JSON.stringify(inventory));
  const reported = await (await fetch(new URL('/models', baseUrl), {
    signal: AbortSignal.timeout(5000),
  })).json();
  assert.ok(Array.isArray(reported.data));
  const discovered = new Set([...inventory.models, ...inventory.unverifiedModels]);
  const expected = reported.data.map(model => model.id).filter(id =>
    typeof id === 'string' && id.length > 0 && id.length <= 256);
  assert.ok(expected.length > 0);
  for (const id of expected) assert.ok(discovered.has(id), `missing detected model: ${id}`);
  assert.equal(discovered.size, new Set(expected).size);
});

test('live StartLux endpoint discovers and answers actual System One decisions', {
  skip: !process.env.SPIDER_LIVE_STARTLUX_URL, timeout: 30000,
}, async () => {
  const baseUrl = process.env.SPIDER_LIVE_STARTLUX_URL;
  const found = await worker().message({ type: 'jev-models', baseUrl });
  assert.equal(found.ok, true, JSON.stringify(found));
  assert.ok(found.models.length > 0, 'native decision server must list a model');
  const model = found.models[0];
  const result = await worker({
    jevProvider: 'local',
    jevLocalUrl: baseUrl,
    jevLocalModel: model,
  }).message({ type: 'jev-test' });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.model, model);
  assert.equal(result.probs.length, 2);
  assert.ok(result.probs.every(prob => typeof prob === 'number' && prob >= 0 && prob <= 1));
});

test('configured Droid gateway prepares the selected profile before real typed inference', async () => {
  let ready=false;
  const model='droid/kev';
  const service=await serve((req,res,raw)=>{
    res.setHeader('Content-Type','application/json');
    if(req.url==='/v1/models')return res.end(JSON.stringify({gateway:'jev-droid',data:[{
      id:model,status:{value:ready?'loaded':'unloaded'},architecture:{output_modalities:['decisions']},
    }]}));
    if(req.url==='/models/load'){
      assert.equal(JSON.parse(raw).model,model);
      ready=true;
      return res.writeHead(202).end('{"status":"loading"}');
    }
    if(!ready)return res.writeHead(409).end('{"error":"model_not_ready"}');
    assert.equal(JSON.parse(raw).model,model);
    res.end(JSON.stringify({model,provider_model:'Kev-0.8B-Q8_0.gguf',answers:{
      l0:{type:'noul',noul:.92},l1:{type:'noul',noul:.08},
    }}));
  });
  try {
    const {message}=worker({jevProvider:'local',jevLocalUrl:service.baseUrl,jevLocalModel:model});
    const result=await message({type:'jev-test'});
    assert.equal(result.ok,true,JSON.stringify(result));
    assert.equal(result.providerModel,'Kev-0.8B-Q8_0.gguf');
    assert.equal(service.requests.filter(r=>r.path==='/models/load').length,1);
    assert.equal(service.requests.filter(r=>r.path==='/v1/systemone').length,1);
  }finally{await service.close()}
});

for(const [label,response] of [
  ['different model',{model:'wrong',answers:{l0:{type:'noul',noul:.9},l1:{type:'noul',noul:.1}}}],
  ['missing answer',{model:'expected',answers:{l0:{type:'noul',noul:.9}}}],
  ['out of range',{model:'expected',answers:{l0:{type:'noul',noul:1.2},l1:{type:'noul',noul:.1}}}],
])test('local Test Jev rejects '+label,async()=>{
  const service=await serve((_req,res)=>res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(response)));
  try{
    const result=await worker({jevProvider:'local',jevLocalUrl:service.baseUrl,jevLocalModel:'expected'}).message({type:'jev-test'});
    assert.equal(result.ok,false,JSON.stringify(result));
  }finally{await service.close()}
});
