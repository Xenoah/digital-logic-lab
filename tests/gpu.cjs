// Run from digital-logic-lab/ with node tests/gpu.cjs
'use strict';
const assert=require('node:assert/strict');
const g=require('../gpu.js');
const cpu=require('../cpu.js');
const evaluate=s=>g.expression(s,['A','B'])({A:255,B:2});
for(const [s,n] of [
  ['A+B*3',261],['A+1 << B',1024],['0x80000000 >> 1',-1073741824],
  ['(A & 0x80) && B',1],['B == 2 || A',1],['A ^ B | B',255],['!B',0],
  ['~0',-1],['1 << 32',1],['0xffffffff*0xfffffffd',3],['-A + 0',-255],
  ['A>B&&B!=A',1],['!(A>=B) || B==A',0]
])assert.equal(evaluate(s),n,s);
for(const s of ['A = B','A()','A.constructor','A >','~','A B','0x','(B','B)','A ? B : B','1'.repeat(161),'0x100000000','Z'])assert.throws(()=>evaluate(s));
console.log('Expression grammar, precedence, integer width and invalid syntax OK.');
// Drive the actual four-lane machine. Test all operand pairs and untouched bytes.
for(const id of ['simd','mask']){
  let pairs=0;
  const src=g.defaults(id,true);
  for(let k=0;k<65536;k+=16){
    const indices=Array.from({length:16},(_,i)=>k+i);
    const A=indices.map(k=>Math.floor(k/256)),B=indices.map(k=>k%256);
    const D=indices.map(k=>(3*k+25)%256),expected=D.slice();
    const m=g.machine(id,src,undefined,[A,B,D]);
    for(let group=0;group<4;group++){
      const batch=m.inspect(group);
      for(let j=0;j<4;j++){
        const i=4*group+j;
        const y=id==='simd'?(A[i]+B[i])%256:(A[i]|B[i])-(A[i]&B[i]);
        const we=id==='simd'||(A[i]&128)!==0;
        assert.equal(batch[j].Y,y);
        assert.equal(batch[j].we,we);
        if(we)expected[i]=y;
        pairs++;
      }
      assert.equal(m.step(),true);
      assert.deepEqual(Array.from(m.memory),expected);
    }
    assert.equal(m.step(),false);
  }
  assert.equal(pairs,65536);
  assert.equal(g.grade(id,src).ok,true);
  assert.equal(g.grade(id,g.defaults(id)).ok,false);
  console.log(id+': '+pairs+' input pairs, 16384 four-lane commits OK.');
}
const run=m=>{while(m.step()){}return m;};
const grad=run(g.machine('address',g.defaults('address',true)));
assert.equal(grad.cursor,192);
assert.deepEqual(grad.stats,{writes:768,invalid:0,overlap:0});
for(let i=0;i<768;i++)assert.equal(grad.memory[i],((i%32)>>2)*32+Math.floor(i/96)*4+3);
for(let i=0;i<256;i++){
  const [r,green,b]=g.rgb(i);
  assert.equal(Math.round(r*7/255)*32+Math.round(green*7/255)*4+Math.round(b*3/255),i);
}
assert.equal(run(g.machine('address',{addr:'-1'})).stats.invalid,768);
assert.equal(run(g.machine('address',{addr:'0'})).stats.overlap,767);
assert.equal(g.grade('address',g.defaults('address')).ok,false);
console.log('All 768 pixel addresses, 256 RGB332 values, discarded and repeated writes OK.');
// Independent reference via unsigned subtriangle areas at floating-point pixel centers.
function reference(p){
  const a=p.slice(0,2),b=p.slice(2,4),c=p.slice(4,6);
  function area([x,y],[u,v],[s,t]){
    return Math.abs(x*(v-t)+u*(t-y)+s*(y-v))/2;
  }
  const total=area(a,b,c);
  return Array.from({length:768},(_,i)=>{
    const point=[i%32+.5,Math.floor(i/32)+.5];
    const sum=area(a,b,point)+area(b,c,point)+area(c,a,point);
    return sum===total?p[6]:p[7];
  });
}
const cpuRun=cpu.run(cpu.create(cpu.assemble(cpu.examples.link[1])));
const packet=cpuRun.out.slice(-8);
assert.deepEqual(packet,[4,3,29,12,10,21,53,8]);
assert.equal(cpuRun.halted,true);
assert.equal(g.receive(packet),true);
assert.deepEqual(g.readPacket(),packet);
for(const p of [[],[1,1,2,2,3,3,55,66],[32,0,0,23,0,0,4,5],[0,24,1,5,6,16,4,5],[0,0,1,0,0,1,5,5],[0,0,1,0,0,1,5,256],[0,0,1,0,0,1,5,1.5]])assert.equal(g.receive(p),false);
assert.deepEqual(g.readPacket(),packet);
const bridge=g.machine('transfer',{},g.readPacket());
assert.equal(g.grade('transfer',{},null,bridge).ok,false);
assert.equal(g.grade('transfer',{},packet,bridge).ok,false);
run(bridge);
assert.equal(g.grade('transfer',{},packet,bridge).ok,true);
assert.deepEqual(Array.from(bridge.memory),reference(packet));
assert.equal(bridge.stats.writes,202);
const linked={...g.defaults('address',true),...g.defaults('raster',true)};
const viaCustom=run(g.machine('transfer',linked,packet));
assert.deepEqual(Array.from(viaCustom.memory),reference(packet));
assert.equal(g.grade('transfer',linked,packet,viaCustom).ok,true);
const badLinked={...linked,addr:'y*20+x'};
assert.equal(g.grade('transfer',badLinked,packet,run(g.machine('transfer',badLinked,packet))).ok,false);
bridge.memory[0]^=1;
assert.equal(g.grade('transfer',{},packet,bridge).ok,false);
console.log('L8 OUT × 8 → GPU received '+packet.join(',')+' → 202 foreground + 566 background pixels OK.');
const triangles=[packet,[0,0,23,0,23,23,1,0],[0,0,31,23,2,1,89,41],[1,1,2,1,1,2,255,33]];
let seed=18797;
const rand=n=>{seed=seed*48271%2147483647;return seed%n;};
while(triangles.length<128){
  const p=[rand(32),rand(24),rand(32),rand(24),rand(32),rand(24),rand(256),rand(256)];
  if(g.vertexOK(p))triangles.push(p);
}
const raster=g.defaults('raster',true);
for(const p of triangles){
  const expected=reference(p);
  for(const q of [p,[p[2],p[3],p[0],p[1],...p.slice(4)]]){
    const result=run(g.machine('raster',raster,q));
    assert.equal(result.cursor,192);
    assert.deepEqual(Array.from(result.memory),expected);
    assert.equal(result.stats.writes,expected.filter(v=>v===p[6]).length);
  }
}
assert.equal(g.grade('raster',raster).ok,true);
assert.equal(g.grade('raster',g.defaults('raster')).ok,false);
assert.equal(g.grade('raster',{...raster,WE:'e0 >= 0 && e1 >= 0 && e2 >= 0'}).ok,false);
console.log('128 triangles × 2 windings × 768 pixels = 196608 coverage / color checks OK.');
