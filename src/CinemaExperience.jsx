import React, { useEffect, useMemo, useState } from 'react';
import { CinemaStage, CINEMA_SHOTS } from './CinemaStage.jsx';
import { chapters, captions } from './ChapterBackdrop.jsx';
import { ClaimTrace, DispatchInsights } from './DispatchInsights.jsx';
import { dispatchCoverage, dispatchReplay } from './DispatchIntelligence.jsx';
import { buildSchedule, classifyNote } from './dispatchPlanning.js';
import { SplitDispatch } from './SplitDispatch.jsx';
import { ScenarioForm } from './ScenarioForm.jsx';
import { InventoryBoard } from './InventoryBoard.jsx';
import './cinema.css';

const dateTimeIST = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

function formatIST(value) {
  if (!value) return '';
  return `${dateTimeIST.format(new Date(value))} IST`;
}

function eventFocusTarget(eventId) {
  switch (eventId) {
    case 'opened': return 'campus';
    case 'claimed': return 'canopy';
    case 'demand': return 'campus';
    case 'extra-open':
    case 'extra-claim': return 'extra';
    case 'delivered':
    case 'extra-deliver': return 'shelter';
    default: return 'canopy';
  }
}

function CoverageDonut({ requested, assigned, delivered, unassigned }) {
  const total = Math.max(1, requested);
  const r = 38;
  const c = 2 * Math.PI * r;
  const delivLen = (delivered / total) * c;
  const activeAssigned = Math.max(0, assigned - delivered);
  const assignLen = (activeAssigned / total) * c;
  const pct = Math.round(((delivered || assigned) / total) * 100);
  return (
    <div className="cx-donut-wrap">
      <svg viewBox="0 0 100 100" className="cx-donut" aria-label={`Coverage ${pct}%`}>
        <circle cx="50" cy="50" r={r} className="cx-donut-track" />
        <circle
          cx="50"
          cy="50"
          r={r}
          className="cx-donut-assigned"
          strokeDasharray={`${assignLen} ${c}`}
          strokeDashoffset={-delivLen}
        />
        <circle
          cx="50"
          cy="50"
          r={r}
          className="cx-donut-delivered"
          strokeDasharray={`${delivLen} ${c}`}
          strokeDashoffset={0}
        />
        <text x="50" y="48" textAnchor="middle" className="cx-donut-val">{pct}%</text>
        <text x="50" y="61" textAnchor="middle" className="cx-donut-sub">{delivered > 0 ? 'delivered' : 'assigned'}</text>
      </svg>
      <dl className="cx-donut-legend">
        <div><dt><i className="dot-deliv" />Delivered</dt><dd>{delivered}</dd></div>
        <div><dt><i className="dot-assign" />Assigned</dt><dd>{assigned}</dd></div>
        <div><dt><i className="dot-open" />Unassigned</dt><dd>{unassigned}</dd></div>
        <div><dt>Requested</dt><dd>{requested}</dd></div>
      </dl>
    </div>
  );
}

function DispatchBriefCard({ onNavigate }) {
  const [note, setNote] = useState('A volunteer is delayed by traffic and may miss the deadline');
  const result = useMemo(() => classifyNote(note), [note]);
  const actionMap = {
    schedule: { label: 'Review schedule below ↓', tab: 'Planning' },
    shortage: { label: 'Open demand simulation →', tab: 'Pickups' },
    delay: { label: 'Test delay scenario below ↓', tab: 'Planning' },
    status: { label: 'View saved replay →', tab: 'Analytics' },
  };
  const suggestion = actionMap[result.intent];
  return (
    <section className="cx-card cx-brief" aria-label="On-device dispatch brief classifier">
      <div className="cx-card-head">
        <div>
          <p className="cx-eyebrow">ON-DEVICE NLP · 28 AUTHORED EXAMPLES · NO API CALLS</p>
          <h3>Smart Dispatch Brief</h3>
        </div>
        <span className="cx-badge">Local Naive Bayes</span>
      </div>
      <div className="cx-brief-row">
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Type a short dispatch note (e.g. driver delayed, extra blankets needed)…"
          aria-label="Dispatch note"
        />
      </div>
      <div className="cx-brief-result" role="status">
        <div>
          <span className="cx-eyebrow">SUGGESTED ACTION</span>
          <strong>{result.label}</strong>
        </div>
        <div className="cx-brief-meter">
          <span>Score {Math.round(result.confidence * 100)}%</span>
          <div className="cx-bar"><i style={{ width: `${Math.round(result.confidence * 100)}%` }} /></div>
        </div>
        {suggestion && (
          <button type="button" className="cx-btn" onClick={() => onNavigate?.(suggestion.tab)}>
            {suggestion.label}
          </button>
        )}
      </div>
    </section>
  );
}

function CinemaAnalyticsPanel({ pickup, volunteers, onFocusEvent }) {
  const events = useMemo(() => dispatchReplay(pickup, volunteers), [pickup, volunteers]);
  const coverage = useMemo(() => dispatchCoverage(pickup), [pickup]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const safeIndex = Math.max(0, Math.min(index, Math.max(0, events.length - 1)));
  const current = events[safeIndex] ?? null;

  useEffect(() => {
    setIndex(Math.max(0, events.length - 1));
    setPlaying(false);
  }, [pickup.id]);

  useEffect(() => {
    onFocusEvent?.(current ? { target: eventFocusTarget(current.id), frame: current.frame, event: current } : null);
  }, [current?.id, current?.at, current?.frame?.allocated, current?.frame?.delivered]);

  useEffect(() => {
    if (!playing || safeIndex >= events.length - 1) return;
    const id = setTimeout(() => {
      const next = safeIndex + 1;
      setIndex(next);
      if (next >= events.length - 1) setPlaying(false);
    }, 1150);
    return () => clearTimeout(id);
  }, [playing, safeIndex, events.length]);

  function seek(i) {
    setPlaying(false);
    setIndex(i);
  }
  function togglePlay() {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (safeIndex >= events.length - 1) setIndex(0);
    setPlaying(true);
  }

  // Live donut reflects current scrubbed frame if replaying
  const liveRequested = current ? current.frame.requested : coverage.total;
  const liveAssigned = current ? current.frame.allocated : coverage.allocated;
  const liveDelivered = current ? current.frame.delivered : coverage.delivered;
  const liveUnassigned = Math.max(0, liveRequested - liveAssigned);

  // Elapsed milestone durations (seconds between consecutive persisted events)
  const durations = useMemo(() => {
    const out = [];
    for (let i = 1; i < events.length; i++) {
      const sec = Math.max(0, (events[i].ms - events[i - 1].ms) / 1000);
      out.push({ label: `${events[i - 1].title} → ${events[i].title}`, sec });
    }
    return out;
  }, [events]);
  const maxDur = Math.max(1, ...durations.map((d) => d.sec));

  return (
    <div className="cx-stack-gap">
      <section className="cx-card cx-wide-card" aria-label="Operations analytics overview">
        <div className="cx-card-head">
          <div>
            <p className="cx-eyebrow">06 / OPERATIONS ANALYTICS</p>
            <h3>Coverage & Live Telemetry</h3>
          </div>
          <span className="cx-badge">Synced with 3D world</span>
        </div>
        <CoverageDonut
          requested={liveRequested}
          assigned={liveAssigned}
          delivered={liveDelivered}
          unassigned={liveUnassigned}
        />
        <div className="cx-route-bars">
          {coverage.routes.map((rt) => (
            <div key={rt.name} className="cx-route-bar-item">
              <div className="cx-route-bar-head">
                <strong>{rt.name}</strong>
                <span>{rt.quantity} blankets · <b>{rt.state}</b></span>
              </div>
              <div className="cx-bar">
                <i
                  className={rt.state === 'DELIVERED' ? 'bar-deliv' : rt.state === 'CLAIMED' ? 'bar-assign' : 'bar-open'}
                  style={{ width: `${coverage.total > 0 ? (100 * rt.quantity) / coverage.total : 0}%` }}
                />
              </div>
            </div>
          ))}
        </div>
        {durations.length > 0 && (
          <div className="cx-durations">
            <p className="cx-eyebrow">MILESTONE TIMINGS (REAL SAVED TIMESTAMPS)</p>
            {durations.map((d) => (
              <div key={d.label} className="cx-dur-row">
                <span>{d.label}</span>
                <div className="cx-bar"><i style={{ width: `${Math.max(8, (d.sec / maxDur) * 100)}%` }} /></div>
                <b>{d.sec.toFixed(1)}s</b>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="cx-card cx-replay" aria-label="Read-only event replay scrubber">
        <div className="cx-card-head">
          <div>
            <p className="cx-eyebrow">READ-ONLY PLAYBACK · SAVED EVENTS ONLY</p>
            <h3>Replay Scrubber</h3>
          </div>
          <span className="cx-badge">No DB writes</span>
        </div>
        {!current ? (
          <p className="cx-muted">No saved pickup events available yet.</p>
        ) : (
          <>
            <div className="cx-replay-readout" aria-live={playing ? 'off' : 'polite'}>
              <div className="cx-replay-meta">
                <span>EVENT {safeIndex + 1} / {events.length}</span>
                <time dateTime={current.at}>{formatIST(current.at)}</time>
              </div>
              <strong>{current.title}</strong>
              <p>{current.detail}</p>
              <div className="cx-replay-stats">
                <span><b>{current.frame.requested}</b> requested</span>
                <span><b>{current.frame.allocated}</b> assigned</span>
                <span><b>{current.frame.delivered}</b> delivered</span>
              </div>
            </div>
            <div className="cx-scrub-bar">
              <input
                type="range"
                aria-label="Scrub saved pickup events"
                min={0}
                max={Math.max(1, events.length - 1)}
                step={1}
                value={safeIndex}
                disabled={events.length < 2}
                onChange={(e) => seek(Number(e.target.value))}
              />
              <div className="cx-event-dots" role="group" aria-label="Jump to saved event">
                {events.map((ev, i) => (
                  <button
                    key={`${ev.id}-${ev.at}`}
                    type="button"
                    className={i === safeIndex ? 'active' : i < safeIndex ? 'past' : ''}
                    aria-current={i === safeIndex ? 'step' : undefined}
                    onClick={() => seek(i)}
                    title={`${ev.title} (${formatIST(ev.at)})`}
                  >
                    {ev.title}
                  </button>
                ))}
              </div>
            </div>
            <div className="cx-controls">
              <button type="button" className="cx-btn" disabled={safeIndex === 0} onClick={() => seek(safeIndex - 1)}>
                ← Prev
              </button>
              <button type="button" className="cx-btn cx-btn-primary" disabled={events.length < 2} onClick={togglePlay}>
                {playing ? 'Pause' : 'Play replay'}
              </button>
              <button type="button" className="cx-btn" disabled={safeIndex >= events.length - 1} onClick={() => seek(safeIndex + 1)}>
                Next →
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function CinemaComparePlans({ pickup, volunteers, onDelayHighlight }) {
  const coverage = dispatchCoverage(pickup);
  const remaining = Math.max(16, coverage.unassigned || pickup.blankets || 24);
  const roster = useMemo(
    () => [
      ...volunteers.map((v, i) => ({
        id: v.id,
        name: v.name,
        capacity: i === 0 ? 16 : 20,
        availableIn: i === 0 ? 5 : 10,
      })),
      { id: 'backup-mira', name: 'Mira Nair (backup)', capacity: 16, availableIn: 20 },
    ],
    [volunteers]
  );

  const [delayedId, setDelayedId] = useState(roster[0]?.id ?? '');
  const [delayMin, setDelayMin] = useState(15);
  const [tripMinutes, setTripMinutes] = useState(20);
  const [minutesLeft, setMinutesLeft] = useState(40);

  const baseline = useMemo(
    () => buildSchedule({ remaining, tripMinutes, minutesLeft, volunteers: roster, priority: 'earliest' }),
    [remaining, tripMinutes, minutesLeft, roster]
  );

  const delayedRoster = useMemo(
    () => roster.map((v) => (v.id === delayedId ? { ...v, availableIn: v.availableIn + delayMin } : v)),
    [roster, delayedId, delayMin]
  );

  const delayed = useMemo(
    () => buildSchedule({ remaining, tripMinutes, minutesLeft, volunteers: delayedRoster, priority: 'earliest' }),
    [remaining, tripMinutes, minutesLeft, delayedRoster]
  );

  const affectedVolunteer = roster.find((v) => v.id === delayedId);
  const baseLeg = baseline.legs.find((l) => l.id === delayedId);
  const delayedLeg = delayed.legs.find((l) => l.id === delayedId);
  const routeChanged =
    baseline.legs.map((l) => `${l.id}:${l.blankets}`).join('|') !==
    delayed.legs.map((l) => `${l.id}:${l.blankets}`).join('|');

  useEffect(() => {
    onDelayHighlight?.(delayMin > 0 && (routeChanged || delayed.uncovered > baseline.uncovered));
  }, [delayMin, routeChanged, delayed.uncovered, baseline.uncovered, onDelayHighlight]);

  const reason = delayed.uncovered === 0
    ? routeChanged
      ? `${affectedVolunteer?.name ?? 'Volunteer'} shifted later; backup capacity absorbed the trip within the ${minutesLeft} min window.`
      : `Still feasible within the ${minutesLeft} min deadline window.`
    : `${affectedVolunteer?.name ?? 'Volunteer'} finishes at ${
        (affectedVolunteer?.availableIn ?? 0) + delayMin + tripMinutes
      } min, past the ${minutesLeft} min cutoff — leaving ${delayed.uncovered} blanket${
        delayed.uncovered === 1 ? '' : 's'
      } uncovered.`;

  return (
    <section className="cx-card cx-compare" aria-label="Compare dispatch plans dry run">
      <div className="cx-card-head">
        <div>
          <p className="cx-eyebrow">DRY RUN · EXISTING PLANNER ENGINE</p>
          <h3>Compare Plans</h3>
        </div>
        <span className="cx-badge cx-badge-amber">Dry run · live assignments unchanged</span>
      </div>

      <div className="cx-compare-inputs">
        <label>
          <span>Delayed volunteer</span>
          <select value={delayedId} onChange={(e) => setDelayedId(e.target.value)}>
            {roster.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} (cap {v.capacity}, ready +{v.availableIn}m)
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Extra delay: <b>+{delayMin} min</b></span>
          <input type="range" min={0} max={50} step={5} value={delayMin} onChange={(e) => setDelayMin(Number(e.target.value))} />
        </label>
        <label>
          <span>Deadline window: <b>{minutesLeft} min</b></span>
          <input type="range" min={25} max={75} step={5} value={minutesLeft} onChange={(e) => setMinutesLeft(Number(e.target.value))} />
        </label>
        <label>
          <span>Trip duration: <b>{tripMinutes} min</b></span>
          <input type="range" min={10} max={35} step={5} value={tripMinutes} onChange={(e) => setTripMinutes(Number(e.target.value))} />
        </label>
      </div>

      <div className="cx-compare-grid">
        <article className="cx-plan-col">
          <p className="cx-eyebrow">BASELINE PLAN</p>
          <div className="cx-plan-stat">
            <strong>{remaining - baseline.uncovered}/{remaining}</strong>
            <span>blankets covered · {baseline.uncovered} uncovered</span>
          </div>
          <ul>
            {baseline.legs.length === 0 ? (
              <li>No feasible legs within {minutesLeft} min.</li>
            ) : (
              baseline.legs.map((l) => (
                <li key={l.id}>
                  <span>{l.name}</span>
                  <b>{l.blankets} · ETA {l.finishMinute}m</b>
                </li>
              ))
            )}
          </ul>
        </article>

        <article className={`cx-plan-col ${delayed.uncovered > baseline.uncovered ? 'cx-plan-risk' : routeChanged ? 'cx-plan-shift' : ''}`}>
          <p className="cx-eyebrow">DELAYED SCENARIO (+{delayMin} MIN)</p>
          <div className="cx-plan-stat">
            <strong>{remaining - delayed.uncovered}/{remaining}</strong>
            <span>blankets covered · {delayed.uncovered} uncovered</span>
          </div>
          <ul>
            {delayed.legs.length === 0 ? (
              <li>No feasible legs within {minutesLeft} min.</li>
            ) : (
              delayed.legs.map((l) => {
                const changed = baseLeg?.id === l.id ? delayMin > 0 : !baseline.legs.some((b) => b.id === l.id && b.blankets === l.blankets);
                return (
                  <li key={l.id} className={changed ? 'changed' : ''}>
                    <span>{l.name}{changed ? ' ↻' : ''}</span>
                    <b>{l.blankets} · ETA {l.finishMinute}m</b>
                  </li>
                );
              })
            )}
          </ul>
        </article>
      </div>

      <div className="cx-gantt" aria-label="ETA timeline versus deadline">
        <div className="cx-gantt-head">
          <span>ETA timeline (0 – {Math.max(minutesLeft, 75)} min)</span>
          <span>Deadline cutoff: <b>{minutesLeft} min</b></span>
        </div>
        <div className="cx-gantt-track">
          <i className="cx-gantt-cutoff" style={{ left: `${(minutesLeft / Math.max(minutesLeft, 75)) * 100}%` }} />
          {delayed.legs.map((l) => {
            const scale = Math.max(minutesLeft, 75);
            return (
              <div key={l.id} className="cx-gantt-row">
                <span className="cx-gantt-label">{l.name.split(' ')[0]}</span>
                <div className="cx-gantt-lane">
                  <div
                    className={`cx-gantt-bar ${l.id === delayedId && delayMin > 0 ? 'delayed' : ''}`}
                    style={{
                      left: `${(l.startMinute / scale) * 100}%`,
                      width: `${((l.finishMinute - l.startMinute) / scale) * 100}%`,
                    }}
                  >
                    {l.blankets}b · {l.finishMinute}m
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <p className="cx-compare-why" role="status">
        <strong>{routeChanged || delayed.uncovered > baseline.uncovered ? 'Route impact: ' : 'No change: '}</strong>
        {reason}
        {baseLeg && !delayedLeg && delayMin > 0 ? ` (${affectedVolunteer?.name} dropped from the feasible route.)` : ''}
      </p>
    </section>
  );
}

export function CinemaExperience({
  view,
  navigate,
  connection,
  pickup,
  sample,
  owner,
  outcomes,
  trace,
  operation,
  error,
  confirmed,
  scenarioOpen,
  setScenarioOpen,
  scenarioError,
  setScenarioError,
  create,
  reload,
  race,
  deliver,
  splitAction,
  exportActivity,
  onExitPreview,
}) {
  const [introActive, setIntroActive] = useState(true);
  const [pickupMode, setPickupMode] = useState('classic');
  const [invSim, setInvSim] = useState(null);
  const [delayHighlight, setDelayHighlight] = useState(false);
  const [replayState, setReplayState] = useState(null);
  const chapter = chapters.indexOf(view);

  // Auto-glide from Intro -> Overview after brief establishing beat (skippable & non-blocking)
  useEffect(() => {
    if (!introActive) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setIntroActive(false);
      return;
    }
    const timer = setTimeout(() => setIntroActive(false), 3400);
    return () => clearTimeout(timer);
  }, [introActive]);

  const activeShotKey = introActive
    ? 'Intro'
    : invSim?.kind === 'deliver'
      ? 'Activity'
      : invSim?.kind === 'claim' || invSim?.kind === 'reject'
        ? 'Claim Test'
        : view;
  const activeShot = CINEMA_SHOTS[activeShotKey] ?? CINEMA_SHOTS.Overview;

  const verified = !!(
    confirmed &&
    owner &&
    outcomes?.filter((r) => r.status === 200).length === 1 &&
    outcomes.filter((r) => r.status === 409).length === 1 &&
    outcomes.find((r) => r.status === 200).actor === pickup?.owner
  );

  const pickTab = (tab) => {
    if (introActive) setIntroActive(false);
    if (tab !== 'Analytics') setReplayState(null);
    if (tab !== 'Planning') setDelayHighlight(false);
    navigate(tab);
  };

  const replayIntro = () => {
    navigate('Overview');
    setReplayState(null);
    setDelayHighlight(false);
    setIntroActive(true);
  };

  const focusTarget = view === 'Analytics' && replayState?.target
    ? replayState.target
    : view === 'Pickups'
      ? 'campus'
      : view === 'Claim Test'
        ? 'canopy'
        : view === 'Activity'
          ? 'shelter'
          : view === 'Planning' && delayHighlight
            ? 'extra'
            : null;

  const raceButton = pickup?.status === 'OPEN' && (
    <button className="cx-btn cx-btn-primary" disabled={!!operation} onClick={race}>
      {operation === 'claim' ? 'Running two claims…' : 'Run claim demo'} ↗
    </button>
  );
  const deliveryButton = pickup?.status === 'CLAIMED' && (
    <button className="cx-btn cx-btn-primary" disabled={!!operation || !owner || !confirmed} onClick={deliver}>
      {operation === 'deliver' ? 'Saving delivery…' : `Mark delivered as ${owner?.name.split(' ')[0] ?? 'owner'}`} ↗
    </button>
  );

  const simOutcomes = invSim?.kind === 'claim'
    ? [{ status: 200 }, { status: 409 }]
    : invSim?.kind === 'reject'
      ? [{ status: 409 }, { status: 409 }]
      : outcomes;
  const simVerified = verified || invSim?.kind === 'claim' || invSim?.kind === 'deliver';
  const simDelivered = pickup?.status === 'DELIVERED' || invSim?.kind === 'deliver';

  return (
    <main className={`cinema-shell ${introActive ? 'intro-on' : 'intro-done'}`} data-chapter={chapter} data-view={view}>
      {/* Persistent full-bleed 3D world */}
      <div className="cinema-world-layer">
        <CinemaStage
          shotKey={activeShotKey}
          run={operation === 'claim'}
          outcomes={simOutcomes}
          verified={simVerified}
          delivered={simDelivered}
          hasExtra={!!pickup?.extra?.openedAt}
          delayHighlight={delayHighlight}
          focusTarget={focusTarget}
          replayFrame={view === 'Analytics' ? replayState?.frame : null}
        />
      </div>

      {/* Depth-sandwich Intro title (tucked partly behind foreground winter pines silhouette) */}
      <div className={`cinema-intro-overlay ${introActive ? 'visible' : 'hidden'}`} aria-hidden={!introActive}>
        <div className="cinema-intro-wordmark">
          <span>COLDNIGHT</span>
        </div>
        <svg className="cinema-foreground-ridge" viewBox="0 0 1440 280" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
          <path d="M0 280 L0 198 Q180 145 360 190 T780 175 T1200 185 T1440 165 L1440 280 Z" fill="#1e312c" />
          <path d="M0 280 L0 218 Q220 170 460 212 T960 195 T1440 192 L1440 280 Z" fill="#2c463e" opacity="0.92" />
          <path d="M90 240 L126 112 L162 240 Z M104 195 L126 112 L148 195 Z" fill="#1a2c27" />
          <path d="M168 255 L196 150 L224 255 Z" fill="#243c35" />
          <path d="M1210 250 L1248 96 L1286 250 Z" fill="#1a2c27" />
          <path d="M1275 262 L1312 136 L1349 262 Z" fill="#233a33" />
          <path d="M126 112 L138 156 L126 149 L114 156 Z" fill="#d9e7e2" opacity="0.88" />
          <path d="M1248 96 L1262 146 L1248 139 L1234 146 Z" fill="#d9e7e2" opacity="0.85" />
        </svg>
        <div className="cinema-intro-actions">
          <p>Winter campus relief dispatch</p>
          <button type="button" className="cx-btn cx-btn-primary" onClick={() => setIntroActive(false)}>
            Skip intro →
          </button>
        </div>
      </div>

      {/* Top Navigation Bar */}
      <header className="cx-topbar">
        <div className="cx-topbar-inner">
          <button className="cx-brand" onClick={() => pickTab('Overview')}>
            <span>
              <strong>ColdNight</strong>
              <small>WINTER RELIEF NETWORK</small>
            </span>
          </button>

          <nav className="cx-nav" aria-label="Cinema navigation">
            {chapters.map((tab, i) => (
              <button
                key={tab}
                type="button"
                aria-current={tab === view && !introActive ? 'page' : undefined}
                onClick={() => pickTab(tab)}
              >
                <span>0{i + 1}</span>
                {tab}
              </button>
            ))}
          </nav>

          <div className="cx-top-tools">
            <span className="cx-conn" title="Backend connection">
              <i className={connection.ready ? 'ready' : ''} />
              {connection.label}
            </span>
            <button type="button" className="cx-btn cx-btn-ghost" onClick={replayIntro} title="Replay intro shot">
              Replay intro
            </button>
            <button type="button" className="cx-btn cx-btn-ghost" onClick={onExitPreview}>
              Classic view
            </button>
          </div>
        </div>
      </header>

      {/* Shot Indicator Badge */}
      <div className="cx-shot-badge" aria-live="polite">
        <span>{activeShot.n} / 06</span>
        <strong>{activeShot.name}</strong>
      </div>

      {/* Floating Glass Panel Content (animates smoothly per tab) */}
      <div className="cx-hud">
        {!pickup ? (
          <section className="cx-card cx-hero-card">
            <p className="cx-eyebrow">CAMPUS WINTER DRIVE</p>
            <h1>{operation ? 'Loading sample pickup…' : 'No pickup loaded'}</h1>
            {error && <p role="alert" className="cx-error">{error}</p>}
            {connection.ready && !operation && (
              <button className="cx-btn cx-btn-primary" onClick={() => create()}>Try loading a sample</button>
            )}
          </section>
        ) : (
          <div className="cx-panel-stack" key={view}>
            {view === 'Overview' && (
              <section className="cx-card cx-hero-card">
                <p className="cx-eyebrow">01 / WINTER RELIEF</p>
                <h1>{pickup.shelter}</h1>
                <p className="cx-lead">
                  Needs <strong>{pickup.requested ?? pickup.blankets} winter blankets</strong>. Collect from{' '}
                  <b>{pickup.pickupSite}</b> — one conditional claim prevents duplicate volunteer trips.
                </p>
                <div className="cx-kv">
                  <div><span>Status</span><b>{pickup.status}</b></div>
                  <div><span>Recorded owner</span><b>{owner?.name ?? 'Open'}</b></div>
                  <div><span>Deadline</span><b>{formatIST(pickup.deadline)}</b></div>
                </div>
                <div className="cx-telemetry-strip">
                  <div>
                    <span>Coverage</span>
                    <strong>{dispatchCoverage(pickup).allocated}/{dispatchCoverage(pickup).total} blankets</strong>
                  </div>
                  <div>
                    <span>Delivered</span>
                    <strong>{dispatchCoverage(pickup).delivered} confirmed</strong>
                  </div>
                  <button type="button" className="cx-mini-link" onClick={() => pickTab('Planning')}>
                    Compare plans →
                  </button>
                  <button type="button" className="cx-mini-link" onClick={() => pickTab('Analytics')}>
                    Open analytics →
                  </button>
                </div>
                <div className="cx-controls">
                  {raceButton}
                  {deliveryButton}
                  <button type="button" className="cx-btn" disabled={!!operation} onClick={reload}>Reload pickup</button>
                  <button type="button" className="cx-btn" disabled={!!operation} onClick={() => { pickTab('Overview'); create(); }}>New sample</button>
                  <button type="button" className="cx-btn" onClick={() => setScenarioOpen(!scenarioOpen)}>
                    {scenarioOpen ? 'Close setup' : 'Custom scenario'}
                  </button>
                </div>
                {error && <p role="alert" className="cx-error">{error}</p>}
                {scenarioOpen && (
                  <div className="cx-inline-embed">
                    <ScenarioForm pending={!!operation} error={scenarioError} onCreate={(payload) => create(undefined, payload)} />
                  </div>
                )}
              </section>
            )}

            {view === 'Pickups' && (
              <section className="cx-card cx-wide-card">
                <p className="cx-eyebrow">02 / COLLECTION RECORD</p>
                <h2>{pickup.shelter} · {pickup.blankets} blankets</h2>
                <p className="cx-lead">
                  Status: <strong>{pickup.status}</strong> · Owner: <strong>{owner?.name ?? 'Not claimed'}</strong>
                </p>
                <div className="cx-controls">
                  <button type="button" className="cx-btn cx-btn-primary" onClick={() => pickTab('Claim Test')}>Open Claim Test ↗</button>
                  {deliveryButton}
                  <button type="button" className="cx-btn" disabled={!!operation} onClick={reload}>Reload pickup</button>
                </div>
                {error && <p role="alert" className="cx-error">{error}</p>}
                <div className="cx-inline-embed">
                  <div className="inv-mode-toggle" role="group" aria-label="Pickups scenario mode">
                    <button type="button" className={pickupMode === 'classic' ? 'active' : ''} onClick={() => setPickupMode('classic')}>24 → 40 blanket demo</button>
                    <button type="button" className={pickupMode === 'inventory' ? 'active' : ''} onClick={() => setPickupMode('inventory')}>Multi-item inventory</button>
                  </div>
                  {pickupMode === 'inventory' ? (
                    <InventoryBoard initialVolunteers={sample?.volunteers} onSimChange={setInvSim} />
                  ) : (
                    <SplitDispatch
                      pickup={pickup}
                      volunteers={sample.volunteers}
                      pending={operation}
                      canOperate={!!sample.coordinator}
                      onAction={splitAction}
                      onReload={reload}
                    />
                  )}
                </div>
              </section>
            )}

            {view === 'Claim Test' && (
              <section className="cx-card cx-wide-card">
                <p className="cx-eyebrow">03 / SHARED PICKUP CANOPY</p>
                <h2>Two volunteers. One pickup.</h2>
                <p className="cx-lead">
                  Both requests hit the Java/DynamoDB backend concurrently. Routes animate only after real HTTP responses return.
                </p>
                <div className="cx-controls">
                  {raceButton}
                  {deliveryButton}
                  {pickup.status === 'DELIVERED' && <span className="cx-badge">Handoff complete · DELIVERED</span>}
                  <button type="button" className="cx-btn" disabled={!!operation} onClick={reload}>Reload pickup</button>
                </div>
                {error && <p role="alert" className="cx-error">{error}</p>}
                <div className="cx-claim-pair">
                  {sample.volunteers.map((vol) => {
                    const out = outcomes?.find((o) => o.actor === vol.id);
                    const cls = out?.status === 200 ? 'accepted' : out?.status === 409 ? 'conflict' : '';
                    return (
                      <article key={vol.id} className={`cx-contender ${cls}`}>
                        <div className="cx-contender-head">
                          <strong>{vol.name}</strong>
                          <span>
                            {out?.status != null
                              ? `HTTP ${out.status}`
                              : operation === 'claim'
                                ? 'In flight…'
                                : 'Ready'}
                          </span>
                        </div>
                        <p>{out ? out.message : 'Waiting for claim race'}</p>
                      </article>
                    );
                  })}
                </div>
                {owner && confirmed && (
                  <div className="cx-owner-banner" role="status">
                    <span>Persisted owner (verified via GET)</span>
                    <strong>{owner.name}</strong>
                    <small>{verified ? 'One HTTP 200, one HTTP 409.' : 'Reloaded from DynamoDB.'}</small>
                  </div>
                )}
                {trace && (
                  <div className="cx-inline-embed">
                    <ClaimTrace volunteers={sample.volunteers} outcomes={outcomes} trace={trace} />
                  </div>
                )}
              </section>
            )}

            {view === 'Activity' && (
              <section className="cx-card cx-wide-card">
                <p className="cx-eyebrow">04 / SHELTER HANDOFF</p>
                <h2>Dispatch activity & receipt</h2>
                <div className="cx-controls">
                  <button type="button" className="cx-btn cx-btn-primary" onClick={exportActivity}>Export CSV ↓</button>
                  <button type="button" className="cx-btn" disabled={!!operation} onClick={reload}>Reload pickup</button>
                </div>
                <div className="cx-inline-embed">
                  <DispatchInsights pickup={pickup} />
                </div>
              </section>
            )}

            {view === 'Planning' && (
              <div className="cx-stack-gap">
                <DispatchBriefCard onNavigate={pickTab} />
                <CinemaComparePlans
                  pickup={pickup}
                  volunteers={sample.volunteers}
                  onDelayHighlight={setDelayHighlight}
                />
              </div>
            )}

            {view === 'Analytics' && (
              <CinemaAnalyticsPanel
                pickup={pickup}
                volunteers={sample.volunteers}
                onFocusEvent={setReplayState}
              />
            )}
          </div>
        )}
      </div>

      {/* Bottom Chapter Rail (Keyboard ArrowLeft / ArrowRight preserved) */}
      <div
        className="cx-chapter-rail"
        role="group"
        aria-label="Dispatch chapters"
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          const next = chapter + (event.key === 'ArrowRight' ? 1 : -1);
          if (!chapters[next]) return;
          event.currentTarget.querySelectorAll('button')[next]?.focus();
          pickTab(chapters[next]);
        }}
      >
        {chapters.map((tab, i) => (
          <button
            key={tab}
            type="button"
            aria-current={tab === view && !introActive ? 'step' : undefined}
            onClick={() => pickTab(tab)}
          >
            <span>0{i + 1}</span>
            <strong>{captions[i]}</strong>
          </button>
        ))}
      </div>
    </main>
  );
}
