// node tests/examples.cjs
'use strict';
const assert=require('node:assert/strict');
const examples=require('../examples.js');
const C=require('../circuit.js');

for(const example of Object.values(examples)){
  const original=example.build(), other=example.build();
  assert.deepEqual(original,JSON.parse(JSON.stringify(other)));
  assert.equal(C.evaluate(original).issue,'');
  assert.equal(new Set(original.map(n=>n.id)).size,original.length);
  for(const [index,n] of original.entries()){
    assert.notEqual(n,other[index]);
    assert.notEqual(n.i,other[index].i);
    for(const m of original.slice(index+1))
      assert.ok(Math.abs(n.x-m.x)>=110||Math.abs(n.y-m.y)>=64,'overlap '+n.name+' '+m.name);
  }
}
const indexed=nodes=>Object.fromEntries(nodes.map(n=>[n.name,n]));
{
  const nodes=examples.adder.build(), p=indexed(nodes);
  const output=['Co','S3','S2','S1','S0'];
  const read=()=>{
    const {issue,values}=C.evaluate(nodes);
    assert.equal(issue,'');
    return output.map(name=>values[p[name].id]).join('');
  };
  assert.equal(read(),'01100');
  p.A3.v=1;
  assert.equal(read(),'10100');
  assert.equal(nodes.filter(n=>n.t==='XOR').length,8);
  assert.equal(nodes.filter(n=>n.t==='AND').length,8);
  assert.equal(nodes.filter(n=>n.t==='OR').length,4);
  for(let a=0;a<=15;a++) for(let b=0;b<=15;b++) for(const ci of [0,1]){
    for(let i=0;i<4;i++){
      p['A'+i].v=(a>>i)&1;
      p['B'+i].v=(b>>i)&1;
    }
    p.Ci.v=ci;
    assert.equal(read(),(a+b+ci).toString(2).padStart(5,'0'),a+' + '+b+' + '+ci);
  }
  console.log('4-bit adder: 512/512 input patterns, including final carry.');
}
{
  const nodes=examples.clock.build(), p=indexed(nodes);
  const time=()=>3600*p['時'].v+60*p['分'].v+p['秒'].v;
  assert.equal(time(),86395);
  assert.equal(p.RUN.v,1);
  assert.equal(p.CLK.v,0);
  const clockEdge=(expected,level)=>{
    const r=C.clock(nodes);
    assert.equal(r.issue,'');
    assert.equal(p.CLK.v,level);
    assert.equal(time(),expected);
  };
  // Every stable time and every rising/falling edge in a full day.
  for(let i=0;i<86400;i++){
    const now=(86395+i)%86400;
    const {values}=C.evaluate(nodes);
    for(const [name,period] of [['秒',60],['分',3600],['時',86400]]){
      assert.equal(values[p[name].id],Number((now+1)%period===0));
    }
    const next=(now+1)%86400;
    clockEdge(next,1);
    clockEdge(next,0);
  }
  assert.equal(time(),86395);
  // Node order and pause must not change simultaneous carry behavior.
  nodes.reverse();
  for(let t=86396;t<=86399;t++){clockEdge(t,1);clockEdge(t,0)}
  p.RUN.v=0;
  for(const part of ['秒','分','時'])assert.equal(C.evaluate(nodes).values[p[part].id],0);
  clockEdge(86399,1);clockEdge(86399,0);
  p.RUN.v=1;
  clockEdge(0,1);clockEdge(0,0);
  console.log('24-hour clock: all 86,400 seconds, carry enables, 172,800 edges, pause and rollover PASS.');
}
