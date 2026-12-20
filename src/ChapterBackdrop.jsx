import React, { useEffect, useRef } from 'react';

export const chapters = ['Overview', 'Pickups', 'Claim Test', 'Activity', 'Planning', 'Analytics'];
export const captions = ['Winter relief', 'Collection record', 'Live claim race', 'Delivery record', 'Schedule & risk', 'Coverage & replay'];
const paths = Array.from({ length: 17 }, (_, i) =>
  `M -180 ${390+i*39} C 110 ${410+i*48} 260 ${675+i*53} 650 ${554+i*31} S 1080 ${55+i*24} 1660 ${230+i*44}`);
const tracks = [
  'M -40 510 C 290 610 310 780 625 680 S 1090 250 1500 340',
  'M -40 570 C 320 630 430 320 775 445 S 1040 645 1510 380',
  'M -40 680 C 275 680 385 275 720 420 S 1090 690 1500 280',
  'M -40 705 C 275 820 525 565 805 525 S 1110 260 1500 340',
  'M -40 640 C 300 740 430 450 730 374 S 1150 526 1500 235',
  'M -40 465 C 290 660 465 668 745 405 S 1100 450 1500 370'
];
export function ChapterBackdrop({ chapter }) {
  const world = useRef(null);
  useEffect(() => {
    const fine = matchMedia('(hover: hover) and (pointer: fine)');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0, x=0, y=0;
    function paint() {
      world.current?.style.setProperty('--px', x.toFixed(2)+'px');
      world.current?.style.setProperty('--py', y.toFixed(2)+'px');
      frame = 0;
    }
    const queue = () => { if (!frame) frame = requestAnimationFrame(paint); };
    function move(e) {
      if (!fine.matches || reduced.matches || e.pointerType !== 'mouse') return;
      x = (e.clientX / Math.max(innerWidth, 1) - .5) * 24;
      y = (e.clientY / Math.max(innerHeight, 1) - .5) * 18;
      queue();
    }
    function reset() { x=0; y=0; queue(); }
    window.addEventListener('pointermove',move,{passive:true});
    document.documentElement.addEventListener('pointerleave',reset);
    reduced.addEventListener('change',reset);
    return () => {
      window.removeEventListener('pointermove',move);
      document.documentElement.removeEventListener('pointerleave',reset);
      reduced.removeEventListener('change',reset);
      cancelAnimationFrame(frame);
    };
  }, []);
  return <div className="chapter-backdrop" aria-hidden="true">
    <div className="world-depth" ref={world}>
      <div className="world-wash" />
      <svg className="world-lines" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" fill="none">
        {paths.map(d=><path key={d} d={d}/>)}
      </svg>
      <svg className="world-route" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" fill="none">
        {tracks.map((d,i)=><path key={d} className={i===chapter?'visible':''} d={d} pathLength="1"/>)}
      </svg>
    </div>
    <div className="world-grain"/>
  </div>;
}
