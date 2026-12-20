// Browser timings are kept apart from server-recorded pickup timestamps.
export function difference(from, to) {
  if (!from || !to) return null;
  const start = Date.parse(from), end = Date.parse(to);
  return Number.isFinite(start) && Number.isFinite(end) && end >= start ? end-start : null;
}
export function elapsed(ms) {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return 'Not recorded';
  if (ms < 1) return '<1 ms';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = Math.floor(ms/1000);
  if (seconds < 60) return `${(ms/1000).toFixed(1)} s`;
  const minutes = Math.floor(seconds/60);
  return minutes < 60 ? `${minutes}m ${seconds%60}s` : `${Math.floor(minutes/60)}h ${minutes%60}m`;
}
export function pickupEvidence(pickup) {
  return [
    { name:'Open → claim', value:difference(pickup.openedAt,pickup.claimedAt) },
    { name:'Claim → delivery', value:difference(pickup.claimedAt,pickup.deliveredAt) },
    { name:'Open → delivery', value:difference(pickup.openedAt,pickup.deliveredAt) },
  ];
}
