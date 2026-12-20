import React, { useEffect, useId, useState } from 'react';
import './dispatch-intelligence.css';

const dateTime = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: false,
});
const number = n => Number.isInteger(n) && n > 0 ? n : 0;
const assigned = state => state === 'CLAIMED' || state === 'DELIVERED';
const ownerName = (volunteers, id) => volunteers.find(v => v.id === id)?.name ?? 'Owner not listed';

export function dispatchCoverage(pickup) {
  const original = number(pickup.blankets);
  const total = Math.max(original, number(pickup.requested));
  const routes = [{ name: 'Original route', quantity: original, state: pickup.status, owner: pickup.owner }];
  if (total > original) routes.push({
    name: 'Adaptive route', quantity: total-original, state: pickup.extra?.status ?? 'PENDING', owner: pickup.extra?.owner,
  });
  const allocated = routes.reduce((n, r) => n + (assigned(r.state) ? r.quantity : 0), 0);
  const delivered = routes.reduce((n, r) => n + (r.state === 'DELIVERED' ? r.quantity : 0), 0);
  return { routes, total, allocated, delivered, unassigned: total-allocated };
}

// Only timestamped, persisted fields become events. This isn't a GPS trace or client clock.
export function dispatchReplay(pickup, volunteers = []) {
  const baseline = number(pickup.blankets);
  const raised = Math.max(baseline, number(pickup.requested));
  const source = [
    ['opened', pickup.openedAt, 'Pickup opened', `${baseline} blankets requested by ${pickup.shelter}.`],
    ['claimed', pickup.claimedAt, 'Original claim accepted', `${ownerName(volunteers, pickup.owner)} assigned to ${baseline} blankets.`],
    ['demand', pickup.demandRaisedAt, 'Shelter demand increased', `${raised-baseline} more blankets requested. Original assignment stays intact.`],
    ['extra-open', pickup.extra?.openedAt, 'Adaptive pickup opened', 'The extra blankets can now be claimed separately.'],
    ['extra-claim', pickup.extra?.claimedAt, 'Adaptive claim accepted', `${ownerName(volunteers, pickup.extra?.owner)} assigned to ${raised-baseline} extra blankets.`],
    ['delivered', pickup.deliveredAt, 'Original route delivered', `${baseline} original blankets marked delivered.`],
    ['extra-deliver', pickup.extra?.deliveredAt, 'Adaptive route delivered', `${raised-baseline} extra blankets marked delivered.`],
  ];
  let frame = { requested: 0, allocated: 0, delivered: 0, originalState: 'PENDING', extraState: 'PENDING', originalQty: baseline, extraQty: 0 };
  return source.map(([id, at, title, detail], order) => ({ id, at, title, detail, order, ms: at ? Date.parse(at) : NaN }))
    .filter(entry => Number.isFinite(entry.ms)).sort((a,b) => a.ms-b.ms || a.order-b.order)
    .map(entry => {
      frame = { ...frame };
      switch (entry.id) {
        case 'opened': frame.requested = baseline; frame.originalState = 'OPEN'; break;
        case 'claimed': frame.originalState = 'CLAIMED'; break;
        case 'demand': frame.requested = raised; frame.extraQty = raised-baseline; break;
        case 'extra-open': frame.extraState = 'OPEN'; break;
        case 'extra-claim': frame.extraState = 'CLAIMED'; break;
        case 'delivered': frame.originalState = 'DELIVERED'; break;
        case 'extra-deliver': frame.extraState = 'DELIVERED'; break;
      }
      frame.allocated = (assigned(frame.originalState) ? baseline : 0) + (assigned(frame.extraState) ? frame.extraQty : 0);
      frame.delivered = (frame.originalState === 'DELIVERED' ? baseline : 0) + (frame.extraState === 'DELIVERED' ? frame.extraQty : 0);
      return { ...entry, frame };
    });
}

function Coverage({ pickup, volunteers }) {
  const heading = useId();
  const { routes, total, allocated, delivered, unassigned } = dispatchCoverage(pickup);
  const values = [['Requested', total], ['Assigned', allocated], ['Delivered', delivered], ['Unassigned', unassigned]];
  return <section className="di-card" id="coverage-matrix" aria-labelledby={heading}>
    <p className="di-kicker">04 / ROUTE ALLOCATION</p>
    <h2 id={heading}>Coverage matrix</h2>
    <p className="di-caption">Blankets by route, from the current pickup record. Assigned includes delivered.</p>
    <dl className="di-values">
      {values.map(([label, value]) => <div key={label} data-stat={label.toLowerCase()}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    <div className="di-matrix">
      {routes.map(({ name, quantity, state, owner }, i) => <article className="di-route" key={name} data-state={state.toLowerCase()} data-route={i}>
        <div className="di-route-head">
          <span><strong>{name}</strong><small>{owner ? ownerName(volunteers, owner) : state === 'PENDING' ? 'Awaiting pickup creation' : 'No volunteer assigned'}</small></span>
          <strong className="di-units">{quantity} <small>blankets</small></strong>
        </div>
        <div className="di-track" aria-hidden="true"><i style={{ width: `${total > 0 ? 100 * quantity / total : 0}%` }} /></div>
        <span className="di-status">{state === 'PENDING' ? 'Not opened' : state === 'OPEN' ? 'Unassigned' : state === 'CLAIMED' ? 'Assigned' : state === 'DELIVERED' ? 'Delivered' : 'Not recorded'}</span>
      </article>)}
    </div>
  </section>;
}

function ReplayScene({ frame }) {
  const pulse = state => state === 'DELIVERED' ? 'done' : state === 'CLAIMED' ? 'in-transit' : 'waiting';
  return <div className="di-stage" aria-hidden="true">
    <svg viewBox="0 0 480 184" className="di-scene" focusable="false">
      <path className="di-plane" d="M238 9 469 86 239 170 9 93Z M238 26 410 86 239 149 70 92Z M239 48 352 85 239 127 130 90Z M239 9V170 M9 93l460-7 M122 54l231 77 M350 48 124 129" />
      <path className="di-base" d="M101 91 Q172 44 239 79 T380 94 M101 91 Q178 145 254 111 T380 94" />
      <path data-phase={pulse(frame.originalState)} className="di-path" d="M101 91 Q172 44 239 79 T380 94"/>
      {frame.extraQty > 0 && <path data-phase={pulse(frame.extraState)} className="di-path di-extra" d="M101 91 Q178 145 254 111 T380 94"/>}
      <path className="di-pylon" d="M90 63 101 56 113 63v18l-12 8-11-8Z M90 63l11 8 12-8 M101 71v18 M366 62l14-9 14 9v20l-14 9-14-9Z M366 62l14 9 14-9 M380 71v20"/>
      <ellipse className="di-pin" cx="101" cy="91" rx="20" ry="9"/>
      <ellipse className="di-pin" cx="380" cy="94" rx="20" ry="9"/>
      <text x="101" y="121" textAnchor="middle">PICKUP</text>
      <text x="380" y="124" textAnchor="middle">SHELTER</text>
    </svg>
  </div>;
}

function Replay({ pickup, volunteers }) {
  const heading = useId();
  const slider = useId();
  const events = dispatchReplay(pickup, volunteers);
  const end = events.length-1;
  const [offset, setOffset] = useState(0);
  const [playing, setPlaying] = useState(false);
  const index = Math.max(0, Math.min(offset, end));
  const event = events[index];
  useEffect(() => {
    if (!playing || index >= end) return;
    const timer = setTimeout(() => {
      setOffset(index+1);
      if (index+1 === end) setPlaying(false);
    }, 950);
    return () => clearTimeout(timer);
  }, [playing, index, end]);
  function seek(i) { setPlaying(false); setOffset(i); }
  function play() {
    if (playing) { setPlaying(false); return; }
    if (index === end) setOffset(0);
    setPlaying(true);
  }
  return <section className="di-card" id="event-replay" aria-labelledby={heading}>
    <p className="di-kicker">05 / RECORDED EVENTS</p>
    <h2 id={heading}>Dispatch replay</h2>
    <p className="di-caption">Scrub through saved dispatch states. The diagram is schematic, not live GPS.</p>
    {!event ? <p>No saved events to replay for this pickup.</p> : <>
      <ReplayScene frame={event.frame}/>
      <div className="di-replay-event" aria-live={playing ? 'off' : 'polite'}>
        <span className="di-kicker">STEP {index+1} OF {events.length} · <time dateTime={event.at}>{dateTime.format(event.ms)} IST</time></span>
        <strong>{event.title}</strong>
        <span>{event.detail}</span>
        <span className="di-counts">{event.frame.requested} requested · {event.frame.allocated} assigned · {event.frame.delivered} delivered</span>
      </div>
      <div className="di-scrub">
        <label className="di-kicker" htmlFor={slider}>Recorded event</label>
        <input id={slider} type="range" min="0" max={Math.max(1,end)} step="1" value={index} disabled={end<1}
          aria-valuetext={`Step ${index+1} of ${events.length}, ${event.title}`} onChange={e=>seek(Number(e.target.value))}/>
      </div>
      <div className="di-controls">
        <button className="secondary" disabled={!index} onClick={()=>seek(index-1)}>Previous event</button>
        <button className="secondary" disabled={end<1} onClick={play}>{playing?'Pause replay':'Play replay'}</button>
        <button className="secondary" disabled={index>=end} onClick={()=>seek(index+1)}>Next event</button>
      </div>
    </>}
  </section>;
}

export function DispatchIntelligence({ pickup, volunteers = [] }) {
  if (!pickup) return null;
  return <div className="di-layout">
    <Coverage pickup={pickup} volunteers={volunteers}/>
    <Replay key={pickup.id} pickup={pickup} volunteers={volunteers}/>
  </div>;
}
