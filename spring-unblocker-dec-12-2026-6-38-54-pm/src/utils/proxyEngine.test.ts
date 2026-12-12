import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAboutBlankCloakHtml,
  buildRelayCandidateList,
  buildRelayRequestUrl,
  buildTargetUrl,
  decodeScramjetUrl,
  decodeUltravioletXor,
  encodeScramjetUrl,
  encodeUltravioletXor,
  rewriteHtmlForProxyFrame,
  routeThroughProxyEngine,
} from './proxyEngine';

test('Ultraviolet XOR and Scramjet codecs round-trip URLs faithfully', () => {
  const urls = [
    'https://en.wikipedia.org/wiki/Obsidian',
    'https://html.duckduckgo.com/html/?q=test+query',
  ];
  for (const url of urls) {
    assert.equal(decodeUltravioletXor(encodeUltravioletXor(url)), url);
    assert.equal(decodeScramjetUrl(encodeScramjetUrl(url)), url);
  }
});

test('buildTargetUrl honors chosen search engine and preserves domains', () => {
  const search = buildTargetUrl('obsidian luxury', 'duckduckgo');
  assert.equal(search?.kind, 'search');
  assert.equal(search?.targetUrl, 'https://html.duckduckgo.com/html/?q=obsidian%20luxury');

  const domain = buildTargetUrl('github.com/trending', 'google');
  assert.equal(domain?.kind, 'url');
  assert.equal(domain?.targetUrl, 'https://github.com/trending');
});

test('rewriteHtmlForProxyFrame injects canonical base href, history shim, target normalization, and nav bridge', () => {
  const raw = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="frame-ancestors 'none'"><base href="/old/"></head><body><a href="/wiki/Space" target="_top">Space</a></body></html>`;
  const rewritten = rewriteHtmlForProxyFrame(raw, 'https://en.wikipedia.org/wiki/Main_Page');

  assert.ok(rewritten.includes('<base href="https://en.wikipedia.org/wiki/Main_Page" target="_self">'));
  assert.ok(!rewritten.includes('frame-ancestors'));
  assert.ok(!rewritten.includes('href="/old/"'));
  assert.ok(!rewritten.includes('target="_top"'));
  assert.ok(rewritten.includes('history.pushState'));
  assert.ok(rewritten.includes("Object.defineProperty(document, 'cookie'"));
  assert.ok(rewritten.includes('lux-proxy-navigate'));
});

test('buildRelayRequestUrl and buildRelayCandidateList prioritize custom + built-in + failover relays', () => {
  assert.equal(
    buildRelayRequestUrl('/api/proxy?url={url}', 'https://example.com/?a=1'),
    '/api/proxy?url=https%3A%2F%2Fexample.com%2F%3Fa%3D1',
  );

  const candidates = buildRelayCandidateList(
    'https://example.com',
    'https://my-relay.example.com/?u={url}',
  );
  assert.equal(candidates[0].id, 'custom-relay');
  assert.equal(candidates[1].id, 'builtin');
  assert.ok(candidates.length >= 4);
  assert.ok(!candidates.some((c) => c.url.includes('corsproxy.io')));
});

test('routeThroughProxyEngine avoids dead raw iframes and enables relay failover when SW is inactive', () => {
  const uvSw = routeThroughProxyEngine('https://example.com', {
    engine: 'ultraviolet',
    swActive: true,
  });
  assert.equal(uvSw.usesServiceWorker, true);
  assert.equal(uvSw.useRelayFailover, false);
  assert.ok(uvSw.frameUrl.startsWith('/uv/service/'));

  const scramjetFallback = routeThroughProxyEngine('https://example.com', {
    engine: 'scramjet',
    swActive: false,
  });
  assert.equal(scramjetFallback.usesServiceWorker, false);
  assert.equal(scramjetFallback.useRelayFailover, true);
  assert.equal(scramjetFallback.frameUrl, '');

  const cloakHtml = buildAboutBlankCloakHtml('https://example.com', 'My Drive - Google Drive');
  assert.ok(cloakHtml.includes('<title>My Drive - Google Drive</title>'));
  assert.ok(cloakHtml.includes('src="https://example.com"'));
});

test('classifyTargetLaunchability flags heavy WebSocket/DRM apps and static github.io skips /api/proxy', async () => {
  const {
    classifyTargetLaunchability,
    formatHealthStateLabel,
    isStaticGithubPagesHost,
  } = await import('./proxyEngine');

  const discordAdvice = classifyTargetLaunchability('https://discord.com/app');
  assert.equal(discordAdvice?.requiresLiveBackend, true);
  assert.equal(discordAdvice?.appName, 'Discord');

  assert.equal(classifyTargetLaunchability('https://en.wikipedia.org/wiki/Obsidian'), null);
  assert.equal(isStaticGithubPagesHost('user.github.io'), true);
  assert.equal(isStaticGithubPagesHost('localhost'), false);
  assert.equal(formatHealthStateLabel('fast'), 'Fast');
  assert.equal(formatHealthStateLabel('needs-backend'), 'Blocked / Needs Backend');

  const staticCandidates = buildRelayCandidateList('https://example.com', '', {
    includeBuiltinBackend: false,
  });
  assert.ok(!staticCandidates.some((c) => c.id === 'builtin'));
});

test('resolveCustomProxyUrl supports workers.dev hosts, UV prefixes, and blocks non-http schemes', async () => {
  const {
    CLOUDFLARE_WORKER_PROXY_SCRIPT,
    normalizeProxyPrefixUrl,
    resolveCustomProxyUrl,
  } = await import('./proxyEngine');

  assert.equal(normalizeProxyPrefixUrl('my-proxy.workers.dev'), 'https://my-proxy.workers.dev/');
  assert.equal(normalizeProxyPrefixUrl('javascript:alert(1)'), null);

  assert.equal(
    resolveCustomProxyUrl('https://discord.com/app', 'https://my-proxy.workers.dev'),
    'https://my-proxy.workers.dev/?url=https%3A%2F%2Fdiscord.com%2Fapp',
  );
  assert.ok(
    resolveCustomProxyUrl('https://discord.com/app', 'https://host.example/uv/service/').startsWith(
      'https://host.example/uv/service/',
    ),
  );
  assert.equal(resolveCustomProxyUrl('javascript:alert(1)', 'https://my-proxy.workers.dev'), '');
  assert.ok(CLOUDFLARE_WORKER_PROXY_SCRIPT.includes('Upgrade'));
});
