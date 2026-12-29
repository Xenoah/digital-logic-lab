// Run with node tests/cpu.cjs. No packages or browser required.
const assert=require('node:assert/strict');
const CPU=require('../cpu.js');
const cfg=CPU.reference();
const build=source=>CPU.create(CPU.assemble(source),cfg);
const simulate=source=>CPU.run(build(source));
let total=0;
for(let n=0;n<8;n++){
  const [x,y,c]=[n>>2,(n>>1)&1,n&1];
  const [s,cout]=CPU.fullAdder(cfg.adder,x,y,c);
  assert.equal(x+y+c,(cout<<1)+s);
}
console.log('Full adder: 8/8');
const wrong=CPU.reference();
wrong.adder.P='AND';
assert.ok(CPU.diagnose(wrong,'adder'));
assert.notEqual(CPU.run(CPU.create(CPU.assemble('.data 1 2\nLDI 1\nADD 1\nHLT'),wrong)).a,3);
wrong.adder.P='XOR';
wrong.adder.C='XOR';
assert.equal(CPU.diagnose(wrong,'adder'),'');
wrong.alu.invSub=0;
assert.ok(CPU.diagnose(wrong,'alu'));
assert.notEqual(CPU.run(CPU.create(CPU.assemble('.data 1 2\nLDI 1\nSUB 1\nHLT'),wrong)).a,255);
wrong.control.LD[0]='IMM';
assert.ok(CPU.diagnose(wrong,'control'));
assert.equal(CPU.run(CPU.create(CPU.assemble('.data 0x55 7\nLD 0x55\nHLT'),wrong)).a,0x55);
console.log('Custom gate, ALU, control table affect execution');
for(let a=0;a<256;a++) for(let b=0;b<256;b++){
  const refs=[
    ['ADD',(a+b)%256,Number(a+b>255)],['SUB',(a-b+256)%256,Number(a>=b)],
    ['AND',a&b,null],['OR',a|b,null],['XOR',a^b,null]];
  for(const [op,value,carry] of refs){
    const result=CPU.alu(cfg,op,a,b);
    assert.equal(result.r,value);
    assert.equal(result.c,carry);
    total++;
  }
}
console.log('ALU values and C:',total,'/ 327680');
const opNames='NOP LDI LD ST ADD SUB AND OR XOR JMP JZ JC OUT HLT'.split(' ');
const asm=opNames.map((x,i)=>x+(i>0&&i<12?' 0x55':'')).join('\n');
const rom=CPU.assemble(asm).rom;
for(let i=0;i<14;i++){
  assert.equal(rom[i],i*256+(i>0&&i<12?85:0));
  assert.equal(CPU.decode(rom[i]).op,opNames[i]);
}
assert.equal(rom[14],0x0d00);
assert.equal(CPU.assemble('Loop: NOP\nJMP loop').rom[1],0x0900);
assert.equal(CPU.assemble('JMP end\n.data 3 20\nEND: hlt').rom[0],0x0901);
assert.equal(CPU.assemble('LDI 0b11000000').rom[0],0x01c0);
const bad=['','LDI','NOP 0','OUT 4','ST -1','LD 256','ADD 1.2','LDI 0x100','JMP foo','X: NOP\nx: HLT','.data 1 2\n.data 1 3\nNOP','foo bar','.data 1','LDI 0b2','NOP\n'.repeat(257),'BAD: .data 0 1\nHLT','JZ 0x100'];
for(const src of bad)assert.throws(()=>CPU.assemble(src));
assert.throws(()=>CPU.decode(0xffff));
console.log('Assembler: 14 opcodes, labels, radix,',bad.length,'invalid programs rejected');
let m=build('LDI 255\nADD 1\nST 7\nOUT\nHLT\n.data 1 1');
const state=()=>[m.ticks,m.phase,m.pc,m.ir,m.a,m.z,m.c];
assert.deepEqual(state(),[0,'FETCH',0,0,0,1,0]);
assert.equal(CPU.tick(m).bus,null);
assert.deepEqual(state(),[1,'DECODE',1,0x01ff,0,1,0]);
assert.equal(CPU.tick(m).bus,null);
assert.deepEqual(state(),[2,'EXEC',1,0x01ff,0,1,0]);
assert.deepEqual(m.word,['IMM','A','–','–']);
assert.equal(CPU.tick(m).bus,255);
assert.deepEqual(state(),[3,'FETCH',1,0x01ff,255,0,0]);
CPU.tick(m);CPU.step(m);
assert.deepEqual(state(),[6,'FETCH',2,0x0401,0,1,1]);
assert.equal(m.last.trace.length,8);
for(let i=0;i<8;i++) assert.equal(m.last.trace[i].carry,1);
m.ram[7]=8;
CPU.tick(m);CPU.tick(m);assert.equal(m.ram[7],8);
CPU.tick(m);assert.equal(m.ram[7],0);
CPU.step(m);assert.deepEqual(m.out,[0]);
CPU.run(m);assert.deepEqual(state(),[15,'HALT',5,0x0d00,0,1,1]);
CPU.tick(m);CPU.step(m);assert.equal(m.ticks,15);
assert.equal(simulate('JMP 255').pc,0);
assert.equal(simulate('JMP 0').retired,1024);
console.log('FETCH/DECODE/EXEC edges, pending memory write, partial step, PC wrap, HALT and budget');
let steps=0;
// Oracle for all instructions. Include carry preservation and both branch outcomes.
for(let op=0;op<14;op++) for(const a of [0,1,127,128,255])for(const b of [0,1,127,128,255])for(const c of [0,1]){
  const u=build('NOP');u.a=a;u.c=c;u.z=Number(a===0);u.ram[37]=b;
  u.rom[0]=(op<<8)|(op>=1&&op<=11?37:0);
  CPU.step(u);
  const va=[a,37,b,a,(a+b)&255,(a-b)&255,a&b,a|b,a^b,a,a,a,a,a][op];
  const pc=op===9||(op===10&&a===0)||(op===11&&c===1)?37:1;
  const carry=op===4?Number(a+b>=256):op===5?Number(a>=b):c;
  assert.deepEqual([u.a,u.z,u.c,u.pc,u.halted,u.out,u.ram[37],u.ticks],[va,Number(va===0),carry,pc,op===13,op===12?[a]:[],op===3?a:b,3]);
  steps++;
}
console.log('Instruction state transitions:',steps,'/ 700');
const answer=CPU.assemble(CPU.examples.solution[1]);
assert.equal(CPU.checkProgram(answer,cfg),'');
assert.ok(CPU.checkProgram(CPU.assemble(CPU.examples.program[1]),cfg));
assert.ok(CPU.checkProgram(CPU.assemble('.data 16 5\nLDI 15\nST 17\nOUT\nHLT'),cfg));
for(let n=1;n<=10;n++){
  m=CPU.create(answer);m.ram[16]=n;
  CPU.run(m);
  const sum=Array.from({length:n},(_,i)=>i+1).reduce((a,b)=>a+b,0);
  assert.equal(m.ram[17],sum);
  assert.deepEqual(m.out,[sum]);
  assert.ok(m.halted);
  assert.equal(m.ticks,(8*n+2)*3);
}
assert.deepEqual(simulate(CPU.examples.link[1]).out,[4,3,29,12,10,21,53,8]);
assert.deepEqual(simulate(CPU.examples.logic[1]).out,[5,250]);
console.log('Sum loop: 10/10, N=5 OUT 15 at HLT after 126 ticks. GPU packet and masks OK.');
for(const rom of [true,false]){
  const lines=CPU.memoryHex(answer,rom).trim().split('\n');
  assert.equal(lines.length,256);
  assert.ok(lines.every(line=>(rom?/^[0-9A-F]{4}$/:/^[0-9A-F]{2}$/).test(line)));
  assert.deepEqual(lines.map(line=>parseInt(line,16)),Array.from(rom?answer.rom:answer.init));
}
console.log('RTL memory hex round trip: ROM 256 words, RAM 256 bytes');
