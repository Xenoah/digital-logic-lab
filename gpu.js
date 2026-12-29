/* Educational SIMD and raster models. No eval or dynamic scripts. */
(function(global){
'use strict';
const W=32, H=24, L=4, demo=[4,3,29,12,10,21,53,8];
const tasks=[
  {id:'simd', title:'4レーンの並列ALU',
   goal:'4組の A と B を同時に足し、合計の下位8ビットを D に書こう。',
   tips:'A=250 と B=17 の和は 267。8ビットに収まるのは 267 − 256 = 11 です。切り捨ては Y の出力端で自動的に行います。'},
  {id:'mask', title:'条件付き書き込み',
   goal:'A が 128 以上なら D を A と B のビットごとの排他的論理和に更新し、それ以外は元の D を残そう。',
   tips:'高位ビットが1なら範囲は128～255です。Y は全レーンで計算します。WE は D の書き込み許可で、0 を書くことと書き込まないことには違いがあります。'},
  {id:'address', title:'画素アドレス生成',
   goal:'左上を番地0とし、横32画素を1行ずつ隙間なく並べよう。色は座標から自動生成します。',
   tips:'1画素は1バイト。1行下がるたびに32バイト、右へ進むたびに1バイトを加えます。(31,23) は最後の767番地です。'},
  {id:'raster', title:'辺関数で三角形を描く',
   goal:'各辺に対する画素中心の位置を求め、3辺とも同じ側にある画素を塗ろう。境界を含め、頂点の順序を逆にしても同じ結果にします。',
   tips:'辺ベクトル (dx,dy) と、始点から画素中心へのベクトルの2倍 (u,v) で外積の z 成分を求めます。E が全て非負、または全て非正なら内側です。'},
  {id:'transfer', title:'CPUから描画命令を送る',
   goal:'8ビットCPUの OUT 命令で8バイトを送信し、受信した頂点と色で最後の画素まで描画して採点しよう。',
   tips:'CPU実習の連携課題で見本を読み込み、停止するまで実行してから GPU に送ります。標準回路で動かせたら、前の2課題で書いた式をつなぎ、同じ画像になるか比較しましょう。'}
];
const fields={
  simd:[['Y','A, B','A & B','A + B']],
  mask:[['Y','A, B','A | B','A ^ B'],['WE','A, B','A > 128','A >= 128']],
  address:[['addr','x, y','y * 24 + x','y * 32 + x']],
  raster:[['E','dx, dy, u, v','dx * v + dy * u','dx * v - dy * u'],
          ['WE','e0, e1, e2','e0 >= 0 && e1 >= 0 && e2 >= 0',
           '(e0 >= 0 && e1 >= 0 && e2 >= 0) || (e0 <= 0 && e1 <= 0 && e2 <= 0)']],
  transfer:[]
};
const defaults=(id,solved=false)=>Object.fromEntries(fields[id].map(f=>[f[0],f[solved?3:2]]));
const initial=[
  [250,128,127,21, 37,0,96,255, 31,100,74,254, 200,170,85,19],
  [17,129,1,42, 15,0,63,2, 222,100,0,65, 123,85,170,90],
  [11,84,52,132, 65,70,25,111, 9,64,27,33, 22,94,222,17]
];
// A bounded expression parser. Each operator produces a signed 32-bit result.
// Relational and logical operators normalize to 0 or 1.
const precedence=['||','&&','|','^','&','== !=','< <= > >=','<< >>','+ -','*'];
const power=new Map(precedence.flatMap((g,i)=>g.split(' ').map(op=>[op,i+1])));
const ops={
  '+':(a,b)=>a+b,'-':(a,b)=>a-b,'*':Math.imul,
  '&':(a,b)=>a&b,'|':(a,b)=>a|b,'^':(a,b)=>a^b,'<<':(a,b)=>a<<b,'>>':(a,b)=>a>>b,
  '==':(a,b)=>a===b,'!=':(a,b)=>a!==b,'<':(a,b)=>a<b,'<=':(a,b)=>a<=b,'>':(a,b)=>a>b,'>=':(a,b)=>a>=b,
  '&&':(a,b)=>!!(a&&b),'||':(a,b)=>!!(a||b)
};
function expression(src,vars) {
  if(typeof src!=='string'||src.length>160) throw Error('式は160文字以内で入力してください。');
  const tok=src.match(/0[xX][\da-fA-F]+|\d+|[A-Za-z_]\w*|<<|>>|==|!=|<=|>=|&&|\|\||\S/g)||[];
  let pos=0;
  function parse(min) {
    const t=tok[pos++];
    if(!t) throw Error('式の続きが必要です。');
    let left;
    if(t==='('){
      left=parse(1);
      if(tok[pos++]!==')') throw Error('閉じ括弧 ) が必要です。');
    } else if(t==='-'||t==='~'||t==='!'){
      const arg=parse(11);
      left=t==='-'?v=>-arg(v)|0:t==='~'?v=>~arg(v):v=>+!arg(v);
    } else if(/^\d/.test(t)){
      const n=Number(t);
      if(n>0xffffffff) throw Error('定数が32ビットを超えています。');
      left=()=>n|0;
    } else if(vars.includes(t)) left=v=>v[t]|0;
    else throw Error(`「${t}」は使えません。変数は ${vars.join(', ')} です。`);
    while((power.get(tok[pos])||0)>=min){
      const op=tok[pos++],lhs=left,rhs=parse(power.get(op)+1),fn=ops[op];
      left=v=>fn(lhs(v),rhs(v))|0;
    }
    return left;
  }
  const tree=parse(1);
  if(pos!==tok.length) throw Error(`「${tok[pos]}」の位置を確認してください。`);
  return tree;
}
function compile(id,source){
  if(id==='transfer' && source?.addr!==undefined){
    return {...compile('address',source),...compile('raster',source)};
  }
  const program={};
  for(const [key,vars] of fields[id]){
    try{ program[key]=expression(source[key],vars.split(', ')); }
    catch(e){ throw Error(key+' の式　'+e.message); }
  }
  return program;
}
function vertexOK(p) {
  return Array.isArray(p)&&p.length===8&&
    p.every((v,i)=>Number.isInteger(v)&&v>=0&&v<(i>=6?256:i%2?H:W))&&
    p[6]!==p[7]&&(p[2]-p[0])*(p[5]-p[1])!==(p[3]-p[1])*(p[4]-p[0]);
}
function rgb(byte){
  const channel=(x,max)=>Math.round(x*255/max);
  return [channel(byte>>5,7),channel((byte>>2)&7,7),channel(byte&3,3)];
}
const palette=Array.from({length:256},(_,i)=>'rgb('+rgb(i).join(',')+')');
const shade=(x,y)=>((x>>2)<<5)|(Math.floor(y/3)<<2)|3;
const edge=({dx,dy,u,v})=>dx*v-dy*u;
const inside=({e0,e1,e2})=>(Math.min(e0,e1,e2)>=0||Math.max(e0,e1,e2)<=0);
function values(x,y,p,i){
  const j=(i+2)%6;
  return {dx:p[j]-p[i],dy:p[j+1]-p[i+1],u:2*x+1-2*p[i],v:2*y+1-2*p[i+1]};
}
function vector(program,A,B){
  const args={A,B};
  return {Y:program.Y(args)&255,we:!program.WE||!!program.WE(args)};
}
function fragment(program,x,y,p){
  const addr=program.addr?program.addr({x,y}):y*W+x;
  if(program.addr&&!program.E) return {addr,Y:shade(x,y),we:true};
  const E=program.E||edge;
  const e0=E(values(x,y,p,0)),e1=E(values(x,y,p,2)),e2=E(values(x,y,p,4));
  const we=!!(program.WE||inside)({e0,e1,e2});
  return {addr,Y:p[6],we,e0,e1,e2};
}
// One step reads a group of four lanes, then commits their enabled writes.
function machine(id,source=defaults(id),packet=demo,input=initial){
  if(!vertexOK(packet)) throw Error('頂点の座標や色を確認してください。');
  const program=compile(id,source),p=packet.slice();
  const simd=id==='simd'||id==='mask';
  const memory=simd?Uint8Array.from(input[2]):new Uint8Array(W*H).fill(id==='address'?0:p[7]);
  const seen=new Set(),limit=memory.length/L;
  let cursor=0,overlap=0,invalid=0,writes=0;
  function inspect(group) {
    if(!Number.isInteger(group)||group<0||group>=limit) throw Error('グループ番号が範囲外です。');
    return Array.from({length:L},(_,i)=>{
      const k=L*group+i,x=k%W,y=Math.floor(k/W),A=input[0][k],B=input[1][k];
      const r=simd?{addr:k,A,B,...vector(program,A,B)}:{x,y,...fragment(program,x,y,p)};
      r.valid=r.addr>=0&&r.addr<memory.length;
      r.old=simd?input[2][k]:memory[r.addr];
      return r;
    });
  }
  function step(){
    if(cursor===limit) return false;
    for(const row of inspect(cursor++)){
      if(!row.we) continue;
      if(!row.valid){ invalid++; continue; }
      if(seen.has(row.addr)) overlap++;
      seen.add(row.addr); writes++;
      memory[row.addr]=row.Y;
    }
    return true;
  }
  return {step,inspect,memory,limit,get cursor(){return cursor;},get stats(){return {overlap,invalid,writes};}};
}
const samples=[demo,[0,0,23,23,0,23,255,0],[31,23,16,4,30,8,100,2],[4,1,5,22,7,21,68,9]];
function grade(id,src,packet=demo,run=null){
  const program=compile(id,src);
  const fail=message=>({ok:false,message}),pass=message=>({ok:true,message});
  if(id==='simd'||id==='mask'){
    for(let A=0;A<256;A++)for(let B=0;B<256;B++){
      const {Y,we}=vector(program,A,B),target=id==='simd'?(A+B)%256:A^B;
      const enable=id==='simd'||A>=128;
      const prefix=`A=${A}, B=${B} のとき `;
      if(Y!==target) return fail(prefix+`Y=${Y}。期待値は ${target} です。WE=0 でも演算結果を検査します。`);
      if(we!==enable) return fail(prefix+`WE=${+we}。このレーンは ${enable?'更新':'保持'} が必要です。`);
    }
    return pass('全65,536組の演算と書き込み許可が一致しました。');
  }
  if(id==='address'){
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){
      const a=program.addr({x,y});
      if(a!==y*W+x) return fail(`(x,y) = (${x},${y}) で ${a} 番地。期待値は ${y*W+x} 番地です。`);
    }
    return pass('768画素が、重複も抜けもなく正しい番地に対応しました。');
  }
  if(id==='raster'){
    for(const p of [...samples,packet]) for(const q of [p,[...p.slice(2,4),...p.slice(0,2),...p.slice(4)]]){
      for(let y=0;y<H;y++)for(let x=0;x<W;x++){
        const prefix=`頂点 [${q.slice(0,6)}]、画素 (${x},${y})`;
        const ans=[0,2,4].map(i=>values(x,y,q,i));
        for(const args of ans){
          const actual=program.E(args);
          if(actual!==edge(args)) return fail(prefix+`。dx,dy,u,v = ${Object.values(args)} で E=${actual}、期待値は ${edge(args)} です。`);
        }
        const [e0,e1,e2]=ans.map(edge),a={e0,e1,e2};
        if(!!program.WE(a)!==inside(a)) return fail(prefix+`。辺関数 [${Object.values(a)}] で WE は ${+inside(a)} です。境界と向きに注意しましょう。`);
      }
    }
    return pass('4つの検査用三角形と入力した三角形をそれぞれ両向きで検査し、7,680画素の辺関数と内外判定が一致しました。');
  }
  if(!packet) return fail('CPU実習から8バイトを送ってください。例のデータだけでは合格になりません。');
  if(!run||run.cursor!==W*H/L) return fail('受信したデータで「最後まで」を押し、全192組を描画してください。');
  const expected=machine('transfer',{},packet);
  while(expected.step()){}
  const diff=expected.memory.findIndex((v,i)=>v!==run.memory[i]);
  if(diff>=0) return fail(`番地${diff}で色が ${run.memory[diff]} です。期待値は ${expected.memory[diff]} です。接続した式を確認しましょう。`);
  if(run.stats.invalid||run.stats.overlap) return fail('範囲外または重複する書き込みがあります。画素の番地を確認してください。');
  return pass(`CPUから8バイトを受信し、768画素を検査しました。塗った画素は ${run.stats.writes} 個です。`);
}
const inbox='dll.gpu.packet.v1';
let latest;
function receive(data) {
  const p=Array.isArray(data)||data instanceof Uint8Array?Array.from(data):null;
  if(!vertexOK(p))return false;
  latest=p;
  try{localStorage.setItem(inbox,JSON.stringify(p));}catch{}
  return true;
}
function readPacket(){
  if(latest) return latest.slice();
  try{
    const p=JSON.parse(localStorage.getItem(inbox));
    if(vertexOK(p))return p;
  }catch{}
  return null;
}

// UI. All interpolated markup uses the built-in labels or validated numbers.
// User expressions and parse diagnostics are assigned as text/value only.
const binary=v=>v.toString(2).padStart(8,'0');
function showBits(v){
  return `<span class="gg-bits" role="img" aria-label="2進数 ${binary(v)}" title="${binary(v)}">${[...binary(v)].map(b=>`<i class="gg-b${b}"></i>`).join('')}</span>`;
}
function colorChip(v){
  return `<span class="gg-chip" style="background:${palette[v]}" aria-hidden="true"></span>`;
}
function paint(canvas,memory,p,selection,guide){
  const ctx=canvas.getContext('2d');
  const s=canvas.width/W;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    ctx.fillStyle=palette[memory[y*W+x]];
    ctx.fillRect(x*s,y*s,s,s);
  }
  if(!guide) return;
  ctx.strokeStyle='rgba(255,255,255,.19)';ctx.lineWidth=1;
  ctx.beginPath();
  for(let x=s;x<canvas.width;x+=s){ctx.moveTo(x,0);ctx.lineTo(x,canvas.height);}
  for(let y=s;y<canvas.height;y+=s){ctx.moveTo(0,y);ctx.lineTo(canvas.width,y);}
  ctx.stroke();
  if(p){
    const vertices=[0,2,4];
    ctx.beginPath();ctx.moveTo(s*p[0],s*p[1]);
    for(const i of [2,4])ctx.lineTo(s*p[i],s*p[i+1]);
    ctx.closePath();ctx.lineWidth=2;ctx.strokeStyle='#fff';ctx.stroke();
    for(const i of vertices){
      ctx.beginPath();ctx.arc(s*p[i],s*p[i+1],5,0,2*Math.PI);ctx.fillStyle='#132439';ctx.fill();ctx.stroke();
    }
  }
  const x=s*(selection*L%W),y=s*Math.floor(selection*L/W);
  ctx.strokeStyle='#141e33';ctx.lineWidth=5;
  ctx.strokeRect(x+2,y+2,s*4-4,s-4);
  ctx.strokeStyle='#ffce42';ctx.lineWidth=3;
  ctx.strokeRect(x+2,y+2,s*4-4,s-4);
}
function laneCards(rows,committed){
  return rows.map(({A,B,Y,we,old,addr},i)=>{
    const value=we?Y:old;
    return `<div class="gg-lane ${we?'':'gg-off'}">
      <div class="gg-cap">L${i} <span>${we?'更新':'保持'}</span></div>
      <div class="gg-ab"><span>A<b>${A}</b></span><span>B<b>${B}</b></span></div>
      <div class="gg-alu"><small>ALU</small><b>${Y}</b></div>
      ${showBits(Y)}
      <div class="gg-enable">WE = ${+we}</div>
      <small>D[${addr}]</small>
      <div class="gg-dest">${old} ${committed?'→':'⇢'} <b>${value}</b></div>
    </div>`;
  }).join('');
}
function pixelRows(rows,mem,showEdge){
  const header=['L','(x,y)',...(showEdge?['e0','e1','e2','WE']:[]),'番地','現在値'];
  return `<div class="gg-wrap"><table><thead><tr>${header.map(l=>`<th>${l}</th>`).join('')}</tr></thead><tbody>${rows.map((r,i)=>`<tr class="${r.we?'gg-onrow':''}">
    <th>L${i}</th><td>${r.x},${r.y}</td>
    ${showEdge?`<td>${r.e0}</td><td>${r.e1}</td><td>${r.e2}</td><td>${+r.we}</td>`:''}
    <td>${r.addr}</td><td>${r.valid?colorChip(mem[r.addr])+mem[r.addr]:'範囲外'}</td></tr>`).join('')}</tbody></table></div>`;
}
function mount(root,id,done=()=>{},notify=()=>{}){
  let timer=null;
  const stop=()=>{ clearInterval(timer);timer=null; };
  const baseKey='dll.gpu.work.v1.';
  const cache={};
  function readWork(part){
    if(cache[part])return cache[part];
    try{return JSON.parse(localStorage.getItem(baseKey+part));}catch{return null;}
  }
  function readCode(part){
    const src=defaults(part),saved=readWork(part);
    for(const [k] of fields[part]) if(typeof saved?.src?.[k]==='string')src[k]=saved.src[k].slice(0,160);
    return src;
  }
  function show(which){
    stop();
    const meta=tasks.find(t=>t.id===which)||tasks[0];
    const id=meta.id,ix=tasks.indexOf(meta),simd=ix<2,raster=ix===3,transfer=ix===4,triangle=raster||transfer;
    const fs=fields[id],received=readPacket();
    let packet=transfer?(received||demo.slice()):[4,3,29,12,10,21,91,1];
    const input=initial.map(a=>a.slice()),source=readCode(id);
    const saved=readWork(id);
    if(raster&&vertexOK(saved?.packet))packet=saved.packet.slice();
    const save=()=>{
      if(transfer)return;
      cache[id]={src:{...source},packet:raster&&vertexOK(packet)?packet.slice():null};
      try{localStorage.setItem(baseKey+id,JSON.stringify(cache[id]));}catch{}
    };
    let m=null,focusGroup=0;
    root.innerHTML=`<div class="gg-lab">
      <nav aria-label="GPU 実習" class="gg-nav">${tasks.map((t,i)=>`<button type="button" data-gg-go="${t.id}" ${i===ix?'aria-current="step"':''}><b>0${i+1}</b>${t.title}</button>`).join('')}</nav>
      <div class="gg-columns">
        <section class="panel gg-edit">
          <div class="gg-kicker">実装課題　0${ix+1} / 05</div>
          <h3>${meta.title}</h3><p>${meta.goal}</p>
          ${transfer?`<a class="gg-back" href="#cpu/link">CPU 実習の送信課題へ ↗</a>
            <div class="gg-packet"><div>${received?'受信済み・最後に届いた値':'未受信・動作例を表示中'}</div>
            <div class="gg-bytes">${['x0','y0','x1','y1','x2','y2','前景','背景'].map((name,i)=>`<span>${name}<b>${i>5?colorChip(packet[i]):''}${packet[i]}</b></span>`).join('')}</div></div>
            <p>左から順に OUT の末尾8バイトです。x は 0～31、y は 0～23。3点が一直線上のときや2色が同じときは受信できません。</p>
            <label class="gg-custom"><input type="checkbox" data-gg="custom"> 03・04 の自分の式をつなぐ</label>
            <div class="gg-note" data-gg="path">標準回路で描画します。</div>
          `:`<div class="gg-fields">${fs.map(([k,vars],i)=>`<label><strong>${k}</strong>　入力 <code>${vars}</code>
            <textarea spellcheck="false" autocomplete="off" autocapitalize="off" maxlength="160" rows="${raster&&i===1?3:1}" data-gg-code="${k}" aria-label="${k} の式"></textarea></label>`).join('')}</div>
          <div class="gg-note">${simd?'A, B, D は符号なし8ビット。Y は下位8ビットのみ。':raster?'各辺の E が順に e0, e1, e2 に入ります。':'x = 0～31、y = 0～23。1画素は1バイト。'}${fs.length>1?' WE は0で保持、非0で更新。':''}</div>`}
          <div class="gg-buttons"><button type="button" class="primary" data-gg="grade">採点する</button>
            ${transfer?'':`<button type="button" data-gg="example">手本を入れる</button><button type="button" data-gg="start">初期式</button>`}
          </div>
          <div data-gg="result" class="gg-result" role="status"></div>
          ${transfer?'':`<div class="gg-note">開始時の式には誤りがあります。式を変えると実行位置が先頭に戻ります。${simd?'採点は全入力が対象です。':''}</div>`}
          <details><summary>ヒントと考え方</summary><p>${meta.tips}</p>
          ${raster?`<p>辺の始点を (a,b)、終点を (c,d) とすると、dx=c−a、dy=d−b、u=2x+1−2a、v=2y+1−2b。中心 (x+0.5, y+0.5) を2倍した整数座標で計算します。最初の辺から順に、頂点 0→1、1→2、2→0 とたどります。</p>`:''}</details>
          ${transfer?'':`<details><summary>式の書き方</summary>
            <p>右辺だけを半角で入力します。変数名は大文字・小文字を区別します。演算は符号付き32ビット、あふれは下位32ビットを残します。</p>
            <p>優先度が高い順に <code>( )　! ~ -（単項）　*　+ -　&lt;&lt; &gt;&gt;　&lt; &lt;= &gt; &gt;=　== !=　&amp;　^　|　&amp;&amp;　||</code>。比較・論理の結果は0か1です。右シフトは算術、シフト数は下位5ビットを使います。</p>
            <p><code>&amp; | ^</code> はビットごとの AND・OR・XOR、<code>&amp;&amp; ||</code> は論理積と論理和です。定数は10進数か 0x 付き16進数で入力できます。</p></details>`}
          ${!simd?`<div class="gg-ref"><canvas width="192" height="144" data-gg="target" aria-label="手本の描画"></canvas>
              <aside><strong>目標の画像</strong><br>32 × 24 画素<br>RGB332</aside></div>`:''}
        </section>
        <section class="panel gg-run">
          <div class="gg-subhead"><h3>${simd?'4レーン SIMD':'フレームバッファ'}</h3><span data-gg="count"></span></div>
          <progress data-gg="progress" aria-label="実行済みグループ" value="0" max="${simd?4:192}"></progress>
          <div class="gg-buttons gg-controls">
            <button type="button" class="primary" data-gg="step">1ステップ</button>
            <button type="button" data-gg="play">連続実行</button>
            <button type="button" data-gg="finish">最後まで</button>
            <button type="button" data-gg="reset">リセット</button>
          </div>
          ${!simd?`<div class="gg-video">
            <canvas data-gg="screen" width="640" height="480" aria-label="現在のフレームバッファ"></canvas>
            <div class="gg-monitor">
              <div class="gg-stat" data-gg="stats"></div>
              <label><input type="checkbox" data-gg="guide" checked> 補助線</label>
              <p>画面を選ぶと、その位置の4画素を調べられます。黄色は検査中の組です。</p>
            </div>
          </div>`:''}
          <div class="gg-inspect">
            <label>検査位置 <input data-gg="seek" aria-label="検査するグループ番号" type="range" min="1" max="${simd?4:192}" value="1"></label>
            <span data-gg="selected"></span>
          </div>
          <div class="gg-output" data-gg="output"></div>
          ${simd?`<div class="gg-store">
            <div class="gg-subhead"><h4>D メモリ</h4><small>16 バイト</small></div>
            <div class="gg-memory" data-gg="memory"></div>
            <p class="gg-note">4要素ずつ左から順に更新。検査位置を変えても実行順は変わりません。破線矢印は書き込み前の予測です。</p>
          </div>`:''}
          ${simd||raster?`<details class="gg-data"><summary>${simd?'入力データを変える':'頂点と色を変える'}</summary>
            <div class="gg-inputs" data-gg="data"></div>
            <button type="button" data-gg="restore">入力を戻す</button></details>`:''}
        </section>
      </div>
      <section class="panel gg-notes">
        <h3>${simd?'並列回路をRTLにする':'画素の書き込みから表示まで'}</h3>
        <div>
        ${simd?`<p>1ステップで4組の A, B を読み、同じ演算を4個の ALU で実行し、各レーンの WE に従って D を更新します。PLC なら4本分の同じ処理に個別の実行条件を付けるイメージです。</p>
          <p><a href="./hdl/gpu4.sv" download>SystemVerilog の回路</a> と <a href="./hdl/tb_gpu4.sv" download>テストベンチ</a> を保存できます。加算と条件付き XOR を選べる固定回路です。式の自動合成は行いません。D は立ち上がりで更新し、初期値は load で与えます。</p>
          <p>このモデルは SIMD です。SIMT では各スレッドに独立した状態があり、分岐で経路が異なると同時に働ける数が減る場合があります。ここでは実行時間、キャッシュや分岐の再合流を扱いません。</p>`:
          `<p>左上が原点、右が +x、下が +y。1ステップで横4画素を処理するので、全画面は32 × 24 ÷ 4 = 192ステップです。色は上位から赤3・緑3・青2ビットを格納し、各成分を0～255へ比例拡大して丸めます。</p>
          <p>${triangle?'背景色で初期化し、内側にだけ前景色を書き込みます。全ての辺を含むため隣り合う三角形の境界を二重に塗ることがあります。<a target="_blank" rel="noopener" href="https://learn.microsoft.com/en-us/windows/win32/direct3d11/d3d10-graphics-programming-guide-rasterizer-stage-rules">Direct3D の左上規則</a>との違いです。':'目標画像は R=⌊x/4⌋、G=⌊y/3⌋、B=3 で生成します。範囲外への書き込みは破棄、同じ番地への書き込みは後のレーンを優先する教材固有の規則です。実機での競合は避けましょう。'}</p>
          <p>ここでは4画素並列の描画回路を独立してモデル化しています。${transfer?'OUT の転送はこのブラウザ内で行います。物理バスや DMA のタイミングは省略しています。':''}辺関数と番地には8ビットを超える幅を使います。3D変換、深度、テクスチャ、映像信号生成は対象外です。</p>`}
        </div>
        ${triangle?`<details><summary>4画素並列の描画器を SystemVerilog で試す</summary>
          <p><a href="./hdl/gpu_raster.sv" download>描画回路</a> と <a href="./hdl/tb_gpu_raster.sv" download>テストベンチ</a> を同じ場所に保存します。Icarus Verilog を導入した環境で次を実行すると、5枚の画像の全画素を面積法で照合します。</p>
          <pre>iverilog -g2012 -s tb_gpu_raster -o sim gpu_raster.sv tb_gpu_raster.sv
vvp sim</pre>
          <p>同じクロックで valid と ready がともに1の立ち上がりに1バイト受信し、8バイトを受け取った後の192クロックで標準の辺関数を使って描きます。実習画面は背景を先に初期化しますが、この回路は背景も含めて4画素ずつ上書きします。done を確認した後で表示用の読み出しを始めます。ボードのタイミング制約と映像出力は別途必要です。</p>
          <p><a href="./hdl/l8.sv" download>L8 コア</a> と <a href="./hdl/gpu_link.sv" download>接続回路とテスト</a> も保存し、同じクロックで1枚描いてみましょう。8回目の OUT は48クロック目。CPU が HLT を実行する3クロックの間にも描画が進み、CPU は51クロック目に停止、描画は240クロック目に完了します。</p>
          <pre>iverilog -g2012 -DTEST_LINK -s tb_gpu_link -o link_test l8.sv gpu_raster.sv gpu_link.sv
vvp link_test</pre>
          <p>L8 には受信側の待ちを伝える入力がありません。この例は8バイトの送信後に停止します。連続描画には、FIFO と満杯時に送信を待たせる仕組みなどが必要です。</p>
        </details>`:''}
      </section>
    </div>`;
    const el=name=>root.querySelector(`[data-gg="${name}"]`);
    const code=k=>root.querySelector(`[data-gg-code="${k}"]`);
    function report(msg='',type=''){
      el('result').textContent=msg;
      el('result').className='gg-result '+type;
    }
    function render(){
      const valid=!!m,n=m?.cursor||0,limit=simd?4:192,atEnd=n===limit;
      for(const b of ['step','play','finish'])el(b).disabled=!valid||atEnd;
      el('seek').disabled=!valid;el('grade').disabled=!valid;
      el('play').textContent=timer?'一時停止':'連続実行';
      el('count').textContent=`${atEnd?'完了　':''}${n} / ${limit} 組`;
      el('progress').value=n;
      el('seek').value=focusGroup+1;
      el('selected').textContent=valid?`${focusGroup+1}組目・${focusGroup<n?'実行済み':'実行前'}`:'入力を確認';
      const output=el('output');
      if(!valid){
        output.textContent='入力を修正すると、演算結果がここに表示されます。';
        if(simd)el('memory').innerHTML='';
        else{
          el('stats').textContent='実行待ち';
          for(const name of ['screen','target'])el(name).getContext('2d').clearRect(0,0,640,480);
        }
        return;
      }
      const rows=m.inspect(focusGroup);
      if(simd){
        output.innerHTML=`<div class="gg-lanes">${laneCards(rows,focusGroup<n)}</div>`;
        el('memory').innerHTML=Array.from(m.memory,(v,i)=>`<span class="${Math.floor(i/L)===focusGroup?'gg-watch':''} ${i<n*L?'gg-written':''}"><small>${i}</small>${v}</span>`).join('');
      }else{
        const {writes,invalid,overlap}=m.stats;
        paint(el('screen'),m.memory,triangle?packet:null,focusGroup,el('guide').checked);
        output.innerHTML=pixelRows(rows,m.memory,triangle);
        el('stats').innerHTML=`書き込み<b>${writes} 回</b>${triangle?'':`範囲外 <b>${invalid} 回</b>重複 <b>${overlap} 回</b>`}`;
      }
    }

    function reset(){
      stop(); report(); focusGroup=0;
      m=null;
      try{
        for(const field of root.querySelectorAll('[data-gg-number]')){
          if(!field.validity.valid||!Number.isInteger(field.valueAsNumber)){
            throw Error(`${field.getAttribute('aria-label')} は 0～${field.max} の整数で入力してください。`);
          }
          const [r,i]=field.dataset.ggNumber.split(',').map(Number);
          if(simd)input[r][i]=field.valueAsNumber;
          else packet[i]=field.valueAsNumber;
        }
        if(!vertexOK(packet))throw Error('3点を一直線上に置かず、前景色と背景色は別の値にしてください。');
        m=machine(id,source,packet,input);
        if(!simd){
          const target=machine(id,defaults(id,true),packet);
          while(target.step()){}
          paint(el('target'),target.memory,null,0,false);
        }
        if(transfer&&!received)report('まだ CPU からの送信がありません。動作例で描画を試せます。');
      }catch(e){ report(e.message,'gg-warn'); }
      save();render();
    }
    function advance(all=false){
      if(!m) return;
      if(all){while(m.step()){}}
      else m.step();
      if(m.cursor===m.limit)stop();
      focusGroup=Math.max(0,m.cursor-1);
      render();
    }
    function dataFields(){
      const numberField=(r,i,name,v,max)=>`<input required min="0" max="${max}" step="1" type="number" inputmode="numeric" value="${v}" data-gg-number="${r},${i}" aria-label="${name}">`;
      if(simd){
        el('data').innerHTML=`<b>番地</b><b>A</b><b>B</b><b>D 初期値</b>`+input[0].map((_,i)=>`<span>${i}</span>${input.map((row,r)=>numberField(r,i,'ABD'[r]+'['+i+']',row[i],255)).join('')}`).join('');
      }else if(raster){
        el('data').innerHTML=packet.map((v,i)=>{
          const label=['x0','y0','x1','y1','x2','y2','前景色','背景色'][i];
          return `<label>${label}${numberField(0,i,label,v,i>5?255:i%2?23:31)}</label>`;
        }).join('');
      }
    }
    function editWith(alt){
      Object.assign(source,defaults(id,alt));
      for(const [k] of fs)code(k).value=source[k];
      reset();
    }
    for(const [k] of fs){
      code(k).value=source[k];
      code(k).oninput=e=>{source[k]=e.target.value;reset();};
    }
    if(!transfer){
      el('example').onclick=()=>editWith(true);
      el('start').onclick=()=>editWith(false);
    }else{
      el('custom').onchange=e=>{
        if(e.target.checked){
          Object.assign(source,readCode('address'),readCode('raster'));
          el('path').textContent=Object.entries(source).map(([k,v])=>k+' = '+v).join('\n');
        }else{
          for(const k of Object.keys(source))delete source[k];
          el('path').textContent='標準回路で描画します。';
        }
        reset();
      };
    }
    if(simd||raster){
      dataFields();
      el('data').oninput=reset;
      el('restore').onclick=()=>{
        if(simd) input.forEach((_,i)=>{input[i]=initial[i].slice();});
        else packet=[4,3,29,12,10,21,91,1];
        dataFields(); reset();
      };
    }
    for(const btn of root.querySelectorAll('[data-gg-go]')){
      btn.onclick=()=>{
        const next=btn.dataset.ggGo;
        if(next===id)return;
        show(next);notify(next);
      };
    }
    el('grade').onclick=()=>{
      stop();
      if(!m) return;
      if(!transfer)advance(true);
      else render();
      const result=grade(id,source,transfer?received:packet,m);
      report((result.ok?'合格　':'もう一度　')+result.message,result.ok?'gg-good':'gg-warn');
      if(result.ok)done(id);
    };
    el('reset').onclick=reset;
    el('step').onclick=()=>{stop();advance();};
    el('finish').onclick=()=>{stop();advance(true);};
    el('play').onclick=()=>{
      if(timer)stop();
      else timer=setInterval(()=>advance(),simd?650:52);
      render();
    };
    el('seek').oninput=e=>{ stop();focusGroup=Number(e.target.value)-1;render(); };
    if(!simd){
      el('guide').onchange=render;
      el('screen').onclick=e=>{
        if(!m)return;
        const bounds=e.currentTarget.getBoundingClientRect();
        const x=Math.max(0,Math.min(W-1,Math.floor((e.clientX-bounds.left)*W/bounds.width)));
        const y=Math.max(0,Math.min(H-1,Math.floor((e.clientY-bounds.top)*H/bounds.height)));
        stop();focusGroup=Math.floor((y*W+x)/L);render();
      };
    }
    reset();
  }
  show(id);
  return stop;
}

const api={mount,tasks,receive,readPacket,machine,grade,compile,expression,vector,fragment,defaults,rgb,vertexOK};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else global.GPU=api;
})(typeof window==='object'?window:globalThis);
