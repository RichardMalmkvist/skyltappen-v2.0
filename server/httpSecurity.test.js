const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const {configuredPortalOrigin,installHttpSecurity} = require('./httpSecurity');

test('only full HTTPS origins are accepted for portal configuration', () => {
  assert.equal(configuredPortalOrigin('https://skyltar-rjl.se/'),'https://skyltar-rjl.se');
  for (const origin of ['*','http://skyltar-rjl.se','https://skyltar-rjl.se/projekt','https://user@skyltar-rjl.se','https://skyltar-rjl.se/?q=1']) {
    assert.equal(configuredPortalOrigin(origin),null);
  }
});

test('development allows the local portal over HTTP while keeping resource protections', async t => {
  const app = express();
  installHttpSecurity(app,{development:true});
  app.get('/api/test',(_req,res) => res.json({ok:true}));
  const server = await new Promise(resolve => {
    const listener = app.listen(0,'127.0.0.1',() => resolve(listener));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/api/test`;
  for (const origin of ['http://localhost:3000','http://127.0.0.1:3000','http://[::1]:3000']) {
    const response = await fetch(url,{headers:{Origin:origin}});
    assert.equal(response.headers.get('access-control-allow-origin'),origin);
    assert.equal(response.headers.get('strict-transport-security'),null);
    assert.doesNotMatch(response.headers.get('content-security-policy'),/upgrade-insecure-requests/);
    assert.match(response.headers.get('content-security-policy'),/object-src 'none'/);
  }
  const otherHost = await fetch(url,{headers:{Origin:'http://localhost.other.test:3000'}});
  assert.equal(otherHost.headers.get('access-control-allow-origin'),null);
});
