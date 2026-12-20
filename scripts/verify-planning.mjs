import assert from 'node:assert/strict';
import {classifyNote,buildSchedule} from '../src/dispatchPlanning.js';

const notes=[
  ['Please schedule the fastest delivery before the deadline','schedule'],
  ['Our shelter needs extra blankets to cover higher demand','shortage'],
  ['One driver cancelled, need a backup volunteer','delay'],
  ['Show the saved pickup status and owner','status'],
  ['What is the weather in Chennai','unknown'],
  ['We should plan pickup but traffic delayed the volunteer','unknown'],
  ['', 'unknown'],
];
for (const [note,expected] of notes){
  const result=classifyNote(note);
  assert.equal(result.intent,expected,note);
  assert.ok(result.confidence>=0 && result.confidence<=1);
}
const volunteers=[
  {id:'a',name:'Asha',capacity:14,availableIn:4},
  {id:'b',name:'Kabir',capacity:10,availableIn:10},
];
const config={remaining:20,tripMinutes:8,minutesLeft:30,volunteers};
const first=buildSchedule(config);
assert.deepEqual(first.legs.map(({id,blankets})=>[id,blankets]),[['a',14],['b',6]]);
assert.deepEqual([first.uncovered,first.finishMinute,first.feasible],[0,18,true]);
const without=buildSchedule({...config,unavailableId:'a'});
assert.deepEqual(without.legs.map(({id})=>id),['b']);
assert.deepEqual([without.uncovered,without.feasible],[10,false]);
const late=buildSchedule({...config,minutesLeft:15});
assert.deepEqual(late.legs.map(({id})=>id),['a']);
assert.equal(late.uncovered,6);
const boundary=buildSchedule({...config,minutesLeft:12});
assert.equal(boundary.finishMinute,12);
const balanced=buildSchedule({...config,remaining:12,priority:'balanced'});
assert.deepEqual(balanced.legs.map(({blankets})=>blankets),[6,6]);
assert.deepEqual(buildSchedule({...config,remaining:0}),{legs:[],uncovered:0,finishMinute:null,feasible:true});
assert.deepEqual(buildSchedule({...config,minutesLeft:1}),{legs:[],uncovered:20,finishMinute:null,feasible:false});
assert.equal(buildSchedule({...config,volunteers:[volunteers[0],volunteers[0]],remaining:30}).uncovered,16);
for (const priority of ['earliest','balanced']) {
  for (let remaining=0;remaining<30;remaining++){
    for (let minutesLeft=0;minutesLeft<25;minutesLeft++){
      const result=buildSchedule({...config,remaining,minutesLeft,priority});
      const eligible=volunteers.filter(v=>v.availableIn+8<=minutesLeft);
      const expected=Math.min(remaining,eligible.reduce((sum,v)=>sum+v.capacity,0));
      assert.equal(result.uncovered,remaining-expected);
      assert.equal(result.feasible,result.uncovered===0);
      assert.equal(result.legs.reduce((sum,v)=>sum+v.blankets,0),expected);
      for (const leg of result.legs){
        const match=volunteers.find(v=>v.id===leg.id);
        assert.ok(leg.blankets>0 && leg.blankets<=match.capacity);
        assert.ok(leg.startMinute>=match.availableIn && leg.finishMinute<=minutesLeft);
      }
    }
  }
}
console.log('PASS: 7 text classifications, targeted deadline/backup/balance cases, 1500 capacity/deadline combinations.');
