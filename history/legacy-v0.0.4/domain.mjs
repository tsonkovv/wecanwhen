// Pure domain functions for fictional local data; not an authorization boundary.
export function scoped(rows, spaceId) { return rows.filter(r=>r.spaceId===spaceId); }
export function equalSplit(total, count) {
  if (!Number.isSafeInteger(total)||total<0||!Number.isSafeInteger(count)||count<1||count>10000) throw Error('Invalid split');
  return Array.from({length:count},(_,i)=>Math.floor(total/count)+(i<total%count?1:0));
}
export function pollLeaders(options) {
  if (!options.length) return [];
  const max=Math.max(...options.map(o=>o.votes));
  return max===0?[]:options.filter(o=>o.votes===max).map(o=>o.id);
}
// Intervals are confirmed free, in UTC milliseconds. Missing data returns no candidate.
export function sharedFree(members) {
  if (!members.length||members.some(m=>!Array.isArray(m)||!m.length)) return [];
  if(members.flat().some(i=>!Array.isArray(i)||i.length!==2||!i.every(Number.isFinite)||i[0]>=i[1])) throw Error('Invalid interval');
  const merge=a=>a.map(x=>[...x]).sort((a,b)=>a[0]-b[0]).reduce((r,x)=>{const last=r.at(-1);if(last&&x[0]<=last[1])last[1]=Math.max(last[1],x[1]);else r.push(x);return r;},[]);
  return members.map(merge).reduce((a,b)=>merge(a.flatMap(x=>b.map(y=>[Math.max(x[0],y[0]),Math.min(x[1],y[1])]).filter(z=>z[0]<z[1]))));
}
export function confirmPoll(poll,choice,events) {
  if(poll.eventId) return {poll,events};
  if(!pollLeaders(poll.options).includes(choice)) throw Error('Select a leading option');
  const option=poll.options.find(o=>o.id===choice);
  const event={id:'poll-'+poll.id,spaceId:poll.spaceId,title:poll.title,date:option.date,...(option.start!==undefined?{start:option.start,end:option.end,zone:'UTC'}:{}),...(poll.participantIds?{participantIds:[...poll.participantIds]}:{})};
  return {poll:{...poll,eventId:event.id},events:[...events,event]};
}
// Demo uses whole UTC dates; production needs IANA local-date range conversion.
export function findCandidates(members,from,to) {
  const valid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
  if(!Array.isArray(members)||members.length<2||!valid(from)||!valid(to)||from>to)return {status:'invalid',windows:[]};
  if(members.some(m=>!Array.isArray(m)))return {status:'unknown',windows:[]};
  const start=Date.parse(from),end=Date.parse(to)+86400000;
  const windows=sharedFree(members).map(([a,b])=>[Math.max(a,start),Math.min(b,end)]).filter(([a,b])=>a<b);
  return {status:windows.length?'confirmed':'empty',windows};
}

// Local sample only. Create an explicit poll from two or more confirmed windows.
export function candidatePoll({spaceId,participantIds,windows,title}) {
  if(typeof spaceId!=='string'||!spaceId||!Array.isArray(participantIds)||new Set(participantIds).size<2||!Array.isArray(windows)||windows.length<2||typeof title!=='string'||!title.trim())throw Error('Invalid candidate poll');
  const unique=[...new Map(windows.map(w=>{if(!Array.isArray(w)||w.length!==2||!w.every(Number.isFinite)||w[0]>=w[1])throw Error('Invalid interval');return [w.join(':'),w]})).values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  if(unique.length<2)throw Error('At least two different windows required');
  const ids=[...new Set(participantIds)].sort();
  return {id:'candidate-'+JSON.stringify([spaceId,ids,unique]),spaceId,title,participantIds:ids,choice:null,eventId:null,options:unique.map(([start,end],i)=>({id:'o'+i,date:new Date(start).toISOString().slice(0,10),start,end,votes:0}))};
}
