(() => {
'use strict';
const {icon}=Art, {lessons,chapters,refs}=Course;
const labs={circuit:Circuit,cpu:CPU,gpu:GPU};
const sections={home:'学習コース',circuit:'回路エディタ',cpu:'CPU実習',gpu:'GPU実習',library:'資料室'};
const $=sel=>document.querySelector(sel), main=$('#main'), num=n=>String(n).padStart(2,'0');
const paths={},known=new Set(),progressKey='logic-lab.progress.v1';
lessons.forEach((l,i)=>{
 l.path='lesson/'+(i+1);
 l.lab=l.lab.map(k=>k.includes('/')?k:'circuit/'+k);
 for(const k of [l.path,...l.lab]){known.add(k);paths[k]=i}
});
const tasks=Object.fromEntries(Object.entries(labs).flatMap(([area,lab])=>lab.tasks.map(t=>[area+'/'+t.id,t.title])));
const valid=k=>known.has(k)||k==='circuit/free';
let completed=new Set(),recent='',cleanup,toastTimer,persistent=true;
try{
 const data=JSON.parse(localStorage.getItem(progressKey)||'{}');
 if(Array.isArray(data.completed)) completed=new Set(data.completed.filter(k=>known.has(k)));
 if(valid(data.recent))recent=data.recent;
 localStorage.setItem(progressKey,JSON.stringify({completed:[...completed],recent}));
}catch{persistent=false}
function save(){try{localStorage.setItem(progressKey,JSON.stringify({completed:[...completed],recent}))}catch{persistent=false}}
function toast(s){clearTimeout(toastTimer);$('#notice').textContent=s;toastTimer=setTimeout(()=>$('#notice').textContent='',2700)}
const bubble=k=>`<span class="bubble ${completed.has(k)?'ok':''}" aria-label="${completed.has(k)?'合格':'未合格'}">${completed.has(k)?icon('check',12):''}</span>`;
const track=(n,t)=>`<div class="track"><i style="width:${100*n/t}%"></i></div>`;
const rate=()=>Math.round(100*completed.size/known.size);
const count=keys=>keys.filter(k=>completed.has(k)).length;
const subset=i=>[...known].filter(k=>Math.floor(paths[k]/4)===i);
const nextMissing=keys=>keys.find(k=>!completed.has(k));
const chapterPath=i=>nextMissing(subset(i))||'lesson/'+(4*i+1);
function header(current){
 $('#top').innerHTML=`<div class="shell topline"><a href="#home" class="brand"><img src="mark.svg" alt="">Logic Lab</a>
  <nav class="tabbar" aria-label="メイン">${Object.entries(sections).map(([k,name])=>`<a href="#${k}" ${current===k?'aria-current="page" class="active"':''}>${icon(k==='home'?'book':k==='library'?'file':k)}${name}</a>`).join('')}</nav>
  <a class="meterlink ${current==='progress'?'active':''}" href="#progress" aria-label="学習進捗 ${completed.size}/${known.size}"><span class="dial" style="--pct:${rate()}%"></span>進捗 ${rate()}%</a></div>`;
 $('#foot').innerHTML=`<div class="shell footrow"><span>${persistent?'学習の進捗はこのブラウザに保存されます。':'保存が無効です。進捗はページを閉じると失われます。'}</span><div class="row"><a href="#library">参考資料・オフライン利用</a>　<a href="https://github.com/Xenoah/digital-logic-lab" target="_blank" rel="noopener">GitHub ${icon('out',14)}</a></div></div>`
}
function home(){
 const dest=recent&&!completed.has(recent)?recent:nextMissing([...known])||'progress';
 main.innerHTML=`<section class="banner"><div class="flag">DIGITAL LOGIC LAB</div>
 <h1>論理回路から、<br><span>CPU・GPU</span>をつくる。</h1>
 <p>スイッチの 0 と 1 から、三角形の描画まで。<br>自分で配線し、信号の流れを追いながら学べます。</p>
 <div class="row"><a class="button primary" href="#${dest}">${completed.size===known.size?'成果を確認する':recent||completed.size?'続きから学ぶ':'学習をはじめる'} ${icon('arrow')}</a><a class="button" href="#circuit/free">${icon('wire')}自由に回路を組む</a></div>${Art.hero()}</section>
 <div class="between roadtop"><h2>学習ロードマップ</h2><p>全6章　24レッスン　${Object.keys(tasks).length}実習</p></div>
 <section class="cards" aria-label="章を選ぶ">${chapters.map(([title,desc,color,bg],i)=>{
  const keys=subset(i),n=count(keys);
  return `<a class="panel chapter" href="#${chapterPath(i)}" style="--accent:${color};--wash:${bg}"><div class="illustration"><b>CHAPTER ${num(i+1)}</b><h3>${title}</h3>${Art.symbol(i)}</div><div class="cardbody"><p>${desc}</p><div class="row">${track(n,keys.length)}<span>${n} / ${keys.length}</span>${icon(n===keys.length?'check':'arrow',18)}</div></div></a>`
 }).join('')}</section>
 <div class="between roadtop"><h2>回路プロジェクト</h2><p>部品と配線を編集して、JSONで保存できます。</p></div>
 <div class="row"><a class="button" href="#circuit/adder">${icon('circuit')}4ビット加算器</a><a class="button" href="#circuit/clock">${icon('bolt')}24時間時計</a><a class="button" href="#circuit/free">${icon('file')}JSONを開く・自由制作</a></div>`;
}
const ref=k=>`<a class="refline" target="_blank" rel="noopener noreferrer" href="${refs[k][1]}"><span>${refs[k][0]}<small>${refs[k][2]}</small></span>${icon('out',17)}</a>`;
const crumb=s=>`<div class="crumb"><a href="#home">学習コース</a>${icon('next',14)} ${s}</div>`;
const label=k=>k.startsWith('lesson/')?lessons[paths[k]].title:tasks[k];
const lablink=k=>`<a class="lablink" href="#${k}">${bubble(k)}<small>${sections[k.split('/')[0]].replace('エディタ','実習')}</small>${label(k)}<span class="push">${icon('arrow',17)}</span></a>`;
function lesson(i){
 const l=lessons[i], c=Math.floor(i/4), heading=chapters[c][0], k=l.path;
 const side=chapters.map(([name],j)=>`<details ${c===j?'open':''}><summary>${num(j+1)}　${name}</summary>${lessons.slice(j*4,j*4+4).map(s=>`<a href="#${s.path}" class="${l===s?'active':''}">${bubble(s.path)}${s.title}</a>`).join('')}</details>`).join('');
 main.innerHTML=crumb(heading+icon('next',14)+'第'+(i%4+1)+'節')+`<div class="study"><aside class="sidebar panel">${side}</aside>
 <article class="paper panel">
 <select aria-label="レッスン選択" id="lessonPicker">${lessons.map((s,j)=>`<option value="${j+1}" ${j===i?'selected':''}>${num(j+1)}　${s.title}</option>`).join('')}</select>
 <div class="sectioncap">LESSON ${num(i+1)} / 24</div>
 <h1>${l.title}</h1><p class="lead">${l.goal}</p>
 <h2>${l.section}</h2>${l.body.split('|').map(s=>'<p>'+s+'</p>').join('')}
 <pre>${l.formula.replaceAll('&','&amp;').replaceAll('<','&lt;')}</pre><p>${l.example}</p>
 <div id="experiment" class="experiment"></div>
 <section class="question"><div class="sectioncap">確認問題 <span id="passed">${completed.has(k)?'合格済み':''}</span></div><h3>${l.q}</h3>
 ${l.choices.map((s,j)=>`<button data-answer="${j}">${'ABC'[j]}　${s}</button>`).join('')}<div class="feedback" aria-live="polite"></div></section>
 ${l.lab.length?'<h2>実習で確かめる</h2>'+l.lab.map(lablink).join(''):''}
 ${i>=20?'<a class="lablink" href="#library">'+icon('file')+' SystemVerilogの実装・テストと参考資料 '+icon('arrow')+'</a>':''}
 ${i===6?'<a class="lablink" href="#circuit/adder">4ビット加算器をつくる →</a>':i===9?'<a class="lablink" href="#circuit/clock">24時間時計をつくる →</a>':''}
 <details style="margin-top:20px"><summary>この節の参考資料</summary>${l.sources.map(ref).join('')}</details>
 <div class="continue"><a href="#${i?lessons[i-1].path:'home'}" class="button">${icon('back',15)}${i?'前の節':'コース'}</a><a href="#${lessons[i+1]?.path||'progress'}" class="button primary">${i===23?'進捗を確認':'次の節へ'}${icon('next',15)}</a></div>
 </article></div>`;
 $('#lessonPicker').onchange=e=>location.hash='lesson/'+e.target.value;
 document.querySelectorAll('[data-answer]').forEach(btn=>btn.onclick=()=>{
  const ok=Number(btn.dataset.answer)===l.answer;
  document.querySelectorAll('[data-answer]').forEach(b=>b.className='');
  btn.className=ok?'right':'wrong';
  $('.feedback').className='feedback '+(ok?'success':'retry');
  $('.feedback').textContent=(ok?'正解です。':'もう一度。')+l.why;
  if(ok){
   completed.add(k);save();header('home');$('#passed').textContent='合格済み';
   const a=$('.sidebar .active');a.innerHTML=bubble(k)+l.title
  }
 });
 Experiments.mount($('#experiment'),i);
}
function laboratory(area,id){
 const lab=labs[area];
 if(!lab.tasks.some(t=>t.id===id)&&!(area==='circuit'&&['free','clock','adder'].includes(id)))id=lab.tasks[0].id;
 main.innerHTML=`<div class="between labhead"><h1>${sections[area]}</h1><div class="row" id="related"></div></div><div id="work"></div><div class="continue" id="workNav"></div>`;
 const show=key=>{
  const k=area+'/'+key, idx=paths[k], l=lessons[idx];
  $('#related').innerHTML=l?`${completed.has(k)?'<span style="color:var(--green)">✓ 合格済み</span>':''}<a href="#${l.path}">${icon('book',16)} 解説を読む</a>`:key==='clock'?'<a href="#lesson/10">同期カウンタの解説</a>':key==='adder'?'<a href="#lesson/7">全加算器の解説</a>':'<a href="#lesson/2">ゲートの使い方</a>';
  const chain=[...known],next=chain[chain.indexOf(k)+1];
  $('#workNav').innerHTML=`<a href="#progress" class="button">${icon('chart',16)}実習一覧</a>${l?'<a class="button primary" href="#'+(next||'progress')+'">次へ '+icon('arrow',16)+'</a>':''}`;
  if(l){recent=k;save()}
 };
 const sync=key=>{show(key);history.replaceState(null,'','#'+area+'/'+key)};
 show(id);
 cleanup=lab.mount($('#work'),id,key=>{
  if(!known.has(area+'/'+key))return;
  completed.add(area+'/'+key);save();header(area);show(key);toast('✓　実習に合格　'+completed.size+' / '+known.size);
 },sync);
}
function progress(){
 const checks=[...known].filter(k=>k.startsWith('lesson/'));
 main.innerHTML=`<div class="narrow">${crumb('進捗')}<h1>学習の進捗</h1>
 <div class="panel progressSummary"><div class="between"><h2 style="margin:0">${rate()}%　${completed.size} / ${known.size}</h2><a href="#${nextMissing([...known])||'home'}" class="button primary">${completed.size===known.size?'コースに戻る':'未完了から再開'}</a></div>
 ${track(completed.size,known.size)}<p>確認問題 ${count(checks)} / 24　 実習 ${completed.size-count(checks)} / ${Object.keys(tasks).length}</p>
 <p class="muted">正解した確認問題と、採点で合格した実習を記録します。回路の手本は閲覧用です。手本を閉じて自分で配線し、採点してみましょう。</p>
 <div class="row"><button id="export">進捗を書き出す</button><button id="import">進捗を取り込む</button><input type="file" accept="application/json,.json" id="file" hidden></div>
 <small class="muted">回路の保存・読込は<a href="#circuit/free">回路エディタ</a>から行えます。進捗ファイルには合格記録だけが入ります。取り込むと現在の記録に加わります。</small></div>
 ${chapters.map(([name],i)=>{const items=subset(i);return `<section class="panel"><div class="between"><h3 style="margin:0">${num(i+1)}　${name}</h3><span>${count(items)} / ${items.length}</span></div>${items.map(k=>`<a class="checkrow" href="#${k}">${bubble(k)}<small>${k.startsWith('lesson/')?'確認':k.split('/')[0]==='circuit'?'回路':k.split('/')[0].toUpperCase()}</small>${label(k)}<span class="push">${icon('next',15)}</span></a>`).join('')}</section>`}).join('')}</div>`;
 $('#export').onclick=()=>{
  const a=document.createElement('a');a.download='logic-lab-progress.json';a.href=URL.createObjectURL(new Blob([JSON.stringify({completed:[...completed]})],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
 };
 $('#import').onclick=()=>$('#file').click();
 $('#file').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  try{
   if(f.size>64000)throw Error();
   const keys=JSON.parse(await f.text()).completed;
   if(!Array.isArray(keys)||!keys.every(k=>known.has(k)))throw Error();
   keys.forEach(k=>completed.add(k));save();header('progress');progress();toast('進捗を取り込みました')
  }catch{toast('進捗ファイルを確認してください')}
 }
}
function library(){
 main.innerHTML=`<div class="narrow">${crumb('資料室')}<h1>資料室</h1>
 <h2>実装を読む</h2>
 <p>下のファイルはすべて教材と同梱しています。実装のどこに制約があるかも確かめてください。</p>
 ${[['circuit.js','回路エディタ','理想論理の伝搬、未知値、立ち上がり、課題ごとの検査列。帰還はDFFを通し、時計端子には専用CLKを使います。'],['cpu.js','L8 の命令と制御','全加算器・ALU・制御表を実行器が利用します。PC、記憶、デコードはモデル部品です。エディタで組んだ配線を自動変換する機能はありません。'],['gpu.js','並列演算・描画','式のパーサ、4レーンの実行、番地と画素検査。商用GPUの命令やドライバには対応していません。'],['hdl/l8.sv','SystemVerilog ／ L8 コア','外側に組合せ読み出しのROMとRAM、同期書き込みのRAMを接続。リセットは同期High。OUTはout_validと同じ立ち上がりで取り込みます。'],['hdl/tb_l8.sv','L8 テストベンチ','命令、累計、描画用データの出力を照合。'],['hdl/gpu4.sv','SystemVerilog ／ 4レーン演算器','加算と条件付きXORのRTL。描画部のRTLは別ファイルです。'],['hdl/gpu_raster.sv','SystemVerilog ／ 描画回路','4画素ずつ辺関数を計算し、192語×32ビットのフレームバッファに書き込みます。'],['hdl/tb_gpu_raster.sv','描画回路のテストベンチ','三角形5件で全画素を比較します。'],['hdl/gpu_link.sv','L8と描画回路の接続例','単発の8バイト転送と描画を検証。L8には受信待ちの入力がなく、連続転送には追加の制御が必要です。'],['hdl/tb_gpu4.sv','並列演算テストベンチ','全入力の加算、マスク付き更新、保持などを検査。']].map(([path,name,desc])=>`<a class="refline" href="./${path}" target="_blank" rel="noopener"><span>${name}　<code>${path}</code><small>${desc}</small></span><span class="push">${icon('out',17)}</span></a>`).join('')}
 <details class="panel"><summary>HDLを手元で実行する</summary><p>Icarus Verilogを導入し、展開先のルートで次を実行します。出力先に同名のファイルがないことを確認してください。</p><pre>iverilog -g2012 -s tb_l8 -o l8_test hdl/l8.sv hdl/tb_l8.sv\nvvp l8_test\niverilog -g2012 -s tb_gpu4 -o gpu_test hdl/gpu4.sv hdl/tb_gpu4.sv\nvvp gpu_test\niverilog -g2012 -s tb_gpu_raster -o raster_test hdl/gpu_raster.sv hdl/tb_gpu_raster.sv\nvvp raster_test\niverilog -g2012 -DTEST_LINK -s tb_gpu_link -o link_test hdl/l8.sv hdl/gpu_raster.sv hdl/gpu_link.sv\nvvp link_test</pre></details>
 <h2>オフラインで学ぶ</h2>
 <div class="panel"><p>ZIPをすべて展開し、フォルダ内の <code>index.html</code> をブラウザで開きます。教材本体は外部ライブラリや通信を使いません。参考サイトへ移動する場合は接続が必要です。</p>
 <p>進捗や作業はブラウザと保存場所に依存します。ファイルを直接開くと保存に制限がある場合があります。移動前に「進捗」で合格記録を書き出し、必要な回路は回路エディタで個別にJSON保存してください。</p>
 <div class="row" style="margin-top:12px"><a class="button primary" href="https://github.com/Xenoah/digital-logic-lab/archive/refs/heads/main.zip">${icon('save')}教材とソースのZIP</a><a class="button" href="#progress">進捗を開く</a></div></div>
 <h2>参考資料と一次仕様</h2><p class="muted">本教材のL8、命令形式、描画装置、練習問題は独自設計です。下記の資料は理論や実機仕様を照らし合わせるために使えます。</p>
 ${Object.keys(refs).map(ref).join('')}</div>`
}
function render(){
 cleanup?.();cleanup=undefined;
 const [area,id]=location.hash.slice(1).split('/');
 const isLesson=area==='lesson'&&/^[1-9]\d?$/.test(id)&&Number(id)<=lessons.length;
 const route=Object.hasOwn(sections,area)||area==='progress'?area:'home';
 header(route);
 if(isLesson){recent='lesson/'+id;save();lesson(Number(id)-1)}
 else if(Object.hasOwn(labs,route))laboratory(route,id);
 else if(route==='progress')progress();
 else if(route==='library')library();
 else home();
 document.title=($('#main h1')?.textContent||'デジタル論理回路実習')+' ｜ Logic Lab';
 window.scrollTo(0,0);
}
$('.skip').onclick=e=>{e.preventDefault();main.focus()};
window.addEventListener('hashchange',render);
render();
})();
