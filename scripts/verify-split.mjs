import assert from 'node:assert/strict';
const base=process.env.API_URL || 'http://127.0.0.1:8080';
async function request(path,status,method='GET',actor) {
  const r=await fetch(base+path,{method,headers:actor?{'content-type':'application/json',authorization:'Bearer '+actor.token}:{},body:actor?JSON.stringify({volunteer:actor.id}):undefined,signal:AbortSignal.timeout(10000)});
  const body=await r.json();
  assert.equal(r.status,status,JSON.stringify(body));
  return body;
}
for(let i=0;i<4;i++){
  const {pickup,volunteers:[a,b],coordinator}=await request('/pickups',201,'POST');
  const p='/pickups/'+pickup.id;
  assert.equal(pickup.requested,24);
  await request(p+'/raise',409,'POST',coordinator);
  await request(p+'/claim',200,'POST',a);
  await request(p+'/split',409,'POST',coordinator);
  await request(p+'/raise',403,'POST',{...coordinator,token:a.token});
  await request(p+'/raise',200,'POST',coordinator);
  const split=await Promise.allSettled([request(p+'/split',200,'POST',coordinator),request(p+'/split',200,'POST',coordinator)]);
  assert.equal(split.filter(x=>x.status==='fulfilled').length,1);
  const lost=split.find(x=>x.status==='rejected').reason;
  assert.equal(lost.actual,409);
  let state=await request(p,200);
  assert.equal(state.requested,40);
  assert.equal(state.blankets,24);
  assert.equal(state.owner,a.id);
  assert.equal(state.extra.status,'OPEN');
  assert.equal(state.extra.blankets,16);
  assert.ok(state.demandRaisedAt && state.extra.openedAt);
  assert.ok(!JSON.stringify(state).includes(coordinator.token));
  await request(p+'/claim-extra',403,'POST',a);
  await request(p+'/claim-extra',200,'POST',b);
  await request(p+'/deliver-extra',403,'POST',a);
  await request(p+'/deliver-extra',200,'POST',b);
  state=await request(p,200);
  assert.equal(state.status,'CLAIMED');
  assert.equal(state.extra.status,'DELIVERED');
  assert.equal(state.extra.owner,b.id);
  await request(p+'/deliver',200,'POST',a);
  state=await request(p,200);
  assert.equal(state.status,'DELIVERED');
  assert.equal(state.extra.status,'DELIVERED');
  await request(p+'/split',409,'POST',coordinator);
  console.log(`#${i+1} original 24 kept; duplicate split 409; second owner delivered independently; 40 delivered verified`);
}
