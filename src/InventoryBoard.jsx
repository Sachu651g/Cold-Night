import React, { useEffect, useState } from 'react';
import { connection } from './api.js';
import { InventoryScene3D } from './InventoryScene3D.jsx';
import './inventory.css';

const mode = import.meta.env.VITE_API_MODE;
const configuredUrl = import.meta.env.VITE_API_URL;
const local = mode === 'local' && import.meta.env.DEV;
const ec2 = mode === 'ec2';
const base = local ? '/local-api' : ec2 ? '/api' : configuredUrl?.replace(/\/$/, '');

async function invCall(path, { method = 'GET', actor, payload } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: actor ? { 'Content-Type': 'application/json', Authorization: `Bearer ${actor.token}` } : {},
    body: method === 'POST' ? JSON.stringify({ ...(actor ? { volunteer: actor.id } : {}), ...(payload ?? {}) }) : undefined,
    cache: 'no-store',
  });
  const body = await res.json();
  return { status: res.status, body };
}

export function InventoryBoard({ initialVolunteers, onSimChange } = {}) {
  const [session, setSession] = useState(null); // { board, volunteers, coordinator }
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [nameA, setNameA] = useState(initialVolunteers?.[0]?.name ?? 'Asha Rao');
  const [nameB, setNameB] = useState(initialVolunteers?.[1]?.name ?? 'Kabir Sen');
  const [cpId, setCpId] = useState('cp-north');
  const [shId, setShId] = useState('sh-hearth');
  const [blankets, setBlankets] = useState(16);
  const [jackets, setJackets] = useState(8);
  const [targetEdits, setTargetEdits] = useState({});
  const [supCp, setSupCp] = useState({});
  const [activeSim, setActiveSim] = useState(null); // { pickupId, shelterId, kind, progress, label }

  function runSim({ pickupId, shelterId, kind, label, durationMs = 2600 }) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
    return new Promise((resolve) => {
      const start = performance.now();
      const step = (now) => {
        const p = Math.min(1, (now - start) / durationMs);
        const sim = { pickupId, shelterId, kind, progress: p, label };
        setActiveSim(sim);
        onSimChange?.(sim);
        if (p < 1) requestAnimationFrame(step);
        else {
          setTimeout(() => {
            setActiveSim(null);
            onSimChange?.(null);
          }, 450);
          resolve();
        }
      };
      requestAnimationFrame(step);
    });
  }

  const board = session?.board;
  const volMap = Object.fromEntries((session?.volunteers ?? []).map((v) => [v.id, v]));

  async function initBoard(customA = nameA, customB = nameB) {
    if (!connection.ready) return;
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      const cleanA = String(customA ?? '').trim();
      const cleanB = String(customB ?? '').trim();
      const payload = cleanA && cleanB ? { volunteerA: cleanA, volunteerB: cleanB } : undefined;
      const { status, body } = await invCall('/inventory', { method: 'POST', payload });
      if (status !== 201) throw new Error(body?.message ?? `HTTP ${status}`);
      setSession(body);
      const edits = {};
      const cps = {};
      body.board.shelters.forEach((sh) => {
        edits[sh.id] = { blankets: sh.requestedBlankets, jackets: sh.requestedJackets };
        cps[sh.id] = 'cp-library';
      });
      setTargetEdits(edits);
      setSupCp(cps);
      setFeedback(`Loaded inventory board for ${body.volunteers[0].name} & ${body.volunteers[1].name} from DynamoDB.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    initBoard();
  }, []);

  async function reloadBoard(silent) {
    if (!board) return;
    const { status, body } = await invCall(`/inventory/${board.id}`);
    if (status === 200) {
      setSession((prev) => ({ ...prev, board: body }));
      if (!silent) setFeedback('Reloaded live stock & shelter totals via consistent GET.');
    }
  }

  async function createMixedPickup(e) {
    e.preventDefault();
    if (!session || busy) return;
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      const { status, body } = await invCall(`/inventory/${board.id}/pickups`, {
        method: 'POST',
        actor: session.coordinator,
        payload: {
          collectionPointId: cpId,
          shelterId: shId,
          blankets: Number(blankets),
          jackets: Number(jackets),
        },
      });
      if (status !== 201) {
        setError(body?.message ?? `HTTP ${status}`);
      } else {
        setSession((prev) => ({ ...prev, board: body.board }));
        setFeedback(`Created OPEN pickup for ${blankets} blankets + ${jackets} jackets. Stock is reserved only when claimed.`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function claimAs(pickupId, volunteerId) {
    if (!session || busy) return;
    const pk = board?.pickups.find((p) => p.id === pickupId);
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      const { status, body } = await invCall(`/inventory/${board.id}/pickups/${pickupId}/claim`, {
        method: 'POST',
        actor: volMap[volunteerId],
      });
      if (status === 200) {
        await runSim({
          pickupId,
          shelterId: pk?.shelterId,
          kind: 'claim',
          durationMs: 1100,
          label: `Reserving ${pk?.blankets ?? 0}B + ${pk?.jackets ?? 0}J atomically for ${volMap[volunteerId].name}…`,
        });
        setSession((prev) => ({ ...prev, board: body }));
        setFeedback(`Claim accepted (HTTP 200) for ${volMap[volunteerId].name}. Both items reserved atomically.`);
        await reloadBoard(true);
      } else {
        await runSim({
          pickupId,
          shelterId: pk?.shelterId,
          kind: 'reject',
          durationMs: 950,
          label: `Blocked (HTTP ${status}) — rolling back transaction, stock untouched.`,
        });
        if (body?.board) setSession((prev) => ({ ...prev, board: body.board }));
        setError(`HTTP ${status}: ${body?.message ?? 'Claim rejected.'}`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function racePickup(pickupId) {
    if (!session || busy) return;
    const pk = board?.pickups.find((p) => p.id === pickupId);
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      const results = await Promise.all(
        session.volunteers.map(async (v) => {
          const r = await invCall(`/inventory/${board.id}/pickups/${pickupId}/claim`, {
            method: 'POST',
            actor: v,
          });
          return { name: v.name, ...r };
        })
      );
      const winner = results.find((r) => r.status === 200);
      await runSim({
        pickupId,
        shelterId: pk?.shelterId,
        kind: winner ? 'claim' : 'reject',
        durationMs: 1300,
        label: winner
          ? `Concurrent race resolved — ${winner.name} won (HTTP 200), loser rejected (HTTP 409).`
          : `Both claims rejected — stock untouched.`,
      });
      await reloadBoard(true);
      const summary = results.map((r) => `${r.name}: HTTP ${r.status}`).join(' · ');
      const ok = results.filter((r) => r.status === 200).length === 1 && results.filter((r) => r.status === 409).length === 1;
      if (ok) setFeedback(`Claim race verified — ${summary}. Reloaded persisted owner & stock.`);
      else setError(`Race result: ${summary}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function deliverAs(pickupId, volunteerId) {
    if (!session || busy) return;
    const pk = board?.pickups.find((p) => p.id === pickupId);
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      const { status, body } = await invCall(`/inventory/${board.id}/pickups/${pickupId}/deliver`, {
        method: 'POST',
        actor: volMap[volunteerId],
      });
      if (status === 200) {
        await runSim({
          pickupId,
          shelterId: pk?.shelterId,
          kind: 'deliver',
          durationMs: 2200,
          label: `In transit: ${volMap[volunteerId].name} delivering ${pk?.blankets ?? 0}B + ${pk?.jackets ?? 0}J to ${shName(pk?.shelterId)}…`,
        });
        setSession((prev) => ({ ...prev, board: body }));
        setFeedback(`Delivered by ${volMap[volunteerId].name} (HTTP 200). Collection stock was NOT deducted again.`);
      } else {
        await runSim({
          pickupId,
          shelterId: pk?.shelterId,
          kind: 'reject',
          durationMs: 1100,
          label: `Blocked non-owner ${volMap[volunteerId].name} (HTTP ${status}) — only assigned owner can deliver.`,
        });
        setError(`HTTP ${status}: ${body?.message ?? 'Delivery rejected.'}`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveTarget(shelterId) {
    if (!session || busy) return;
    const edit = targetEdits[shelterId];
    if (!edit) return;
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      const { status, body } = await invCall(`/inventory/${board.id}/shelters/${shelterId}/target`, {
        method: 'POST',
        actor: session.coordinator,
        payload: { blankets: Number(edit.blankets), jackets: Number(edit.jackets) },
      });
      if (status === 200) {
        setSession((prev) => ({ ...prev, board: body }));
        setFeedback('Shelter target updated. Existing claimed/delivered pickups stay intact.');
      } else {
        setError(`HTTP ${status}: ${body?.message ?? 'Could not update target.'}`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function createSupplemental(shelterId) {
    if (!session || busy) return;
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      const { status, body } = await invCall(`/inventory/${board.id}/shelters/${shelterId}/supplemental`, {
        method: 'POST',
        actor: session.coordinator,
        payload: { collectionPointId: supCp[shelterId] || 'cp-library' },
      });
      if (body?.board) setSession((prev) => ({ ...prev, board: body.board }));
      if (status === 201) {
        setFeedback(`Supplemental pickup created for missing ${body.pickup.blankets} blankets + ${body.pickup.jackets} jackets.`);
      } else {
        setError(`HTTP ${status}: ${body?.message ?? 'Supplemental pickup rejected.'}`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const cpName = (id) => board?.collectionPoints.find((c) => c.id === id)?.name ?? id;
  const shName = (id) => board?.shelters.find((s) => s.id === id)?.name ?? id;
  const actorName = (id) => session?.volunteers.find((v) => v.id === id)?.name ?? id;

  return (
    <section className="inv-board" aria-label="Multi-item blanket and jacket inventory board">
      <div className="inv-head">
        <div>
          <p className="eyebrow">BLANKET RUN · ATOMIC DYNAMODB TRANSACTIONS</p>
          <h2>Collection Stock &amp; Shelter Requests</h2>
          <p className="inv-sub">3 fictional collection points · 2 shelters · blankets + jackets reserved atomically on claim.</p>
        </div>
        <div className="inv-head-actions">
          <button type="button" className="secondary" disabled={busy} onClick={() => reloadBoard(false)}>Reload board</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => initBoard(nameA, nameB)}>Reset inventory demo</button>
        </div>
      </div>

      <form className="inv-card inv-create" onSubmit={(e) => { e.preventDefault(); initBoard(nameA, nameB); }}>
        <p className="inv-kicker">VOLUNTEERS (DYNAMIC · STORED IN DYNAMODB)</p>
        <div className="inv-create-row">
          <label>Volunteer 1
            <input type="text" maxLength={40} value={nameA} onChange={(e) => setNameA(e.target.value)} placeholder="e.g. Riya Verma" />
          </label>
          <label>Volunteer 2
            <input type="text" maxLength={40} value={nameB} onChange={(e) => setNameB(e.target.value)} placeholder="e.g. Dev Patel" />
          </label>
          <button type="submit" className="secondary" disabled={busy || !nameA.trim() || !nameB.trim()}>Apply volunteer names</button>
        </div>
      </form>

      <InventoryScene3D board={board} flashError={!!error} activeSim={activeSim} />

      {feedback && <p className="inv-msg ok" role="status">{feedback}</p>}
      {error && <p className="inv-msg err" role="alert">{error}</p>}

      {board && (
        <>
          <div className="inv-grid-3">
            {board.collectionPoints.map((cp) => (
              <article key={cp.id} className="inv-card">
                <p className="inv-kicker">COLLECTION POINT</p>
                <h3>{cp.name}</h3>
                <div className="inv-stock-pair">
                  <div><span>Blankets</span><strong>{cp.blankets}</strong></div>
                  <div><span>Jackets</span><strong>{cp.jackets}</strong></div>
                </div>
              </article>
            ))}
          </div>

          <div className="inv-grid-2">
            {board.shelters.map((sh) => {
              const edit = targetEdits[sh.id] ?? { blankets: sh.requestedBlankets, jackets: sh.requestedJackets };
              const hasShortfall = sh.stillNeededBlankets > 0 || sh.stillNeededJackets > 0;
              const hasSurplus = sh.surplusBlankets > 0 || sh.surplusJackets > 0;
              return (
                <article key={sh.id} className={`inv-card ${hasSurplus ? 'inv-surplus' : ''}`}>
                  <p className="inv-kicker">SHELTER · TARGET V{sh.targetVersion}</p>
                  <h3>{sh.name}</h3>
                  <table className="inv-table">
                    <thead>
                      <tr><th>Item</th><th>Req</th><th>Asg</th><th>Del</th><th>Need</th><th>Surplus</th></tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>Blankets</td>
                        <td>{sh.requestedBlankets}</td>
                        <td>{sh.assignedBlankets}</td>
                        <td>{sh.deliveredBlankets}</td>
                        <td><b>{sh.stillNeededBlankets}</b></td>
                        <td>{sh.surplusBlankets > 0 ? <b className="warn">{sh.surplusBlankets}</b> : 0}</td>
                      </tr>
                      <tr>
                        <td>Jackets</td>
                        <td>{sh.requestedJackets}</td>
                        <td>{sh.assignedJackets}</td>
                        <td>{sh.deliveredJackets}</td>
                        <td><b>{sh.stillNeededJackets}</b></td>
                        <td>{sh.surplusJackets > 0 ? <b className="warn">{sh.surplusJackets}</b> : 0}</td>
                      </tr>
                    </tbody>
                  </table>
                  {hasSurplus && (
                    <p className="inv-note warn">
                      Surplus detected above current target — existing pickups are preserved for coordinator review (never silently cancelled).
                    </p>
                  )}
                  <div className="inv-target-edit">
                    <label>Blankets target
                      <input type="number" min="0" max="500" value={edit.blankets}
                        onChange={(e) => setTargetEdits((p) => ({ ...p, [sh.id]: { ...edit, blankets: e.target.value } }))} />
                    </label>
                    <label>Jackets target
                      <input type="number" min="0" max="500" value={edit.jackets}
                        onChange={(e) => setTargetEdits((p) => ({ ...p, [sh.id]: { ...edit, jackets: e.target.value } }))} />
                    </label>
                    <button type="button" className="secondary" disabled={busy} onClick={() => saveTarget(sh.id)}>
                      Update target
                    </button>
                  </div>
                  {hasShortfall && (
                    <div className="inv-sup-row">
                      <select value={supCp[sh.id] ?? 'cp-library'}
                        onChange={(e) => setSupCp((p) => ({ ...p, [sh.id]: e.target.value }))}>
                        {board.collectionPoints.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                      <button type="button" className="primary" disabled={busy} onClick={() => createSupplemental(sh.id)}>
                        Create supplemental ({sh.stillNeededBlankets}B / {sh.stillNeededJackets}J)
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          <form className="inv-card inv-create" onSubmit={createMixedPickup}>
            <p className="inv-kicker">COORDINATOR · CREATE MIXED PICKUP</p>
            <div className="inv-create-row">
              <label>Collection point
                <select value={cpId} onChange={(e) => setCpId(e.target.value)}>
                  {board.collectionPoints.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.blankets}B / {c.jackets}J)</option>
                  ))}
                </select>
              </label>
              <label>Shelter
                <select value={shId} onChange={(e) => setShId(e.target.value)}>
                  {board.shelters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <label>Blankets
                <input type="number" min="0" max="200" value={blankets} onChange={(e) => setBlankets(e.target.value)} />
              </label>
              <label>Jackets
                <input type="number" min="0" max="200" value={jackets} onChange={(e) => setJackets(e.target.value)} />
              </label>
              <button type="submit" className="primary" disabled={busy}>Create pickup</button>
            </div>
          </form>

          <div className="inv-pickups">
            <p className="inv-kicker">PICKUPS ({board.pickups.length})</p>
            {board.pickups.length === 0 ? (
              <p className="inv-sub">No mixed pickups created yet. Create one above to test atomic stock reservation.</p>
            ) : (
              board.pickups.map((pk) => (
                <article key={pk.id} className={`inv-pk inv-pk-${pk.status.toLowerCase()}`}>
                  <div>
                    <strong>{cpName(pk.collectionPointId)} → {shName(pk.shelterId)}</strong>
                    <span className="inv-pk-meta">
                      {pk.blankets} blankets · {pk.jackets} jackets · <b>{pk.status}</b>
                      {pk.supplemental ? ' · Supplemental' : ''}
                      {pk.owner ? ` · Owner: ${actorName(pk.owner)}` : ''}
                    </span>
                  </div>
                  <div className="inv-pk-actions">
                    {pk.status === 'OPEN' && (
                      <>
                        {(session?.volunteers ?? []).map((v) => (
                          <button key={v.id} type="button" className="secondary" disabled={busy} onClick={() => claimAs(pk.id, v.id)}>
                            Claim {v.name.split(' ')[0]}
                          </button>
                        ))}
                        <button type="button" className="primary" disabled={busy} onClick={() => racePickup(pk.id)}>Race both</button>
                      </>
                    )}
                    {pk.status === 'CLAIMED' && (
                      <>
                        <button type="button" className="primary" disabled={busy} onClick={() => deliverAs(pk.id, pk.owner)}>
                          {activeSim?.pickupId === pk.id && activeSim.kind === 'deliver'
                            ? 'In transit to shelter…'
                            : `Deliver as ${actorName(pk.owner).split(' ')[0]}`}
                        </button>
                        <button type="button" className="secondary" disabled={busy} onClick={() => deliverAs(pk.id, pk.owner === 'asha' ? 'kabir' : 'asha')}>
                          Test non-owner (403)
                        </button>
                      </>
                    )}
                    {pk.status === 'DELIVERED' && <span className="inv-done-pill">Delivered ✓</span>}
                  </div>
                </article>
              ))
            )}
          </div>
        </>
      )}
    </section>
  );
}
