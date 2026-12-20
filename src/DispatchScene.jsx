import React from 'react';

const routeA = 'M112 297 C154 257 210 283 265 259 S307 217 367 233';
const routeB = 'M667 285 C597 235 553 269 504 252 S440 212 382 233';
const handoff = 'M387 229 C423 198 453 188 498 182 S545 169 576 149';

function Pine({x,y,s=1}){
  return <g transform={`translate(${x} ${y}) scale(${s})`}><ellipse cy="3" rx="14" ry="6" fill="#bdd0c8"/><path d="M-2 -3h4v9h-4z" fill="#7c6c51"/><path d="M0-43 13-15H7l9 13H-16l9-13h-6z" fill="#3b6c61"/><path d="M0-43 13-15H7l9 13H0z" fill="#28574f"/><path d="M0-43 8-25 0-29-7-27z" fill="#edf6f0"/></g>;
}
function Traces({a,b,run,verified,delivered}){
  return <g className="traces">
    <path d={routeA} className={`signal-path ${run?'sending':''} ${a===200?'accepted':a===409?'conflict':''}`}/>
    <path d={routeB} className={`signal-path ${run?'sending':''} ${b===200?'accepted':b===409?'conflict':''}`}/>
    <path d={handoff} className={`handoff-path ${verified?'verified':''} ${delivered?'delivered':''}`}/>
    {run&&<g className="motion-packets" fill="#245c76"><circle r="6"><animateMotion dur=".95s" repeatCount="indefinite" path={routeA}/></circle><circle r="6"><animateMotion dur="1.07s" repeatCount="indefinite" path={routeB}/></circle></g>}
    {!run&&(a!==undefined||b!==undefined)&&!delivered&&<g key="result-motion" className="motion-packets packet-burst">
      {a!=null&&<circle r="5" fill={a===200?'#198263':'#a75339'}><animateMotion dur=".73s" fill="freeze" path={routeA}/></circle>}
      {b!=null&&<circle r="5" fill={b===200?'#198263':'#a75339'}><animateMotion dur=".82s" fill="freeze" path={routeB}/></circle>}
    </g>}
    {delivered&&<circle className="motion-packets" r="8" fill="#148163"><animateMotion dur=".8s" fill="freeze" path={handoff}/></circle>}
  </g>;
}
export function DispatchScene({run, outcomes, verified, delivered}){
  const a=outcomes?.[0]?.status,b=outcomes?.[1]?.status;
  return <figure className="scene" data-phase={delivered?'delivered':run?'pending':verified?'verified':'ready'}>
    <div className="scene-kicker"><span className="locator">◎</span> FIELD SIMULATION <span>01 / WINTER DRIVE</span></div>
    <svg className="field" viewBox="0 0 760 360" role="img" aria-label="Illustrated campus collection point and shelter. Two volunteer request paths meet at the shared blanket pickup.">
      <defs><pattern id="field-grid" width="18" height="18" patternUnits="userSpaceOnUse"><path d="M18 0H0V18" fill="none" stroke="#648880" strokeOpacity=".14" strokeWidth="1"/></pattern></defs>
      <rect width="760" height="360" fill="url(#field-grid)"/>
      <g className="land">
        <path d="M33 202 379 42 730 194 737 212 394 356 38 218Z" fill="#a7beb5"/>
        <path d="M32 198 380 42 731 194 391 337Z" fill="#d9e7e0" stroke="#a7c1b7" strokeWidth="1.5"/>
        <path d="M113 193 361 80 641 199 391 305Z" fill="#e7efe8" stroke="#c7d9d0"/>
        <g fill="none" stroke="#b9cec5" opacity=".72" strokeWidth="1.3"><path d="m65 189 320-144M104 215 424 63M161 235 472 85M217 258 522 107M277 282 573 130M331 302 629 153M388 324 688 177"/><path d="m74 179 358 154m-309-178 351 155m-307-177 357 155m-304-180 357 158m-292-184 345 158m-293-182 346 153"/></g>
        <path d="M176 174 263 209 321 183 418 224 479 196 568 231" fill="none" stroke="#f7faf7" strokeLinecap="round" strokeLinejoin="round" strokeWidth="23"/>
        <path d="M176 174 263 209 321 183 418 224 479 196 568 231" fill="none" stroke="#b1c6bd" strokeWidth="1.5" strokeDasharray="5 5"/>
      </g>
      <Pine x={242} y={140} s={.78}/><Pine x={269} y={126} s={.55}/><Pine x={464} y={143} s={.55}/><Pine x={642} y={213}/><Pine x={619} y={226} s={.62}/><Pine x={156} y={214} s={.74}/><Pine x={525} y={281} s={.58}/>
      <g aria-hidden="true" className="campus">
        <path d="m120 151 58-27 94 39-58 27z" fill="#bccfc6"/>
        <path d="m132 124 48-22 72 30-49 24z" fill="#6d8d82"/>
        <path d="m132 125 70 30v27l-70-29z" fill="#6b9084"/>
        <path d="m202 155 50-24v26l-50 25z" fill="#426d61"/>
        <path d="m145 137 14 6v11l-14-6zm19 8 14 6v11l-14-6z" fill="#dcebe6"/>
        <path d="m214 156 20-10v21l-20 10z" fill="#e9c489"/>
        <path d="m128 124 50-24 77 31-52 25z" fill="#ecf2ee" stroke="#89a69a" strokeWidth="2"/>
        <path d="m144 125 33-15 60 24-34 16z" fill="#b6cfc4"/>
      </g>
      <g aria-hidden="true" className="shelter">
        <path d="m535 144 59-26 78 32-60 29z" fill="#b2c9be"/>
        <path d="m551 117 52 20v33l-52-22z" fill="#e2bd8c"/>
        <path d="m603 137 50-24v34l-50 23z" fill="#bc8c65"/>
        <path d="m546 119 29-43 54 22-25 43z" fill="#506b60"/>
        <path d="m575 76 51-23 54 23-51 22z" fill="#eef5ee" stroke="#a0baad"/>
        <path d="m629 98 51-22-26 41-50 24z" fill="#709388"/>
        <path d="m615 139 16-8v24l-16 8z" fill="#30584b"/>
        <path d="m558 132 16 7v9l-16-7z" fill="#f8e7bb"/>
      </g>
      <Traces a={a} b={b} run={run} verified={verified} delivered={delivered}/>
      <g className="parcel">
        <ellipse cx="376" cy="249" rx="44" ry="12" fill="#9ab4a9" opacity=".52"/>
        <path d="m345 210 32-14 33 14-33 14z" fill="#f1c88e" stroke="#8a6949" strokeWidth="1.3"/>
        <path d="m345 210 32 14v24l-32-15z" fill="#c99460" stroke="#8a6949" strokeWidth="1.3"/>
        <path d="m377 224 33-14v23l-33 15z" fill="#ae7d55" stroke="#8a6949" strokeWidth="1.3"/>
        <path d="m359 204 32 15 7-3-33-15z" fill="#fff0bc"/>
        <path d="m391 219 7-3v12l-7 3z" fill="#e7cb98"/>
        <path d="M355 220l12 6v8l-12-5z" fill="#efdeb6"/>
      </g>
      <g className="map-label"><text x="118" y="89">01 / CAMPUS</text><text x="568" y="32">02 / SHELTER</text><text x="379" y="277" textAnchor="middle">SHARED PICKUP</text></g>
      <g fill="#f7faf6" stroke="#406d65" strokeWidth="2"><circle cx="110" cy="297" r="15"/><circle cx="669" cy="285" r="15"/></g>
      <g className="point-label" textAnchor="middle"><text x="110" y="301">A</text><text x="669" y="289">B</text></g>
    </svg>
    <figcaption><span>ILLUSTRATED ROUTE · NOT LIVE GPS</span><span><i/> {delivered?'HANDOFF RECORDED':run?'REQUESTS IN FLIGHT':verified?'OWNER VERIFIED':'AWAITING CLAIM'}</span></figcaption>
  </figure>;
}
