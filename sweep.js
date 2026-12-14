"use strict";
const {make}=require('./fixtures'), {analyze}=require('./seam'), assert=require('node:assert/strict');
const pad=make('pad'),pulse=make('pulse');
const stats={cases:0,unlimitedIncrease:0,hiddenInMaximum:0,limitedIncrease:0,limitedImprovement:0};
for(const gain of [.05,.10,.20,.40]){
 const channels=pulse.channels.map((c,k)=>Float32Array.from(c.subarray(7200,29280),(x,i)=>x+gain*pad.channels[k][i+2208]));
 const start=2400;
 function at(end){
  const steps=[],scores=[];
  for(const c of channels){
   const x=c[end-1]-c[end-2],y=c[start]-c[end-1],z=c[start+1]-c[start];
   steps.push(Math.abs(y));
   scores.push(Math.max(Math.abs(x-y),Math.abs(y-z),Math.abs(x-z))/4);
  }
  return {end,steps,score:Math.max(...scores)};
 }
 for(let e=21540;e<=21660;e++){
  const base=at(e);
  const risk=t=>t.steps.some((n,i)=>n>base.steps[i]);
  const ranked=Array.from({length:241},(_,i)=>at(e+i-120)).sort((a,b)=>a.score-b.score||Math.abs(a.end-e)-Math.abs(b.end-e)||a.end-b.end);
  const free=ranked[0],limited=ranked.find(t=>!risk(t));
  for(const [flag,expected] of [[false,free],[true,limited]]){
   const result=analyze(channels,start,e,120,flag);
   assert.equal(result.end,expected.end);
   assert.equal(result.selected.score,expected.score);
   assert.equal(result.selected.step,Math.max(...expected.steps));
  }
  stats.cases++;
  if(risk(free)){
   stats.unlimitedIncrease++;
   if(Math.max(...free.steps)<=Math.max(...base.steps))stats.hiddenInMaximum++;
  }
  if(risk(limited))stats.limitedIncrease++;
  if(limited.score<base.score)stats.limitedImprovement++;
 }
}
console.log(JSON.stringify(stats));
