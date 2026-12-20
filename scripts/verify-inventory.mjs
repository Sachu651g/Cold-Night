import assert from 'node:assert/strict';

const BASE = (process.env.API_URL ?? 'http://127.0.0.1:8080').replace(/\/$/, '');

async function call(path, { method = 'GET', actor, payload } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: actor ? { 'Content-Type': 'application/json', Authorization: `Bearer ${actor.token}` } : {},
    body: method === 'POST' ? JSON.stringify({ ...(actor ? { volunteer: actor.id } : {}), ...(payload ?? {}) }) : undefined,
  });
  const body = await res.json();
  return { status: res.status, body };
}

// Test 1: Same pickup, two volunteers race concurrently -> one 200, one 409, saved owner after reload
{
  const created = await call('/inventory', { method: 'POST' });
  assert.equal(created.status, 201);
  const { board, volunteers, coordinator } = created.body;
  const [asha, kabir] = volunteers;

  const pk = await call(`/inventory/${board.id}/pickups`, {
    method: 'POST', actor: coordinator,
    payload: { collectionPointId: 'cp-library', shelterId: 'sh-maple', blankets: 6, jackets: 4 },
  });
  assert.equal(pk.status, 201);
  const pkId = pk.body.pickup.id;

  const [r1, r2] = await Promise.all([
    call(`/inventory/${board.id}/pickups/${pkId}/claim`, { method: 'POST', actor: asha }),
    call(`/inventory/${board.id}/pickups/${pkId}/claim`, { method: 'POST', actor: kabir }),
  ]);
  const statuses = [r1.status, r2.status].sort();
  assert.deepEqual(statuses, [200, 409]);

  const reloaded = await call(`/inventory/${board.id}`);
  const saved = reloaded.body.pickups.find((p) => p.id === pkId);
  assert.equal(saved.status, 'CLAIMED');
  assert.ok(saved.owner === 'asha' || saved.owner === 'kabir');
  const lib = reloaded.body.collectionPoints.find((c) => c.id === 'cp-library');
  assert.equal(lib.blankets, 12);
  assert.equal(lib.jackets, 10);
  console.log(`PASS 1: Same pickup race -> 200/409, saved owner ${saved.owner}, library stock 12B/10J`);
}

// Tests 2, 3, 4, 5, 6 on one fresh board
{
  const created = await call('/inventory', { method: 'POST' });
  assert.equal(created.status, 201);
  const { board, volunteers, coordinator } = created.body;
  const [asha, kabir] = volunteers;

  // Two different pickups at cp-north (starts 24B / 12J), each requesting 16B / 8J
  const p1 = await call(`/inventory/${board.id}/pickups`, {
    method: 'POST', actor: coordinator,
    payload: { collectionPointId: 'cp-north', shelterId: 'sh-hearth', blankets: 16, jackets: 8 },
  });
  const p2 = await call(`/inventory/${board.id}/pickups`, {
    method: 'POST', actor: coordinator,
    payload: { collectionPointId: 'cp-north', shelterId: 'sh-hearth', blankets: 16, jackets: 8 },
  });
  assert.equal(p1.status, 201);
  assert.equal(p2.status, 201);

  const [c1, c2] = await Promise.all([
    call(`/inventory/${board.id}/pickups/${p1.body.pickup.id}/claim`, { method: 'POST', actor: asha }),
    call(`/inventory/${board.id}/pickups/${p2.body.pickup.id}/claim`, { method: 'POST', actor: kabir }),
  ]);
  assert.deepEqual([c1.status, c2.status].sort(), [200, 409]);

  const afterRace = await call(`/inventory/${board.id}`);
  const north = afterRace.body.collectionPoints.find((c) => c.id === 'cp-north');
  assert.equal(north.blankets, 8);
  assert.equal(north.jackets, 4);
  const winnerPk = afterRace.body.pickups.find((p) => p.status === 'CLAIMED');
  const winnerActor = winnerPk.owner === 'asha' ? asha : kabir;
  const loserActor = winnerPk.owner === 'asha' ? kabir : asha;
  console.log(`PASS 2: Different pickups same collection point -> 200/409, cp-north left with 8B/4J`);

  // Test 3: Sufficient blankets (4 <= 8), short jackets (6 > 4) -> reject atomically, neither changes
  const pShort = await call(`/inventory/${board.id}/pickups`, {
    method: 'POST', actor: coordinator,
    payload: { collectionPointId: 'cp-north', shelterId: 'sh-maple', blankets: 4, jackets: 6 },
  });
  assert.equal(pShort.status, 201);
  const shortClaim = await call(`/inventory/${board.id}/pickups/${pShort.body.pickup.id}/claim`, {
    method: 'POST', actor: loserActor,
  });
  assert.equal(shortClaim.status, 409);
  const afterShort = await call(`/inventory/${board.id}`);
  const northAfterShort = afterShort.body.collectionPoints.find((c) => c.id === 'cp-north');
  assert.equal(northAfterShort.blankets, 8);
  assert.equal(northAfterShort.jackets, 4);
  assert.equal(afterShort.body.pickups.find((p) => p.id === pShort.body.pickup.id).owner, null);
  console.log('PASS 3: Mixed claim short on jackets rejected atomically (stock still 8B/4J, owner null)');

  // Test 4: Loser cannot deliver (403); winner delivers (200); stock NOT deducted twice
  const badDeliver = await call(`/inventory/${board.id}/pickups/${winnerPk.id}/deliver`, {
    method: 'POST', actor: loserActor,
  });
  assert.equal(badDeliver.status, 403);
  const goodDeliver = await call(`/inventory/${board.id}/pickups/${winnerPk.id}/deliver`, {
    method: 'POST', actor: winnerActor,
  });
  assert.equal(goodDeliver.status, 200);
  const northAfterDeliv = goodDeliver.body.collectionPoints.find((c) => c.id === 'cp-north');
  assert.equal(northAfterDeliv.blankets, 8);
  assert.equal(northAfterDeliv.jackets, 4);
  console.log('PASS 4: Loser 403, winner 200, delivery did not deduct stock twice (still 8B/4J)');

  // Test 5: Mid-route target update -> owner stays, supplemental covers exact shortfall, duplicate 409
  const raised = await call(`/inventory/${board.id}/shelters/sh-hearth/target`, {
    method: 'POST', actor: coordinator, payload: { blankets: 26, jackets: 14 },
  });
  assert.equal(raised.status, 200);
  const hearth = raised.body.shelters.find((s) => s.id === 'sh-hearth');
  assert.equal(hearth.stillNeededBlankets, 10);
  assert.equal(hearth.stillNeededJackets, 6);
  assert.equal(raised.body.pickups.find((p) => p.id === winnerPk.id).owner, winnerPk.owner);

  const sup1 = await call(`/inventory/${board.id}/shelters/sh-hearth/supplemental`, {
    method: 'POST', actor: coordinator, payload: { collectionPointId: 'cp-library' },
  });
  assert.equal(sup1.status, 201);
  assert.equal(sup1.body.pickup.blankets, 10);
  assert.equal(sup1.body.pickup.jackets, 6);
  assert.equal(sup1.body.pickup.supplemental, true);

  const supDup = await call(`/inventory/${board.id}/shelters/sh-hearth/supplemental`, {
    method: 'POST', actor: coordinator, payload: { collectionPointId: 'cp-library' },
  });
  assert.equal(supDup.status, 409);
  console.log('PASS 5: Target raised 16/8 -> 26/14, owner preserved, supplemental 10B/6J created, duplicate 409');

  // Test 6: Target decreased below assigned -> surplus shown, existing pickup preserved
  const lowered = await call(`/inventory/${board.id}/shelters/sh-hearth/target`, {
    method: 'POST', actor: coordinator, payload: { blankets: 8, jackets: 4 },
  });
  assert.equal(lowered.status, 200);
  const hLow = lowered.body.shelters.find((s) => s.id === 'sh-hearth');
  assert.equal(hLow.surplusBlankets, 8);
  assert.equal(hLow.surplusJackets, 4);
  assert.equal(lowered.body.pickups.find((p) => p.id === winnerPk.id).status, 'DELIVERED');
  console.log('PASS 6: Target lowered below assigned -> surplus 8B/4J shown, delivered pickup preserved');
}

console.log('ALL INVENTORY ATOMICITY & MID-ROUTE CHECKS PASSED.');
