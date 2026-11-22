import { perParticle } from './lookState';

// The bottom legend's key for the current view. view is 'papers', 'deaths' or
// 'tm'. The mote and ember items carry the counts the scene draws at this load
// level and are absent when the level draws none.
export function legendKey({ view, level }) {
  const per = perParticle(level);
  const n = (v) => v.toLocaleString('en-US');
  if (view === 'tm') return ['Sphere = papers that year'];
  if (view === 'deaths') {
    const items = ['Sphere = deaths a year', 'Ring = papers on record'];
    if (per) items.push(`1 ember = ${n(per.deaths)} deaths a year`);
    return items;
  }
  const items = ['Sphere = papers on record'];
  if (per) items.push(`1 mote = ${n(per.papers)} papers`);
  return items;
}
