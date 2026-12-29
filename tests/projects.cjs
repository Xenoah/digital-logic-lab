// Public project schema, separate from the browser's download and storage tests.
const assert=require('node:assert/strict');
const C=require('../circuit.js'),examples=require('../examples.js');
let count=0;
for(const {id,title} of [...C.tasks,{id:'free',title:'自由制作'}]){
 for(const mode of ['start','scaffold','sample']){
  const ns=C.build(id,mode);
  const data=C.parseProject(C.encodeProject(id,title,ns,5));
  assert.equal(data.hz,5);assert.deepEqual(data.nodes,ns);count++;
 }
}
for(const [id,ex] of Object.entries(examples)){
 const p=C.parseProject(JSON.stringify(require('../projects/'+id+'.json')));
 assert.deepEqual(p.nodes,ex.build());
 const before=structuredClone(p.nodes);
 const verdict=C.checkExample(id,p.nodes);
 assert.equal(verdict.ok,true,verdict.reason);
 assert.deepEqual(p.nodes,before);
 p.nodes.find(n=>n.name===(id==='adder'?'Co':'分')).i[0]=0;
 assert.equal(C.checkExample(id,p.nodes).ok,false);
}
const good=JSON.parse(C.encodeProject('clock','時刻',examples.clock.build(),10));
let rejects=0;
for(const change of [
 p=>p.format='other',p=>p.task='constructor',p=>p.version=2,p=>p.hz=0,
 p=>p.name=' ',p=>p.name='a'.repeat(61),p=>p.nodes=null,p=>p.nodes=Array(81).fill(p.nodes[0]),
 p=>p.nodes[0].id=-1,p=>p.nodes[1].id=0,p=>p.nodes[0].t='__proto__',
 p=>p.nodes[0].v='X',p=>p.nodes[2].v=60,p=>p.nodes[4].v=24,p=>p.nodes[3].v=1.1,
 p=>p.nodes[1].x=NaN,p=>p.nodes[0].y=-1,p=>p.nodes[0].x=999999,
 p=>p.nodes[2].i.pop(),p=>p.nodes[2].i[1]=0,p=>p.nodes[2].i[0]=1,
 p=>p.nodes[2].i[0]=77,p=>p.nodes[0].name=null,p=>p.task='and'
]){
 const p=structuredClone(good);change(p);
 assert.throws(()=>C.parseProject(JSON.stringify(p)));rejects++;
}
const copy=structuredClone(good);copy.nodes[2].i[0]=null;
assert.deepEqual(C.parseProject(JSON.stringify(copy)),copy);
const missing=C.build('and');missing.pop();
assert.throws(()=>C.encodeProject('and','Missing Y',missing));
const out=C.build('and');out[2].i[0]=out[3].id;
assert.throws(()=>C.encodeProject('and','Short',out));
console.log('PASS: '+count+' exercise and free-project round trips, 2 example files, functional checks, '+(rejects+2)+' invalid projects rejected.');
