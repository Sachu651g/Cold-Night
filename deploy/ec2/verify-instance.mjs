#!/usr/bin/env node
import assert from 'node:assert/strict';
const base = process.env.app_url ?? process.env.APP_URL ?? 'http://127.0.0.1:8080';
const get=path=>fetch(new URL(path,base));
const front=await get('/');
assert.equal(front.status,200);
assert.match(front.headers.get('content-type'),/text\/html/);
assert.equal(front.headers.get('cache-control'),'no-store');
assert.match(front.headers.get('content-security-policy'),/connect-src 'self'/);
const html=await front.text();
for (const match of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)){
  const asset=await get(match[1]);
  assert.equal(asset.status,200,match[1]);
  assert.match(asset.headers.get('cache-control'),/immutable/);
  assert.match(asset.headers.get('content-type'), match[1].endsWith('.js')?/javascript/:/css/);
}
assert.match(html,/\/assets\/.*\.js/);
assert.equal((await get('/template.yaml')).status,404);
assert.equal((await get('/pickups')).status,404);
const test=await fetch(new URL('/api/pickups',base),{method:'POST'});
assert.equal(test.status,201);
const pickup=(await test.json()).pickup;
const saved=await get('/api/pickups/'+pickup.id);
assert.equal(saved.status,200);
assert.equal((await saved.json()).id,pickup.id);
console.log('PASS: compiled assets, same-origin /api create and read, and instance header checks.');
