// A deliberately small on-device text classifier. Counts are learned at module
// initialization from authored examples, not from user data. Its scores are
// relative model scores, not calibrated probabilities or an LLM's reasoning.
const examples = {
  schedule: {
    label:'Build a pickup schedule',
    notes:[
      'schedule a pickup route for volunteers today',
      'plan a collection time and assign blanket delivery',
      'when should our volunteer depart for pickup',
      'recommend the earliest departure and arrival window',
      'arrange a timetable for the next trip',
      'schedule delivery before the deadline',
      'plan the fastest route and handoff',
    ]
  },
  shortage: {
    label:'Check coverage or capacity',
    notes:[
      'the shelter needs extra blankets to cover higher demand',
      'how many spare blankets can we carry',
      'the vehicle capacity is lower than the number requested',
      'we are short on stock and need more blankets',
      'cover a shortage when demand increases',
      'allocate additional inventory and show the coverage gap',
      'the request grew and we have insufficient capacity',
    ]
  },
  delay: {
    label:'Test a delay or backup',
    notes:[
      'the volunteer is running late behind schedule',
      'a driver is delayed by traffic',
      'the assigned volunteer cancelled and needs a replacement',
      'who can take over if someone is unavailable',
      'one driver cannot make it and we need a backup',
      'reroute the pickup after a delay or no show',
      'traffic adds time and the driver might miss the deadline',
    ]
  },
  status: {
    label:'Review saved dispatch status',
    notes:[
      'show the saved pickup status and owner',
      'what happened in the dispatch timeline',
      'check whether the handoff was recorded',
      'review completed deliveries and saved activity',
      'what is the current state of the claim',
      'who won the pickup claim and where is the receipt',
      'show the actual delivery events and confirmed balance',
    ]
  },
};

const stopwords = new Set('a an and are can for how i if in is it of on one or our so the to we what when where whether who will with'.split(' '));
function tokens(value) {
  return [...new Set(String(value ?? '').slice(0,600).toLowerCase().match(/[a-z]+/g)
    ?.filter(word=>!stopwords.has(word)).map(word=>{
      if (word === 'deliveries') return 'delivery';
      if (word === 'cancelled' || word === 'canceled') return 'cancel';
      if (word === 'delayed' || word === 'delays') return 'delay';
      if (word === 'needs') return 'need';
      if (word.length > 4 && word.endsWith('s')) return word.slice(0,-1);
      return word;
    }) ?? [])];
}
const vocabulary = new Set();
const model = Object.entries(examples).map(([intent,{label,notes}])=>{
  const counts = new Map();
  let total=0;
  for (const word of notes.flatMap(tokens)) {
    counts.set(word,(counts.get(word) ?? 0)+1);
    vocabulary.add(word);
    total++;
  }
  return {intent,label,counts,total};
});
const unknown=()=>({intent:'unknown',label:'Choose a planning action manually',confidence:0});

export function classifyNote(note) {
  const all=tokens(note);
  const match=all.filter(word=>vocabulary.has(word));
  // Require lexical evidence instead of forcing arbitrary input into a category.
  if (match.length<2 || match.length/all.length<.30) return unknown();
  const scores=model.map(row=>({...row,score:match.reduce((sum,word)=>
    sum+Math.log(((row.counts.get(word)??0)+1)/(row.total+vocabulary.size)),0)
  })).sort((a,b)=>b.score-a.score);
  const first=scores[0];
  const confidence=1/scores.reduce((sum,entry)=>sum+Math.exp(entry.score-first.score),0);
  if (confidence<.56 || first.score-scores[1].score<.50) return unknown();
  return {intent:first.intent,label:first.label,confidence:Math.round(confidence*100)/100};
}

const safeWhole=(value, round=Math.floor)=>{
  const n=Number(value);
  return Number.isFinite(n) ? Math.min(Number.MAX_SAFE_INTEGER,Math.max(0,round(n))) : 0;
};
const compareId=(a,b)=>a.id===b.id?0:a.id<b.id?-1:1;

// Each eligible volunteer can take one leg. No claimed/delivered records are
// touched. 'Balanced' tries to equalize blanket counts across available capacity.
export function buildSchedule({remaining,tripMinutes,minutesLeft,volunteers,unavailableId,priority='earliest'}={}) {
  let uncovered=safeWhole(remaining,Math.ceil);
  const trip=safeWhole(tripMinutes,Math.ceil);
  const deadline=safeWhole(minutesLeft);
  const seen=new Set();
  const candidates=[];
  if (trip>0 && uncovered>0) {
    for (const volunteer of Array.isArray(volunteers)?volunteers:[]) {
      const id=String(volunteer?.id ?? '').trim();
      const capacity=safeWhole(volunteer?.capacity);
      const startMinute=safeWhole(volunteer?.availableIn,Math.ceil);
      const finishMinute=startMinute+trip;
      if (!id || id===String(unavailableId??'') || seen.has(id) || capacity===0 || finishMinute>deadline) continue;
      seen.add(id);
      candidates.push({id,name:String(volunteer?.name||id),capacity,startMinute,finishMinute,blankets:0});
    }
  }
  candidates.sort((a,b)=>a.finishMinute-b.finishMinute || b.capacity-a.capacity || compareId(a,b));
  if (priority==='balanced') {
    let active=candidates;
    while (uncovered>0 && active.length) {
      const perLeg=Math.max(1,Math.floor(uncovered/active.length));
      for (const leg of active) {
        const add=Math.min(leg.capacity-leg.blankets,perLeg,uncovered);
        leg.blankets+=add;
        uncovered-=add;
      }
      active=active.filter(leg=>leg.capacity>leg.blankets);
    }
  } else {
    for (const leg of candidates) {
      leg.blankets=Math.min(leg.capacity,uncovered);
      uncovered-=leg.blankets;
    }
  }
  const legs=candidates.filter(leg=>leg.blankets>0).map(({capacity,...leg})=>leg);
  return {legs,uncovered,finishMinute:legs.at(-1)?.finishMinute??null,feasible:uncovered===0};
}
