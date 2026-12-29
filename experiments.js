const Experiments=(()=>{
'use strict';
const seq=n=>Array.from({length:n},(_,i)=>i), bin=(n,w=8)=>n.toString(2).padStart(w,'0'),hex=n=>'0x'+n.toString(16).toUpperCase().padStart(2,'0');
const gates=(a,b)=>[a&b,a|b,a^b,1-(a&b),1-(a|b),1-(a^b),1-a];
// Enumerate all cubes for a three-variable function. Find an exact cover
// minimizing first number of products and then number of literals.
function simplify(target){
 const terms=[];
 for(let mask=0;mask<8;mask++)for(let value=0;value<8;value++){
  if(value&~mask) continue;
  const rows=seq(8).filter(n=>(n&mask)===value);
  const bits=rows.reduce((b,n)=>b|(1<<n),0);
  if(bits&~target) continue;
  const chars=seq(3).filter(i=>mask&(4>>i));
  const name=chars.map(i=>((4>>i)&value?'':'¬')+'ABC'[i]).join('')||'1';
  terms.push({bits,rows,name,cost:chars.length});
 }
 const dp=[{cost:0,terms:[]}];
 for(let i=0;i<target;i++)if(dp[i])for(const t of terms){
  const k=i|t.bits,cost=dp[i].cost+32+t.cost;
  if(!dp[k]||dp[k].cost>cost)dp[k]={cost,terms:dp[i].terms.concat(t)}
 }
 return dp[target].terms;
}
function cacheTrace(addrs){
 const tags=Array(4).fill(-1);
 return addrs.map(a=>{
  const row=(a>>2)&3, tag=a>>4,hit=tags[row]===tag;
  tags[row]=tag;return {row,tag,hit}
 })
}
function flags(a,b,sub){
 const total=a+(sub?256-b:b),r=total&255;
 return [r,+(total>255),+(r===0),+!!((a^r)&(sub?a^b:~(a^b))&128)]
}
function mount(root,i){
 const $=s=>root.querySelector(s);
 const setup=(name,content)=>{root.innerHTML='<h3>'+name+'</h3>'+content+'<output aria-live="polite"></output>'};
 const out=s=>$('output').textContent=s;
 const btn=(s,v)=>`<button data-x="${v}">${s}</button>`;
 const table=(headers,rows)=>'<div class="scroll"><table><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 const controls=(name,list,calc,extra='')=>{
  setup(name,list.map(([label,value,max,step=1])=>`<label class="row">${label}<input type="range" min="0" max="${max}" step="${step}" value="${value}"><b></b></label>`).join('')+extra);
  const change=()=>{const values=Array.from(root.querySelectorAll('input'),el=>{el.nextElementSibling.textContent=el.value;return +el.value});out(calc(...values))};
  root.oninput=change;change();
 };
 const trace=(name,symbols,initial,update)=>{
  let state=initial.slice(),history=[];
  setup(name,'<div class="row">'+symbols.map((s,j)=>btn(s,j)).join('')+btn('初期化','reset')+'</div>');
  const draw=n=>out(update(state,n,history));
  root.onclick=e=>{const v=e.target.dataset.x;if(!v)return;if(v==='reset'){state=initial.slice();history=[];draw(-1)}else draw(+v)};
  draw(-1);
 };
 switch(i){
 case 0:
 controls('入力端子の電圧を変える',[['入力 V',2.2,4.5,.05]],v=>v<=1.35?'L　0 が保証されます。':v>=3.15?'H　1 が保証されます。':'X　規格上は判定できません。','<div style="display:flex;font-size:12px;text-align:center;margin:12px 0"><b style="width:30%;background:#cde2ff">L ≤ 1.35</b><b style="width:40%;background:#ffe6ce">未保証</b><b style="width:30%;background:#b5f0e1">H ≥ 3.15</b></div>');break;
 case 1:case 2:{
  const names=['AND','OR','XOR','NAND','NOR','XNOR','NOT A'];
  setup(i===1?'真理値表で入力を切り替える':'4個のNANDの中間信号を見る','<div class="row">'+btn('A',0)+btn('B',1)+'</div>'+table(i===1?['A','B',...names]:['A','B','P','U','V','Y'],seq(4).map(j=>{
   const a=j>>1,b=j&1,p=1-(a&b),u=1-(a&p),v=1-(b&p);
   return [a,b,...i===1?gates(a,b):[p,u,v,1-(u&v)]]
  })));
  let bits=[1,0];
  function draw(){
   root.querySelectorAll('button').forEach((b,j)=>{b.textContent='AB'[j]+' = '+bits[j];b.setAttribute('aria-pressed',!!bits[j])});
   root.querySelectorAll('tbody tr').forEach((r,j)=>r.classList.toggle('on',j===bits[0]*2+bits[1]));
   const [a,b]=bits;out(i===1?'直列 AND = '+(a&b)+'　並列 OR = '+(a|b)+'　XOR = '+(a^b):'XORの期待値 '+(a^b)+'　表のYと比べてみましょう。');
  }
  root.onclick=e=>{if(e.target.dataset.x!=null){bits[e.target.dataset.x]^=1;draw()}};draw();break;
 }
 case 3:{
  let mask=232;
  setup('マスを押して論理式を変える','<small>行がA、列がBC。1を覆う最小項数の積和形を表示します。</small>'+table(['A ／ BC','00','01','11','10'],[0,1].map(a=>[a,...[0,1,3,2].map(b=>btn('',a*4+b))]))+'<div class="row">'+btn('多数決','maj')+btn('すべて0','zero')+'</div>');
  function draw(){
   root.querySelectorAll('td button').forEach(b=>{const n=+b.dataset.x,v=mask>>n&1;b.textContent=v;b.setAttribute('aria-label','ABC '+bin(n,3)+' → '+v);b.setAttribute('aria-pressed',!!v)});
   const terms=simplify(mask);
   out('Y = '+(terms.map(t=>t.name).join(' + ')||'0')+terms.map(t=>'\n'+t.name+'　←　'+t.rows.map(r=>bin(r,3)).join(', ')).join(''))
  }
  root.onclick=e=>{const v=e.target.dataset.x;if(v==null)return;mask=v==='maj'?232:v==='zero'?0:mask^(1<<+v);draw()};draw();break
 }
 case 4:{
  let a=245;
  setup('ビットを押して値を変える','<div class="bits">'+seq(8).map(j=>btn('',j)).join('')+'</div><div class="row">'+btn('符号を反転','neg')+btn('ゼロ','clear')+'</div>');
  function draw(){root.querySelectorAll('.bits button').forEach((b,j)=>{const v=(a>>(7-j))&1;b.textContent=v;b.setAttribute('aria-pressed',!!v);b.setAttribute('aria-label','ビット'+(7-j)+' 値'+v)});out(hex(a)+'　符号なし '+a+'　符号付き '+(a>=128?a-256:a))}
  root.onclick=e=>{const v=e.target.dataset.x;if(v==null)return;a=v==='neg'?(-a)&255:v==='clear'?0:a^(128>>+v);draw()};draw();break
 }
 case 5:controls('同じ入力で違う役割を比べる',[['A',0,1],['B',1,1],['S',0,1]],(a,b,s)=>'MUX は '+(s?'B':'A')+' を選択　Y = '+(s?b:a)+'\nABで選ぶデコーダ　Y3〜Y0 = '+bin(1<<(2*a+b),4));break;
 case 6:controls('各段の計算を確かめる',[['A',1,1],['B',1,1],['Ci',1,1]],(a,b,c)=>'P = '+(a^b)+'　G = '+(a&b)+'　P·Ci = '+((a^b)&c)+'\nCo = '+((a+b+c)>>1)+'　S = '+((a+b+c)&1));break;
 case 7:controls('8ビット加減算を試す',[['A',127,255],['B',1,255],['減算 M',0,1]],(a,b,m)=>{const [r,c,z,v]=flags(a,b,m);return a+(m?' − ':' + ')+b+' → '+bin(r)+'　'+hex(r)+'\nC = '+c+'　Z = '+z+'　V = '+v});break;
 case 8:trace('CLKをラッチのENにも接続した例',['Dを反転','CLKを反転'],[0,0,0,0,0],(s,j)=>{
  if(j>=0)s[j]^=1;if(j===1&&s[1]){s[4]=s[3];s[3]=s[0]}if(s[1])s[2]=s[0];
  return 'D = '+s[0]+'　CLK = EN = '+s[1]+'\nラッチ Q = '+s[2]+'　DFF Q1 = '+s[3]+'　Q2 = '+s[4]
 });break;
 case 9:trace('2ビットの次状態を予測する',['計数許可を反転','立ち上がり'],[1,0],(s,j,h)=>{
  if(j===0)s[0]^=1;if(j===1){s[1]=(s[1]+s[0])%4;h.push(bin(s[1],2))}
  return '許可 = '+s[0]+'　現在 '+bin(s[1],2)+'　次 '+bin((s[1]+s[0])%4,2)+'\n履歴　00'+(h.length>8?' … ':' ')+h.slice(-8).join(' → ')
 });break;
 case 10:trace('2語のメモリに書き込む',['Aを反転','Dを反転','WEを反転','立ち上がり'],[0,1,1,0,0],(s,j)=>{
  if(j>=0&&j<3)s[j]^=1;if(j===3&&s[2])s[3+s[0]]=s[1];
  return 'A = '+s[0]+'　D = '+s[1]+'　WE = '+s[2]+'\n番地0 ['+s[3]+']　番地1 ['+s[4]+']　Y = '+s[3+s[0]]
 });break;
 case 11:trace('1つずつ入力して状態を追う',['0 を入力','1 を入力'],[0,0],(s,j,h)=>{
  if(j>=0){s[0]=(2*s[0]+j)&3;s[1]+=+(s[0]===3);h.push(j)}
  return '入力列　'+h.slice(-24).join('')+'\n状態 '+bin(s[0],2)+'　Z = '+ +(s[0]===3)+'　検出回数 '+s[1]
 });break;
 case 12:controls('命令語を組み立てる',[['操作コード',1,13],['下位バイト',5,255]],(op,d)=>{const [name,type,,,,,exp]=CPU.isa[op];return hex(op)+hex(d).slice(2)+'　'+name+' '+(type?d:'（下位は未使用）')+'\n'+exp});break;
 case 13:controls('番地7にある JZ 20 を追う',[['Z',0,1],['経過クロック',0,3]],(z,n)=>['実行前　PC = 7','FETCH 後　PC = 8、IR = 0x0A14','DECODE 後　分岐条件は Z、PC = 8','EXEC 後　PC = '+(z?20:8)][n]);break;
 case 14:controls('ループの不変条件を確かめる',[['N',5,30],['反復回数の上限',2,30]],(n,t)=>{const left=Math.max(n-t,0),s=n*(n+1)/2-left*(left+1)/2;return '実行 '+(n-left)+' 周　残り '+left+'　合計 '+s+'　RAM[0x11] = '+(s&255)});break;
 case 15:{
  controls('5段の性能モデルで比べる',[['命令数 − 1',9,63],['合計停止周期',2,20]],(n,d)=>'直列 '+((n+1)*5)+' 周期　パイプライン '+(n+5+d)+' 周期　CPI '+((n+5+d)/(n+1)).toFixed(2));
  root.insertAdjacentHTML('beforeend','<h3 style="margin-top:18px">直接マップの履歴</h3><div class="row">'+[0,1,4,16,17].map(n=>btn('番地'+n,n)).join('')+btn('初期化','clear')+'</div><div class="calcresult"></div>');
  let log=[];const render=()=>{const t=cacheTrace(log);$('.calcresult').textContent='ヒット '+t.filter(x=>x.hit).length+' / '+t.length+'\n'+t.map(({row,tag,hit},n)=>log[n]+' → 行'+row+' タグ'+tag+'　'+(hit?'ヒット':'ミス')).slice(-6).join('\n')};
  root.onclick=e=>{const k=e.target.dataset.x;if(k==null)return;if(k==='clear')log=[];else log.push(+k);render()};render();break
 }
 case 16:controls('端数のレーン利用率を調べる',[['要素数',13,64]],n=>{const t=Math.ceil(n/4);return '4レーンで '+t+' ステップ　空き '+(4*t-n)+' 枠\n利用率 '+(t?(n*25/t).toFixed(1)+'%':'対象なし')});break;
 case 17:controls('画素の番地とRGB332を確認',[['x',3,31],['y',2,23],['色',53,255]],(x,y,c)=>{const rgb=[(c>>5)*255/7,((c>>2)&7)*255/7,(c&3)*85].map(Math.round);$('.swatch').style.background='rgb('+rgb+')';return '番地 '+(y*32+x)+'　'+bin(c)+'　表示色 RGB('+rgb+')'},'<div class="swatch" style="height:40px;border-radius:7px;margin-bottom:10px"></div>');break;
 case 18:controls('頂点 (0,0) (4,0) (0,4) で判定',[['画素 x',1,4],['画素 y',1,4]],(x,y)=>{const e=[4*(2*y+1),4*(6-2*x-2*y),4*(2*x+1)];return 'E = '+e.join(' , ')+'　'+(e.some(v=>v<0)?'外側':e.includes(0)?'辺上・描画':'内側・描画')});break;
 case 19:controls('受信済みバイトを見る',[['転送数',4,8]],n=>'['+[4,3,29,12,10,21,53,8].slice(0,n).join(', ')+']\n'+(n===8?'描画開始可能':'あと '+(8-n)+' バイト必要'));break;
 case 20:trace('立ち上がり時の優先順位',['rst反転','we反転','立ち上がり'],[1,1,0],(s,j)=>{
  if(j===0||j===1)s[j]^=1;if(j===2)s[2]=s[0]?0:s[1]?27:s[2];
  return 'rst = '+s[0]+'　we = '+s[1]+'　d = 27　q = '+s[2]
 });break;
 case 21:controls('入力数と全検査のコスト',[['1入力あたりのビット幅',8,16],['独立な入力数',2,3]],(w,n)=>'検査数 2^'+w*n+' = '+(2**(w*n)).toLocaleString('ja-JP')+' 通り');break;
 case 22:controls('セットアップ余裕を計算する',[['周期 ns',10,20,.5],['組合せ・配線 ns',7,20,.5]],(t,d)=>'tCQ 1 ns、セットアップ 0.5 ns、余裕 0.5 ns と仮定\nスラック '+(t-d-2)+' ns　'+(t>=d+2?'条件を満たす':'違反'));break;
 case 23:controls('LEDでカウンタの動作を確認する',[['クロック MHz',100,200],['出力ビット番号',25,30]],(f,n)=>'下位ビット0から数えた Q['+n+'] の周波数　'+(f*1e6/2**(n+1)).toLocaleString('ja-JP',{maximumFractionDigits:4})+' Hz');break
 }
}
return {mount,simplify,cacheTrace,flags,gates}
})();
if(typeof module==='object')module.exports=Experiments;
