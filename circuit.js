/* One-bit netlist. Only a direct CLK connection clocks a DFF or counter.
 * Acyclic transparent latches and combinational gates settle in topological order.
 * D and EN inputs are sampled before any register commits on a rising edge. */
(function (global) {
'use strict';
const ports = {
 IN:[], CLK:[], ZERO:[], ONE:[], OUT:['Y'], NOT:['A'], AND:['A','B'], OR:['A','B'], XOR:['A','B'],
 NAND:['A','B'], NOR:['A','B'], XNOR:['A','B'], MUX:['0','1','S'], LATCH:['D','EN'], DFF:['D','C'], MOD60:['EN','C'], MOD24:['EN','C']
};
const normal = ['NOT','AND','OR','XOR','NAND','NOR','XNOR'];
const comb = [...normal, 'MUX'], seq = [...comb, 'DFF'], all = [...seq, 'MOD60','MOD24','LATCH','ZERO','ONE','IN','CLK','OUT'];
const input = n=> n.t==='IN'||n.t==='CLK';
const io = n=> input(n)||n.t==='OUT';
const clone = ns=>ns.map(n=>({...n,i:[...n.i]}));
const modulus = t=>t==='MOD60'?60:t==='MOD24'?24:0;
const clocked = n=>n.t==='DFF'||modulus(n.t)!==0;
const onlyClk = (a,b,k)=> (a.t==='CLK')===(clocked(b)&&k===1);
const digits = n=>n.v==='X'?'XX':String(n.v).padStart(2,'0');
const flip = a=>a==='X'?'X':1-a;
function gate(t,a,b,s){
 switch(t){
 case 'OUT':return a;
 case 'ONE':return 1;
 case 'ZERO':return 0;
 case 'NOT':return flip(a);
 case 'AND':return a===0||b===0?0:a===1&&b===1?1:'X';
 case 'OR':return a===1||b===1?1:a===0&&b===0?0:'X';
 case 'XOR':return a==='X'||b==='X'?'X':a^b;
 case 'NAND':return flip(gate('AND',a,b));
 case 'NOR':return flip(gate('OR',a,b));
 case 'XNOR':return flip(gate('XOR',a,b));
 case 'MUX':return s===0?a:s===1?b:a===b?a:'X';
 default:return 'X';
 }
}
function evaluate(nodes) {
 const byID=new Map(nodes.map(n=>[n.id,n])), values={}, active=new Set();
 let cycle=false, open=0, badClock=false;
 for(const n of nodes) n.i.forEach((id,k)=>{
   const src=byID.get(id);
   if(!src||src.t==='OUT') open++;
   else if(!onlyClk(src,n,k)) badClock=true;
 });
 function get(id){
   const n=byID.get(id);
   if(!n)return 'X';
   if(Object.hasOwn(values,id))return values[id];
   if(active.has(id)){cycle=true;return 'X';}
   if(input(n)||n.t==='DFF')return values[id]=n.v;
   active.add(id);
   const [a,b,s]=n.i.map(get);
   active.delete(id);
   // The count itself is state. Only CO travels over this one-bit wire.
   // CO is combinational, so each upper digit sees the lower digit's enable
   // and its terminal-count predicate before their common clock edge.
   const m=modulus(n.t);
   if(m)return values[id]=gate('AND',a,n.v==='X'?'X':Number(n.v===m-1));
   if(n.t==='LATCH') n.v=gate('MUX',n.v,a,b);
   return values[id]=n.t==='LATCH'?n.v:gate(n.t,a,b,s);
 }
 for(const n of nodes) get(n.id);
 if(cycle||badClock)for(const n of nodes)if(!input(n))values[n.id]='X';
 const issue=cycle?'組合せループです。帰還には DFF を挟みます。':badClock?'CLK は DFF・カウンタの C 専用です。':open?('未配線 '+open+' 端子'):'';
 return {values,issue,cycle,badClock,open};
}
function clock(nodes, ids=nodes.filter(n=>n.t==='CLK').map(n=>n.id)){
 const before=evaluate(nodes), rise=nodes.filter(n=>ids.includes(n.id)&&n.t==='CLK'&&n.v===0).map(n=>n.id);
 for(const n of nodes){
   if(clocked(n)&&rise.includes(n.i[1])){
     const data=before.cycle||before.badClock?'X':(before.values[n.i[0]]??'X');
     if(n.t==='DFF')n.v=data;
     else if(data==='X'||n.v==='X')n.v='X';
     else if(data===1)n.v=(n.v+1)%modulus(n.t);
   }
   if(n.t==='CLK'&&ids.includes(n.id)) n.v^=1;
 }
 return evaluate(nodes);
}
function node(id,t,x,y,i=[],name=t){
 return {id,t,x,y,name,v:0,i:ports[t].map((_,k)=>i[k]??null)};
}
const tasks=[], configs={};
function task(id,title,desc,hint,ins,outs,allowed,layout,ref,steps=0){
 const cfg={id,title,desc,hint,ins:ins.split(' '),outs:outs.split(' '),allowed,layout,ref,steps};
 configs[id]=cfg;
 if(id!=='free')tasks.push(cfg);
}
// Layout strings describe one component per line: label, type, column, row, source labels.
task('and','直列の条件と AND','A と B が両方 1 のときだけ Y を 1 にします。','B の右端 → AND の左下、AND の右端 → Y の左端の順にタップ。A と B はどちらも押して 1 にできます。','A B','Y',normal,
'G AND 1 0.5 A B;Y OUT 2 0.5 G', (a,b)=>[a&b]);
task('not','NAND で反転','NAND だけで Y = ¬A を作ります。','A の出力端子から同じ NAND の両入力に分岐します。¬(A · A) = ¬A です。','A','Y',['NAND'],
'G NAND 1 0 A A;Y OUT 2 0 G',a=>[1-a]);
task('or','NAND で OR','NAND だけで Y = A + B（論理和）を作ります。','両入力をそれぞれ反転して NAND に入れます。¬(¬A · ¬B) = A + B。','A B','Y',['NAND'],
'P NAND 1 0 A A;Q NAND 1 1 B B;R NAND 2 0.5 P Q;Y OUT 3 0.5 R',(a,b)=>[a|b]);
task('xor','NAND で XOR','NAND だけを使い、A と B が異なるときに Y を 1 にします。','P = NAND(A,B)。NAND(A,P) と NAND(B,P) の結果を最後の NAND に入れると、片方だけ 1 のときに出力が 1 になります。','A B','Y',['NAND'],
'P NAND 1 0.5 A B;Q NAND 2 0 A P;R NAND 2 1 B P;T NAND 3 0.5 Q R;Y OUT 4 0.5 T',(a,b)=>[a^b]);
task('majority','3入力の多数決','A、B、C のうち 2 本以上が 1 なら Y = 1。','カルノー図で 1 をペアにまとめると AB + BC + AC。3 つの積のどれかが 1 なら通します。','A B C','Y',normal,
'P AND 1 0 A B;Q AND 1 1 B C;R AND 1 2 A C;S OR 2 0.5 P Q;T OR 3 1 S R;Y OUT 4 1 T',(a,b,c)=>[+(a+b+c>=2)]);
task('mux','2入力セレクタ','S = 0 なら A、S = 1 なら B を Y に通します。','A と ¬S、B と S の積を OR で合流。片方の経路だけが開きます。','A B S','Y',normal,
'N NOT 1 2 S;P AND 2 0 A N;Q AND 2 1 B S;R OR 3 0.5 P Q;Y OUT 4 0.5 R',(a,b,s)=>[s?b:a]);
task('decoder','2 → 4 デコーダ','A を上位、B を下位とし、2 進数 AB に対応する出力だけを 1 にします。','Y0 = ¬A · ¬B、Y1 = ¬A · B。残りは A を反転せず同様に作ります。','A B','Y0 Y1 Y2 Y3',normal,
'P NOT 1 0 A;Q NOT 1 2 B;G AND 2 0 P Q;H AND 2 1 P B;I AND 2 2 A Q;J AND 2 3 A B;Y0 OUT 3 0 G;Y1 OUT 3 1 H;Y2 OUT 3 2 I;Y3 OUT 3 3 J',
(a,b)=>[0,1,2,3].map(i=>+(2*a+b===i)));
task('half','半加算器','A + B の和 S と桁上がり C を作ります。','1 + 1 は 2 進数で 10。下位の S は XOR、上位の C は AND です。','A B','S C',normal,
'P XOR 1 0 A B;Q AND 1 1 A B;S OUT 2 0 P;C OUT 2 1 Q',(a,b)=>[(a+b)%2,+(a+b>=2)]);
const adder='P XOR 1 0 A B;Q AND 1 1 A B;R XOR 2 0 P Ci;U AND 2 2 P Ci;V OR 3 1 Q U;';
task('full','全加算器','A + B + Ci の和 S と次の桁への桁上がり Co を作ります。','半加算器を 2 段直列に。P = A ⊕ B、S = P ⊕ Ci。桁上がりは AB と P·Ci の論理和です。','A B Ci','S Co',normal,
adder+'S OUT 4 0 R;Co OUT 4 1 V',(a,b,c)=>[(a+b+c)%2,+(a+b+c>=2)]);
task('sub','加減算器の1桁','A + (B ⊕ M) + Ci を計算します。最下位桁は Ci = M、上位桁は Ci に前段の Co を接続。','M = 1 で B を反転。最下位に 1 を足せば 2 の補数による減算になります。減算時の最上位 Co = 1 は借りなし。','A B Ci M','S Co',normal,
'W XOR 1 1 B M;P XOR 2 0 A W;Q AND 2 1 A W;R XOR 3 0 P Ci;U AND 3 2 P Ci;V OR 4 1 Q U;S OUT 5 0 R;Co OUT 5 1 V',
(a,b,c,m)=>{const t=a+(m?1-b:b)+c;return [t%2,+(t>=2)];});
task('alu','1ビット ALU','S1 S0 が 00 なら AND、01 なら OR、10 なら XOR、11 なら加算の和を Y へ。Co は常に A + B + Ci の桁上がり。','全加算器内の AND と XOR を再利用。2 個の MUX で S0 を使って候補を 2 つに絞り、S1 で選びます。MUX の 0・1 はデータ入力、S が選択入力。','A B Ci S1 S0','Y Co',comb,
adder+'O OR 1 2 A B;L MUX 3 2 Q O S0;H MUX 3 3 P R S0;W MUX 4 2.5 L H S1;Y OUT 5 2.5 W;Co OUT 5 1 V',
(a,b,c,x,y)=>[[a&b,a|b,a^b,(a+b+c)%2][2*x+y],+(a+b+c>=2)]);
// Sequential reference functions consume a test vector and a separate reference state.
// They never call the student's netlist or use its internal state.
task('latch','負論理の許可と D ラッチ','ENn = 0 の間は D を Q に通し、1 の間は直前の値を保持します。初期 Q = 0。','LATCH の EN は正論理なので ENn を反転して接続。開いている間に D を何度も切り替えてみましょう。','D ENn','Q',[...comb,'LATCH'],
'N NOT 1 1 ENn;L LATCH 2 0.5 D N;Q OUT 3 0.5 L',
([d,en],state)=>en?state:[d], 4);
task('dff','DFF の同時更新','2 段の DFF を直列に。立ち上がりで Q1 は D、Q2 は更新前の Q1 を記憶します。','両方の C に同じ CLK を接続。1 段目の出力を Q1 と 2 段目の D に分岐します。立ち下がりでは更新されません。','D CLK','Q1 Q2',seq,
'F DFF 1 0 D CLK;G DFF 2 1 F CLK;Q1 OUT 3 0 F;Q2 OUT 3 1 G',
([d],state)=>[d,state[0]], 5);
task('reg','2ビットレジスタ','立ち上がりで WE = 1 なら D1 D0 を Q1 Q0 に書き込み、0 なら保持します。','各 DFF の前に MUX を置き、0 側は自分の出力、1 側は入力データ。WE を S に接続すれば、クロックを止めずに保持できます。','D1 D0 WE CLK','Q1 Q0',seq,
'P MUX 1 0 F D1 WE;Q MUX 1 1.5 G D0 WE;F DFF 2 0 P CLK;G DFF 2 1.5 Q CLK;Q1 OUT 3 0 F;Q0 OUT 3 1.5 G',
([h,l,we],state)=>we?[h,l]:state, 3);
task('counter','同期式カウンタ','立ち上がりごとに Q1 Q0 を 00 → 01 → 10 → 11 → 00 と進めます。','下位は毎回反転。上位は更新前の下位が 1 のときだけ反転するので、次の Q1 は Q1 ⊕ Q0。両 DFF の C を CLK に接続します。','CLK','Q1 Q0',seq,
'P XOR 1 0 F G;Q NOT 1 1.5 G;F DFF 2 0 P CLK;G DFF 2 1.5 Q CLK;Q1 OUT 3 0 F;Q0 OUT 3 1.5 G',
(_,state)=>{const n=(state[0]*2+state[1]+1)%4;return [n>>1,n&1];}, 9);
task('ram','2語 × 1ビット RAM','A で番地を選択。WE = 1 の立ち上がりで D をその番地に書き、Y には常に選択中の値を表示。','WE · ¬A と WE · A を各レジスタの書込許可へ。1 ビットのレジスタは MUX と DFF で構成し、別の MUX で非同期に読みます。','D A WE CLK','Y',seq,
'N NOT 1 1 A;U AND 2 0 WE N;V AND 2 2 WE A;P MUX 3 0 F D U;Q MUX 3 2 G D V;F DFF 4 0 P CLK;G DFF 4 2 Q CLK;L MUX 5 1 F G A;Y OUT 6 1 L',
([d,a,we],state)=>{if(we) state[a]=d;return state;}, 4);
task('fsm','連続 11 の検出','立ち上がりで X を読み、直近 2 回がともに 1 なら Z = 1。111 は 2 回検出します。','過去 2 ビットを保持する Moore 型の一例。DFF を直列に並べ、両方の出力が 1 のときだけ Z を立てます。','X CLK','Z',seq,
'F DFF 1 0 X CLK;G DFF 2 1 F CLK;P AND 3 0.5 F G;Z OUT 4 0.5 P',
([x],state)=>[x,state[0]], 6);
task('free','自由制作','部品を追加して好きな回路を作れます。タップで選んだ部品を削除したり、線をタップして外したりできます。','出力は分岐できます。MUX は S の値で入力 0 と 1 を選択。DFF は CLK の立ち上がりで、LATCH は EN = 1 の間に D を取り込みます。','A B','Y',all,'Y OUT 2 0.5 A',null);
function build(id,mode='sample'){
 const c=configs[id], ids={}, ns=[];
 c.ins.forEach((s,i)=>{
   ids[s]=ns.length;
   ns.push(node(ns.length,s==='CLK'?'CLK':'IN',36,40+i*112,[],s));
 });
 const spec=c.layout.split(';').map(s=>s.split(' '));
 spec.forEach(([label],k)=>ids[label]=ns.length+k);
 spec.forEach(([label,t,x,y,...w])=>{
   const n=node(ids[label],t,36+x*180,40+y*112,w.map(s=>ids[s]),t==='OUT'?label:t);
   if(mode!=='sample')n.i.fill(null);
   if(mode==='start'&&id==='and'&&t==='AND')n.i[0]=0;
   if(mode==='start'&&!['and','free'].includes(id)&&t!=='OUT')return;
   if(mode==='start'&&t==='OUT'&&id!=='and')n.x=396;
   ns.push(n);
 });
 return ns;
}
const bits=(n,width)=>Array.from({length:width},(_,i)=>(n>>(width-i-1))&1);
const ordered=(ns,names)=>names.map(s=>ns.find(n=>io(n)&&n.name===s));
function grade(id, original){
 const c=configs[id], nodes=clone(original), result={ok:false,count:0,rows:[],reason:''};
 if(!c||id==='free')return {...result,reason:'自由制作は採点対象外です。'};
 const ins=ordered(nodes,c.ins), outs=ordered(nodes,c.outs);
 if(ins.some(n=>!n||!input(n))||outs.some(n=>!n||n.t!=='OUT')||nodes.filter(io).length!==ins.length+outs.length||nodes.some(n=>!io(n)&&!c.allowed.includes(n.t)))return {...result,reason:'課題の端子と部品を確認してください。'};
 const data=ins.filter(n=>n.t==='IN'), clk=ins.find(n=>n.t==='CLK'), cases=2**data.length;
 const initial=evaluate(nodes);
 if(initial.cycle||initial.badClock)return {...result,reason:initial.issue};
 let trace=[],state,vec;
 function check(r,stage){
    const actual=outs.map(n=>r.values[n.id]).join('');
    const target=!c.steps?c.ref(...vec):id==='ram'?[state[vec[1]]]:id==='fsm'?[+(state[0]+state[1]===2)]:state;
    const expected=target.join(''), row={vec:vec.join(''),actual,expected,stage,match:actual===expected};
    result.count++;
    if(!c.steps||result.rows.length<24)result.rows.push(row);
    if(!row.match&&!result.fail)result.fail={...row,trace:trace.join(' → ')};
 }
 const len=c.steps||1;
 for(let test=0;test<cases**len;test++){
   nodes.forEach(n=>n.v=0);
   state=id==='latch'?[0]:[0,0];trace=[];
   if(c.steps&&clk){
     vec=Array(data.length).fill(0);
     check(evaluate(nodes),'初期');
   }
   for(let i=0;i<len;i++){
     vec=bits(Math.floor(test/(cases**(len-i-1)))%cases,data.length);
     data.forEach((n,k)=>n.v=vec[k]);trace.push(vec.join('')||'CLK');
     if(!clk&&c.steps)state=c.ref(vec,state);
     check(evaluate(nodes),clk?'直前':'入力');
     if(clk){
       state=c.ref(vec,state);
       check(clock(nodes),'↑');check(clock(nodes),'↓');
     }
     if(c.steps&&result.fail)break;
   }
   if(c.steps&&result.fail)break;
 }
 result.reason=initial.issue;
 result.ok=!result.fail&&!result.reason;
 return result;
}
// Orthogonal routing prefers short free corridors and penalizes sharing a wire
// segment with a different driver. Intersections without terminal dots are insulated.
const W=110, H=64;
const height=n=>n.t==='MUX'?90:H;
const pinY=(n,k)=> n.y+height(n)/2+(k-(n.i.length-1)/2)*27;
const color=v=>v===1?'#008176':v===0?'#657c9b':'#bf7200';
const font='ui-monospace, SFMono-Regular, Consolas, monospace';
const esc=s=>String(s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
function linkPaths(nodes) {
 const links=[],traffic=[];
 const overlap=(a,b,c,d)=>Math.max(0,Math.min(Math.max(a,b),Math.max(c,d))-Math.max(Math.min(a,b),Math.min(c,d)));
 function cost(p,q,src){
   const [a,b]=p,[c,d]=q,h=b===d;
   let n=Math.abs(a-c)+Math.abs(b-d);
   if(!n)return 0;
   for(const m of nodes){
     if(h?b>m.y-9&&b<m.y+height(m)+9&&overlap(a,c,m.x-7,m.x+W+7):a>m.x-10&&a<m.x+W+10&&overlap(b,d,m.y-8,m.y+height(m)+8))n+=900;
   }
   for(const [x,y,X,Y,id] of traffic){
     if(id===src)continue;
     if(h&&Y===y&&Math.abs(b-y)<5&&overlap(a,c,x,X))n+=500;
     if(!h&&X===x&&Math.abs(a-x)<5&&overlap(b,d,y,Y))n+=500;
   }
   return n;
 }
 for(const dst of nodes)dst.i.forEach((id,k)=>{
   const src=nodes.find(m=>m.id===id);if(!src)return;
   const x=src.x+W,y=src.y+height(src)/2,X=dst.x,Y=pinY(dst,k);
   const mids=[],s=x+18+(dst.id%3)*7,t=X-18-(k%3)*7;
   if(x+14<X){
     for(const a of [0.5,0.35,0.65,0.2,0.8]){
       const j=Math.round((X-x)*a)+x;mids.push([[j,y],[j,Y]]);
     }
   }
   for(const v of [src,dst]){
     for(const b of [v.y-18,v.y+height(v)+18,v.y-26,v.y+height(v)+26])
       if(b>=6)mids.push([[s,y],[s,b],[t,b],[t,Y]]);
   }
   let best=Infinity,points;
   for(const m of mids){
     const p=[[x,y],...m,[X,Y]];
     let v=m.length*8;
     for(let j=1;j<p.length;j++)v+=cost(p[j-1],p[j],id);
     if(v<best){points=p;best=v;}
   }
   for(let j=1;j<points.length;j++)traffic.push([...points[j-1],...points[j],id]);
   links.push({id,dst:dst.id,k,points,d:'M'+points.map(p=>p.join(' ')).join(' L')});
 });
 // Group by driver, so the insulating outlines of crossing signals never
 // cut a gap at a fan-out. Identify real junctions by their incident rays.
 const nets=new Map();
 for(const l of links){
   if(!nets.has(l.id))nets.set(l.id,[]);
   nets.get(l.id).push(l);
 }
 return Array.from(nets,([id,branches])=>{
   const dots=[];
   if(branches.length>1){
     const corners=new Map();
     for(const l of branches)for(const p of l.points.slice(1,-1))corners.set(p.join(','),p);
     for(const [x,y] of corners.values()){
       const rays=new Set();
       for(const {points} of branches)for(let i=1;i<points.length;i++){
         const [a,b]=points[i-1],[c,d]=points[i];
         if(x<Math.min(a,c)||x>Math.max(a,c)||y<Math.min(b,d)||y>Math.max(b,d))continue;
         if(x>Math.min(a,c))rays.add('W');
         if(x<Math.max(a,c))rays.add('E');
         if(y>Math.min(b,d))rays.add('N');
         if(y<Math.max(b,d))rays.add('S');
       }
       if(rays.size>=3)dots.push([x,y]);
     }
   }
   return {id,branches,dots};
 });
}
function symbol(type) {
 const and=type.endsWith('AND'),xor=type==='XOR'||type==='XNOR';
 const invert=['NAND','NOR','XNOR','NOT'].includes(type);
 let d=type==='NOT'?'M5 1L31 14 5 27Z M0 14H5':
       and?'M0 6H6M0 22H6M6 1H18A13 13 0 0 1 18 27H6Z':
       'M0 6H8M0 22H8 M5 1Q13 14 5 27Q23 27 32 14Q23 1 5 1Z'+(xor?' M1 1Q9 14 1 27':'');
 if(type==='MUX')d='M7 0L30 6V22L7 28Z M0 6H7 M0 22H7 M19 30V25 M30 14H42';
 else if(type==='DFF'||type==='LATCH')d='M6 1H33V27H6Z M0 7H6 M0 21H6 M33 14H42'+(type==='DFF'?' M6 16L12 21L6 26':'');
 else d+=' M'+(invert?38:and?31:32)+' 14H42';
 return '<g transform="translate(35 23)" fill="none" stroke="#38506d" stroke-width="1.85" stroke-linejoin="round"><path d="'+d+'"/>'+(invert?'<circle cx="35" cy="14" r="3.3" fill="#fff"/>':'')+'</g>';
}
const portKey=(n,k)=>n.id+','+k;
function drawNode(n,values,pending,selected,locked){
 const h=height(n),v=values[n.id],c=color(v),mid=h/2;
 const label=esc(n.name),mod=modulus(n.t);
 const description=mod?label+' ・ '+digits(n)+' / '+mod+' ・ CO = '+v:label+' = '+v;
 const hot=selected===n.id,source=input(n),sink=n.t==='OUT';
 const action=source?'信号を切り替える':locked?'値を確認する':'選択、ドラッグで移動';
 const port=k=>{
   const key=portKey(n,k), y=k<0?mid:pinY(n,k)-n.y, x=k<0?W:0;
   const pin=k<0?(mod?'出力 CO':'出力'):'入力 '+ports[n.t][k],hi=pending===key;
   const pc=k<0?c:n.i[k]===null?'#99a9bd':color(values[n.i[k]]);
   return `<g data-pin="${key}" ${locked?'':'tabindex="0" role="button"'} aria-label="${label} ${pin}">
      <title>${label} ・ ${pin}</title>
      <circle cx="${x}" cy="${y}" r="${hi?11:6}" fill="${hi?'#3259e8':k<0||n.i[k]!==null?pc:'white'}" stroke="${hi?'#bfd2ff':pc}" stroke-width="${hi?4:2}"/>
      <circle class="ce-hit" cx="${x}" cy="${y}" r="${n.i.length>1&&k>=0?13:17}" fill="transparent"/>
    </g>`;
 };
 const title=`<text x="55" y="17" font-size="12.5" text-anchor="middle" font-weight="700">${label}</text>`;
 let body;
 if(source){
   body=`<text x="14" y="25" font-size="15" font-weight="700">${label}</text>
   <rect x="13" y="33" width="42" height="21" rx="10.5" fill="${v?c:'#a0afc5'}"/>
   <circle cx="${v?44:24}" cy="43.5" r="8" fill="white"/>
   <text x="78" y="43" text-anchor="middle" font-size="24" font-weight="700" fill="${c}">${v}</text>`;
 }else if(sink){
   body=`<text x="20" y="26" font-size="16" font-weight="700">${label}</text>
   <text x="20" y="48" font-size="17" font-weight="700" fill="${c}">${v}</text>
   <circle cx="78" cy="32" r="19" fill="${c}" fill-opacity=".12"/><circle cx="78" cy="32" r="12" fill="${v===0?'#b8c6d9':c}"/>`;
 }else if(mod){
   // Keep the existing 110 × 64 package and pin coordinates for project files.
   const size=Array.from(n.name).reduce((w,ch)=>w+(ch.charCodeAt(0)>255?1:0.62),0);
   const fit=size>5?' textLength="61" lengthAdjust="spacingAndGlyphs"':'';
   body=`<text x="55" y="14" font-size="12" font-weight="700" text-anchor="middle"${fit}>${label}</text>
   <text x="12" y="22" fill="#526984" font-size="11" font-weight="600">EN</text>
   <text x="13" y="49" fill="#526984" font-size="11" font-weight="600">C</text>
   <path d="M8 42l4 4-4 4" fill="none" stroke="#526984" stroke-width="1.45"/>
   <rect x="30" y="20" width="48" height="36" rx="6" fill="#112d4c"/>
   <text x="54" y="47" font-size="26" font-weight="700" text-anchor="middle" fill="${n.v==='X'?'#ffce80':'#9df7d7'}">${digits(n)}</text>
   <text x="91" y="27" text-anchor="middle" fill="#526984" font-size="11" font-weight="600">CO</text>
   <text x="91" y="45" text-anchor="middle" font-size="16" font-weight="700" fill="${c}">${v}</text>`;
 }else if(n.i.length===0){
   body=title+`<text x="55" y="48" font-size="22" text-anchor="middle" fill="${c}">${v}</text>`;
 }else{
   body=title+'<g transform="translate(0 '+(mid-32)+')">'+symbol(n.t)+'</g>'+
   n.i.map((_,k)=>`<text x="13" y="${pinY(n,k)-n.y+4}" font-size="11.5" font-weight="600" fill="#647890">${ports[n.t][k]}</text>`).join('')+
   `<text x="91" y="${mid+6}" text-anchor="middle" font-size="16" font-weight="700" fill="${c}">${v}</text>`;
 }
 return `<g transform="translate(${n.x} ${n.y})" font-family="${font}" fill="#172846">
   <g class="ce-body" data-node="${n.id}" tabindex="0" role="button" aria-label="${description}、${action}">
   <title>${description} ・ ${action}</title>
   <rect width="${W}" height="${h}" rx="10" y="3" fill="#20304a" fill-opacity=".075"/>
   <rect width="${W}" height="${h}" rx="10" stroke-width="${hot?2.4:1.5}" stroke="${hot?'#3259e8':source?'#abc3ef':sink?'#91c9c5':'#bccbdb'}" fill="${source?'#f3f7ff':sink?'#eefbf8':'#fff'}"/>
   ${body}</g>${n.i.map((_,k)=>port(k)).join('')}${sink?'':port(-1)}</g>`;
}
function wave(ns,history,selected){
 const targets=ns.filter(n=>io(n)||modulus(n.t)||n.id===selected);
 if(!targets.length||!history.length)return '<p>入力と出力を配置してください。</p>';
 const w=52+history.length*32,h=24+targets.length*34;
 let lines='';
 history.forEach((row,j)=>{
   const x=51+j*32;
   lines+=`<path d="M${x} 20V${h-4}" stroke="${row.rise?'#aac0fb':'#e5ebf3'}" stroke-dasharray="3 3"/><text x="${x+15}" y="14" text-anchor="middle" fill="${row.rise?'#3259e8':'#7b8da5'}">${row.rise?'↑':''}${row.step}</text>`;
 });
 targets.forEach((n,i)=>{
   const y=27+i*34;
   lines+=`<text x="4" y="${y+14}" fill="#364a63" font-weight="bold">${esc(n.name)}${modulus(n.t)?" CO":""}</text>`;
   let last;
   history.forEach(({values},j)=>{
     const x=51+j*32,v=values[n.id],b=y+(v===1?0:v===0?19:9.5),c=color(v);
     if(v==='X')lines+=`<text x="${x+12}" y="${b+4}" fill="${c}">X</text>`;
     else lines+=`<path d="M${x} ${last??b}V${b}h32" stroke="${c}" fill="none" stroke-width="2.5"/>`;
     last=v==='X'?null:b;
   });
 });
 return `<svg width="${w}" height="${h}" font-size="12" font-family="${font}" role="img" aria-label="入力操作ごとの論理波形。上が1、下が0。">${lines}</svg>`;
}
const captions={MOD60:'MOD60',MOD24:'MOD24',IN:'入力',OUT:'出力',CLK:'クロック',LATCH:'Dラッチ',ZERO:'定数 0',ONE:'定数 1'};
const keyOf=id=>'logic-lab.circuit.1.'+id;
// Project files contain only data. Never evaluate code, HTML or arbitrary object keys from a file.
const examples=global.CircuitExamples || (typeof require==='function'?require('./examples.js'):{});
const isExample=id=>Object.hasOwn(examples,id);
const workspace=id=>id==='free'||isExample(id);
const knownTask=id=>typeof id==='string'&&(Object.hasOwn(configs,id)||isExample(id));
const configFor=id=>isExample(id)?{...configs.free,...examples[id],id}:configs[id];
const fresh=id=>isExample(id)?examples[id].build():build(id,'start');
const fileCap=256*1024;
const cleanText=(s,max)=>typeof s==='string'&&!!s.trim()&&s.length<=max&&!/[\u0000-\u001F\u007F]/.test(s);
function validateNodes(id,raw){
 if(!Array.isArray(raw)||raw.length>80)throw Error('回路には部品を80個まで保存できます。');
 const ids=new Map();
 const ns=raw.map(n=>{
  if(!n||!Number.isSafeInteger(n.id)||n.id<0||n.id>1000000||ids.has(n.id))throw Error('部品IDが不正または重複しています。');
  if(typeof n.t!=='string'||!Object.hasOwn(ports,n.t)||!configFor(id).allowed.includes(n.t)&&!io(n))throw Error('この回路で使用できない部品が含まれています。');
  if(!cleanText(n.name,12)||![n.x,n.y].every(x=>Number.isFinite(x)&&x>=0&&x<=10000))throw Error('部品名または配置の値を確認してください。');
  if(!Array.isArray(n.i)||n.i.length!==ports[n.t].length)throw Error('入力の端子数が一致しません。');
  const range=modulus(n.t)||2;
  if(!(n.v==='X'&&!input(n))&&!(Number.isInteger(n.v)&&n.v>=0&&n.v<range))throw Error('部品の入力値や記憶値が範囲外です。');
  const copy={id:n.id,t:n.t,x:n.x,y:n.y,name:n.name,v:n.v,i:n.i.slice()};
  ids.set(n.id,copy);return copy;
 });
 for(const n of ns)n.i.forEach((src,k)=>{
  if(src===null)return;
  const a=ids.get(src);
  if(!a||a.t==='OUT')throw Error('配線元の端子が見つかりません。');
  if(!onlyClk(a,n,k))throw Error('クロック端子の配線が不正です。');
 });
 if(!workspace(id)){
  const fixed=build(id,'start').filter(io);
  if(ns.filter(io).length!==fixed.length||fixed.some(p=>ids.get(p.id)?.t!==p.t||ids.get(p.id).name!==p.name))
   throw Error('組立課題の入出力端子が一致しません。');
 }
 return ns;
}
function parseProject(text){
 if(typeof text!=='string'||text.length>fileCap)throw Error('ファイルが大きすぎます。上限は256 KiBです。');
 let p;
 try{p=JSON.parse(text.replace(/^\uFEFF/,''))}catch{throw Error('JSONの形式に誤りがあります。')}
 if(p?.format!=='logic-lab-circuit'||p.version!==1)throw Error('Logic Lab の回路プロジェクト（バージョン1）を選んでください。');
 if(!knownTask(p.task)||!cleanText(p.name,60))throw Error('課題の種類またはプロジェクト名を確認してください。');
 if(p.hz!==undefined&&![1,2,5,10].includes(p.hz))throw Error('クロック速度が不正です。');
 return {format:p.format,version:1,task:p.task,name:p.name.trim(),hz:p.hz||1,nodes:validateNodes(p.task,p.nodes)};
}
function encodeProject(task,name,nodes,hz=1){
 const project=parseProject(JSON.stringify({format:'logic-lab-circuit',version:1,task,name,nodes,hz}));
 return JSON.stringify(project,null,2)+'\n';
}
function read(id){
 try{
   const raw=localStorage.getItem(keyOf(id));
   if(!raw)return;
   const data=JSON.parse(raw);
   if(Array.isArray(data))return {nodes:validateNodes(id,data),name:configFor(id).title,hz:1}; // legacy editor
   if(data.task===id)return parseProject(raw);
 }catch{}
}
function namedCounter(ns){
 const get=(label,t)=>ns.find(n=>n.name===label&&n.t===t);
 const trio=[get('時','MOD24'),get('分','MOD60'),get('秒','MOD60')];
 return trio.every(Boolean)?trio:null;
}
function inspectAdder(ns,r){
 const pin=(name,t)=>ns.find(n=>n.name===name&&n.t===t);
 const vec=(key,t)=>[3,2,1,0].map(i=>pin(key+i,t));
 const a=vec('A','IN'),b=vec('B','IN'),ci=pin('Ci','IN'),s=[pin('Co','OUT'),...vec('S','OUT')];
 if(![...a,...b,ci,...s].every(Boolean))return;
 const bits=arr=>arr.map(n=>r.values[n.id]).join(''),read=arr=>parseInt(bits(arr),2);
 const answer=bits(s),expected=read(a)+read(b)+ci.v;
 return {a:read(a),b:read(b),ci:ci.v,bits:answer,sum:answer.includes('X')?'X':read(s),expected};
}
// Verify a copy of the learner's wiring, leaving inputs, state and wave history untouched.
function checkExample(id,original){
 const ns=clone(original),initial=evaluate(ns);
 const bad=reason=>({ok:false,reason});
 if(initial.issue)return bad(initial.issue);
 if(id==='adder'){
  if(ns.some(n=>clocked(n)||n.t==='LATCH'))return bad('加算器の検査には組合せ回路を使ってください。');
  if(!inspectAdder(ns,initial))return bad('入力 A0〜A3・B0〜B3・Ci と出力 S0〜S3・Co が必要です。');
  for(let a=0;a<16;a++)for(let b=0;b<16;b++)for(let ci=0;ci<2;ci++){
   for(const n of ns.filter(n=>n.t==='IN')){
    if(n.name==='Ci')n.v=ci;
    else if(/^[AB][0-3]$/.test(n.name))n.v=((n.name[0]==='A'?a:b)>>Number(n.name[1]))&1;
   }
   const ans=inspectAdder(ns,evaluate(ns));
   if(ans.sum!==a+b+ci)return bad(a+' + '+b+' + '+ci+' の出力が '+ans.sum+' です。期待値は '+(a+b+ci)+' です。');
  }
  return {ok:true,reason:'全512入力で5ビットの出力が一致しました。'};
 }
 const q=namedCounter(ns),run=ns.find(n=>n.t==='IN'&&n.name==='RUN');
 if(!q||!run)return bad('RUN・秒・分・時の部品と名前を確認してください。');
 if(new Set(q.map(n=>n.i[1])).size!==1)return bad('3個のカウンタの C は同じ CLK につなぎます。');
 const stamp=()=>q.map(digits).join(':');
 const hms=t=>[Math.floor(t/3600)%24,Math.floor(t/60)%60,t%60];
 const samples=[0,1,58,59,60,3599,3600,43259,46799,82799,86398,86399];
 for(const t of samples)for(let en=0;en<=1;en++){
   ns.filter(n=>n.t==='CLK').forEach(n=>n.v=0);
   run.v=en;q.forEach((n,i)=>n.v=hms(t)[i]);
   const start=stamp(),target=hms(t+en).map(v=>String(v).padStart(2,'0')).join(':');
   for(let edge=0;edge<2;edge++){
     clock(ns);
     if(stamp()!==target)return bad(start+'、RUN = '+en+' の'+(edge?'立ち下がり':'立ち上がり')+'で '+stamp()+' になりました。期待値は '+target+' です。');
   }
 }
 return {ok:true,reason:'24条件で時刻が一致しました。停止、分・時の繰り上がり、午前0時への移行を確認しました。'};
}
function mount(root,id,done=()=>{},onChange=()=>{}){
 let c,ns,backup=null,undo=[],redo=[],selected=null,pending=null,zoom=1,history=[],timer,drag,links=[],cacheIssue='',step=0;
 const $=s=>root.querySelector(s);
 const byID=i=>ns.find(n=>n.id===i);
 const free=()=>workspace(c.id);
 let hz=1,candidate=null,generation=0;
 const name=()=>$('[data-project-name]').value.trim()||c.title;
 function status(message='',bad=false){
   const label=$('[data-project-status]');
   label.classList.toggle('ce-warn',bad);label.textContent=message;
 }
 function cancelImport(){
   generation++;candidate=null;$('[data-project-review]').hidden=true;status();
 }
 async function offer(file){
   if(!file)return;
   stop();cancelImport();const ticket=generation;
   try {
     if(file.size>fileCap)throw Error('256 KiBを超えるファイルは開けません。');
     const p=parseProject(await file.text());
     if(ticket!==generation)return;
     candidate=p;
     status('「'+p.name+'」の'+p.nodes.length+'部品を「'+configFor(p.task).title+'」に読み込みます。今の内容は「戻す」で復元できます。');
     $('[data-project-review]').hidden=false;
   }catch(e){if(ticket===generation)status(e.message,true)}
 }
 function exportFile(){
   stop();cancelImport();
   try{
     const data=encodeProject(c.id,name(),ns,hz);
     const link=document.createElement('a');
     const basename=name().replace(/[\\/:*?"<>|]/g,'_').replace(/\.json$/i,'')||'logic-lab';
     link.download=basename+'.json';link.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));
     root.append(link);link.click();link.remove();
     setTimeout(()=>URL.revokeObjectURL(link.href),30000);
     status('「'+link.download+'」のダウンロードを開始しました。');
   }catch(e){status(e.message,true)}
 }
 function openCandidate(){
   if(!candidate)return;
   const p=candidate;
   if(c.id!==p.task){renderTask(p.task);onChange(p.task)}
   else if(backup)action('sample');
   stop();cancelImport();remember();
   ns=p.nodes;hz=p.hz;$('[data-speed]').value=hz;$('[data-project-name]').value=p.name;
   selected=null;pending=null;drag=null;resetHistory();fit(false);
   $('.ce-feedback').textContent='';setMsg(instruction());refresh(true);
   status('「'+p.name+'」を読み込みました。前の回路は「戻す」で復元できます。');
 }
 function snapshot(before=ns){
   return {nodes:clone(before),name:name(),hz,zoom};
 }
 function undoState(s){
   stop();pending=null;selected=null;drag=null;
   ns=s.nodes;hz=s.hz;zoom=s.zoom;$('[data-speed]').value=hz;$('[data-project-name]').value=s.name;
   resetHistory();$('.ce-feedback').textContent='';status();setMsg(instruction());refresh(true);
 }
 function setTime(){
   const trio=namedCounter(ns);
   const match=/^([01]?\d|2[0-3]):([0-5]\d):([0-5]\d)$/.exec($('[data-time]').value.trim());
   if(!trio||!match){setMsg('時刻を 00:00:00 〜 23:59:59 で入力してください。',true);return}
   delete $('[data-time]').dataset.editing;
   stop();remember();trio.forEach((n,i)=>n.v=Number(match[i+1]));
   ns.filter(n=>n.t==='CLK').forEach(n=>n.v=0);
   resetHistory();refresh();setMsg('時刻を設定し、CLK を 0 にしました。');
 }
 function setOperands(){
   const inputs=Array.from(root.querySelectorAll('[data-operand]'));
   if(inputs.some(el=>!el.value||!el.checkValidity())){setMsg('A と B は 0 〜 15 の整数で入力してください。',true);return}
   stop();remember();
   inputs.forEach(el=>delete el.dataset.editing);
   for(const el of inputs)for(let i=0;i<4;i++){
    const n=ns.find(n=>n.t==='IN'&&n.name===el.dataset.operand+i);
    if(n)n.v=(Number(el.value)>>i)&1;
   }
   refresh(false,true);setMsg('A と B の入力を反映しました。Ci は個別に切り替えられます。');
 }
 function updatePanel(r){
   const panel=$('.ce-live'),res=$('[data-project-result]'),trio=free()&&namedCounter(ns),sum=free()&&inspectAdder(ns,r);
   const timing=$('.ce-timing'),dock=trio?$('.ce-live'):$('.ce-foot');
   if(timing.parentNode!==dock)dock.append(timing);
   panel.hidden=!(trio||sum);
   if(panel.hidden)return;
   $('[data-clock-tools]').hidden=!trio;
   $('[data-adder-tools]').hidden=!!trio;
   const stamped=trio&&trio.map(digits).join(':');
   if(trio){
      if(!stamped.includes('X')&&!$('[data-time]').dataset.editing)$('[data-time]').value=stamped;
      res.textContent=stamped;
      $('[data-info]').textContent=r.issue?'配線を確認してください。':('時　分　秒　／　'+hz+' Hz 目安');
   }else{
      for(const el of root.querySelectorAll('[data-operand]'))if(!el.dataset.editing)el.value=sum[el.dataset.operand.toLowerCase()];
      res.textContent=sum.a+' + '+sum.b+' + '+sum.ci+' = '+sum.sum;
      $('[data-info]').textContent='Co · S3〜S0　'+sum.bits+'　'+(sum.sum===sum.expected?'一致':'期待値 '+sum.expected);
   }
 }

 const setMsg=(s,err=false)=>{ $('.ce-msg').textContent=s; $('.ce-msg').classList.toggle('ce-warn',err); };
 const instruction=()=>backup?'手本を表示中です。入力を切り替えて動作を確認できます。':'右の出力端子と左の入力端子を順にタップで接続。線をタップで解除。';
 function stop(){clearInterval(timer);timer=null;if($('[data-act=run]'))$('[data-act=run]').textContent='連続動作';}
 function save(){
   if(backup)return;
   try{localStorage.setItem(keyOf(c.id),JSON.stringify({format:'logic-lab-circuit',version:1,task:c.id,name:name(),hz,nodes:ns}));cacheIssue='';}
   catch{cacheIssue='ブラウザに保存できません。';}
   $('.ce-save').textContent=cacheIssue||'この端末に自動保存';
 }
 function renderTask(next){
   stop();generation++;candidate=null;c=configFor(next)||tasks[0];
   const saved=read(c.id);
   ns=saved?.nodes||fresh(c.id);hz=saved?.hz||1;
   backup=null;undo=[];redo=[];selected=null;pending=null;drag=null;
   const choices=tasks.map((t,i)=>`<option value="${t.id}">${String(i+1).padStart(2,'0')}　${t.title}</option>`).join('');
   root.innerHTML=`<div class="ce">
    <section class="ce-project">
     <div class="ce-row ce-pheader">
      <div class="ce-row ce-shortcuts">
       <span>回路プロジェクト</span>
       <button data-example="free">自由制作</button>
       <button data-example="adder">4ビット加算器</button>
       <button data-example="clock">24時間時計</button>
      </div>
      <div class="ce-row ce-filetools">
       <input data-project-name maxlength="60" aria-label="プロジェクト名" placeholder="プロジェクト名">
       <button data-act="export" title="回路をJSONファイルとして保存">JSON保存</button>
       <button data-act="open">JSON読込</button>
       <input type="file" data-project-file accept=".json,application/json" hidden>
      </div>
     </div>
     <div class="ce-row ce-incoming">
      <span data-project-status role="status"></span>
      <div class="ce-row" data-project-review hidden><button data-act="import" class="primary">読み込む</button><button data-act="cancel">キャンセル</button></div>
     </div>
    </section>
    <section class="ce-assignment">
     <div class="ce-row ce-head">
      <label>回路選択 <select class="ce-pick" aria-label="組立課題">${choices}<option value="free">自由制作</option><option value="adder">4ビット加算器</option><option value="clock">24時間時計</option></select></label>
      <div class="ce-row">
       <button data-act="hint">${isExample(c.id)?'組み方':'ヒント'}</button>
       ${isExample(c.id)?'<button data-act="blank">部品だけ配置</button><button data-act="reset">作例に戻す</button><button data-act="probe" class="primary">動作を検査</button>':''}
       ${free()?'':'<button data-act="sample">手本を見る</button><button class="primary" data-act="check">採点する</button>'}
      </div>
     </div>
     <p class="ce-desc">${c.id==='clock'?'1周期で1秒進みます。RUN を 1 にして、午前0時への繰り上がりを確かめましょう。':c.id==='adder'?'全加算器を4段つなぐ回路です。A、B、桁上がり入力 Ci を変えて出力を確かめましょう。':esc(c.desc)}</p>
     <div class="ce-help" hidden>${esc(isExample(c.id)?c.desc:c.hint)} ${free()?'':'<button data-act="scaffold">手本の部品だけ配置</button>'}</div>
     <div class="ce-feedback" role="status"></div>
    </section>
    <section class="ce-live" hidden>
     <div><output data-project-result></output><small data-info></small></div>
     <div class="ce-row" data-clock-tools>
      <input data-time aria-label="時計の設定時刻" placeholder="時:分:秒" maxlength="8" value="23:59:55">
      <button data-act="settime">時刻設定</button>
     </div>
     <div class="ce-row" data-adder-tools>
      <label>A <input data-operand="A" type="number" min="0" max="15" value="7"></label>
      <label>B <input data-operand="B" type="number" min="0" max="15" value="5"></label>
      <button data-act="operands">入力する</button>
     </div>
    </section>
    <section class="ce-board">
     ${isExample(c.id)?'<details class="ce-parts"><summary>部品を追加</summary>':''}
     <div class="ce-palette ce-row">${isExample(c.id)?'':'<b>部品を追加</b>'}${c.allowed.map(t=>`<button data-add="${t}">${captions[t]||t}</button>`).join('')}</div>
     ${isExample(c.id)?'</details>':''}
     <div class="ce-row ce-tools">
      <div class="ce-row">
       <button data-act="undo" aria-label="元に戻す" title="配線・配置を元に戻す">↶ 戻す</button>
       <button data-act="redo" aria-label="やり直す" title="やり直す">↷</button>
       <button data-act="delete">削除</button>
       ${isExample(c.id)?'':'<button data-act="reset">最初から</button>'}
       ${free()?'<button data-act="rename">端子名を変更</button>':''}
      </div>
      <div class="ce-row">
       <button data-act="minus" aria-label="縮小">−</button>
       <button data-act="fit" title="全体を表示" aria-label="全体を表示"></button>
       <button data-act="plus" aria-label="拡大">＋</button>
      </div>
     </div>
     <div class="ce-row ce-readout"><span class="ce-msg" role="status"></span><span class="ce-issue"></span></div>
     <div class="ce-view" tabindex="0" aria-label="配線エリア。タップで配線、部品をドラッグして移動"><svg class="ce-canvas" xmlns="http://www.w3.org/2000/svg"></svg></div>
     <div class="ce-row ce-foot">
      <div class="ce-row ce-inputs"></div>
      <div class="ce-row ce-timing">
       <button data-act="zero">入力と記憶を初期化</button>
       <button data-act="tick">半周期</button>
       <button data-act="cycle">1周期</button>
       <select aria-label="クロック周波数" data-speed><option value="1">1 Hz</option><option value="2">2 Hz</option><option value="5">5 Hz</option><option value="10">10 Hz</option></select>
       <button data-act="run">連続動作</button>
      </div>
     </div>
     <div class="ce-row ce-legend"><span><i></i> 0　<i></i> 1　<i></i> 不定 X　・　● は分岐。点のない交差は非接続</span><span class="ce-save"></span></div>
    </section>
    <div class="ce-analytics">
     <section class="ce-card">
      <div class="ce-row ce-head"><h3>タイミング波形</h3><button data-act="clear">履歴を消去</button></div>
      <p>操作ごとに 1 列を記録。上が 1、下が 0、↑ は立ち上がりです。部品を選ぶとその信号も表示します。</p>
      <div class="ce-wave"></div>
     </section>
     <section class="ce-card ce-verify"></section>
    </div>
    <details class="ce-card ce-detail">
     <summary>操作方法とシミュレーションの前提</summary>
     <p>JSON作例をダウンロード　<a download href="./projects/adder.json">4ビット加算器</a>　<a download href="./projects/clock.json">24時間時計</a></p>
     <ul>
      <li>JSON保存は表示中の1回路の部品、配線、座標、入力と記憶値、クロックの速度、名前を保存します。採点結果や波形は含みません。JSON読込では内容を確認してから対象の回路を置き換えます。自由制作・加算器・時計の編集内容は別々に自動保存します。</li>
      <li>MOD60・MOD24 は同期カウンタです。EN = 1 の立ち上がりで1増え、最大値で0に戻ります。出力 CO は EN = 1 かつ最大値の間だけ1です。波形に出るのは CO です。秒・分・時の名前を付けた MOD60・MOD60・MOD24 の現在値を時刻として表示します。連続動作はブラウザのタイマーを使うため実時間とはずれます。</li>
      <li>入力スイッチ、または図の下のボタンを押すと 0 と 1 が切り替わります。出力端子から複数の入力へ分岐できます。各入力の接続元は 1 本で、再接続すると前の線を置き換えます。再度同じ端子を選ぶか空白で解除します。</li>
      <li>部品を選択すると接続中の線が強調されます。部品本体をドラッグして移動。空白のスワイプでスクロール。倍率を押すと全体を表示します。部品を選択して「削除」で取り外し、配置や配線は 40 回まで戻せます。課題の入出力は固定です。自由制作も含め計 80 個まで置けます。</li>
      <li>配線・部品の編集時は記憶や波形を初期化します。自由制作と作例では入力スイッチを保持します。未接続は X とし、0 AND X = 0 など確定できる値は表示します。組合せ回路およびラッチを通る組合せループは計算対象外です。制御信号が X のラッチは、保持値と D が等しい場合だけ値を確定します。</li>
      <li>CLK は DFF・カウンタの C 専用です。複数の CLK があるとき「半周期」は全部を同時に反転します。立ち上がり直前の D を同時に取り込み、組合せ論理を再評価します。LATCH は EN = 1 で透過。記憶素子は 0 で開始します。これは実機の電源投入時の保証ではありません。</li>
      <li>遅延ゼロの論理モデルです。波形の横軸は操作順で、実時間・短パルス・セットアップ／ホールド・電圧や電流は表しません。組合せ課題は全入力、順序課題は所定の長さの全入力系列で比較します。有限の試験はすべての未来の動作を保証しません。</li>
     </ul>
    </details>
   </div>`;
   $('[data-project-name]').value=saved?.name||c.title;
   $('[data-project-name]').oninput=()=>save();
   $('[data-project-file]').onchange=e=>{const f=e.target.files[0];e.target.value='';offer(f)};
   $('[data-speed]').value=hz;
   for(const el of root.querySelectorAll('[data-operand],[data-time]')){
     el.oninput=()=>{stop();el.dataset.editing='true'};
     el.onkeydown=e=>{if(e.key==='Enter')action(el.matches('[data-time]')?'settime':'operands')};
   }
   $('[data-speed]').onchange=e=>{stop();hz=Number(e.target.value);refresh()};
   for(const b of root.querySelectorAll('[data-example]')){
      b.setAttribute('aria-pressed',b.dataset.example===c.id);
      b.onclick=()=>{if(c.id!==b.dataset.example){renderTask(b.dataset.example);onChange(c.id)}};
   }
   $('.ce-pick').value=c.id;
   $('.ce-pick').onchange=e=>{const val=e.target.value;renderTask(val);onChange(val);};
   resetHistory();fit(isExample(c.id));refresh(true);setMsg(instruction());
 }
 function resetHistory(){history=[];step=0;}
 function resetState(){for(const n of ns)n.v=0;resetHistory();}
 function bounds(){return {w:Math.max(350,...ns.map(n=>n.x+W+54)),h:Math.max(205,...ns.map(n=>n.y+height(n)+44))};}
 function fit(entire=true){
   const view=$('.ce-view'),{w,h}=bounds();
   const minimum=entire ? .18 : w<=560 ? .48 : .80;
   zoom=Math.max(minimum,Math.min(entire?1.4:1.25,(view.clientWidth-5)/w,(entire?554:480)/h));
   view.scrollLeft=0;view.scrollTop=0;
 }
 function draw(values,reroute=false){
   const view=$('.ce-view'),svg=$('.ce-canvas'),{w,h}=bounds();
   const width=Math.max(w,Math.floor((view.clientWidth-2)/zoom)),heightPx=Math.max(h,Math.ceil(221/zoom));
   const originX=drag?.active?drag.originX:Math.max(0,Math.floor((width-w)/2));
   const originY=drag?.active?drag.originY:Math.max(0,Math.floor((heightPx-h)/2));
   svg.setAttribute('viewBox',[-originX,-originY,width,heightPx].join(' '));
   svg.setAttribute('width',(width*zoom).toFixed(1));svg.setAttribute('height',(heightPx*zoom).toFixed(1));
   view.style.backgroundSize=(16*zoom)+'px '+(16*zoom)+'px';
   if(reroute)links=linkPaths(ns);
   const focusID=pending?.endsWith(',-1')?Number(pending.split(',')[0]):selected;
   const wires=links.map(({id,branches,dots})=>`<g opacity="${focusID===null||id===focusID||branches.some(l=>l.dst===focusID)?1:.32}">
     <path d="${branches.map(l=>l.d).join(' ')}" fill="none" stroke="#f7faff" stroke-width="6.5" stroke-linejoin="round" pointer-events="none"/>
     ${branches.map(l=>`<g data-wire="${l.dst},${l.k}">
     <title>${esc(byID(l.id).name)} → ${esc(byID(l.dst).name)} ・ ${ports[byID(l.dst).t][l.k]}　${backup?'':'タップで解除'}</title>
     <path d="${l.d}" fill="none" stroke="${color(values[l.id])}" stroke-width="${focusID===l.id?4:2.8}" stroke-linejoin="round"/>
     <path d="${l.d}" fill="none" stroke="transparent" stroke-width="15"/></g>`).join('')}
     ${dots.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="4.2" fill="${color(values[id])}" pointer-events="none"/>`).join('')}</g>`).join('');
   svg.innerHTML=wires+ns.map(n=>drawNode(n,values,pending,selected,!!backup)).join('');
   $('[data-act=fit]').textContent=Math.round(zoom*100)+'%';
 }
 function refresh(reroute=false,record=false,rise=false){
   const r=evaluate(ns);
   if(record||!history.length){
     history.push({values:r.values,step:step++,rise});
     if(history.length>64)history.shift();
   }
   draw(r.values,reroute);
   $('.ce-issue').textContent=r.issue||'配線済み';
   $('.ce-issue').classList.toggle('ce-warn',!!r.issue);
   $('.ce-inputs').innerHTML=ns.filter(input).map(n=>`<button data-toggle="${n.id}" aria-pressed="${!!n.v}">${esc(n.name)}　${n.v}</button>`).join('');
   $('.ce-wave').innerHTML=wave(ns,history,selected);
   $('.ce-wave').scrollLeft=$('.ce-wave').scrollWidth;
   $('[data-act=undo]').disabled=!!backup||!undo.length;
   $('[data-act=redo]').disabled=!!backup||!redo.length;
   $('[data-act=delete]').disabled=!!backup||selected===null||!free()&&io(byID(selected));
   for(const b of root.querySelectorAll('[data-add],[data-act=reset],[data-act=check],[data-act=scaffold]'))b.disabled=!!backup;
   const hasClock=ns.some(n=>n.t==='CLK');
   for(const b of root.querySelectorAll('[data-act=tick],[data-act=run],[data-act=cycle],[data-speed]'))b.hidden=!hasClock;
   for(const b of root.querySelectorAll('[data-act=export],[data-project-name]'))b.disabled=!!backup;
   if(free())$('[data-act=rename]').disabled=selected===null||!(io(byID(selected))||modulus(byID(selected).t));
   updatePanel(r);
   if(!free())$('[data-act=sample]').textContent=backup?'自分の回路へ':'手本を見る';
   if(!c.steps&&!free()){
     const rows=grade(c.id,ns).rows;
     const cur=ns.filter(input).map(n=>n.v).join('');
     $('.ce-verify').innerHTML=`<h3>真理値表</h3><p>${c.ins.join(' ')} を左から並べて出力 ${c.outs.join(' ')} を比較。色のついた行が現在の入力です。</p>
       <div class="ce-scroll"><table><thead><tr><th>入力</th><th>期待</th><th>実測</th><th>判定</th></tr></thead><tbody>${rows.map(row=>`<tr class="${row.vec===cur?'ce-current':''}"><td>${row.vec}</td><td>${row.expected}</td><td>${row.actual}</td><td class="${row.match?'ce-yes':'ce-warn'}">${row.match?'○':'×'}</td></tr>`).join('')}</tbody></table>${rows.length?'':'ループを解消してください。'}</div>`;
   }else{
     const count=2**(c.ins.filter(k=>k!=='CLK').length*c.steps);
     $('.ce-verify').innerHTML=`<h3>出力モニター</h3><div class="ce-row ce-values">${ns.filter(n=>n.t==='OUT'||modulus(n.t)).map(n=>`<b>${esc(n.name)}${modulus(n.t)?' CO':''}　<span style="color:${color(r.values[n.id])}">${r.values[n.id]}</span></b>`).join('')}</div>
       <p>${c.id==='clock'?'CO は次の桁を進める信号です。全桁が最大値で RUN = 1 なら、次の立ち上がりで午前0時に戻ります。':c.id==='adder'?'繰り上がり Co と和 S3〜S0 で最大31を表します。動作を検査すると全512入力を試せます。':free()?'採点のない作業用スペースです。部品を追加し、自由に動作を試せます。':c.id==='latch'?'採点では 4 ステップの全 256 系列で、各入力変更後の値を照合します。':`採点では ${c.steps} 周期の全 ${count} 系列で、初期、立ち上がり直前・直後、立ち下がり直後を照合します。`}</p>`;
   }
   save();
 }
 function remember(before=clone(ns)){
   undo.push(snapshot(before));if(undo.length>40)undo.shift();
   redo=[];
 }
 function changed(message=instruction()){
   stop();pending=null;selected=null;
   if(free()){
     for(const n of ns)if(n.t!=='IN')n.v=0;
     resetHistory();
   }else resetState();
   $('.ce-feedback').textContent='';setMsg(message);refresh(true);
 }
 function choosePin(key){
   if(backup)return;
   selected=null;
   if(!pending||pending===key){
     pending=pending?null:key;setMsg(!pending?instruction():pending.endsWith(',-1')?'接続先の左端子を選んでください。':'接続元の右端子を選んでください。');refresh();return;
   }
   const p=[pending,key].map(s=>s.split(',').map(Number)).sort((a,b)=>a[1]-b[1]);
   const [[u,j],[v,k]]=p;
   if(j!==-1||k===-1){pending=key;setMsg('右の出力と左の入力を 1 つずつ選んでください。',true);refresh();return;}
   if(!onlyClk(byID(u),byID(v),k)){setMsg('CLK は DFF・カウンタの C に接続してください。',true);pending=null;refresh();return;}
   remember();byID(v).i[k]=u;changed();
 }
 function toggle(n){
   if(!n||!input(n))return;
   const rising=n.t==='CLK'&&!n.v;
   if(n.t==='CLK')clock(ns,[n.id]);else n.v^=1;
   refresh(false,true,rising);
 }
 function tick(){
   const rising=ns.some(n=>n.t==='CLK'&&!n.v);
   clock(ns);refresh(false,true,rising);
 }
 function add(t){
   if(ns.length>=80){setMsg('この回路は最大 80 部品です。',true);return;}
   const view=$('.ce-view'), {w,h}=bounds();
   const id=Math.max(0,...ns.map(n=>n.id))+1;
   const n=node(id,t,0,0,[],io({t})?(t==='OUT'?'Y':t==='IN'?'I':'C')+id:t);
   const origin=$('.ce-canvas').viewBox.baseVal;
   const cx=(view.scrollLeft+view.clientWidth/2)/zoom-W/2+origin.x,cy=(view.scrollTop+view.clientHeight/2)/zoom-36+origin.y;
   let best=Infinity;
   for(let x=36;x<w+180;x+=180)for(let y=40;y<h+112;y+=112){
     if(ns.some(m=>Math.abs(m.x-x)<W+35&&y<m.y+height(m)+15&&y+height(n)+15>m.y))continue;
     const cost=(x-cx)**2+(y-cy)**2;
     if(cost<best){best=cost;n.x=x;n.y=y;}
   }
   remember();ns.push(n);changed('部品を追加しました。ドラッグで動かせます。');
   selected=id;refresh();
   if(n.x*zoom<view.scrollLeft+10||(n.x+W+18)*zoom>view.scrollLeft+view.clientWidth)view.scrollLeft=(n.x+W/2)*zoom-view.clientWidth/2;
   if(n.y*zoom<view.scrollTop||(n.y+height(n)+10)*zoom>view.scrollTop+view.clientHeight)view.scrollTop=(n.y+height(n)/2)*zoom-view.clientHeight/2;
 }
 function showGrade(){
   stop();
   const r=grade(c.id,ns),el=$('.ce-feedback'),idx=tasks.indexOf(c);
   if(r.ok){
     el.innerHTML=`<div class="ce-good">合格　${r.count} 回の出力照合がすべて一致しました。${idx+1<tasks.length?'<button data-act="next">次の課題へ →</button>':''}</div>`;
     done(c.id);return;
   }
   const labels=c.ins.filter(name=>name!=='CLK').join(' ');
   const f=r.fail, sequence=c.steps&&f?'初期化後の入力順（'+(labels||'CLK')+'） '+f.trace+'、判定点 '+f.stage:'';
   el.innerHTML=`<div class="ce-bad">${r.reason?esc(r.reason)+'。':''}${f?esc((c.steps?sequence:'入力 '+c.ins.join(' ')+' = '+f.vec)+' で '+c.outs.join(' ')+' の期待値は '+f.expected+'、実測値は '+f.actual+' です。'):''} ヒントと波形で確認しましょう。</div>`;
 }
 function action(a){
   switch(a){
   case 'open':stop();$('[data-project-file]').click();break;
   case 'import':openCandidate();break;
   case 'export':exportFile();break;
   case 'cancel':cancelImport();break;
   case 'probe':{
     stop();
     const test=checkExample(c.id,ns);
     $('.ce-feedback').innerHTML='<div class="'+(test.ok?'ce-good':'ce-bad')+'">'+esc(test.reason)+'</div>';
     break;
   }
   case 'settime':setTime();break;
   case 'operands':setOperands();break;
   case 'rename':{
     const n=byID(selected);if(!n||!free())break;
     stop();const label=global.prompt('端子名（1〜8文字）',n.name)?.trim();
     if(!label)break;
     if(!cleanText(label,8)||ns.some(m=>m!==n&&m.name===label)){setMsg('重複しない8文字以内の名前を使ってください。',true);break}
     remember();n.name=label;refresh(true);break;
   }
   case 'check':if(!backup)showGrade();break;
   case 'next':{const v=tasks[tasks.indexOf(c)+1].id;renderTask(v);onChange(v);break;}
   case 'hint':$('.ce-help').hidden=!$('.ce-help').hidden;break;
   case 'sample':
     stop();pending=null;selected=null;
     if(!backup){backup={ns,history,step,zoom};ns=build(c.id);resetHistory();fit();}
     else{({ns,history,step,zoom}=backup);backup=null;}
     $('.ce-feedback').textContent='';setMsg(instruction());refresh(true);break;
   case 'reset':case 'scaffold':case 'blank':
     remember();ns=a==='scaffold'?build(c.id,'scaffold'):fresh(c.id);
     if(a==='blank')for(const n of ns)n.i.fill(null);
     stop();selected=null;pending=null;resetHistory();fit(a!=='blank'&&isExample(c.id));$('.ce-feedback').textContent='';status();
     refresh(true);setMsg('部品の配置を変更しました。「戻す」で復元できます。');break;
   case 'undo':case 'redo':{
     const [stack,other]=a==='undo'?[undo,redo]:[redo,undo];
     if(stack.length){other.push(snapshot());undoState(stack.pop());}
     break;
   }
   case 'delete':
     if(selected!==null&&(free()||!io(byID(selected)))){
       remember();ns=ns.filter(n=>n.id!==selected);
       ns.forEach(n=>n.i=n.i.map(i=>i===selected?null:i));changed();
     }break;
   case 'zero':stop();resetState();refresh();break;
   case 'tick':stop();tick();break;
   case 'cycle':stop();tick();tick();break;
   case 'run':
     if(timer)stop();
     else{timer=setInterval(tick,500/hz);$('[data-act=run]').textContent='停止';}
     break;
   case 'clear':resetHistory();refresh();break;
   case 'fit':fit();refresh();break;
   case 'minus':case 'plus':{
     const view=$('.ce-view'),x=(view.scrollLeft+view.clientWidth/2)/zoom,y=(view.scrollTop+view.clientHeight/2)/zoom;
     zoom=Math.max(.18,Math.min(2,zoom*(a==='minus'?0.83:1.2)));refresh();
     view.scrollLeft=x*zoom-view.clientWidth/2;view.scrollTop=y*zoom-view.clientHeight/2;
     break;
   }
   }
 }
 function click(e){
   const target=e.target.closest('[data-act],[data-add],[data-toggle],[data-pin],[data-wire],[data-node],.ce-canvas');
   if(!target||!root.contains(target)||target.disabled)return;
   const d=target.dataset;
   if(d.act)action(d.act);
   else if(d.add&&!backup)add(d.add);
   else if(d.toggle!==undefined)toggle(byID(+d.toggle));
   else if(d.pin)choosePin(d.pin);
   else if(d.wire&&!backup){
     const [i,k]=d.wire.split(',').map(Number);
     remember();byID(i).i[k]=null;changed('配線を外しました。「戻す」で復元できます。');
   }
   else if(d.node!==undefined){
     const n=byID(+d.node);
     pending=null;selected=n.id===selected?null:n.id;
     setMsg(instruction());
     if(input(n))toggle(n);else refresh();
   }else{pending=null;selected=null;setMsg(instruction());refresh();}
 }
 function keydown(e){
   if(e.key==='Escape'){pending=null;selected=null;setMsg(instruction());refresh();return;}
   const target=e.target.closest('[data-node],[data-pin]');
   if(!target||!['Enter',' '].includes(e.key))return;
   e.preventDefault();
   const p=target.dataset.pin?'pin':'node',v=target.dataset[p];
   click(e);$('[data-'+p+'="'+v+'"]')?.focus({preventScroll:true});
 }
 function down(e){
   const target=e.target.closest('[data-node],[data-pin]');
   if(backup||!target||e.button!==0||!e.isPrimary)return;
   const n=byID(+(target.dataset.node??target.dataset.pin.split(',')[0]));
   if(timer)stop();
   const origin=$('.ce-canvas').viewBox.baseVal;
   drag={n,x:n.x,y:n.y,originX:-origin.x,originY:-origin.y,a:e.clientX,b:e.clientY,pin:target.dataset.pin,active:false,id:e.pointerId,before:clone(ns)};
 }
 function move(e){
   if(!drag||e.pointerId!==drag.id||!e.buttons)return;
   const dx=(e.clientX-drag.a)/zoom,dy=(e.clientY-drag.b)/zoom,svg=$('.ce-canvas');
   if(!drag.active){
     if(Math.hypot(dx,dy)*zoom<6)return;
     drag.active=true;
     svg.setPointerCapture(e.pointerId);
   }
   const {n,pin}=drag;
   if(pin){
     const [,k]=pin.split(',').map(Number);
     const x=n.x+(k<0?W:0),y=k<0?n.y+height(n)/2:pinY(n,k);
     const bounds=svg.getBoundingClientRect();
     svg.querySelector('.ce-preview')?.remove();
     svg.insertAdjacentHTML('beforeend',`<path class="ce-preview" pointer-events="none" d="M${x} ${y}L${(e.clientX-bounds.left)/zoom-drag.originX} ${(e.clientY-bounds.top)/zoom-drag.originY}" stroke="#3259e8" stroke-width="3" stroke-dasharray="6 4"/>`);
   }else{
     const view=$('.ce-view'),r=view.getBoundingClientRect();
     if(e.clientX>r.right-24)view.scrollLeft+=9;
     if(e.clientX<r.left+24)view.scrollLeft-=9;
     if(e.clientY>r.bottom-24)view.scrollTop+=9;
     if(e.clientY<r.top+24)view.scrollTop-=9;
     n.x=Math.max(36,Math.min(3500,Math.round((drag.x+dx+(view.scrollLeft-drag.left)/zoom)/4)*4));
     n.y=Math.max(32,Math.min(3100,Math.round((drag.y+dy+(view.scrollTop-drag.top)/zoom)/4)*4));
     draw(evaluate(ns).values,true);
   }
 }
 function up(e){
   if(!drag||e.pointerId!==drag.id)return;
   const {n,before,active,pin}=drag;drag=null;
   if(!active)return;
   e.preventDefault();
   if(e.type==='pointercancel'){ns=before;refresh(true);return;}
   if(pin){
     const dest=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-pin]')?.dataset.pin;
     pending=pin;
     if(dest)choosePin(dest);
     else{setMsg('反対側の端子を選んでください。');refresh();}
   }else{
     if(ns.some(m=>m!==n&&Math.abs(n.x-m.x)<W+12&&n.y<m.y+height(m)+8&&m.y<n.y+height(n)+8)){
       ns=before;setMsg('部品が重なりました。空いている場所へ移動してください。',true);refresh(true);
     }else{
       remember(before);changed();
     }
   }
 }
 function pointerstart(e){
   down(e);if(drag){drag.left=$('.ce-view').scrollLeft;drag.top=$('.ce-view').scrollTop;}
 }
 const events={click,keydown,pointerdown:pointerstart,pointermove:move,pointerup:up,pointercancel:up};
 Object.entries(events).forEach(([k,f])=>root.addEventListener(k,f));
 renderTask(knownTask(id)?id:'and');
 return ()=>{generation++;stop();Object.entries(events).forEach(([k,f])=>root.removeEventListener(k,f));};
}
const api={tasks,build,grade,gate,evaluate,clock,mount,node,parseProject,encodeProject,inspectAdder,namedCounter,checkExample};
global.Circuit=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window==='undefined'?globalThis:window);
