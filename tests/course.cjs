'use strict';
const assert=require('node:assert/strict');
const {chapters,lessons,refs}=require('../course.js');
const {simplify,cacheTrace,flags,gates}=require('../experiments.js');
const cpu=require('../cpu.js');
const libs={circuit:require('../circuit.js'),cpu,gpu:require('../gpu.js')};
assert.equal(chapters.length,6);
assert.equal(lessons.length,24);
const routes=lessons.flatMap(l=>l.lab.map(k=>k.includes('/')?k:'circuit/'+k));
assert.deepEqual(routes.sort(),Object.entries(libs).flatMap(([key,lib])=>lib.tasks.map(t=>key+'/'+t.id)).sort());
assert.deepEqual(lessons.map(l=>l.answer),[1,2,0,1,2,1,2,0,1,0,2,1,1,0,2,0,1,2,0,1,2,0,1,2]);
for(const l of lessons) {
 assert(l.choices[l.answer]);assert(l.sources.every(k=>refs[k]));assert(l.why);
}
const m=cpu.create(cpu.assemble(lessons[14].formula));cpu.run(m);
assert.deepEqual(m.out,[15]);assert(m.halted);
for(let a=0;a<2;a++)for(let b=0;b<2;b++){
 assert.deepEqual(gates(a,b),[a*b,+(a+b>0),+(a!==b),1-a*b,+(a+b===0),+(a===b),1-a]);
}
for(let t=0;t<256;t++){
 const terms=simplify(t);
 assert.equal(terms.reduce((acc,c)=>acc|c.bits,0),t);
 for(let n=0;n<8;n++){
  const state=[n>>2,n>>1&1,n&1];
  assert.equal(+terms.some(c=>c.name==='1'||c.name.match(/¬?[ABC]/g).every(lit=>state['ABC'.indexOf(lit.slice(-1))]===+(lit.length===1))),t>>n&1);
 }
}
assert.deepEqual(simplify(232).map(x=>x.name).sort(),['AB','AC','BC']);
const signed=n=>n>127?n-256:n;
for(let a=0;a<256;a++)for(let b=0;b<256;b++)for(let s=0;s<=1;s++){
 const sum=a+(s?-b:b),ss=signed(a)+(s?-signed(b):signed(b));
 const r=(sum+256)%256;
 assert.deepEqual(flags(a,b,s),[r,+(s?sum>=0:sum>=256),+(r===0),+(ss>127||ss< -128)]);
}
assert.deepEqual(cacheTrace([0,1,16,0]).map(x=>x.hit),[false,true,false,false]);
console.log('PASS: 24 lessons, 27 exercise links, 256 K-maps × 8 rows, 131072 flag cases, cache trace and L8 example.');
