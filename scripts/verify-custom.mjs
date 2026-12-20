import assert from 'node:assert/strict';
const endpoint=process.env.API_URL?.replace(/\/$/,'');
assert.ok(endpoint,'Set API_URL first.');

async function request(path,{payload,actor,method=payload||actor?'POST':'GET'}={}) {
  const response=await fetch(endpoint+path,{method,headers:payload||actor?{
    'Content-Type':'application/json',...(actor?{Authorization:'Bearer '+actor.token}:{}),
  }:undefined,body:payload?JSON.stringify(payload):actor?JSON.stringify({volunteer:actor.id}):undefined});
  return {status:response.status,body:await response.json()};
}
const create=payload=>request('/pickups',{payload});
const cedar={shelter:'Cedar Community Shelter',pickupSite:'East Campus desk',volunteerA:'Meera Patel',volunteerB:'Dev Menon'};
assert.equal((await create({...cedar,volunteerB:' meera  patel '})).status,400);
assert.equal((await create({...cedar,shelter:' '})).status,400);
assert.equal((await create({...cedar,shelter:'X'.repeat(81)})).status,400);
const previous=new Set();
for(const payload of [cedar,{shelter:'Maple Relief Centre',pickupSite:'South Campus hub',volunteerA:'Sara Joseph',volunteerB:'Nikhil Rao'}]){
  const scenario=await create(payload);
  assert.equal(scenario.status,201);
  const {pickup,volunteers,coordinator}=scenario.body;
  const path='/pickups/'+pickup.id;
  assert.equal(pickup.shelter,payload.shelter);
  assert.equal(pickup.pickupSite,payload.pickupSite);
  assert.deepEqual(volunteers.map(v=>v.name),[payload.volunteerA,payload.volunteerB]);
  assert.ok(!previous.has(pickup.id)); previous.add(pickup.id);
  for(const v of volunteers){assert.ok(!previous.has(v.id));previous.add(v.id);}
  if(previous.size>3){
    const oldId=[...previous][1];
    assert.equal((await request(path+'/claim',{actor:{id:oldId,token:volunteers[0].token}})).status,400);
  }
  const responses=await Promise.all(volunteers.map(async actor=>({actor,...await request(path+'/claim',{actor})})));
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
  const winner=responses.find(r=>r.status===200).actor;
  const other=responses.find(r=>r.status===409).actor;
  assert.equal((await request(path+'/deliver',{actor:other})).status,403);
  assert.equal((await request(path+'/raise',{actor:coordinator})).status,200);
  assert.equal((await request(path+'/split',{actor:coordinator})).status,200);
  assert.equal((await request(path+'/claim-extra',{actor:winner})).status,403);
  assert.equal((await request(path+'/claim-extra',{actor:other})).status,200);
  const saved=(await request(path)).body;
  assert.equal(saved.owner,winner.id);
  assert.equal(saved.extra.owner,other.id);
  assert.equal(saved.requested,40);
  assert.deepEqual(saved.volunteers,volunteers.map(({id,name})=>({id,name})));
  assert.equal((await request(path+'/deliver',{actor:winner})).status,200);
  assert.equal((await request(path+'/deliver-extra',{actor:other})).status,200);
  const complete=(await request(path)).body;
  assert.equal(complete.status,'DELIVERED');
  assert.equal(complete.extra.status,'DELIVERED');
  console.log(payload.shelter+': exactly one claim, independent split and deliveries, saved names and owners verified.');
}
console.log('PASS: two different custom scenarios and field validation.');
