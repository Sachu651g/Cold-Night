import React from 'react';
import './split-dispatch.css';

const routeA = 'M108 185 C218 185 223 110 334 111 S484 157 608 91';
const routeB = 'M108 201 C237 233 350 218 420 165 S548 181 608 108';
function Route({ path, status, pending, secondary }) {
  const open = status === 'OPEN';
  const id = secondary ? 'extra' : 'original';
  return <g className={'sd-route '+(open ? 'sd-open' : 'sd-assigned')+(secondary ? ' sd-extra' : '')+(status==='DELIVERED' ? ' sd-delivered' : '')}>
    <path className="sd-route-track" d={path} />
    <path className="sd-route-core" d={path} pathLength="100" />
    {(!open || pending) && <path className="sd-route-packets" d={path} pathLength="100" />}
    {!open && <circle className="sd-packet" r="4">
      <animateMotion dur={secondary ? '3.7s' : '4.8s'} repeatCount="indefinite" path={path}/>
    </circle>}
    <title>{`${id}: ${status}`}</title>
  </g>;
}
const time = value => new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit',second:'2-digit'}).format(new Date(value));

export function SplitDispatch({ pickup, volunteers, pending, onAction, onReload, canOperate }) {
  const primaryOwner = volunteers.find(v=>v.id===pickup.owner);
  const backup = volunteers.find(v=>v.id!==pickup.owner);
  const extraOwner = volunteers.find(v=>v.id===pickup.extra?.owner);
  const demand = pickup.requested ?? pickup.blankets;
  const extra = pickup.extra;
  const raised = demand > pickup.blankets;
  const allocated = (primaryOwner ? pickup.blankets : 0)+(extraOwner ? extra.blankets : 0);
  const delivered = (pickup.status==='DELIVERED' ? pickup.blankets : 0)+(extra?.status==='DELIVERED' ? extra.blankets : 0);
  const gap = Math.max(0,demand-allocated);
  const action = !raised ? ['raise','Raise shelter demand to 40']
    : !extra ? ['split',`Create pickup for ${demand-pickup.blankets}`]
    : extra.status==='OPEN' && backup ? ['claim-extra',`Claim as ${backup.name.split(' ')[0]}`]
    : extra.status==='CLAIMED' && extraOwner ? ['deliver-extra',`Deliver second pickup as ${extraOwner.name.split(' ')[0]}`] : null;
  const disabled = !canOperate || !!pending || !primaryOwner;
  const events = [[pickup.demandRaisedAt,'Shelter request increased to 40'],
    [extra?.openedAt,'Second pickup opened for 16'],
    [extra?.claimedAt,extraOwner ? `${extraOwner.name} claimed the second pickup` : 'Second pickup claimed'],
    [extra?.deliveredAt,'Second pickup delivered']].filter(([t])=>t);

  return <section className="sd-panel" id="split-dispatch" aria-labelledby="sd-title">
    <header className="sd-header">
      <div><p className="eyebrow">FIELD SIMULATION / SCENARIO 02</p><h2 id="sd-title">Demand change</h2></div>
      <span className="sd-badge"><i/> Server-backed demo</span>
    </header>
    <p className="sd-lead">Change the fictional shelter request after the first claim. Assign only the extra blankets without moving the original pickup.</p>
    <div className="sd-grid">
      <div className="sd-map">
        <div className="sd-map-label"><span>ROUTE VIEW</span><span>SCHEMATIC · NOT GPS</span></div>
        <svg viewBox="0 0 710 285" role="img" aria-label={raised ? 'Two proposed or assigned dispatch routes' : 'Original dispatch route'} className="sd-svg">
          <defs><pattern id="sd-grid" width="26" height="26" patternUnits="userSpaceOnUse"><path d="M26 0H0V26" fill="none" stroke="#8194ad" strokeOpacity=".15"/></pattern></defs>
          <rect width="710" height="285" fill="url(#sd-grid)"/>
          <g className="sd-contours" aria-hidden="true">{Array.from({length:9},(_,i)=><path key={i} d={`M-30 ${40+i*22} Q157 ${-72+i*32} 340 ${48+i*22} T750 ${32+i*24}`}/>)}</g>
          <Route path={routeA} status={pickup.status} pending={false}/>
          {raised && <Route path={routeB} status={extra?.status ?? 'OPEN'} pending={pending==='claim-extra'} secondary/>}
          <g className="sd-node" transform="translate(95 192)"><circle r="27"/><circle r="16"/><path d="M-7 3V-4L0-9l7 5v7H-7z"/><text x="-54" y="53">CAMPUS</text></g>
          <g className="sd-node" transform="translate(623 102)"><circle r="27"/><circle r="16"/><path d="M-7 3V-4L0-9l7 5v7H-7z"/><text x="-53" y="-42">SHELTER</text></g>
          <g className="sd-label" transform="translate(251 71)"><rect width="171" height="34" rx="5"/><text x="12" y="22">01  /  {pickup.blankets} BLANKETS</text></g>
          {raised && <g className="sd-label sd-label-extra" transform="translate(363 212)"><rect width="171" height="34" rx="5"/><text x="12" y="22">02  /  {demand-pickup.blankets} BLANKETS</text></g>}
        </svg>
        <div className="sd-route-legend">
          <span><i/> Original: {primaryOwner?.name ?? 'open'} · {pickup.status.toLowerCase()}</span>
          {raised && <span><i/> Extra: {extraOwner?.name ?? (extra ? 'unassigned' : 'proposed')} {extraOwner && '· '+extra.status.toLowerCase()}</span>}
        </div>
      </div>
      <div className="sd-ops">
        <dl className="sd-metrics" aria-label="Blanket totals" aria-live="polite">
          {[['Requested',demand],['Assigned total',allocated],['Delivered',delivered],['Unassigned',gap]].map(([label,value])=><div key={label} className={label==='Unassigned'&&value ? 'sd-gap' : undefined}><dt>{label}</dt><dd data-testid={'split-'+label.toLowerCase().replace(' ','-')} key={value}>{value}</dd></div>)}
        </dl>
        <div className="sd-next">
          <span className="sd-kicker">NEXT ACTION</span>
          <p>{!primaryOwner ? 'Run the claim demo first so the original 24 blankets have an owner.' :
            !raised ? 'Keep the original pickup assigned while new demand comes in.' :
            !extra ? `${gap} additional blankets need a pickup. The original assignment stays unchanged.` :
            extra.status==='OPEN' ? 'The second pickup is open. Assign it to the other volunteer.' :
            extra.status==='CLAIMED' ? 'Both pickups are assigned. Mark each delivery independently.' :
            gap===0&&delivered===demand ? 'All requested blankets were delivered.' : 'Second pickup delivered. The original still has its own delivery status.'}</p>
          <div className="actions">
            {action && <button className="primary" disabled={disabled} onClick={()=>onAction(action[0])}>{pending ? 'Saving and confirming…' : action[1]} <span aria-hidden="true">↗</span></button>}
            <button className="quiet" disabled={!!pending} onClick={onReload}>Verify saved state</button>
          </div>
        </div>
      </div>
    </div>
    <div className="sd-log" aria-live="polite">
      {events.length===0 ? <span>Scenario events will appear here after the first update.</span> :
        events.map(([t,label])=><span key={label}><time dateTime={t}>{time(t)}</time>{label}</span>)}
    </div>
  </section>;
}
