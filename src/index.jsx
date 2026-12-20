import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { connection, expectStatus, request } from './api.js';
import { WinterStage } from './WinterStage.jsx';
import './styles.css';
import { ChapterBackdrop, chapters, captions } from './ChapterBackdrop.jsx';
import './continuum.css';
import { ClaimTrace, DispatchInsights } from './DispatchInsights.jsx';
import './insights.css';
import { SplitDispatch } from './SplitDispatch.jsx';
import { ScenarioForm } from './ScenarioForm.jsx';
import { DispatchPlanner } from './DispatchPlanner.jsx';
import { DispatchIntelligence } from './DispatchIntelligence.jsx';
import { CinemaExperience } from './CinemaExperience.jsx';
import { InventoryBoard } from './InventoryBoard.jsx';

const dateFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
});

function stamp(value) {
  return `${dateFormat.format(new Date(value))} IST`;
}

function Activity({ pickup, owner }) {
  const steps = [
    { title: 'Pickup opened', detail: 'Blankets reserved at the campus collection desk', time: pickup.openedAt },
    { title: pickup.claimedAt ? 'Pickup claimed' : 'Claim pending', detail: owner ? `Assigned to ${owner.name}` : 'Awaiting a volunteer claim', time: pickup.claimedAt },
    { title: pickup.deliveredAt ? 'Delivery confirmed' : 'Delivery pending', detail: pickup.deliveredAt ? 'Fictional handoff recorded for the shelter' : 'The pickup owner will confirm the handoff', time: pickup.deliveredAt },
  ];
  return (
    <section className="activity" aria-labelledby="activity-title">
      <h2 id="activity-title">Status timeline</h2>
      <ol>
        {steps.map(({ title, detail, time }, index) => (
          <li key={title} style={{'--i':index}} className={time ? 'complete' : 'upcoming'}>
            <span className="activity-dot" aria-hidden="true" />
            <div><strong>{title}</strong><p>{detail}</p></div>
            {time && <time dateTime={time}>{stamp(time)}</time>}
          </li>
        ))}
      </ol>
    </section>
  );
}

function ClaimResponses({ volunteers, outcomes, operation, pickup, confirmed, owner }) {
  const verified = confirmed && outcomes?.filter(({ status }) => status === 200).length === 1
    && outcomes.some(({ status }) => status === 409)
    && outcomes.find(({ status }) => status === 200)?.actor === pickup.owner;
  return (
    <section className="claim-panel" aria-labelledby="claim-title">
      <h2 id="claim-title">Competing claims</h2>
      <p>One click sends both fictional volunteers’ requests to the same pickup.</p>
      <div className="contenders">
        {volunteers.map((volunteer) => {
          const outcome = outcomes?.find(({ actor }) => actor === volunteer.id);
          return (
            <article key={volunteer.id} aria-label={volunteer.name}
              data-phase={operation === 'claim' && !outcome ? 'pending' : undefined}
              className={outcome?.status === 200 ? 'accepted' : outcome?.status === 409 ? 'conflict' : ''}>
              <span className="volunteer-initials" aria-hidden="true">{volunteer.name.split(/\s+/).slice(0, 2).map(name => Array.from(name)[0]).join('')}</span>
              <div><h3>{volunteer.name}</h3><p>Fictional volunteer</p></div>
              <strong className="response-code" key={outcome?.status ?? operation ?? 'idle'}>
                {outcome?.status != null ? `HTTP ${outcome.status}` : outcome ? 'No response'
                  : operation === 'claim' ? 'Request pending' : 'Ready'}
              </strong>
              {outcome && <p className="response-detail">{outcome.message}</p>}
            </article>
          );
        })}
      </div>
      {owner && confirmed && (
        <div className="persisted" role="status">
          <span>Persisted owner</span>
          <strong>{owner.name}</strong>
          <small>{verified ? 'One claim accepted. One conflict. Owner verified by GET.' : 'Owner verified by GET.'}</small>
        </div>
      )}
    </section>
  );
}

function App() {
  const [previewMode, setPreviewMode] = useState(() => {
    const param = new URLSearchParams(location.search).get('preview');
    if (param === '0') return false;
    if (param === '1') return true;
    try { return localStorage.getItem('coldnight.preview') !== 'classic'; } catch { return true; }
  });
  function togglePreview(next) {
    setPreviewMode(next);
    try { localStorage.setItem('coldnight.preview', next ? 'cinema' : 'classic'); } catch {}
    if (location.search.includes('preview=')) {
      const url = new URL(location.href);
      url.searchParams.delete('preview');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  }
  const [view, setView] = useState('Overview');
  const [direction, setDirection] = useState(1);
  const chapter = chapters.indexOf(view);
  function navigate(next) {
    if (next === view) return;
    setDirection(chapters.indexOf(next) > chapter ? 1 : -1);
    setView(next);
    if (window.scrollY > 100) window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  const [sample, setSample] = useState(null);
  const [outcomes, setOutcomes] = useState(null);
  const [trace, setTrace] = useState(null);
  const [operation, setOperation] = useState(connection.ready ? 'create' : null);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [scenarioOpen, setScenarioOpen] = useState(false);
  const [scenarioError, setScenarioError] = useState('');
  const [pickupMode, setPickupMode] = useState('classic');

  async function create(signal, payload) {
    setOperation('create');
    setError('');
    setScenarioError('');
    try {
      const next = expectStatus(await request('/pickups', { method: 'POST', signal, payload }), 201);
      setSample(next);
      setOutcomes(null);
      setTrace(null);
      setConfirmed(false);
      setScenarioOpen(false);
      if (payload) navigate('Overview');
    } catch (failure) {
      if (!signal?.aborted) {
        if (payload) setScenarioError(failure.message);
        else setError(failure.message);
      }
    } finally {
      if (!signal?.aborted) setOperation(null);
    }
  }

  useEffect(() => {
    if (location.search.includes('preview=')) {
      const url = new URL(location.href);
      url.searchParams.delete('preview');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  }, []);
  useEffect(() => {
    if (!connection.ready) return;
    const controller = new AbortController();
    create(controller.signal);
    return () => controller.abort();
  }, []);

  const pickup = sample?.pickup;
  const owner = sample?.volunteers.find(({ id }) => id === pickup?.owner);
  const path = pickup ? `/pickups/${pickup.id}` : null;

  async function getLatest(onResponse) {
    const response = await request(path);
    onResponse?.(response.status);
    const current = expectStatus(response, 200);
    setSample((previous) => ({ ...previous, pickup: current }));
    setConfirmed(true);
    return current;
  }

  async function reload() {
    setOperation('read');
    setError('');
    setConfirmed(false);
    try {
      await getLatest();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setOperation(null);
    }
  }

  async function race() {
    navigate('Claim Test');
    setOperation('claim');
    setError('');
    setOutcomes(null);
    setTrace(null);
    setConfirmed(false);
    const t0 = performance.now();

    const results = await Promise.all(sample.volunteers.map(async (actor) => {
      const offsetMs = performance.now() - t0;
      try {
        const { status, body } = await request(`${path}/claim`, { method: 'POST', actor });
        return { actor: actor.id, status, offsetMs, endMs: performance.now()-t0,
          message: status === 200 ? 'Pickup assigned.' : status === 409 ? (body?.message ?? 'Claim not accepted.') : body?.message ?? 'Unexpected response.' };
      } catch (failure) {
        return { actor: actor.id, status: null, offsetMs, endMs: performance.now()-t0, message: failure.message };
      }
    }));

    setOutcomes(results);
    const readStart = performance.now()-t0;
    let readStatus = null;
    try {
      const current = await getLatest(status=>{ readStatus=status; });
      const accepted = results.filter(({ status }) => status === 200);
      if (accepted.length !== 1 || results.filter(({ status }) => status === 409).length !== 1
        || current.status !== 'CLAIMED' || accepted[0]?.actor !== current.owner) {
        setError('The expected claim race could not be verified. The responses and latest pickup are shown below.');
      }
    } catch (failure) {
      setError(`Could not verify the persisted owner. ${failure.message}`);
    } finally {
      const end = performance.now()-t0;
      setTrace({totalMs:end,read:{startMs:readStart,endMs:end,status:readStatus}});
      setOperation(null);
    }
  }

  async function deliver() {
    setOperation('deliver');
    setError('');
    setConfirmed(false);
    try {
      expectStatus(await request(`${path}/deliver`, { method: 'POST', actor: owner }), 200);
      const actual = await getLatest();
      if (actual.status !== 'DELIVERED') throw new Error('A delivery was accepted, but the reload could not verify its final status.');
    } catch (failure) {
      setError(`${failure.message} Reload the pickup to check its current state.`);
    } finally {
      setOperation(null);
    }
  }

  async function splitAction(action) {
    if (operation || !path) return;
    const actor = action === 'raise' || action === 'split' ? sample.coordinator
      : sample.volunteers.find(v => action === 'claim-extra' ? v.id !== pickup.owner : v.id === pickup.extra?.owner);
    if (!actor) return;
    setOperation(action);
    setError('');
    try {
      const change = expectStatus(await request(`${path}/${action}`, {method:'POST', actor}), 200);
      const saved = await getLatest();
      const recordMatches = action === 'raise' ? saved.requested === change.requested && !!saved.demandRaisedAt
        : action === 'split' ? !!saved.extra?.openedAt
        : action === 'claim-extra' ? saved.extra?.owner === actor.id
        : saved.extra?.status === 'DELIVERED';
      if (!recordMatches) throw new Error('The latest saved state did not confirm this change.');
    } catch (failure) {
      setError(`${failure.message} Verify saved state before trying again.`);
    } finally {
      setOperation(null);
    }
  }

  const verified = !!(confirmed && owner && outcomes?.filter(r => r.status === 200).length === 1
    && outcomes.filter(r => r.status === 409).length === 1
    && outcomes.find(r => r.status === 200).actor === pickup.owner);
  const flow = ['OPEN', 'CLAIMED', 'DELIVERED'];
  const stages = pickup ? flow.indexOf(pickup.status) : -1;
  const progress = pickup && <ol className="flow" aria-label="Pickup status">
    {flow.map((stage,i) => <li key={stage} className={i === stages ? 'current' : i < stages ? 'past' : ''}
      aria-current={i === stages ? 'step' : undefined}><i>{i < stages ? '✓' : `0${i+1}`}</i>
      {stage.charAt(0)+stage.slice(1).toLowerCase()}</li>)}
  </ol>;
  const raceButton = pickup?.status === 'OPEN' && <button className="primary" disabled={!!operation} onClick={race}>
    {operation === 'claim' ? 'Running two claims…' : 'Run claim demo'} <span aria-hidden="true">↗</span></button>;
  const deliveryButton = pickup?.status === 'CLAIMED' && <button className="primary" disabled={!!operation || !owner || !confirmed} onClick={deliver}>
    {operation === 'deliver' ? 'Saving delivery…' : `Mark delivered as ${owner?.name.split(' ')[0] ?? 'owner'}`} <span aria-hidden="true">↗</span></button>;
  function exportActivity(){
    const lines = [['event','timestamp','pickup_id'], ['Pickup opened',pickup.openedAt,pickup.id],
      ...(pickup.claimedAt ? [['Pickup claimed',pickup.claimedAt,pickup.id]] : []),
      ...(pickup.deliveredAt ? [['Delivery confirmed',pickup.deliveredAt,pickup.id]] : []),
      ...[[pickup.demandRaisedAt,'Shelter demand raised'],[pickup.extra?.openedAt,'Second pickup opened'],
        [pickup.extra?.claimedAt,'Second pickup claimed'],[pickup.extra?.deliveredAt,'Second pickup delivered']]
        .filter(([t])=>t).map(([t,label])=>[label,t,pickup.id])];
    lines.splice(1,lines.length-1,...lines.slice(1).sort((a,b)=>a[1].localeCompare(b[1])));
    const url = URL.createObjectURL(new Blob([lines.map(row=>row.join(',')).join('\n')+'\n'],{type:'text/csv;charset=utf-8'}));
    const link = document.createElement('a'); link.href=url; link.download='coldnight-activity.csv'; link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  if (previewMode) {
    return (
      <CinemaExperience
        view={view}
        navigate={navigate}
        connection={connection}
        pickup={pickup}
        sample={sample}
        owner={owner}
        outcomes={outcomes}
        trace={trace}
        operation={operation}
        error={error}
        confirmed={confirmed}
        scenarioOpen={scenarioOpen}
        setScenarioOpen={setScenarioOpen}
        scenarioError={scenarioError}
        setScenarioError={setScenarioError}
        create={create}
        reload={reload}
        race={race}
        deliver={deliver}
        splitAction={splitAction}
        exportActivity={exportActivity}
        onExitPreview={() => togglePreview(false)}
      />
    );
  }
  return (
    <main className="dispatch-shell" data-chapter={chapter} style={{'--chapter':chapter,'--dir':direction,'--chapters':chapters.length}}>
      <ChapterBackdrop chapter={chapter} />
      <header className="topbar">
        <div className="top-inner">
          <button className="wordmark" onClick={() => navigate('Overview')} aria-label="ColdNight Dispatch overview">
            <span className="mark" aria-hidden="true">✳</span><span>ColdNight<span className="brand-tail"> Dispatch</span><small>WINTER RELIEF NETWORK</small></span>
          </button>
          <nav aria-label="Main navigation">
            <i className="nav-runner" aria-hidden="true"/>
            {chapters.map((tab,i) =>
              <button key={tab} aria-current={tab===view?'page':undefined} onClick={() => navigate(tab)}><span aria-hidden="true">0{i+1}</span>{tab}</button>)}
          </nav>
          <button type="button" className="preview-toggle-btn" onClick={() => togglePreview(true)}>Cinema preview</button>
          <span className="connection"><i aria-hidden="true" className={connection.ready?'ready':''}/>{connection.label}</span>
        </div>
      </header>
      <div className="content">
      {!pickup && <section className="empty-state">
        <p className="eyebrow">CAMPUS WINTER DRIVE</p>
        <h1>{operation ? 'Loading sample pickup…' : 'No pickup loaded'}</h1>
        {!connection.ready && <p>Configure the AWS endpoint or start the explicit DynamoDB Local mode.</p>}
        {error && <p role="alert">{error}</p>}
        {connection.ready && !operation && <button className="primary" onClick={() => create()}>Try loading a sample</button>}
        {operation && <p role="status">Requesting a fictional pickup from the backend.</p>}
      </section>}
      {pickup && <>
        <section className="opening spatial-opening" aria-label="ColdNight field station">
          <div className="intro shot-copy" key={view} data-motion="chapter-copy">
            {view === 'Overview' && <>
              <p className="eyebrow"><span>✳</span> 01 / WINTER RELIEF</p>
              <h1 id="pickup-title">{pickup.shelter}</h1><p className="subtitle">Winter pickup.</p>
              <p className="need">Needs <strong>{pickup.requested ?? pickup.blankets} winter blankets</strong>. {pickup.demandRaisedAt ? 'The original pickup stays intact; the extra blankets have a separate route.' : 'Assign one volunteer so the team doesn’t make the same trip twice.'}</p>
              <dl className="pickup-details"><div><dt>Collect from</dt><dd>{pickup.pickupSite}</dd></div>
                <div><dt>Pickup deadline</dt><dd><time dateTime={pickup.deadline}>{stamp(pickup.deadline)}</time></dd></div></dl>
              <div className="actions">{raceButton}{deliveryButton}{pickup.status==='DELIVERED'&&<strong className="delivery-label">Handoff complete</strong>}
                <button className="quiet" onClick={() => navigate('Pickups')}>Explore pickup ↗</button></div>
            </>}
            {view === 'Pickups' && <>
              <p className="eyebrow">02 / COLLECTION POINT</p><h1>Pickup record.</h1>
              <h2 className="subject">{pickup.shelter}</h2>
              <p className="need">{pickup.blankets} winter blankets · <strong>{pickup.status}</strong></p>
              <dl className="pickup-details"><div><dt>Collection point</dt><dd>{pickup.pickupSite}</dd></div>
                <div><dt>Pickup deadline</dt><dd>{stamp(pickup.deadline)}</dd></div><div><dt>Recorded owner</dt><dd>{owner?.name ?? 'Not claimed'}</dd></div></dl>
              <div className="actions"><button className="primary" onClick={() => navigate('Claim Test')}>Open claim test <span aria-hidden="true">↗</span></button>{deliveryButton}<a className="insight-jump" href="#split-dispatch">Demand simulation <span aria-hidden="true">↓</span></a></div>
            </>}
            {view === 'Claim Test' && <>
              <p className="eyebrow">03 / SHARED PICKUP</p><h1>Two volunteers.</h1><p className="subtitle">One pickup.</p>
              <p className="need">Send both requests together. The backend decides which claim is accepted.</p>
              <div className="actions">{raceButton}{deliveryButton}{pickup.status==='DELIVERED'&&<strong className="delivery-label">Handoff complete</strong>}
                {(outcomes || pickup.status !== 'OPEN') && <button className="secondary" disabled={!!operation} onClick={reload}>Reload pickup</button>}
              </div>
              {error && <div className="feedback inline-feedback"><p role="alert">{error}</p></div>}
              <div className="chapter-evidence live-evidence" data-motion="chapter-evidence">
                <ClaimResponses volunteers={sample.volunteers} outcomes={outcomes} operation={operation} pickup={pickup} confirmed={confirmed} owner={owner}/>
                {trace && <a className="insight-jump" href="#claim-timings">View request timings <span aria-hidden="true">↓</span></a>}
              </div>
            </>}
            {view === 'Activity' && <>
              <p className="eyebrow">04 / SHELTER HANDOFF</p><h1>Dispatch activity.</h1>
              <p className="need">A receipt for every recorded change, from the original request to the shelter handoff.</p>
              <div className="actions"><button className="primary" onClick={exportActivity}>Export activity CSV <span aria-hidden="true">↓</span></button>
                <a className="insight-jump" href="#pickup-timings">View pickup timings <span aria-hidden="true">↓</span></a></div>
            </>}
            {view === 'Planning' && <>
              <p className="eyebrow">05 / DISPATCH PLANNING</p><h1>Plan the next move.</h1>
              <p className="need">Read a dispatch note, turn available capacity into a schedule, and rehearse a disruption before changing any saved pickup.</p>
              <div className="actions"><a className="insight-jump" href="#dispatch-planning">Open planning tools <span aria-hidden="true">↓</span></a></div>
            </>}
            {view === 'Analytics' && <>
              <p className="eyebrow">06 / OPERATIONS ANALYTICS</p><h1>See what changed.</h1>
              <p className="need">Check blanket coverage by route. Replay saved events to see exactly when demand, ownership, and delivery changed.</p>
              <div className="actions"><a className="insight-jump" href="#dispatch-intelligence">View coverage and replay <span aria-hidden="true">↓</span></a></div>
            </>}
          </div>
          <WinterStage view={view} run={operation==='claim'} outcomes={outcomes} verified={verified} delivered={pickup.status==='DELIVERED'}/>
        </section>
        <div className="chapter-rail" role="group" aria-label="Dispatch chapters" onKeyDown={event=>{
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          const next = chapter + (event.key === 'ArrowRight' ? 1 : -1);
          if (!chapters[next]) return;
          event.currentTarget.querySelectorAll('button')[next]?.focus();
          navigate(chapters[next]);
        }}>
          {chapters.map((tab,i)=><button key={tab} aria-current={tab===view?'step':undefined} aria-label={`Open ${tab} chapter`}
            onClick={()=>navigate(tab)} style={{'--depth':Math.abs(chapter-i),'--angle':(i-chapter)*-2.5}}>
            <span>0{i+1} /</span><strong>{captions[i]}</strong><b aria-hidden="true">{tab===view?'●':'↗'}</b>
          </button>)}
        </div>
        <div className="record-tools" style={{'--progress':stages >= 0 ? stages/2 : 0}}><div>{progress}</div><div className="actions">
          {(view !== 'Claim Test' || (!outcomes && pickup.status === 'OPEN')) && <button className="secondary" disabled={!!operation} onClick={reload}>Reload pickup</button>}
          <button className="secondary" disabled={!!operation} aria-expanded={scenarioOpen} aria-controls={scenarioOpen ? 'scenario-form' : undefined}
            onClick={() => { setScenarioOpen(!scenarioOpen); setScenarioError(''); }}>{scenarioOpen ? 'Close setup' : 'Custom scenario'}</button>
          <button className="secondary" disabled={!!operation} onClick={() => { navigate('Overview'); create(); }}>New sample</button>
        </div></div>
        {scenarioOpen && <ScenarioForm pending={!!operation} error={scenarioError}
          onCreate={payload => create(undefined, payload)} />}
        <div className="feedback">
          {error && view !== 'Claim Test' && view !== 'Pickups' && <p role="alert">{error}</p>}
          {operation && <p role="status">{({ create: 'Creating new sample…', claim: 'Sending both claim requests and reloading the pickup…',
            deliver: 'Recording the fictional delivery and reloading…', read: 'Reading the saved pickup…' })[operation] ?? 'Updating the scenario and verifying the saved record…'}</p>}
        </div>
        {view==='Claim Test' && <div className="trace-evidence"><ClaimTrace volunteers={sample.volunteers} outcomes={outcomes} trace={trace} /></div>}
        {view!=='Claim Test' && <div key={view} className="chapter-evidence" data-motion="chapter-evidence">
          {view==='Overview' && <Activity pickup={pickup} owner={owner} />}
          {view==='Pickups' && <>
            <div className="inv-mode-toggle" role="group" aria-label="Pickups scenario mode">
              <button type="button" className={pickupMode==='classic'?'active':''} onClick={()=>setPickupMode('classic')}>24 → 40 blanket demo</button>
              <button type="button" className={pickupMode==='inventory'?'active':''} onClick={()=>setPickupMode('inventory')}>Multi-item inventory (blankets + jackets)</button>
            </div>
            {pickupMode==='inventory' ? <InventoryBoard initialVolunteers={sample?.volunteers} /> : <>{error && <p className="feedback" role="alert">{error}</p>}<SplitDispatch pickup={pickup} volunteers={sample.volunteers} pending={operation} canOperate={!!sample.coordinator} onAction={splitAction} onReload={reload}/><section className="record pickup-ledger" aria-labelledby="manifest-title">
              <div><p className="eyebrow">PICKUP MANIFEST / FICTIONAL SAMPLE</p><h2 id="manifest-title">Collection details</h2></div>
              <dl><div><dt>Blankets requested</dt><dd>{pickup.blankets}</dd></div><div><dt>Pickup status</dt><dd>{pickup.status}</dd></div>
                <div><dt>Recorded owner</dt><dd>{owner?.name ?? 'Not claimed'}</dd></div></dl>
            </section></>}
          </>}
          {view==='Activity' && <div className="activity-layout"><Activity pickup={pickup} owner={owner} /><DispatchInsights pickup={pickup} /></div>}
          {view==='Planning' && <DispatchPlanner key={pickup.id} pickup={pickup} volunteers={sample.volunteers} onAnalytics={()=>navigate('Analytics')}/>}
          {view==='Analytics' && <div id="dispatch-intelligence" style={{scrollMarginTop:'7rem'}}><DispatchIntelligence key={pickup.id} pickup={pickup} volunteers={sample.volunteers}/></div>}
        </div>}
        <footer><span>Sample pickup <code>{pickup.id.slice(0,8)}</code></span><span>Fictional volunteers, sites and handoffs · ColdNight Dispatch</span></footer>
      </>}
      </div>
    </main>
  );
}
createRoot(document.getElementById('root')).render(<App />);
