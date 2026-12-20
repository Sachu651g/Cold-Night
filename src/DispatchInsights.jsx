import React from 'react';
import { elapsed, pickupEvidence } from './insights.js';

export function DispatchInsights({ pickup }) {
  const measurements = pickupEvidence(pickup);
  const [wait, handoff, total] = measurements;
  // A relative split is meaningful only once both lifecycle phases have been recorded.
  const split = wait.value != null && handoff.value != null && total.value > 0;
  return <section className="dispatch-insights" id="pickup-timings" tabIndex={-1} aria-labelledby="timings-heading">
    <header><p className="eyebrow">RECORDED PICKUP · SERVER TIMESTAMPS</p><h2 id="timings-heading">Time between milestones</h2></header>
    <dl className="insight-figures">
      {measurements.map(({ name, value },i)=><div key={name} style={{'--i':i}}>
        <dt>{name}</dt><dd className={value==null?'not-recorded':undefined}>{elapsed(value)}</dd>
      </div>)}
    </dl>
    {split && <div className="milestone-split" aria-label="Share of elapsed time by phase">
      <div className="split-bar" aria-hidden="true" style={{'--wait-share':`${100*wait.value/total.value}%`}}><i/><i/></div>
      <div className="split-labels"><span><i/>Waiting for claim</span><span><i/>From claim to recorded delivery</span></div>
    </div>}
    <p className="insight-note">One fictional pickup. These are recorded event times, not estimates of real travel or delivery speed.</p>
  </section>;
}

export function ClaimTrace({ volunteers, outcomes, trace }) {
  const ready = outcomes && trace;
  const duration = ready ? Math.max(trace.totalMs,1) : 1;
  const rows = ready ? [...volunteers.map(volunteer=>{
    const outcome=outcomes.find(o=>o.actor===volunteer.id);
    return {id:volunteer.id, name:volunteer.name, start:outcome?.offsetMs,end:outcome?.endMs,
      status:outcome?.status, state:outcome?.status===200?'accepted':outcome?.status===409?'conflict':'other'};
  }), ...(trace.read ? [{id:'check',name:'GET saved pickup',start:trace.read.startMs,end:trace.read.endMs,
    status:trace.read.status,state:'read'}]:[])] : [];
  const percent = ms => `${Math.max(0,Math.min(ms/duration,1))*100}%`;
  return <section className="dispatch-insights claim-trace" id="claim-timings" tabIndex={-1} aria-labelledby="trace-heading">
    <header><p className="eyebrow">THIS RUN ONLY · BROWSER TIMING</p><h2 id="trace-heading">Claim request trace</h2></header>
    {!ready ? <p className="insight-note">Run the claim demo to see the two requests on a shared clock and the follow-up read.</p> : <>
      <div className="trace-axis" aria-hidden="true"><span>0 ms</span><span>{elapsed(trace.totalMs)}</span></div>
      <ul className="trace-rows">
        {rows.map(({id,name,start,end,status,state},i)=><li key={id} data-kind={state} style={{'--i':i}}>
          <div className="trace-name"><strong>{name}</strong><span>{status==null?'No readable response':`${status} · ${state==='accepted'?'Accepted':state==='conflict'?'Conflict':state==='read'?'Read-back':'Other response'}`}</span></div>
          <div className="trace-track" aria-hidden="true"><i style={{'--left':percent(start??0),'--width':percent(Math.max(0,(end??0)-(start??0)))}}/></div>
          <span className="trace-time">{elapsed(start!=null&&end!=null?end-start:null)}</span>
        </li>)}
      </ul>
      <p className="insight-note">Bars start when each request is sent. Times include the network and reading the response; they do not measure server execution.</p>
    </>}
  </section>;
}
