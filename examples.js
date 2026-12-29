// Editable examples. Each call builds independent nodes in the editor's netlist format.
(function (global) {
  'use strict';
  function project() {
    const nodes=[];
    function add(t,name,x,y,i=[],v=0) {
      const id=nodes.length;
      nodes.push({id,t,name,x,y,i,v});
      return id;
    }
    return {nodes,add};
  }
  function adder() {
    const {nodes,add}=project();
    let carry=add('IN','Ci',216,36);
    for(let k=0;k<4;k++) {
      // Each two-row band is a pair of half adders and a carry OR.
      const y=126+194*k;
      const a=add('IN','A'+k,36,y,[],(7>>k)&1);
      const b=add('IN','B'+k,36,y+90,[],(5>>k)&1);
      const p=add('XOR','XOR P'+k,216,y,[a,b]);
      const g=add('AND','AND G'+k,216,y+90,[a,b]);
      const sum=add('XOR','XOR S'+k,424,y,[p,carry]);
      const t=add('AND','AND T'+k,424,y+90,[p,carry]);
      carry=add('OR','OR C'+(k+1),632,y+90,[g,t]);
      add('OUT','S'+k,812,y,[sum]);
    }
    add('OUT','Co',812,126+194*3+90,[carry]);
    return nodes;
  }
  function clock() {
    const {nodes,add}=project();
    const run=add('IN','RUN',36,42,[],1);
    const clk=add('CLK','CLK',36,180);
    // Carry enables are combinational. The CLK wire fans out to all three registers.
    const seconds=add('MOD60','秒',248,56,[run,clk],55);
    const minutes=add('MOD60','分',460,56,[seconds,clk],59);
    add('MOD24','時',700,56,[minutes,clk],23);
    return nodes;
  }
  const examples={
    adder:{
      title:'4ビット加算器',
      desc:'上から桁 0・1・2・3 の順です。各桁で P = A XOR B、G = A AND B を作り、桁上がり入力 C と合わせて S = P XOR C、T = P AND C を求めます。G OR T を次の桁の C へ接続。最初の C は Ci です。初期値は 7 + 5 + 0。Co, S3, S2, S1, S0 の順に読むと 01100（12）です。A3 を 1 にして 15 + 5 の繰り上がりも試しましょう。',
      build:adder
    },
    clock:{
      title:'24時間デジタル時計',
      desc:'左から秒・分に MOD60、時に MOD24 を置き、3つの C に共通の CLK を接続します。RUN を秒の EN へ、秒の CO を分の EN へ、分の CO を時の EN へ。CO は EN が 1 で最終値のときだけ 1 です。立ち上がり1回を1秒とし、23時59分55秒から5回で午前0時になります。RUN を 0 にすると停止します。実時間を測る時計ではありません。',
      build:clock
    }
  };
  global.CircuitExamples=examples;
  if(typeof module!=='undefined'&&module.exports) module.exports=examples;
})(globalThis);
