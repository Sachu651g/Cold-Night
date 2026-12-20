import React, {useEffect,useRef,useState} from 'react';
import * as T from 'three';
import {DispatchScene} from './DispatchScene.jsx';
import {canvasStage} from './canvasStage.js';
import {chapters} from './ChapterBackdrop.jsx';

const V=(x,y,z)=>new T.Vector3(x,y,z);
const shots={
  Overview:{p:[9.5,7.5,12.5],t:[0,.1,0],n:'01',name:'Relief route'},
  Pickups:{p:[-7,4,8],t:[-2.65,.52,.0],n:'02',name:'Campus collection'},
  'Claim Test':{p:[.1,8,10],t:[0,.23,.8],n:'03',name:'Shared pickup'},
  Activity:{p:[8,4.9,5.3],t:[2.45,.4,-.8],n:'04',name:'Shelter handoff'},
  Planning:{p:[-2.5,12,8],t:[-.65,.25,.4],n:'05',name:'Route planning desk'},
  Analytics:{p:[7.1,13,-5.1],t:[.6,.3,.1],n:'06',name:'Coverage and replay'},
};

function world(){
  const scene = new T.Scene();
  scene.background=new T.Color('#dce6e3');
  scene.fog=new T.FogExp2('#dce6e3', .025);
  scene.add(new T.HemisphereLight(0xe5f5ff,0x7b8773,2.1));
  const sun=new T.DirectionalLight(0xffeed1,2.85);sun.position.set(-7,11,8);scene.add(sun);
  const rim=new T.DirectionalLight(0xb7dded,1.0);rim.position.set(6,5,-7);scene.add(rim);
  const mat=(color,roughness=.78,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness});
  const snow=mat('#edf2e8'), slate=mat('#586e66'), ice=mat('#c0d3c9'), wood=mat('#b68564'), darkWood=mat('#714a36'), coal=mat('#324a43'), sandstone=mat('#d7b58b');
  const window=new T.MeshStandardMaterial({color:'#f4cc8a',emissive:'#976032',emissiveIntensity:.43,roughness:.32});
  function mesh(g,m,x,y,z,parent=scene){let o=new T.Mesh(g,m);o.position.set(x,y,z);parent.add(o);return o}
  function box(w,h,d,m,x,y,z,parent){return mesh(new T.BoxGeometry(w,h,d),m,x,y,z,parent)}
  function cylinder(rt,rb,h,num,m,x,y,z,parent){return mesh(new T.CylinderGeometry(rt,rb,h,num),m,x,y,z,parent)}
  // A diffuse contact patch is cheaper than live shadows, especially on laptops.
  const c=document.createElement('canvas');c.width=c.height=64;const ctx=c.getContext('2d');
  const gradient=ctx.createRadialGradient(32,32,1,32,32,31);
  gradient.addColorStop(0,'rgba(42,60,51,.43)');gradient.addColorStop(.5,'rgba(65,87,76,.24)');gradient.addColorStop(1,'rgba(65,87,76,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);const blob=new T.CanvasTexture(c);
  const shadowMat=new T.MeshBasicMaterial({map:blob,transparent:true,depthWrite:false});
  function shadow(x,z,w,h,y=.028){const a=mesh(new T.PlaneGeometry(w,h),shadowMat,x,y,z);a.rotation.x=-Math.PI/2}
  function polygon(points,height,material,y){
    const s=new T.Shape();points.forEach(([x,z],i)=> i ? s.lineTo(x,-z) : s.moveTo(x,-z));s.closePath();
    const geo=new T.ExtrudeGeometry(s,{depth:height,bevelEnabled:true,bevelThickness:.06,bevelSize:.12,bevelSegments:2,steps:1});
    const x=mesh(geo,material,0,y,0);x.rotation.x=-Math.PI/2;return x;
  }
  let ground=mesh(new T.PlaneGeometry(240,240),mat('#dce6e3'),0,-1.2,0);ground.rotation.x=-Math.PI/2;
  shadow(.45,.35,16.5,11.5,-1.179);
  const footprint=[[-5.4,-2.7],[-3.1,-3.8],[.4,-3.6],[4.9,-3.2],[5.7,-.8],[5.2,2.9],[2.1,3.6],[-2.8,3.5],[-5.5,2.3],[-5.8,.1]];
  polygon(footprint,.53,slate,-.7).userData.layer=0;polygon(footprint,.18,ice,-.19).userData.layer=1;
  polygon(footprint.map(([x,z])=>[x*.99,z*.99]),.08,snow,-.07).userData.layer=2;
  function strip(path,width,material,y){
    const pts=path.getPoints(92), pos=[], idx=[];
    pts.forEach((p,i)=>{const a=pts[Math.max(0,i-1)],b=pts[Math.min(pts.length-1,i+1)],dx=b.x-a.x,dz=b.z-a.z,n=Math.hypot(dx,dz)||1;
      pos.push(p.x-dz/n*width/2,y,p.z+dx/n*width/2,p.x+dz/n*width/2,y,p.z-dx/n*width/2);
      if(i>0){const k=i*2;idx.push(k-2,k,k-1,k-1,k,k+1)}
    });const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
    const mesh=new T.Mesh(g,material);scene.add(mesh);return mesh;
  }
  const path=(arr)=>new T.CatmullRomCurve3(arr.map(([x,z])=>V(x,.11,z)));
  const road=path([[-4.55,1.65],[-3.52,1.37],[-2.43,.75],[-.35,.55],[1.25,.4],[2.7,-.25],[3.42,-1.1]]);
  strip(road,.88,mat('#94a99e',.94),.080).userData.layer=3;
  strip(road,.69,new T.MeshBasicMaterial({color:'#b9c9bd',side:T.DoubleSide}),.087).userData.layer=4;
  for(let i=1;i<22;i+=2){const p=road.getPointAt(i/22),v=road.getTangentAt(i/22),dash=box(.165,.012,.026,snow,p.x,.096,p.z);dash.rotation.y=-Math.atan2(v.z,v.x);dash.userData.layer=5}
  function pine(x,z,h){
    shadow(x+.11,z+.08,h*1.16,h*.97);
    cylinder(.037,.06,h*.52,7,darkWood,x,h*.26,z);
    [.34,.52,.71].forEach((l,i)=>{
      const hm=h*(.53-i*.075), y=h*l+.07, r=h*(.29-i*.052);
      cylinder(0,r,hm,8,mat(['#3f6356','#4d7565','#517d6d'][i]),x,y,z);
      cylinder(0,r*.56,hm*.58,8,snow,x,y+hm*.212,z);
    });
  }
  [[-4.45,-1.46,1.8],[-4.95,-.67,1.3],[-4.25,-2.3,.98],[-2.3,-2.82,1.45],[-1.65,-2.72,1.16],[-.85,-2.5,.73],[.1,-2.95,1.2],[4.25,-2.36,1.55],[4.85,-1.75,1.06],[4.45,1.95,1.54],[4.75,1.2,.98],[3.93,2.45,1.05],[-4.65,1.96,.78],[-3.66,2.62,1.28],[-2.8,2.85,.95],[2.36,2.87,.85],[1.75,3.05,.63]].forEach(args=>pine(...args));
  function house(x,z,w,d,wall,roof,rot,isShelter){
    const g=new T.Group();g.position.set(x,0,z);g.rotation.y=rot;scene.add(g);shadow(x+.22,z+.12,w*2,d*2);
    box(w+.14,.14,d+.15,coal,0,.1,0,g);box(w,.92,d,wall,0,.63,0,g);
    for(let i=0;i<9;i++)box(w+.02,.012,.014,isShelter?darkWood:ice,0,.23+i*.095,d/2+.006,g);
    let shape=new T.Shape();shape.moveTo(-w/2-.13,0);shape.lineTo(0,.60);shape.lineTo(w/2+.13,0);shape.closePath();
    const roofGeo=new T.ExtrudeGeometry(shape,{depth:d+.26,bevelEnabled:false});mesh(roofGeo,roof,0,1.04,-d/2-.13,g);
    const slope=Math.atan2(.6,w/2+.13),slant=Math.hypot(.60,w/2+.13);
    for (let side of [-1,1]){
      let o=box(slant,.075,d+.38,snow,side*(w/4+.07),1.365,0,g);o.rotation.z=-side*slope;
      const e=box(.04,.06,d+.36,roof,side*(w/2+.14),1.075,0,g);e.rotation.z=-side*slope;
    }
    box(.34,.68,.07,coal,0,.46,d/2+.025,g);
    box(.19,.35,.035,window,0,.56,d/2+.068,g);
    for(let sign of [-1,1]){
      box(.31,.35,.05,coal,sign*w*.31,.66,d/2+.036,g);box(.235,.261,.026,window,sign*w*.31,.66,d/2+.066,g);
      box(.025,.25,.022,coal,sign*w*.31,.66,d/2+.087,g);
      box(.25,.025,.022,coal,sign*w*.31,.66,d/2+.087,g);
    }
    box(.62,.12,.38,ice,0,.095,d/2+.18,g);box(.57,.09,.24,snow,0,.185,d/2+.11,g);
    if(isShelter) box(.23,.44,.25,wood,-.44,1.48,-.28,g);
  }
  house(-3.3,-.41,2.04,1.50,mat('#73988c'),coal,-.18,false);
  house(3.12,-1.68,1.90,1.38,mat('#bd946e'),mat('#405b56'),.23,true);
  function lamp(x,z){
    cylinder(.027,.045,.72,8,coal,x,.36,z);cylinder(.14,.17,.048,8,coal,x,.78,z);cylinder(.08,.092,.10,8,window,x,.704,z);
    shadow(x+.05,z,.45,.42);
  }
  [[-3.85,.67],[-2.05,.79],[1.33,.25],[2.65,-.36],[3.63,-.70]].forEach(([x,z])=>lamp(x,z));
  for(let i=0;i<8;i++){const x=-2.9+i*.3,z=-1.88+i*.07;box(.046,.34,.046,wood,x,.17,z);
    if(i<7){for(let y of [.11,.24]){const bar=box(.31,.05,.038,wood,x+.15,y,z+.035);bar.rotation.y=-.23}}}
  // Pallet and separate blanket layers, not a photograph pasted on the canvas.
  const cargo=new T.Group();cargo.position.set(-.12,.075,.58);scene.add(cargo);shadow(-.11,.59,1.58,1.24);
  box(1.14,.14,.77,darkWood,0,.07,0,cargo);
  for(let z of [-.26,0,.26])box(1.22,.08,.18,wood,0,.16,z,cargo);
  ['#97704b','#ded4ab','#568777','#aec8b8'].forEach((col,i)=>{
    box(.93,.105,.58,mat(col),0,.249+i*.108,-.008,cargo);
    box(.92,.025,.017,mat(i===2?'#9eb7a0':'#e8deba'),0,.264+i*.108,.291,cargo);
  });
  for(let x of [-.27,.27])box(.07,.46,.602,sandstone,x,.44,0,cargo);
  const a=path([[-4.65,2.15],[-3.16,1.75],[-2.15,1.18],[-.12,.58]]);
  const b=path([[4.4,2.27],[2.88,1.92],[1.42,1.25],[-.12,.58]]);
  const hand=path([[-.12,.58],[.92,.46],[2.06,.1],[3.05,-.95]]);
  const routes=[a,b,hand].map((cp,i)=>{
    const m=new T.MeshBasicMaterial({color:'#51796e',side:T.DoubleSide,transparent:true,opacity:i===2?.16:.58,depthWrite:false});
    const stripMesh=strip(cp,.051,m,.108);stripMesh.userData.layer=5;
    return {cp,m,mesh:stripMesh,packet:mesh(new T.SphereGeometry(.103,16,12),new T.MeshBasicMaterial({color:'#2e7294'}),0,.2,0)};
  });
  return {scene,routes};
}

export function WinterStage({view,run,outcomes,verified,delivered}){
  const host=useRef(null), engine=useRef(null), live=useRef({view,run,outcomes,verified,delivered});
  live.current={view,run,outcomes,verified,delivered};
  const [mode,setMode]=useState('loading');
  useEffect(()=>{engine.current?.wake()},[view,run,outcomes,verified,delivered]);
  useEffect(()=>{
    const el=host.current;if(!el)return;
    let renderer,model,renderMode='webgl';
    try {
      if (new URLSearchParams(location.search).get('render')==='software') throw new Error('Software preview requested');
      renderer=new T.WebGLRenderer({antialias:true,powerPreference:'low-power'});
      renderer.setClearColor('#dce6e3');renderer.setPixelRatio(Math.min(devicePixelRatio,1.45));
      renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
    } catch {
      try {renderer=canvasStage();renderMode='software'} catch {setMode('illustration');return;}
    }
    try {
      renderer.domElement.setAttribute('aria-hidden','true');
      model=world();el.appendChild(renderer.domElement);
    } catch {
      renderer.dispose();setMode('illustration');return;
    }
    let frame=0, last=performance.now(), deliveredSince=0, resultSince=0, prior='', previousRun=false, previousResult=null, lease=null, visible=true;
    let media=matchMedia('(prefers-reduced-motion: reduce)');const {scene,routes}=model;
    const camera=new T.PerspectiveCamera(35,1,.1,140);
    const target=V(...shots[view].t);camera.position.set(...shots[view].p);
    const goal=V(0,0,0),focus=V(0,0,0),rotated=V(0,0,0), offset=V(0,0,0),drag={x:0,active:false};
    const cam={yaw:0,pointX:0,pointY:0,pointerYaw:0,name:view};
    const yAxis=V(0,1,0);
    function draw(t){
      frame=0; if(!visible||document.hidden)return;
      const dt=Math.min(250,t-last);last=t;
      const state=live.current, s=shots[state.view];if(s!==undefined&&cam.name!==state.view){cam.name=state.view;cam.yaw=0;cam.pointerYaw=0;}
      if(state.delivered&&prior!=='delivered') deliveredSince=t;
      prior=state.delivered?'delivered':state.run?'running':'ready';
      if(state.outcomes&&previousResult!==state.outcomes)resultSince=t;
      previousResult=state.outcomes;
      if(state.run&&!previousRun){lease=t;}
      previousRun=state.run;
      const d=media.matches?1:1-Math.exp(-dt/190);
      const phone=el.clientWidth<525, zoom=phone?1.38:1;
      focus.set(...s.t);goal.set(...s.p);offset.copy(goal).sub(focus).multiplyScalar(zoom);
      if(!media.matches){cam.pointerYaw+=(cam.pointX*.09-cam.pointerYaw)*d;offset.y+=cam.pointY*.35}
      rotated.copy(offset).applyAxisAngle(yAxis,cam.yaw+(media.matches?0:cam.pointerYaw)).add(focus);
      camera.position.lerp(rotated,d);target.lerp(focus,d);camera.lookAt(target);
      let hasPackets=false;
      routes.forEach(({m,cp,packet},i)=>{
        const code=state.outcomes?.[i]?.status, accepted=code===200, conflict=code===409;
        const color=i===2 ? (state.delivered?'#168663':state.verified?'#438e75':'#557f71') : accepted?'#168663':conflict?'#a65f39':state.run?'#3171a2':'#648d7d';
        m.color.set(color);m.opacity=i===2?(state.delivered ? .96 : state.verified ? .77 : .17):(accepted || conflict ? .86 : state.run ? .76 : .42);
        const running=i!==2&&state.run, settling=i!==2&&code!=null&&t-resultSince<920;
        const final=i===2&&state.delivered&&t-deliveredSince<1450;
        packet.visible=!media.matches&&(running||settling||final);
        if(packet.visible){
          hasPackets=true;
          const r=running?((t-lease+120*i)%1230)/1230:final?Math.min(1,(t-deliveredSince)/1120):Math.min(1,(t-resultSince)/850);
          cp.getPointAt(r,packet.position);packet.position.y=.23+Math.sin(Math.PI*r)*.24;packet.material.color.set(running?'#347aa3':color);
        }
      });
      renderer.render(scene,camera);
      const moving=camera.position.distanceToSquared(rotated)>1.6e-4 || target.distanceToSquared(focus)>1.6e-4
        || (!media.matches && Math.abs(cam.pointerYaw-cam.pointX*.09)>.002);
      el.dataset.cameraSettled=moving?'false':'true';
      if(moving||hasPackets)frame=requestAnimationFrame(draw);
    }
    function wake(){if(!frame&&visible&&!document.hidden){last=performance.now();frame=requestAnimationFrame(draw)}}
    function size(){const {clientWidth:w,clientHeight:h}=el;if(w&&h){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();wake()}}
    const resize=new ResizeObserver(size);resize.observe(el);
    const intersect=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;if(visible)wake()});intersect.observe(el);
    const pointer=e=>{const r=el.getBoundingClientRect();cam.pointX=(e.clientX-r.left)/r.width*2-1;cam.pointY=(e.clientY-r.top)/r.height*2-1;
      if(drag.active){cam.yaw+=(e.clientX-drag.x)*.008;drag.x=e.clientX;}wake()};
    const start=e=>{if(e.button!==0)return;drag.active=true;drag.x=e.clientX;el.setPointerCapture(e.pointerId)};
    const end=()=>{drag.active=false;cam.pointX=0;cam.pointY=0;wake()};
    const lost=e=>{e.preventDefault();setMode('illustration')};
    engine.current={wake,turn:(x)=>{cam.yaw=x==null?0:cam.yaw+x;wake();}};
    size();wake();setMode(renderMode);
    el.addEventListener('pointermove',pointer);el.addEventListener('pointerdown',start);
    el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);el.addEventListener('pointerleave',end);
    media.addEventListener('change',wake);
    document.addEventListener('visibilitychange',wake);renderer.domElement.addEventListener('webglcontextlost',lost);
    return ()=>{
      resize.disconnect();intersect.disconnect();cancelAnimationFrame(frame);
      el.removeEventListener('pointermove',pointer);el.removeEventListener('pointerdown',start);el.removeEventListener('pointerup',end);
      el.removeEventListener('pointercancel',end);el.removeEventListener('pointerleave',end);
      media.removeEventListener('change',wake);
      document.removeEventListener('visibilitychange',wake);renderer.domElement.removeEventListener('webglcontextlost',lost);
      const cleanup=new Set();scene.traverse(o=>{if(o.geometry)cleanup.add(o.geometry);if(o.material){cleanup.add(o.material);if(o.material.map)cleanup.add(o.material.map);}});
      cleanup.forEach(x=>x.dispose());renderer.dispose();renderer.domElement.remove();engine.current=null;
    };
  },[]);
  const current=shots[view];
  return <section className="winter-stage" aria-label="Interactive relief scene" data-renderer={mode} data-view={view}
    data-phase={delivered?'delivered':run?'pending':verified?'verified':'ready'}>
    <div className="stage-top"><span>WINTER FIELD STATION</span><span>{current.n} / {String(chapters.length).padStart(2,'0')} · {current.name}</span></div>
    <div className="stage-viewport" ref={host} style={{display:mode==='illustration'?'none':undefined}} />
    {mode==='illustration'&&<DispatchScene run={run} outcomes={outcomes} verified={verified} delivered={delivered}/>}
    <div className="stage-foot"><span>{mode==='illustration'?'Illustrated fallback · 3D unavailable':'Drag to orbit · Schematic, not GPS'}</span>
      {(mode==='webgl'||mode==='software')&&<div className="stage-controls"><button type="button" aria-label="Rotate scene left" onClick={()=>engine.current?.turn(-.29)}>↶</button><button type="button" aria-label="Reset scene angle" onClick={()=>engine.current?.turn(null)}>Reset</button><button type="button" aria-label="Rotate scene right" onClick={()=>engine.current?.turn(.29)}>↷</button></div>}
      <strong className={`phase ${delivered||verified?'ok':''}`}>{delivered?'Delivered':run?'Requests in flight':verified?'Owner verified':'Awaiting claim'}</strong></div>
  </section>;
}
