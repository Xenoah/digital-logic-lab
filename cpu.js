/* L8. Gates, control store, two-pass assembler and rising-edge model.
   This classic script also exports a CommonJS module for regression tests. */
(function (host) {
  'use strict';
  const tasks = [
    {id:'adder', title:'全加算器を8段につなぐ'},
    {id:'alu', title:'ALUの加減算を切り替える'},
    {id:'control', title:'命令と制御信号を結ぶ'},
    {id:'program', title:'1から5までを足す'},
    {id:'link', title:'GPUへデータを送る'}
  ];
  const gates = {
    AND:(a,b)=>a&b, OR:(a,b)=>a|b, XOR:(a,b)=>a^b,
    NAND:(a,b)=>1-(a&b), NOR:(a,b)=>1-(a|b), XNOR:(a,b)=>1-(a^b)
  };
  // ALU controls use a B XOR inv gate and a carry chain of 8 equal slices.
  const faKeys = ['P','G','S','T','C'];
  const gateReference = {P:'XOR',G:'AND',S:'XOR',T:'AND',C:'OR'};
  const aluReference = {invAdd:0,cAdd:0,invSub:1,cSub:1,and:'AND',or:'OR',xor:'XOR'};
  // opcode index, mnemonic, operand class, bus source, write enable, ALU, branch, effect
  const isa = [
    ['NOP','','–','–','–','–','何も書き込まない'],
    ['LDI','n','IMM','A','–','–','A ← n'],
    ['LD','d','RAM','A','–','–','A ← M[d]'],
    ['ST','d','A','RAM','–','–','M[d] ← A'],
    ['ADD','d','ALU','A','ADD','–','A ← A + M[d]'],
    ['SUB','d','ALU','A','SUB','–','A ← A − M[d]'],
    ['AND','d','ALU','A','AND','–','A ← A ∧ M[d]'],
    ['OR','d','ALU','A','OR','–','A ← A ∨ M[d]'],
    ['XOR','d','ALU','A','XOR','–','A ← A ⊕ M[d]'],
    ['JMP','p','IMM','PC','–','常時','PC ← p'],
    ['JZ','p','IMM','PC','–','Z','Z=1 なら PC ← p'],
    ['JC','p','IMM','PC','–','C','C=1 なら PC ← p'],
    ['OUT','','A','OUT','–','–','出力列に A を追加'],
    ['HLT','','–','停止','–','–','停止状態へ移る']
  ];
  const opcodes = Object.fromEntries(isa.map(([op],i)=>[op,i]));
  const controlReference = Object.fromEntries(isa.map(([op,,...fields])=>[op,fields.slice(0,4)]));
  const clone = o => JSON.parse(JSON.stringify(o));
  const reference = () => clone({adder:gateReference,alu:aluReference,control:controlReference});
  const hex = (n,d=2) => n.toString(16).padStart(d,'0').toUpperCase();
  const bits = n => n.toString(2).padStart(8,'0');
  function fullAdder(g,a,b,c) {
    const p=gates[g.P](a,b), gen=gates[g.G](a,b), s=gates[g.S](p,c), t=gates[g.T](p,c);
    return [s,gates[g.C](gen,t)];
  }
  function alu(cfg,op,a,b,trace) {
    const {adder:g,alu:m}=cfg;
    const sub=op==='SUB', arith=op==='ADD'||sub;
    const inv=sub?m.invSub:m.invAdd;
    let r=0,c=sub?m.cSub:m.cAdd;
    for(let i=0;i<8;i++) {
      const x=(a>>i)&1, y=(b>>i)&1, v=gates.XOR(y,inv);
      const [sum,carry]=fullAdder(g,x,v,c);
      const z=arith?sum:gates[m[op.toLowerCase()]](x,y);
      if(trace) trace.push({i,x,y,v,c,sum,carry,z});
      r|=z<<i; c=carry;
    }
    return {r,c:arith?c:null};
  }
  function diagnose(cfg,part) {
    if(part==='adder') {
      for(let i=0;i<8;i++){
        const a=i>>2,b=(i>>1)&1,c=i&1,total=a+b+c;
        const [s,k]=fullAdder(cfg.adder,a,b,c);
        if(s+2*k!==total) return 'A B Cin = '+[a,b,c].join(' ')+' で、Cout S が '+k+s+'。期待値は '+(total>>1)+(total&1)+'。上位ビットが桁上がりです。';
      }
    }
    if(part==='alu'){
      const before=diagnose(cfg,'adder');
      if(before) return '先に全加算器の配線を確認しましょう。'+before;
      const expected={ADD:(a,b)=>a+b,SUB:(a,b)=>a+256-b,AND:(a,b)=>a&b,OR:(a,b)=>a|b,XOR:(a,b)=>a^b};
      for(const [op,fn] of Object.entries(expected)) for(let a=0;a<256;a++) for(let b=0;b<256;b++){
        const expectedFull=fn(a,b),{r,c}=alu(cfg,op,a,b);
        if(r!==(expectedFull&255)||(c!==null && c!==(expectedFull>>8))) {
          return op+' の A='+a+'、B='+b+' で結果は '+r+(c!==null?'、C='+c:'')+'。期待値は '+(expectedFull&255)+(c!==null?'、C='+(expectedFull>>8):'')+'。';
        }
      }
    }
    if(part==='control') {
      for(const [op,word] of Object.entries(controlReference)) for(let i=0;i<4;i++) {
        if(cfg.control[op][i]!==word[i]) return op+' の「'+['バス源','書込先','演算','分岐条件'][i]+'」を見直しましょう。'+isa[opcodes[op]][6]+'。';
      }
    }
    return '';
  }

  // Separate code and data addresses. No eval, implicit truncation or signed literals.
  function assemble(source) {
    const labels=new Map(), data=new Map(), code=[], rom=new Uint16Array(256).fill(opcodes.HLT<<8);
    const init=new Uint8Array(256);
    const fail=(line,msg)=>{throw new Error(line+' 行目 ｜ '+msg)};
    const byte=(s,line)=>{
      if(!/^(?:[0-9]+|0x[0-9a-f]+|0b[01]+)$/i.test(s) || !(Number(s)<=255))
        fail(line,'0〜255 の整数を指定してください（'+s+'）。');
      return Number(s);
    };
    source.split(/\r?\n/).forEach((raw,i)=>{
      const line=i+1;
      let text=raw.split(';')[0].trim().toUpperCase();
      const match=text.match(/^([A-Z_][A-Z0-9_]*)\s*:/);
      if(match) {
        if(labels.has(match[1])) fail(line,'ラベル '+match[1]+' が重複しています。');
        if(code.length>=256) fail(line,'ラベルのアドレスが ROM の範囲外です。');
        labels.set(match[1],code.length);
        text=text.slice(match[0].length).trim();
      }
      if(!text) return;
      const [op,...args]=text.split(/\s+/);
      if(op==='.DATA'){
        if(args.length!==2||match) fail(line,'初期値は別行で .data 番地 値 と書きます。');
        const d=byte(args[0],line);
        if(data.has(d)) fail(line,'同じ RAM 番地に初期値があります。');
        init[d]=byte(args[1],line);
        data.set(d,init[d]);
        return;
      }
      if(!Object.hasOwn(opcodes,op)) fail(line,'命令 '+op+' を認識できません。');
      if(code.length>=256) fail(line,'ROM は 256 語までです。');
      const kind=isa[opcodes[op]][1];
      if(args.length!==Number(!!kind)) fail(line,op+(kind?' には引数が1つ必要です。':' は引数なしです。'));
      code.push({op,arg:args[0],kind,line});
    });
    if(!code.length) throw new Error('命令を1つ以上書いてください。');
    code.forEach(({op,arg,kind,line},i)=>{
      if(kind==='p' && /^[A-Z_]/.test(arg) && !labels.has(arg)) fail(line,'未定義の分岐先 '+arg+' です。');
      const value=!kind?0:kind==='p'&&labels.has(arg)?labels.get(arg):byte(arg,line);
      rom[i]=(opcodes[op]<<8)|value;
    });
    return {rom,init,code};
  }
  function decode(ir){
    const row=isa[ir>>>8];
    if(!row) throw new Error('未定義の命令語 '+hex(ir,4));
    const arg=ir&255;
    return {op:row[0],arg,text:row[0]+(row[1]?' 0x'+hex(arg):'')};
  }
  function create(program,cfg=reference()){
    return {rom:program.rom,ram:program.init.slice(),cfg:clone(cfg),a:0,z:1,c:0,pc:0,ir:0,at:null,word:null,
      phase:'FETCH',ticks:0,retired:0,last:null,out:[],halted:false};
  }
  function tick(m){
    if(m.halted) return m.last;
    const event={phase:m.phase,at:m.phase==='FETCH'?m.pc:m.at,pc:m.pc,a:m.a,z:m.z,c:m.c,
      from:'–',to:'–',op:'–',cond:'–',bus:null,enabled:true,addr:null,trace:[]};
    if(m.phase==='FETCH'){
      m.at=m.pc;
      m.ir=m.rom[m.pc];
      m.pc=(m.pc+1)&255;
      m.phase='DECODE';
      event.note='ROM['+hex(m.at)+'] → IR、PC ← '+hex(m.pc);
    } else if(m.phase==='DECODE'){
      const {op}=decode(m.ir);
      m.word=m.cfg.control[op].slice();
      m.phase='EXEC';
      event.note=op+' を解読して制御語を保持';
    } else {
      const {arg}=decode(m.ir);
      const [from,to,op,cond]=m.word;
      const enabled=cond==='–'||cond==='常時'||(cond==='C' ? m.c===1 : m.z===1);
      Object.assign(event,{from,to,op,cond,enabled});
      let bus=null,carry=null;
      if(from==='IMM') bus=arg;
      if(from==='A') bus=m.a;
      if(from==='RAM'||from==='ALU'){event.addr=arg; event.b=m.ram[arg]}
      if(from==='RAM') bus=event.b;
      if(from==='ALU'){
        if(op==='–') throw new Error('ALU の演算が未接続です。');
        const result=alu(m.cfg,op,m.a,event.b,event.trace);
        bus=result.r; carry=result.c;
      }
      event.bus=bus;
      if(enabled) {
        if(bus===null && !['–','停止'].includes(to)) throw new Error('書込先 '+to+' に渡すバス源が未接続です。');
        if(to==='A'){
          m.a=bus; m.z=Number(bus===0);
          if(carry!==null) m.c=carry;
        }
        if(to==='RAM'){event.addr=arg; event.prev=m.ram[arg]; m.ram[arg]=bus}
        if(to==='PC') m.pc=bus;
        if(to==='OUT') m.out.push(bus);
        if(to==='停止') m.halted=true;
      }
      event.note=!enabled?'条件不成立。書き込みを抑止':to==='–'?'書き込みなし':to==='停止'?'HLT で停止':
        from+' → '+(to==='RAM'?'RAM['+hex(arg)+']':to)+' に '+hex(bus)+' を転送';
      m.retired++;
      m.phase=m.halted?'HALT':'FETCH';
    }
    event.ir=m.ir;
    event.result=m.a;
    m.ticks++;
    m.last=event;
    return event;
  }
  function step(m){
    if(m.halted) return;
    do {tick(m)} while(m.phase!=='FETCH'&&!m.halted);
  }
  function run(m,limit=1024){
    for(let i=0;i<limit&&!m.halted;i++) step(m);
    return m;
  }
  function checkProgram(program,cfg){
    if(program.init[16]!==5) return 'テストの初期値を .data 0x10 5 に戻してください。';
    for(const n of [5,1,2,3,4,6,7,8,9,10]){
      const m=create(program,cfg);
      m.ram[16]=n;
      run(m);
      const target=n*(n+1)/2;
      if(!m.halted) return 'N='+n+' で 1024 命令以内に停止しません。減算後の Z と分岐を確認してください。';
      if(m.ram[17]!==target||m.out.length!==1||m.out[0]!==target)
        return 'N='+n+' の正解は '+target+'。RAM[11h] は '+m.ram[17]+'、OUT は '+(m.out.slice(0,6).join(', ')||'空')+'。累計を保存し、最後に1回だけ出力します。';
    }
    return '';
  }

  const examples={
    probe:['加算と桁上がり',`; FFh + 01h → 00h
.data 0x20 1
LDI 255
ADD 0x20
ST 0x21
OUT
HLT`],
    program:['累計の穴埋め',`.data 0x10 5 ; N
.data 0x11 0 ; 累計
.data 0x12 1 ; 定数

loop: LD 0x11
; ① 残りの数を加える
ST 0x11
LD 0x10
; ② 1 を引く
ST 0x10
JZ finish
JMP loop
finish: LD 0x11
OUT
HLT`],
    solution:['累計の完成例',`.data 0x10 5 ; N
.data 0x11 0 ; 累計
.data 0x12 1 ; 定数

loop: LD 0x11
ADD 0x10
ST 0x11
LD 0x10
SUB 0x12
ST 0x10
JZ finish
JMP loop
finish: LD 0x11
OUT
HLT`],
    link:['三角形の描画命令',`; OUT を8回実行する
LDI 4   ; x0
OUT
LDI 3   ; y0
OUT
LDI 29  ; x1
OUT
LDI 12  ; y1
OUT
LDI 10  ; x2
OUT
LDI 21  ; y2
OUT
LDI 53  ; 前景色
OUT
LDI 8   ; 背景色
OUT
HLT`],
    logic:['マスクとビット反転',`.data 0 0x0F
.data 1 0xFF
LDI 0xA5
AND 0
OUT
XOR 1
OUT
HLT`],
    blank:['新規','; ここから入力\n']
  };
  const prompts={
    adder:['1ビットの設計を8段に複製','5個のゲートを選び、A + B + Cin = 2 × Cout + S を全8行で満たしましょう。合格したセルが L8 の全桁に入ります。',
      'P は A と B の片方だけが 1 のとき 1、G は両方が 1 のとき 1。P と Cin でも同じ半加算器を作り、2つの桁上がりをまとめます。G と T は同時に 1 にならないので、最後の OR は XOR でも動きます。'],
    alu:['同じ加算器で引き算もする','B の各ビットを反転する信号と最下位の Cin、論理演算のゲートを選びます。各演算を A・B の全組み合わせで採点します。',
      'B ⊕ 0 は B のまま、B ⊕ 1 は反転です。A − B = A + (255 − B) + 1 の下位8ビット。最上位からの桁上がりが 1 なら借りなしです。論理演算は各ビットごとに計算し C を保ちます。'],
    control:['デコーダの制御表を完成','命令ごとに8ビットのバス源と書込先を選択。演算器を使うときだけ演算を指定し、PC に書くときだけ分岐条件を選びます。固定行を手掛かりに空欄を埋めましょう。',
      'IMM は IR の下位8ビット。RAM はその番地にあるデータです。ALU には A と RAM の値を直結。ST は A を RAM へ、JZ は Z=1 の場合に限って IMM を PC へ転送します。「–」は未使用を表します。'],
    program:['ループで 1 + 2 + … + N を計算','RAM[10h] の N を1ずつ減らし、累計を RAM[11h] に保存。合計だけを1回 OUT して HLT で停止します。初期値 N=5 の答えは 15（0Fh）。採点では N=1〜10 も試します。',
      '① ADD 0x10 で残りの数を A に加えます。② SUB 0x12 で定数 1 を引きます。ST は Z を変えないので、直後の JZ は減算の結果を判定できます。'],
    link:['OUT 命令を描画装置につなぐ','LDI の値を変えて三角形をデザイン。実行して HLT で止めたら、OUT の末尾8バイトを GPU に送信します。座標は x=0〜31、y=0〜23、色は RGB332 の 0〜255 です。',
      '出力順は x0, y0, x1, y1, x2, y2, 前景色, 背景色。3点は一直線を避け、2色は別の値にします。例として前景色を 224（赤）に変えてみましょう。転送は画面間の手動コピーです。実機のバス調停や DMA は扱いません。']
  };
  const wireNames=['バス源','書込先','演算','分岐条件'];
  const wireOptions=[['–','A','RAM','IMM','ALU'],['–','A','RAM','PC','OUT','停止'],['–','ADD','SUB','AND','OR','XOR'],['–','常時','Z','C']];
  const blanks={
    adder:faKeys,alu:Object.keys(aluReference),
    control:['LD.0','LD.1','ST.0','ST.1','ADD.0','ADD.1','ADD.2','SUB.2','JZ.0','JZ.1','JZ.3','OUT.0','OUT.1']
  };
  const read=(k,fallback)=>{try{return JSON.parse(host.localStorage.getItem('dll.l8.'+k))??fallback}catch{return fallback}};
  const write=(k,data)=>{try{host.localStorage.setItem('dll.l8.'+k,JSON.stringify(data)); return true}catch{return false}};
  // One unsigned word per line, ready for $readmemh in a ROM/RAM wrapper.
  function memoryHex(program,rom) {
    return Array.from(rom?program.rom:program.init,n=>hex(n,rom?4:2)).join('\n')+'\n';
  }
  function adderGraph(d,input) {
    const [a,b,c]=input;
    const gate=(k,x,y)=>!d[k]||x==null||y==null?null:gates[d[k]](x,y);
    const p=gate('P',a,b),g=gate('G',a,b),s=gate('S',p,c),t=gate('T',p,c),out=gate('C',g,t);
    const color=v=>v==null?'#adb9ca':v===1?'#087968':'#415475';
    const wire=(path,v)=>'<path d="'+path+'" stroke="'+color(v)+'" fill="none" stroke-width="'+(v===1?3:2)+'" '+(v==null?'stroke-dasharray="5 4"':'')+'/>';
    const dot=(x,y,v)=>'<circle cx="'+x+'" cy="'+y+'" r="4" fill="'+color(v)+'"/>';
    const text=(x,y,label,v)=>'<text x="'+x+'" y="'+y+'" text-anchor="middle" fill="'+color(v)+'">'+label+'</text>';
    const box=(x,y,k,v)=>'<rect x="'+x+'" y="'+y+'" width="62" height="42" rx="6" stroke="'+color(v)+'" stroke-width="1.5" fill="'+(v===1?'#d8f6ed':'white')+'"/>'+
      text(x+31,y+17,d[k]||'?',v)+text(x+31,y+34,k+'='+(v??'?'),v);
    return '<svg viewBox="0 0 436 212" aria-label="全加算器の信号図" role="img">'+
      text(16,35,'A',a)+text(16,58,'B',b)+text(20,196,'Cin',c)+
      wire('M28 30 H80 M40 30 V116 H80',a)+dot(40,30,a)+
      wire('M28 53 H80 M60 53 V139 H80',b)+dot(60,53,b)+
      wire('M38 191 H191 V53 H208 M191 139 H208',c)+dot(191,139,c)+
      wire('M142 41 H164 V30 H208 M164 41 V116 H208',p)+dot(164,41,p)+
      wire('M142 127 H151 V168 H310',g)+wire('M270 127 H287 V145 H310',t)+
      wire('M270 41 H396',s)+wire('M372 156 H390',out)+
      box(80,20,'P',p)+box(80,106,'G',g)+box(208,20,'S',s)+box(208,106,'T',t)+box(310,135,'C',out)+
      text(410,46,'S',s)+text(412,161,'Cout',out)+'</svg>';
  }
  const codeCell=(value,lit=false)=>'<td class="'+(lit?'cp-accent':'')+'">'+value+'</td>';
  const table=(heads,rows)=>'<div class="cp-table"><table><thead><tr>'+heads.map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+rows.map(s=>'<tr>'+s+'</tr>').join('')+'</tbody></table></div>';
  const btn=(code,text,cls='')=>'<button type="button" class="'+cls+'" data-cpu="'+code+'">'+text+'</button>';
  function selector(k,title,options,value){
    return '<select data-wire="'+k+'" aria-label="'+title+'"><option value="">?</option>'+options.map(o=>'<option'+(o===value?' selected':'')+'>'+o+'</option>').join('')+'</select>';
  }
  function setWire(d,k,v){
    const [a,b]=k.split('.');
    if(b!=null) d[a][b]=v;
    else d[a]=v==='0'||v==='1'?Number(v):v;
  }
  function modulePanel(part,draft) {
    const choices=Object.keys(gates);
    let body='';
    if(part==='adder'){
      body='<div class="cp-split"><div><h4>全加算器の配線</h4><div class="cp-adder">'+faKeys.map((k,i)=>
        '<label><b>'+['P','G','S','T','Cout'][i]+'</b> ← '+selector(k,k+' のゲート',choices,draft[k])+' <code>('+['A, B','A, B','P, Cin','P, Cin','G, T'][i]+')</code></label>').join('')+
        '</div><p>桁 0 の Cin は ALU が設定し、桁 i の Cout が次の桁の Cin になります。</p></div><div><h4>真理値表 <small>左から入力、出力、期待値</small></h4><div data-ui="truth"></div></div></div><div class="cp-split cp-signal"><div data-ui="diagram"></div><div><h4>入力を切り替える</h4><div class="cp-row">'+['A','B','Cin'].map((k,i)=>btn('bit-'+i,k)).join('')+'</div><p>緑は 1、紺は 0、破線は未接続。丸のある接続点だけで分岐し、交差だけの線は別の信号です。最後の C は Cout を表します。</p></div></div>';
    } else if(part==='alu'){
      body='<div class="cp-split"><div><h4>加算器への入力</h4>'+table(['演算','B ⊕ 反転信号','桁 0 の Cin'],['Add','Sub'].map(k=>codeCell(k.toUpperCase())+codeCell(selector('inv'+k,k+' 反転信号',[0,1],draft['inv'+k]))+codeCell(selector('c'+k,k+' 初期キャリー',[0,1],draft['c'+k]))))+'<p>反転信号は B の全桁に共通です。</p></div><div><h4>論理演算の経路</h4>'+table(['命令','A と B を処理するゲート'],['and','or','xor'].map(k=>codeCell(k.toUpperCase())+codeCell(selector(k,k+' のゲート',choices,draft[k]))))+'</div></div>';
    } else {
      body=table(['命令',...wireNames,'動作'],isa.map(([op,,,,,,note])=>codeCell(op)+draft[op].map((o,i)=>{
        const k=op+'.'+i;
        return codeCell(blanks.control.includes(k)?selector(k,op+' '+wireNames[i],wireOptions[i],o):o);
      }).join('')+codeCell(note)));
    }
    return '<div class="cp-module">'+body+'<div class="cp-row">'+btn('install','採点して組み込む','primary')+btn('sample','配線の手本')+btn('retry','もう一度組む')+'</div><div class="cp-feedback" data-ui="grade" role="status">配線中の変更は、合格後に下の CPU に反映されます。</div></div>';
  }
  function truth(d){
    const rows=[];
    for(let i=0;i<8;i++){
      const a=i>>2,b=(i>>1)&1,c=i&1,sum=a+b+c;
      let pair='??';
      if(faKeys.every(k=>d[k])){const [s,k]=fullAdder(d,a,b,c);pair=''+k+s}
      const exp=''+(sum>>1)+(sum&1);
      rows.push(codeCell(a)+codeCell(b)+codeCell(c)+codeCell(pair,pair===exp)+codeCell(exp));
    }
    return table(['A','B','Cin','Cout S','正解'],rows);
  }
  function manual(){
    return '<details class="cp-manual"><summary>命令表とアセンブラの書き方</summary><p>命令語は上位8ビットが命令番号、下位8ビットが引数です。表の番号は16進。n は即値、d はデータ RAM 番地、p は命令 ROM の語番地。M[d] は RAM の値です。引数なしの下位8ビットは 00。</p>'+
      table(['番号','命令','実行時の動作'],isa.map(([op,arg,,,,,note],i)=>codeCell(hex(i))+codeCell(op+' '+arg)+codeCell(note)))+
      '<p>A に書く命令は Z を更新します（結果 0 なら 1）。C は ADD の桁上がり、SUB の「借りなし」で更新し、他の命令では保持します。符号付きオーバーフローの検出はありません。A と PC は8ビットで折り返します。</p>'+
      '<p>1行1命令、セミコロン以降はコメント。整数は 0〜255 で、10進・0x・0b が使えます。分岐先には <code>loop:</code> のように英字または _ で始まる半角英数字と _ のラベルを使えます。大文字と小文字は区別しません。<code>.data 0x10 5</code> は RAM の初期値指定で、命令数に含みません。未使用 RAM は 0、空き ROM は HLT です。</p></details>';
  }
  function editor(part) {
    const program=part==='program';
    const link=part==='link';
    return '<div class="cp-box cp-editor"><div class="cp-row"><h3>アセンブリ</h3><span data-ui="dirty"></span></div>'+
      '<div class="cp-row"><select data-ui="examples" aria-label="プログラム例">'+Object.entries(examples).map(([k,[s]])=>'<option value="'+k+'"'+(k===(link?'link':program?'program':'probe')?' selected':'')+'>'+s+'</option>').join('')+'</select>'+btn('load','例を開く')+btn('undo','元に戻す')+'</div>'+
      '<textarea data-ui="src" aria-label="L8 アセンブリ" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off"></textarea>'+
      '<div class="cp-row">'+btn('assemble','アセンブル')+(program?btn('check','課題を採点','primary'):'')+'</div>'+
      '<div data-ui="result" class="cp-feedback" role="status"></div>'+manual()+
      '<details class="cp-manual"><summary>RTL 用に初期値を保存</summary><p>現在のソースを変換し、1行1語の16進ファイルを出力します。外付けメモリの初期化例は <code>$readmemh("l8-rom.mem", rom);</code> です。ROM は16ビット、RAM は初期状態の8ビット。どちらも256行です。</p><div class="cp-row">'+btn('export-rom','ROM を保存')+btn('export-ram','RAM を保存')+'</div></details></div>';
  }
  function monitor(part){
    return '<div class="cp-box cp-monitor"><div class="cp-row"><h3>実行モニタ</h3><span data-ui="stats"></span></div><div class="cp-row">'+
      btn('clock','1クロック')+btn('step','1命令')+btn('run','▶ 実行','primary')+btn('pause','一時停止')+btn('reset','リセット')+'</div>'+
      '<div data-ui="screen"></div><div data-ui="fault" role="status" class="cp-feedback"></div>'+
      '<div class="cp-outputs"><div><b>OUT</b> <small>10進・直近8バイト</small><div data-ui="out"></div></div>'+
      (part==='link'?btn('send','GPU に送る','primary'):'')+'</div><div data-ui="sent" role="status" class="cp-feedback"></div>'+
      '<details class="cp-detail"><summary>桁ごとの ALU 信号</summary><div data-ui="slice"></div></details>'+
      '<details class="cp-detail"><summary>クロック履歴（直近12回）</summary><div data-ui="history"></div></details></div>';
  }
  function memory(){
    return '<div class="cp-box cp-memory"><div class="cp-row"><h3>メモリ</h3><label>先頭番地 <select data-ui="base">'+Array.from({length:16},(_,i)=>'<option value="'+(i*16)+'">'+hex(i*16)+'h</option>').join('')+'</select></label><label><input type="checkbox" data-ui="follow" checked> 自動追跡</label></div>'+
      '<p>左右は独立した記憶域です。ROM は現在の命令、RAM は直前に使用した番地を追跡。値・番地は16進です。</p><div class="cp-split"><div data-ui="rom"></div><div data-ui="ram"></div></div></div>';
  }
  function screen(m) {
    const e=m.last;
    const reg=(title,val,hint)=>'<div><span>'+title+'</span><strong>'+val+'</strong><small>'+hint+'</small></div>';
    const phase=e?.phase;
    const active=phase==='EXEC';
    const ctrl=phase==='DECODE'||active?m.word:null;
    const target=active&&e.to==='RAM'?'M['+hex(e.addr)+']':active?e.to:'–';
    const source=active&&e.from==='RAM'?'M['+hex(e.addr)+']':active?e.from:'–';
    const bus=active&&e.bus!==null;
    return '<div class="cp-display"><div class="cp-phases">'+['FETCH','DECODE','EXEC','HALT'].map(p=>'<span class="'+(p===m.phase?'cp-next':'')+'">'+p+'</span>').join('')+'</div>'+
      '<div class="cp-regs">'+reg('PC',hex(m.pc),'次の番地')+reg('IR',hex(m.ir,4),e?decode(m.ir).text:'未取得')+reg('A',hex(m.a),bits(m.a))+reg('Z',m.z,'ゼロ')+reg('C',m.c,'桁上げ')+'</div>'+
      '<div class="cp-bus '+(bus?'cp-driven':'')+'"><span>'+source+'</span><div><small>データバス</small><b>'+(bus?hex(e.bus)+'h':'–')+'</b></div><span>'+(active&&!e.enabled?'抑止':target)+'</span></div>'+
      '<div class="cp-note">'+(e?'直前の '+phase+' ｜ '+e.note:'初期状態 ｜ 先頭番地 00h から開始')+'</div>'+
      (active&&e.op!=='–'?'<div class="cp-note">ALU　'+hex(e.a)+' '+e.op+' '+hex(e.b)+' → '+hex(e.bus)+'</div>':'')+
      '</div><p class="cp-ctrl"><b>制御語</b>　'+(ctrl?ctrl.map((s,i)=>wireNames[i]+' '+s).join('　'):'–')+'</p>'+
      '<p>上段の点灯は次の状態。レジスタは更新後、バスは直前のクロックの値です。値は16進、A の下段は2進。FETCH では命令専用の16ビット経路を使います。</p>';
  }
  function renderTrace(e){
    if(!e?.trace.length) return '<p>ADD・SUB・AND・OR・XOR の EXEC 直後に表示します。</p>';
    const arith=e.op==='ADD'||e.op==='SUB';
    return table(arith?['桁','A','B','B′','Cin','S','Cout']:['桁','A','B',e.op],e.trace.map(t=>
      (arith?[t.i,t.x,t.y,t.v,t.c,t.sum,t.carry]:[t.i,t.x,t.y,t.z]).map(v=>codeCell(v)).join('')))+
      '<p>桁 0 は最下位です。'+(arith?'B′ は反転制御後の入力。上から下に桁上がりが伝わります。':'各桁を独立に処理し、C は保持します。')+'</p>';
  }
  function renderMemory(m,program,pcBase,dataBase,addr,ui){
    const rom=[],ram=[];
    for(let i=0;i<16;i++){
      const p=pcBase+i,d=dataBase+i,hit=(m.at??0)===p;
      rom.push([hex(p),hex(m.rom[p],4),decode(m.rom[p]).text,program.code[p]?.line??'–'].map(v=>codeCell(v,hit)).join(''));
      ram.push([hex(d),hex(m.ram[d]),bits(m.ram[d]),m.ram[d]].map(v=>codeCell(v,d===addr)).join(''));
    }
    ui('rom').innerHTML='<h4>命令 ROM　256 × 16 bit</h4>'+table(['番地','命令語','命令','行'],rom);
    ui('ram').innerHTML='<h4>データ RAM　256 × 8 bit</h4>'+table(['番地','値','2進','10進'],ram);
  }
  function sampleTable(part){
    if(part==='adder') return 'P = XOR、G = AND、S = XOR、T = AND、Cout = OR';
    if(part==='alu') return 'ADD の反転と Cin は 0, 0。SUB は 1, 1。論理演算は命令と同名のゲート。';
    return table(['命令',...wireNames],Object.entries(controlReference).map(([op,fields])=>[op,...fields].map(v=>codeCell(v)).join('')));
  }
  function mount(root,requested,done=()=>{},notify=()=>{}){
    let part=tasks.some(t=>t.id===requested)?requested:'adder';
    const cfg=reference(),draft=reference(),installed=new Set();
    const sources={},previous={},inputBits=[1,1,0];
    function drawAdder(){
      if(part!=='adder')return;
      ui('truth').innerHTML=truth(draft.adder);
      ui('diagram').innerHTML=adderGraph(draft.adder,inputBits);
      const idx=inputBits[0]*4+inputBits[1]*2+inputBits[2];
      ui('truth').querySelectorAll('tbody tr')[idx].classList.add('cp-current');
      for(let i=0;i<3;i++) {
        const b=action('bit-'+i);
        b.textContent=['A','B','Cin'][i]+' = '+inputBits[i];
        b.setAttribute('aria-pressed',String(inputBits[i]===1));
      }
    }
    for(const p of ['adder','alu','control']){
      const saved=read('built.'+p,null);
      const test=reference();
      if(saved){
        try {
          // Restore only the wire values that the editor can produce.
          for(const k of blanks[p]){
            const [field,idx]=k.split('.');
            const val=idx!=null?saved[field][idx]:saved[field];
            const allowed=idx!=null?wireOptions[idx]:/^(inv|cA|cS)/.test(k)?[0,1]:Object.keys(gates);
            if(!allowed.includes(val)) throw Error();
            setWire(test[p],k,val);
          }
          if(!diagnose(test,p)){
            cfg[p]=clone(test[p]); draft[p]=clone(test[p]); installed.add(p);
          }
        } catch { /* An invalid saved module is replaced with the reference circuit. */ }
      }
      if(!installed.has(p)) for(const k of blanks[p]) setWire(draft[p],k,'');
    }
    for(const k of ['probe','program','link']){
      const saved=read('source.'+k,null);
      sources[k]=typeof saved==='string'?saved:examples[k][1];
    }
    let timer=null,m,program,history=[],loaded=null,addr=null,key;
    const ui=n=>root.querySelector('[data-ui="'+n+'"]');
    const action=n=>root.querySelector('[data-cpu="'+n+'"]');
    const note=(id,message,type='')=>{
      const t=ui(id);
      t.textContent=message;
      t.className='cp-feedback '+type;
    };
    function refresh(){
      ui('screen').innerHTML=screen(m);
      ui('stats').textContent=m.ticks+' クロック ・ '+m.retired+' 命令';
      ui('out').textContent=m.out.length?m.out.slice(-8).join('  '):'–';
      ui('slice').innerHTML=renderTrace(m.last);
      ui('history').innerHTML=history.length?table(['↑','状態','番地','A','Z','C','バス'],history.map(r=>r.map(v=>codeCell(v)).join(''))):'<p>クロックを進めてください。</p>';
      const follow=ui('follow').checked;
      const base=Number(ui('base').value);
      renderMemory(m,program,follow?(m.at??0)&240:base,follow?(addr??0)&240:base,addr,ui);
      const dirty=loaded!==ui('src').value;
      ui('dirty').textContent=dirty?'未反映':'反映済み';
      action('undo').disabled=previous[key]==null;
      action('pause').disabled=!timer;
      for(const a of ['run','clock','step']) action(a).disabled=!!timer||(!dirty&&m.halted);
      for(const a of ['load','undo','assemble','check','send','install']) {
        if(action(a)) action(a).disabled=!!timer||(a==='undo'&&previous[key]==null);
      }
      ui('src').readOnly=!!timer;
    }
    function pause(){
      clearInterval(timer);timer=null;
    }
    function boot(){
      pause();
      loaded=null;
      note('fault','');note('sent','');
      const text=ui('src').value;
      try{
        program=assemble(text);
        loaded=text;
        note('result',program.code.length+' 語を ROM に配置。初期状態に戻しました。','cp-ok');
      }catch(error) {
        program=assemble('HLT');
        note('result',error.message+' ROM を HLT で待機させました。','cp-err');
      }
      m=create(program,cfg); history=[];addr=program.init.findIndex(v=>v!==0);
      if(addr===-1) addr=null;
      refresh();return loaded!==null;
    }
    function advance(clock=false){
      do{
        const e=tick(m);
        if(e.addr!==null) addr=e.addr;
        history.unshift([m.ticks,e.phase,hex(e.at),hex(m.a),m.z,m.c,e.bus===null?'–':hex(e.bus)]);
        if(history.length>12) history.pop();
      }while(!clock&&!m.halted&&m.phase!=='FETCH');
    }
    function play(mode){
      if(loaded!==ui('src').value&&!boot()) return;
      if(m.halted) return;
      note('fault','');
      if(mode!=='run') {advance(mode==='clock');refresh();return}
      let budget=1024;
      timer=setInterval(()=>{
        advance();
        if(m.halted) pause();
        else if(!--budget){pause();note('fault','1024 命令で自動停止。続けるには実行を押してください。','cp-err')}
        refresh();
      },85);
      refresh();
    }
    function saveSource(){
      sources[key]=ui('src').value;
      if(!write('source.'+key,sources[key])) ui('storage').textContent='この環境では保存できません。';
    }
    function setup(){
      pause();
      key=blanks[part]?'probe':part;
      const [title,prompt,hint]=prompts[part];
      root.innerHTML='<div class="cp-lab"><nav aria-label="CPU 実習" class="cp-tabs">'+tasks.map(({id,title},i)=>
        '<button type="button" data-cpu="tab-'+id+'" aria-pressed="'+(id===part)+'"><span>0'+(i+1)+'</span>'+title+'</button>').join('')+'</nav>'+
        '<section class="cp-box cp-task"><h3>'+title+'</h3><p>'+prompt+'</p><details><summary>ヒントを見る</summary><p>'+hint+'</p></details>'+
        (blanks[part]?modulePanel(part,draft[part])+'<div data-ui="sample" class="cp-sample" hidden>'+sampleTable(part)+'</div>':'')+
        '</section><div class="cp-model"><strong>L8</strong>　8ビット CPU　<span data-ui="status"></span><small data-ui="storage"></small></div>'+
        '<div class="cp-workspace">'+editor(part)+monitor(part)+'</div>'+memory()+
        '<div class="cp-box cp-limits"><h3>この CPU で確かめられること</h3><p>独自の命令セットを持つアキュムレータ方式です。FETCH で IR ← ROM[PC] と PC ← PC + 1、DECODE で制御表から制御語を保持、EXEC でデータを転送します。実行中の命令は次の「1命令」で最後まで進みます。HLT も含め各命令3クロックです。</p>'+
        '<p>組み込む前の各部は手本の回路で動きます。全加算器・ALU は1ビットのゲート演算を接続。バスは多重選択、制御は表引き、PC の増分・レジスタ・メモリは機能モデルです。各状態の更新を立上り1回として扱います。遅延・配線競合・キャッシュ・割込みは対象外です。</p>'+
        '<p>ソースと合格した配線はこのブラウザに保存します。アセンブル、課題切替、配線の組み込みでレジスタと RAM は初期化されます。</p></div></div>';
      ui('src').value=sources[key];
      drawAdder();
      status();
      boot();
    }
    function status(){
      ui('status').textContent='自作 '+installed.size+' / 3　'+['adder','alu','control'].map((k,i)=>['全加算器','ALU','制御'][i]+(installed.has(k)?' ✓':'（手本）')).join('　');
    }
    function install(){
      if([...root.querySelectorAll('[data-wire]')].some(el=>el.value==='')){
        note('grade','「?」が付いた端子をすべて接続してください。','cp-err');return;
      }
      const err=diagnose({...cfg,[part]:draft[part]},part);
      if(err) {note('grade',err,'cp-err');return}
      cfg[part]=clone(draft[part]);
      installed.add(part);
      if(!write('built.'+part,cfg[part])) ui('storage').textContent='この環境では保存できません。';
      status();boot();
      note('grade',{adder:'全8入力が一致。選んだゲート構成を8桁すべてに反映しました。',alu:'5演算 × 65,536 組が一致。桁上がりも正しく、ALU を反映しました。',control:'14命令の制御語が一致。実行用のデコーダに反映しました。'}[part]+' 下の実行モニタで1命令ずつ確認できます。','cp-ok');
      done(part);
    }
    function check(){
      if(!boot()) return;
      const err=checkProgram(program,cfg);
      if(err){note('result',err,'cp-err'); return}
      for(let i=0;i<1024&&!m.halted;i++) advance();
      refresh();
      note('result','N=1〜10 の全10件で保存値・出力・停止が一致しました。N=5 の実行結果を表示中です。','cp-ok');
      done('program');
    }
    function send(){
      if(loaded!==ui('src').value||!m.halted||m.out.length<8){
        note('sent','最新のソースを実行し、OUT を8回以上出して HLT で停止してください。','cp-err');return;
      }
      if(!host.GPU?.receive){note('sent','GPU モジュールを読み込めませんでした。','cp-err'); return}
      const packet=m.out.slice(-8);
      if(!host.GPU.receive(packet)){
        note('sent','座標の範囲、3点が一直線上にないこと、前景色と背景色が異なることを確認してください。','cp-err');return;
      }
      note('sent','8バイトを渡しました。 ','cp-ok');
      const a=document.createElement('a');
      a.href='#gpu/transfer';a.textContent='GPU で描画する →';ui('sent').append(a);
      done('link');
    }
    function click(ev){
      const b=ev.target.closest('[data-cpu]');
      if(!b||b.disabled) return;
      const name=b.dataset.cpu;
      if(name.startsWith('tab-')){
        const next=name.slice(4);if(next===part)return;
        part=next;setup();notify(part);return;
      }
      if(name.startsWith('bit-')){
        inputBits[Number(name.slice(4))]^=1;drawAdder();return;
      }
      if(name.startsWith('export-')){
        const rom=name==='export-rom';
        let content;
        try{ content=memoryHex(assemble(ui('src').value),rom) }
        catch(error){note('result',error.message,'cp-err');return}
        const file=document.createElement('a');
        file.href=URL.createObjectURL(new Blob([content],{type:'text/plain'}));
        file.download='l8-'+(rom?'rom':'ram')+'.mem';
        root.append(file);file.click();file.remove();
        setTimeout(()=>URL.revokeObjectURL(file.href),5000);
        return;
      }
      switch(name){
        case 'install': install();break;
        case 'retry':
          for(const k of blanks[part]) setWire(draft[part],k,'');
          root.querySelectorAll('[data-wire]').forEach(el=>{el.value=''});
          drawAdder();
          ui('sample').hidden=true;action('sample').textContent='配線の手本';
          note('grade','解答欄を空にしました。組み込み済みの配線は保持します。');
          break;
        case 'sample':
          ui('sample').hidden=!ui('sample').hidden;
          b.textContent=ui('sample').hidden?'配線の手本':'手本を閉じる';break;
        case 'assemble':case 'reset':boot();break;
        case 'clock':case 'step':case 'run':play(name);break;
        case 'pause':pause();refresh();break;
        case 'check':check();break;
        case 'send':send();break;
        case 'load':case 'undo':{
          const target=name==='load'?examples[ui('examples').value][1]:previous[key];
          previous[key]=ui('src').value;ui('src').value=target;
          saveSource();boot();break;
        }
      }
    }
    function change(ev){
      const el=ev.target;
      if(el===ui('base')){ui('follow').checked=false;refresh()}
      else if(el===ui('follow')) refresh();
      else if(el.dataset.wire){
        setWire(draft[part],el.dataset.wire,el.value);
        drawAdder();
        note('grade','配線を変更しました。採点して組み込むと CPU が初期化されます。');
      }
    }
    function input(ev){
      if(ev.target!==ui('src')) return;
      saveSource();note('result','実行時に自動でアセンブルします。');note('sent','');
      refresh();
    }
    setup();
    root.addEventListener('click',click);
    root.addEventListener('change',change);
    root.addEventListener('input',input);
    return ()=>{pause();root.removeEventListener('click',click);root.removeEventListener('change',change);root.removeEventListener('input',input)};
  }
  const API={mount,tasks,isa,reference,assemble,decode,create,tick,step,run,fullAdder,alu,diagnose,examples,checkProgram,memoryHex};
  if(typeof module!=='undefined'&&module.exports) module.exports=API;
  else host.CPU=API;
})(typeof window!=='undefined'?window:globalThis);
