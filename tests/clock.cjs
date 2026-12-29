// node tests/clock.cjs
// One model-second = one rising edge. No assumption about UI timer accuracy.
'use strict';
const assert = require('node:assert/strict');
const {node, evaluate, clock, build} = require('../circuit.js');
const make=(id,type,...inputs)=>node(id,type,0,0,inputs);
const clk=make(1,'CLK'), en=make(2,'IN'), s=make(3,'MOD60',2,1),
      m=make(4,'MOD60',3,1), h=make(5,'MOD24',4,1), day=make(6,'DFF',5,1),
      minute=make(7,'DFF',3,1), led=make(8,'OUT',5);
// Downstream-first order detects accidental use of newly committed values.
const ns=[day,led,h,minute,m,s,clk,en];
en.v=1;
const check=(elapsed,r)=>{
  assert.equal(r.issue,'');
  assert.equal(s.v,elapsed%60);
  assert.equal(m.v,Math.floor(elapsed/60)%60);
  assert.equal(h.v,Math.floor(elapsed/3600)%24);
  // These are combinational carries, not registered pulses.
  assert.equal(r.values[s.id],+(elapsed%60===59));
  assert.equal(r.values[m.id],+(elapsed%3600===3599));
  assert.equal(r.values[h.id],+(elapsed%86400===86399));
  assert.equal(r.values[led.id],r.values[h.id]);
  // Capture CO in actual DFFs on the same active edge.
  assert.equal(minute.v,+(elapsed>0&&elapsed%60===0));
  assert.equal(day.v,+(elapsed===86400));
};
check(0,evaluate(ns));
for(let t=1;t<=86400;t++){
  // Also check a different storage order during the second half-day.
  if(t===43201)ns.reverse();
  check(t,clock(ns));
  assert.equal(clk.v,1);
  check(t,clock(ns));
  assert.equal(clk.v,0);
}
assert.deepEqual([h.v,m.v,s.v],[0,0,0]);
// A paused clock must not advance higher digits, even at 23:59:59.
h.v=23;m.v=59;s.v=59;en.v=0;
for(let i=0;i<12;i++){
  const r=clock(ns);
  assert.deepEqual([h.v,m.v,s.v],[23,59,59]);
  assert.deepEqual([r.values[s.id],r.values[m.id],r.values[h.id]],[0,0,0]);
}
en.v=1;
assert.equal(evaluate(ns).values[led.id],1);
clock(ns);
assert.deepEqual([h.v,m.v,s.v,day.v],[0,0,0,1]);
for(const type of ['MOD60','MOD24']){
 const c=make(1,'CLK'),other=make(2,'CLK'),one=make(3,'ONE'),q=make(4,type,3,1);
 const net=[c,other,one,q];
 assert.deepEqual(q.i,[3,1]);assert.equal(q.v,0);
 clock(net,[other.id]); assert.equal(q.v,0);
 clock(net,[c.id]);assert.equal(q.v,1);
 clock(net,[c.id]);assert.equal(q.v,1);
 q.i[1]=3;assert.equal(evaluate(net).badClock,true); // constant drives C
 q.i[1]=1;q.i[0]=1;assert.equal(evaluate(net).badClock,true); // clock drives EN
 q.i[0]=q.id;assert.equal(evaluate(net).cycle,true); // CO to EN, no DFF
 q.i[0]=null;
 assert.equal(evaluate(net).open,1);
 assert.equal(evaluate(net).values[q.id],0); // not terminal, regardless of EN
 q.v=type==='MOD60'?59:23;
 assert.equal(evaluate(net).values[q.id],'X');
 clock(net,[c.id]);assert.equal(q.v,'X');
 q.i[0]=3;assert.equal(evaluate(net).values[q.id],'X');
 one.t='ZERO';assert.equal(evaluate(net).values[q.id],0); // disabled suppresses X
}
// Legacy free project, including an unconnected starter, stays loadable.
const free=build('free','start');
assert.equal(evaluate(free).open,1);
free[2].i[0]=free[0].id;
for(const bit of [0,1,0]){
 free[0].v=bit;
 assert.equal(evaluate(free).values[free[2].id],bit);
}
console.log('PASS clock: 86,400 model seconds, 172,800 edges, every HH:MM:SS, all CO and DFF captures, pause, X, invalid clock/feedback, free circuit.');
