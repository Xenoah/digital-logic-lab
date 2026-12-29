// Hand-drawn SVG components. No font or network dependencies.
const Art = (() => {
 const paths = {
 book:'M12 6Q7 2 2 5V20Q7 17 12 21Q17 17 22 20V5Q17 2 12 6V21',
 circuit:'M2 6H7M2 18H7M7 3H12A9 9 0 0 1 12 21H7ZM21 12H23',
 cpu:'M5 5H19V19H5ZM9 9H15V15H9ZM9 2V5M15 2V5M9 19V22M15 19V22M2 9H5M2 15H5M19 9H22M19 15H22',
 gpu:'M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z',
 file:'M4 2H14L20 8V22H4ZM14 2V8H20M8 13H16M8 17H14',
 arrow:'M3 12H21M14 5L21 12 14 19',next:'M9 5L16 12 9 19',back:'M15 5L8 12 15 19',
 check:'M4 12L9 17 20 6',bolt:'M14 2 4 14H11L10 22 20 10H13Z',
 chart:'M4 20V13M12 20V5M20 20V9',out:'M14 4H20V10M20 4L10 14M9 4H4V20H20V15',
 wire:'M7 6H16Q21 6 21 10Q21 14 16 14H8Q3 14 3 18H16M2 4H7V8H2ZM16 16H21V20H16Z',
 save:'M12 2V15M6 9L12 15 18 9M3 15V21H21V15',
 home:'M3 10 12 3 21 10V21H15V14H9V21H3Z',
 menu:'M3 6H21M3 12H21M3 18H21'
 };
 const icon=(name,w=19)=>`<svg aria-hidden="true" width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[name]}"/></svg>`;
 const rep=(n,cb)=>Array.from({length:n},(_,i)=>cb(i)).join('');
 function hero(){
  const tile=(r,y,h,top,left,right,stroke)=>`<g transform="translate(0 ${y})" stroke="${stroke}" stroke-width="1.2" stroke-linejoin="round"><path d="M-${r} 0L0 ${r*.5}v${h}L-${r} ${h}Z" fill="${left}"/><path d="M${r} 0L0 ${r*.5}v${h}L${r} ${h}Z" fill="${right}"/><path d="M-${r} 0L0 -${r*.5}L${r} 0L0 ${r*.5}Z" fill="${top}"/></g>`;
  const wires=rep(2,i=>`<g transform="scale(${i?-1:1} 1)">${rep(2,j=>`<g transform="scale(1 ${j?-1:1})">${rep(8,k=>{
   const x=23+k*15,y=(156-x)*.5,l=32+((k*19+j*7+i*17)%59),p= k%3===0?0:14+(k%4)*6,tail=[35,16,58,42][(k+i+j)%4],c=(k+i+j)%4?'#7799f7':'#17b8b2';
   return `<g stroke="${c}" stroke-width="${k%2?1.35:1.8}"><path fill="none" d="M${x} ${y}l${l} ${l*.5}h${p}l${tail} ${tail*.5}"/><circle cx="${x+l+p+tail}" cy="${y+(l+tail)*.5}" r="3.3" fill="#fff"/></g>`
  })}</g>`)}</g>`);
  const legs=rep(2,i=>`<g transform="scale(${i?-1:1} 1)">${rep(12,k=>`<path d="M${12+k*10} ${59-k*5}l20 10v6l8 4-6 3-8-4v-6l-20-10z" stroke="#5471bb" fill="url(#metal)"/>`)}</g>`);
  return `<svg class="cover" viewBox="0 0 580 342" role="img" aria-label="青い演算チップと基板の配線の立体図">
   <defs>${[['core','#94c7ff','#325bea'],['body','#658fff','#2043cc'],['metal','#f8fcff','#95b5ed'],['case','#fff','#cfdeff'],['die','#3659d1','#122e87']].map(([id,a,b])=>`<linearGradient id="${id}" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join('')}
    <filter id="sh" x="-75%" y="-80%" width="250%" height="260%"><feGaussianBlur stdDeviation="12"/></filter>
   </defs>
   <g transform="translate(294 200)"><path d="M-160 12 0-66 160 12 0 96Z" fill="#4a77d8" opacity=".34" filter="url(#sh)"/>
    <path fill="none" stroke="#afc7ff" d="M-206 0 0-103 206 0 0 103ZM-226 0 0-113 226 0 0 113Z"/>
    ${wires}${legs}
    ${tile(140,-23,18,'url(#case)','#90b6ff','#567de2','#5276d7')}
    ${tile(137,-28,5,'#eef8ff','#1ec6c1','#1494be','#5e8adb')}
    ${tile(132,-44,15,'url(#body)','#3156cf','#152f91','#2944b9')}
    ${rep(2,j=>`<g transform="scale(${j?1:-1} 1)">${rep(18,i=>`<path d="M${6+i*6.9} ${20-i*3.45}v9" stroke="#a0c5ff" stroke-width="2.7"/>`)}</g>`)}
    ${tile(113,-53,8,'url(#case)','#becefb','#7f99ec','white')}
    ${tile(103,-54,1,'#adc6fc','#6990eb','#adc6fc','#7498e9')}
    ${tile(94,-66,12,'url(#die)','#2146be','#112a83','#213fc0')}
    <g transform="translate(0 -66) matrix(1 .5 -1 .5 0 0)">
    ${rep(4,j=>rep(4,i=>`<rect x="${-43+i*22}" y="${-43+j*22}" width="20" height="20" rx="2" fill="${i+j===3?'#49e0db':'url(#core)'}" stroke="#a6cdff" stroke-width=".7"/>`))}
    ${rep(3,i=>`<rect x="${-19+i*13}" y="-19" width="11" height="38" rx="1.5" fill="#d3edff" opacity=".22"/>`)}</g>
    <path d="M-95-66 0-113 95-66 0-19Z" stroke="#c9e5ff" fill="none" stroke-width="1.5"/>
    ${rep(2,j=>`<g transform="scale(${j?1:-1} 1)">${rep(3,i=>`<path d="M${76+i*19} -${86-i*9.5}v-40" stroke="#86abed" stroke-dasharray="3 4"/><circle cx="${76+i*19}" cy="-${126-i*9.5}" r="3" fill="#6f9afa"/>`)}</g>`)}
   </g></svg>`
 }
 function symbol(k) {
  const graphics=[
   '<path d="M3 25H40M3 59H40M88 42H127"/><path fill="white" d="M40 12H59A30 30 0 0 1 59 72H40Z"/><circle cx="9" cy="25" r="5"/><circle cx="9" cy="59" r="5"/><circle fill="currentColor" cx="120" cy="42" r="6"/>',
   '<path d="M17 11V21L48 42M64 11V25L72 31M106 11V23L87 42M65 62V77"/><path fill="white" d="M16 27 51 27 65 39 79 27H114L86 64H44Z"/><text x="65" y="55" fill="currentColor" text-anchor="middle" stroke="none" font-size="17" font-weight="bold">ALU</text>',
   '<path d="M7 22H25V6H49V22H73V6H97V22H123M7 49H34V32H78V49H123M7 76H49V59H97V76H123"/><path d="M49 3V77M97 3V77" stroke-width="1.4" stroke-dasharray="3 4"/>',
   `<g transform="translate(65 42)">${rep(4,n=>`<path transform="rotate(${90*n})" d="M-18 -36V-28M-6 -36V-28M6 -36V-28M18 -36V-28"/>`)}<rect x="-27" y="-27" width="54" height="54" rx="5" fill="white"/><path d="M-15 -15H15V15H-15Z" fill="currentColor" fill-opacity=".22"/></g>`,
   `${rep(6,y=>rep(8,x=>`<rect x="${18+x*12}" y="${6+y*12}" width="10" height="10" stroke="none" fill="currentColor" opacity="${x>3-y*.5&&x<4+y*.6?'.53':'.13'}"/>`))}<path d="M26 68L61 8 102 68Z"/>`,
   '<rect x="10" y="8" width="110" height="68" rx="6" fill="white"/><path d="M10 22H120M21 15H23M30 15H32M39 15H41M47 38L33 49 47 60M83 38L97 49 83 60M71 32L59 66"/>'
  ];
  return `<svg aria-hidden="true" viewBox="0 0 130 84" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${graphics[k]}</svg>`
 }
 return {icon,hero,symbol}
})();
