import React, { useState } from 'react';
import { classifyNote, buildSchedule } from './dispatchPlanning.js';
import './dispatch-planning.css';

const noteExamples = ['Please schedule the fastest delivery before the deadline', 'Our shelter needs extra blankets to cover higher demand', 'A driver is delayed by traffic'];
const guidance = {
  schedule: 'Use Earliest finish, then verify the pickup deadline and the proposed arrival.',
  shortage: 'Try Balanced loads and compare the uncovered blankets before dispatching.',
  delay: 'Try the travel-delay drill to see which blankets still arrive before the cutoff.',
  status: 'Open Analytics for saved allocations and event replay. This assistant cannot change a pickup.',
  unknown: 'I couldn’t identify a supported dispatch request. Ask about scheduling, a shortage, a delay, or pickup status.',
};
const bounds = (value, max) => Math.floor(Math.max(0, Math.min(Number(value) || 0, max)));

function PlanTrace({ result, minutesLeft }) {
  const scale = Math.max(minutesLeft,1);
  return <div className="dp-trace">
    <div className="dp-scale"><span>Now</span><span>Planning cutoff +{minutesLeft} min</span></div>
    {result.legs.length ? result.legs.map(leg => <div className="dp-leg" key={leg.id}>
      <div className="dp-leg-label"><strong>{leg.name}</strong><span>{leg.blankets} blankets · +{leg.startMinute} to +{leg.finishMinute} min</span></div>
      <div className="dp-lane" aria-hidden="true"><i style={{'--lead':(100*leg.startMinute/scale)+'%','--leg':(100*(leg.finishMinute-leg.startMinute)/scale)+'%'}} /></div>
    </div>) : <p>No proposed trips. Check the open demand and available capacity.</p>}
  </div>;
}

export function DispatchPlanner({ pickup, volunteers, onAnalytics }) {
  const [note, setNote] = useState(noteExamples[0]);
  const [analysis, setAnalysis] = useState(null);
  const [inputs, setInputs] = useState(() => Object.fromEntries(volunteers.map((p,i)=>[p.id,{capacity:i===0?24:16,availableIn:i===0?0:8}])));
  const [trip, setTrip] = useState(30);
  const [cutoff, setCutoff] = useState(60);
  const [priority, setPriority] = useState('earliest');
  const [drill, setDrill] = useState('delay');
  const [delay, setDelay] = useState(40);
  const [showDrill, setShowDrill] = useState(false);
  const busy = new Set([pickup.status==='CLAIMED'?pickup.owner:null,pickup.extra?.status==='CLAIMED'?pickup.extra.owner:null].filter(Boolean));
  const held = (pickup.owner?pickup.blankets:0)+(pickup.extra?.owner?pickup.extra.blankets:0);
  const requested = pickup.requested ?? pickup.blankets;
  const remaining = Math.max(0,requested-held);
  const deadlineRemaining = Math.max(0,Math.floor((Date.parse(pickup.deadline)-Date.now())/60000));
  const minutesLeft = Math.min(bounds(cutoff,360),deadlineRemaining);
  const candidates = volunteers.filter(v=>!busy.has(v.id)).map(v=>({ id:v.id,name:v.name,capacity:bounds(inputs[v.id]?.capacity,120),availableIn:bounds(inputs[v.id]?.availableIn,360) }));
  const tripMinutes = Math.max(1,bounds(trip,360));
  const planInput = {remaining,tripMinutes,minutesLeft,volunteers:candidates,priority};
  const baseline = buildSchedule(planInput);
  const backup = buildSchedule({...planInput,tripMinutes:drill==='delay'?tripMinutes+bounds(delay,360):tripMinutes, unavailableId:drill==='delay'?undefined:drill});
  const risk = backup.uncovered-baseline.uncovered;
  function applySuggestion() {
    if(analysis.intent==='delay'){setDrill('delay');setShowDrill(true);document.getElementById('risk-drill')?.scrollIntoView({block:'start'});}
    if(analysis.intent==='shortage'||analysis.intent==='schedule'){
      setPriority(analysis.intent==='shortage'?'balanced':'earliest');
      document.getElementById('schedule-desk')?.scrollIntoView({block:'start'});
    }
    if(analysis.intent==='status') onAnalytics();
  }
  function actorChange(id,key,value){setInputs(old=>({...old,[id]:{...old[id],[key]:value}}));}

  return <div className="dp-workbench" id="dispatch-planning">
    <div className="dp-top">
      <section className="dp-panel dp-brief" aria-labelledby="dp-brief-title">
        <p className="eyebrow">01 / LANGUAGE ASSIST</p>
        <h2 id="dp-brief-title">Dispatch Brief</h2>
        <p>Turn a short desk note into a suggested next step. It runs in this browser and never sends the note to a model API.</p>
        <form onSubmit={e=>{e.preventDefault();setAnalysis(classifyNote(note));}}>
          <label htmlFor="dp-note">Dispatcher note</label>
          <textarea id="dp-note" value={note} maxLength={280} rows={3} onChange={e=>{setNote(e.target.value);setAnalysis(null);}}/>
          <div className="dp-chips" aria-label="Example notes">
            {noteExamples.map((example,i)=><button type="button" className="quiet" key={example} onClick={()=>{setNote(example);setAnalysis(null);}}>{['Deadline','Shortage','Delay'][i]}</button>)}
          </div>
          <button className="primary" disabled={!note.trim()}>Analyze note <span aria-hidden="true">↗</span></button>
        </form>
        <div className="dp-advice" role="status">
          {analysis ? <><strong>{analysis.label}</strong><p>{guidance[analysis.intent] ?? guidance.unknown}</p>
            {analysis.intent!=='unknown' && <button type="button" className="secondary" onClick={applySuggestion}>Open suggested view</button>}</>
            : <small>Local intent classifier · four supported intents · no automatic changes</small>}
        </div>
      </section>
      <section className="dp-panel dp-schedule" id="schedule-desk" aria-labelledby="dp-schedule-title">
        <p className="eyebrow">02 / CAPACITY &amp; TIME</p>
        <h2 id="dp-schedule-title">Schedule Desk</h2>
        <p>Only unassigned blankets are planned. Claimed volunteers remain busy until their saved handoff.</p>
        <div className="dp-metrics">
          <div><span>Open demand</span><strong data-testid="planner-demand">{remaining}</strong></div>
          <div><span>Proposed</span><strong data-testid="planner-proposed">{remaining-baseline.uncovered}</strong></div>
          <div data-warn={baseline.uncovered>0}><span>Still uncovered</span><strong data-testid="planner-uncovered">{baseline.uncovered}</strong></div>
        </div>
        <div className="dp-fields">
          <label>Travel estimate (min)<input type="number" min="1" max="360" value={trip} onChange={e=>setTrip(e.target.value)} /></label>
          <label>Planning window (min)<input type="number" min="0" max="360" value={cutoff} onChange={e=>setCutoff(e.target.value)} /></label>
          <label>Scheduling preference<select value={priority} onChange={e=>setPriority(e.target.value)}><option value="earliest">Earliest finish</option><option value="balanced">Balanced loads</option></select></label>
        </div>
        <div className="dp-people">
          {volunteers.map(v=><fieldset key={v.id} disabled={busy.has(v.id)}><legend>{v.name}{busy.has(v.id)?' · on a saved pickup':''}</legend>
            <label>Capacity<input type="number" min="0" max="120" aria-label={v.name+' capacity'} value={inputs[v.id]?.capacity ?? ''} onChange={e=>actorChange(v.id,'capacity',e.target.value)} /></label>
            <label>Available in (min)<input type="number" min="0" max="360" aria-label={v.name+' available in minutes'} value={inputs[v.id]?.availableIn ?? ''} onChange={e=>actorChange(v.id,'availableIn',e.target.value)} /></label>
          </fieldset>)}
        </div>
        <PlanTrace result={baseline} minutesLeft={minutesLeft}/>
        <p className="dp-footnote">Time estimates are inputs, not GPS. The cutoff cannot exceed the saved pickup deadline. Planning does not reserve blankets or assign volunteers.</p>
      </section>
    </div>
    <section className="dp-panel dp-risk" id="risk-drill" aria-labelledby="dp-risk-title">
      <div className="dp-risk-head"><div><p className="eyebrow">03 / WHAT-IF DRILL</p><h2 id="dp-risk-title">Contingency Lab</h2>
        <p>Test a delay or an unavailable volunteer without changing any saved claims.</p></div><span className="dp-tag">SIMULATION ONLY</span></div>
      <div className="dp-fields dp-risk-controls">
        <label>Disruption<select value={drill} onChange={e=>setDrill(e.target.value)}><option value="delay">Longer travel time</option>
          {candidates.map(v=><option key={v.id} value={v.id}>{v.name} unavailable</option>)}</select></label>
        {drill==='delay'&&<label>Extra travel (min)<input type="number" min="0" max="360" value={delay} onChange={e=>setDelay(e.target.value)} /></label>}
        <button type="button" className="primary" onClick={()=>setShowDrill(true)}>Run drill <span aria-hidden="true">↗</span></button>
      </div>
      {showDrill&&<div className="dp-drill-result" role="status">
        <div className="dp-scenarios">
          <div><span>Baseline uncovered</span><strong>{baseline.uncovered}</strong><small>{remaining-baseline.uncovered} proposed</small></div>
          <div data-warn={risk>0}><span>After disruption</span><strong data-testid="drill-uncovered">{backup.uncovered}</strong><small>{remaining-backup.uncovered} still fit</small></div>
        </div>
        <p>{remaining===0?'No open demand to stress-test. Use a new sample, or raise demand after the first claim.'
          :risk>0?`The drill leaves ${risk} more blanket${risk===1?'':'s'} uncovered. Check another volunteer or collection slot before dispatching.`
          :backup.uncovered>0?'The disruption adds no further shortfall, but the original gap still needs coverage.'
          :'The same open demand still fits before the cutoff.'}</p>
      </div>}
    </section>
  </div>;
}
