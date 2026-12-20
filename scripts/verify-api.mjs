import assert from 'node:assert/strict';

const api = process.env.API_URL?.replace(/\/$/, '');
assert.ok(api, 'Set API_URL to the deployed API or explicit Java local API.');
const local = ['localhost', '127.0.0.1'].includes(new URL(api).hostname);
const rounds = Number(process.argv[2] ?? 10);
assert.ok(Number.isInteger(rounds) && rounds >= 10, 'Use at least 10 rounds.');
console.log(`Target: ${api} (${local ? 'Java + DynamoDB Local' : 'remote endpoint'})`);

async function request(path, { method = 'GET', actor, credentials } = {}) {
  const response = await fetch(`${api}${path}`, {
    method,
    headers: actor ? { 'Content-Type': 'application/json', Authorization: `Bearer ${credentials ?? actor.token}` } : {},
    body: actor ? JSON.stringify({ volunteer: actor.id }) : undefined,
    signal: AbortSignal.timeout(25_000),
  });
  return { status: response.status, body: await response.json() };
}

const ids = new Set();
let firstDelivery;
for (let i = 1; i <= rounds; i++) {
  const session = await request('/pickups', { method: 'POST' });
  assert.equal(session.status, 201, JSON.stringify(session.body));
  const { pickup, volunteers } = session.body;
  assert.equal(pickup.status, 'OPEN');
  assert.equal(pickup.owner, null);
  assert.ok(!ids.has(pickup.id), 'Each race requires a different pickup.');
  ids.add(pickup.id);
  const path = `/pickups/${pickup.id}`;
  const [a, b] = volunteers;
  const candidates = i % 2 ? [a, b] : [b, a];
  if (i === 2) {
    const staleActor = volunteers.find(({ id }) => id === firstDelivery.winner.id);
    const crossPickup = await request(`${path}/claim`, {
      method: 'POST', actor: staleActor, credentials: firstDelivery.winner.token,
    });
    assert.equal(crossPickup.status, 403);
    const prior = await request(firstDelivery.path);
    assert.equal(prior.body.status, 'DELIVERED');
    assert.equal(prior.body.owner, firstDelivery.winner.id);
    console.log('Isolation: prior record stayed DELIVERED, and its credential returned 403 on the new pickup.');
  }
  if (i === 1) {
    assert.equal((await request(`${path}/deliver`, { method: 'POST', actor: a })).status, 409);
    assert.equal((await request(`${path}/claim`, { method: 'POST', actor: a, credentials: b.token })).status, 403);
  }

  const outcomes = await Promise.all(candidates.map(async (actor) => ({
    actor, ...await request(`${path}/claim`, { method: 'POST', actor }),
  })));
  assert.deepEqual(outcomes.map(({ status }) => status).sort(), [200, 409], JSON.stringify(outcomes.map(({ status, body }) => ({ status, body }))));
  const winner = outcomes.find(({ status }) => status === 200).actor;
  const loser = outcomes.find(({ status }) => status === 409).actor;
  const saved = await request(path);
  assert.equal(saved.status, 200);
  assert.equal(saved.body.status, 'CLAIMED');
  assert.equal(saved.body.owner, winner.id);
  assert.ok(saved.body.claimedAt && !saved.body.deliveredAt);

  assert.equal((await request(`${path}/deliver`, { method: 'POST', actor: loser })).status, 403);
  assert.equal((await request(`${path}/deliver`, { method: 'POST', actor: winner, credentials: loser.token })).status, 403);
  const unchanged = await request(path);
  assert.equal(unchanged.body.owner, winner.id);
  assert.equal(unchanged.body.status, 'CLAIMED');

  const delivery = await request(`${path}/deliver`, { method: 'POST', actor: winner });
  assert.equal(delivery.status, 200);
  const final = await request(path);
  assert.equal(final.body.status, 'DELIVERED');
  assert.equal(final.body.owner, winner.id);
  assert.ok(final.body.deliveredAt);
  if (i === 1) firstDelivery = { path, winner };
  assert.equal((await request(`${path}/deliver`, { method: 'POST', actor: winner })).status, 409);
  console.log(`#${String(i).padStart(2, '0')} claims 200/409 | saved owner ${winner.id} | loser 403 | winner 200 | DELIVERED after reload`);
}
console.log(`PASS ${rounds}/${rounds} fresh pickups; each saved exactly one owner and allowed only that owner to deliver.`);
