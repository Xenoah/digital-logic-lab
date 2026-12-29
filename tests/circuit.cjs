'use strict';
// Run with node tests/circuit.cjs. No DOM and no dependency on the UI grader's reference functions.
const assert = require('node:assert/strict');
const C = require('../circuit.js');
const rows = {
 NOT:'10', AND:'0001', OR:'0111', XOR:'0110', NAND:'1110', NOR:'1000', XNOR:'1001',
 MUX:'00011011'
};
let gateRows=0, truth=0, checks=0, edges=0;
for (const [type,table] of Object.entries(rows)) {
 for (let i=0; i<table.length; i++) {
  const bits=i.toString(2).padStart(Math.log2(table.length),'0').split('').map(Number);
  assert.equal(C.gate(type,...bits),Number(table[i]),type+' '+bits);
  gateRows++;
 }
}
for (const [type,unsure,want] of [
 ['AND',[0,'X'],0],['OR',['X',1],1],['NAND',[1,'X'],'X'],
 ['NOR',[1,'X'],0],['XOR',[1,'X'],'X'],['XNOR',[0,'X'],'X'],
 ['MUX',[1,1,'X'],1],['MUX',[0,1,'X'],'X'],['MUX',[1,'X',0],1],['NOT',['X'],'X']
]) assert.equal(C.gate(type,...unsure),want);
const tables={
 and:'0 0 0 1',not:'1 0',or:'0 1 1 1',xor:'0 1 1 0',
 majority:'0 0 0 1 0 1 1 1',mux:'0 0 0 1 1 0 1 1',
 decoder:'1000 0100 0010 0001',half:'00 10 10 01',full:'00 10 10 01 10 01 01 11',
 sub:'00 10 10 01 10 00 01 10 10 01 01 11 01 10 11 01'
};
const level=(nodes,r,name)=>r.values[nodes.find(n=>n.name===name).id];
function vector(nodes,x){
 const pins=nodes.filter(n=>n.t==='IN');
 pins.forEach((n,k)=>n.v=(x>>(pins.length-1-k))&1);
 return C.evaluate(nodes);
}
function compare(id,expected){
 const nodes=C.build(id);
 const out=nodes.filter(n=>n.t==='OUT');
 assert.equal(2**nodes.filter(n=>n.t==='IN').length,expected.length);
 for(const [i,want] of expected.entries()){
   const r=vector(nodes,i);
   assert.equal(r.issue,'');
   assert.equal(out.map(n=>r.values[n.id]).join(''),want,id+' row '+i);truth++;
 }
}
for(const [id,table] of Object.entries(tables)) compare(id,table.split(' '));
const alu=[];
for(const a of [0,1])for(const b of [0,1])for(const c of [0,1]){
 const carry=Number(Boolean((a&&b)||(c&&(a!==b))));
 for(const value of [a&&b,a||b,Number(a!==b),Number((a!==b)!==!!c)])alu.push(''+value+carry);
}
compare('alu',alu);
function toggle(ns){edges++;return C.clock(ns);}
for(const reversed of [false,true]){
 const n=C.build('dff');if(reversed)n.reverse();
 let old=0;
 for(const bit of [1,0,1,1,0,0,1]){
   const a=vector(n,bit),b=toggle(n),c=vector(n,bit^1),d=toggle(n);
   assert.equal(level(n,a,'Q1'),old);
   for(const r of [b,c,d]){
     assert.equal(level(n,r,'Q2'),old);
     assert.equal(level(n,r,'Q1'),bit);
   }
   old=bit;
 }
}
// Two separate clocks. A single pulse updates only the targeted flip-flop.
{
 const ns=C.build('dff'),clk=ns.find(n=>n.t==='CLK'),clk2=C.node(50,'CLK',0,0);
 ns.push(clk2);ns.find(n=>n.i[0]===2&&n.t==='DFF').i[1]=50;
 vector(ns,1);
 assert.equal(level(ns,C.clock(ns,[clk.id]),'Q2'),0);
 assert.equal(level(ns,C.clock(ns,[50]),'Q2'),1);
 assert.equal(level(ns,C.clock(ns,[clk.id]),'Q1'),1);
}
{
 const ns=C.build('counter');
 for(let i=1;i<=257;i++){
   for (const phase of [0,1]){
     const r=toggle(ns);
     const got=2*level(ns,r,'Q1')+level(ns,r,'Q0');
     assert.equal(got,i%4,'counter at '+i+' phase '+phase);
   }
 }
}
{
 const ns=C.build('latch');
 for (const [d,en,out] of [[1,1,0],[1,0,1],[0,1,1],[0,0,0],[1,0,1],[1,1,1],[0,1,1]])
   assert.equal(level(ns,vector(ns,2*d+en),'Q'),out);
}
{
 const ns=C.build('fsm');
 let recent='';
 for(const bit of '011101110011000111111101'){
   vector(ns,Number(bit)); recent=(recent+bit).slice(-2);
   assert.equal(level(ns,toggle(ns),'Z'),Number(recent==='11'));
   assert.equal(level(ns,toggle(ns),'Z'),Number(recent==='11'));
 }
}
{
 const ns=C.build('reg');
 let ref=0;
 for(let cycle=0;cycle<48;cycle++){
   const v=(cycle*5+1)%8;
   const before=vector(ns,v);
   assert.equal(2*level(ns,before,'Q1')+level(ns,before,'Q0'),ref);
   if(v%2)ref=v>>1;
   for(const r of [toggle(ns),toggle(ns)])assert.equal(2*level(ns,r,'Q1')+level(ns,r,'Q0'),ref);
 }
}
{
 // Enumerate all 4 stored words and all D/A/WE combinations.
 for(let init=0;init<4;init++)for(let v=0;v<8;v++){
   const ns=C.build('ram'),mem=[init&1,init>>1];
   for(let a=0;a<2;a++){vector(ns,4*mem[a]+2*a+1);toggle(ns);toggle(ns);}
   const a=(v>>1)&1;
   assert.equal(level(ns,vector(ns,v),'Y'),mem[a]);
   if(v&1)mem[a]=v>>2;
   assert.equal(level(ns,toggle(ns),'Y'),mem[a]);
   toggle(ns);
   for(let addr=0;addr<2;addr++)assert.equal(level(ns,vector(ns,2*addr),'Y'),mem[addr]);
 }
}
{
 const ns=C.build('and');
 ns.find(n=>n.t==='AND').i[1]=null;
 assert.equal(level(ns,vector(ns,0),'Y'),0);
 assert.equal(level(ns,vector(ns,2),'Y'),'X');
 assert.equal(C.evaluate(ns).open,1);
 const cyc=[C.node(0,'NOT',0,0,[1]),C.node(1,'AND',0,0,[2,0]),C.node(2,'ZERO',0,0)];
 assert.equal(C.evaluate(cyc).cycle,true);
 assert.equal(C.evaluate(cyc).values[1],'X');
 const invalid=C.build('dff');invalid.find(n=>n.t==='DFF').i[1]=0;
 assert.equal(C.evaluate(invalid).badClock,true);
 const disconnected=C.build('dff');disconnected.find(n=>n.t==='DFF').i[0]=null;
 assert.equal(level(disconnected,C.clock(disconnected),'Q1'),'X');
}
assert.equal(C.tasks.length,17);
for (const {id} of C.tasks) {
 const ns=C.build(id),old=JSON.stringify(ns),r=C.grade(id,ns);
 assert.equal(r.ok,true,id);
 assert.equal(JSON.stringify(ns),old,'grader mutated '+id);
 checks+=r.count;
 assert.equal(C.grade(id,C.build(id,'start')).ok,false,id);
 assert.equal(C.grade(id,C.build(id,'scaffold')).ok,false,id);
 ns.find(n=>n.t==='OUT').i[0]=null;
 assert.equal(C.grade(id,ns).ok,false,id);
}
assert.equal(checks,61242);
console.log('PASS',gateRows,'primitive gate rows + 10 unknown-input cases,',truth,'combinational circuit rows,',edges,'clock transitions + separate-clock test, 17 reference circuits with',checks,'grader comparisons and 51 rejected starts/scaffolds/faults.');
