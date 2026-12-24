const A=JSON.parse(document.getElementById("payload").textContent),F=A.frames,B=A.blocks,G=A.goals,historyItems=A.history||[],$=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let cloud=false,cloudRows=[],rays=[];
const showing=()=>!code||cloud&&!cam().flat;
const nowProof=(g,p)=>g.proof?.filter(r=>r.paths.includes(p)&&(r.at==null||r.at<=frame().index))||[];
// Explicit membership can connect a cloud to a path outside its directory.
const records=new Map([...historyItems,...G].map(g=>[String(g.id),g]));
const members=new Map(B.map(b=>[b,[...new Set((b.goals||[]).map(id=>records.get(String(id))).filter(Boolean))]]));
const pathCache=new Map();
function cloudsFor(p){
 return has(p)?ordered.filter(b=>visiblePaths(b).includes(p)):[]
}
function visiblePaths(o){
 if(!o)return [];
 if(o.files){
  let hit=pathCache.get(o);
  if(hit?.time!==time){
   const ps=new Set(o.files);
   for(const g of members.get(o)||[])for(const p of visiblePaths(g))if(has(p))ps.add(p);
   hit={time,paths:[...ps]};pathCache.set(o,hit)
  }
  return hit.paths
 }
 if(!o.proof)return items(o);
 return o.paths.filter(p=>nowProof(o,p).length)
}
function trace(o,p){
 const exact=o.files&&A.custom&&o.paths.includes(p);
 const refs=o.files?members.get(o)||[]:[o];
 const proof=refs.flatMap(g=>nowProof(g,p).map(r=>({...r,direct:g.kind.startsWith('提交推断')&&r.source==='Git'})));
 const strong=proof.filter(r=>r.rank===3||r.direct);
 const tokens=new Set(proof.map(r=>r.sha||r.source));
 if(exact)tokens.add('主线逐文件映射');
 const n=Math.max(1,tokens.size);
 const rank=strong.length?3:exact?2:1;
 const via=o.files?refs.filter(g=>nowProof(g,p).length||(!g.proof&&items(g).includes(p))).map(g=>g.id):[];
 const note=(rank===3?'提交路径':exact?'能力映射':o.files&&o.files.includes(p)?'目录范围待核':'待核')+(via.length?' · 经 '+via.join('、'):'')+' · '+n+' 项 · '+
  ([...tokens].map(s=>s.slice(0,10)).join(' / ')||'目录或旧版线索');
 return {rank,n,note}
}
function planClouds(){
 cloudRows=[];rays=[];$('pages').hidden=true;
 if(!showing())return;
 const goal=selected&&!selected.files?selected:null;
 const shown=new Set(objects.filter(f=>f.active).map(f=>f.p));
 const chosen=new Set(focusPath?[focusPath]:visiblePaths(selected));
 const limit=W<540?8:12;
 let blocks=ordered.slice();
 const reverse=focusPath?cloudsFor(focusPath):[];
 if(goal&&[...chosen].some(p=>shown.has(p)&&!blocks.some(b=>visiblePaths(b).includes(p))))blocks.push(goal);
 const pages=Math.max(1,Math.ceil(blocks.length/limit));
 const ix=expanded?blocks.indexOf(expanded):blocks.findIndex(b=>b===selected||((goal||focusPath)&&visiblePaths(b).some(p=>chosen.has(p)&&shown.has(p))));
 const page=Math.min(pages-1,manualPage??(ix<0?0:Math.floor(ix/limit)));
 $('pages').hidden=pages<2;$('pages').textContent=(page+1)+'/'+pages+' ›';
 $('pages').onclick=()=>{manualPage=(page+1)%pages;paint()};
 blocks=blocks.slice(page*limit,(page+1)*limit);
 // Keep the ordinary page as context, including every matching cloud exactly once.
 if(goal)blocks=[...new Set([...blocks,...B.filter(b=>entryFor.get(goal)?.matches.has(b.id))])];
 if(focusPath)blocks=[...new Set([...blocks,...reverse])];
 const n=blocks.length;
 for(let i=0;i<n;i++){
  const b=blocks[i],files=visiblePaths(b).filter(p=>shown.has(p));
  const matched=files.filter(p=>chosen.has(p)&&(b!==goal||!B.some(other=>visiblePaths(other).includes(p))));
  const active=focusPath?matched.length>0:goal?matched.length>0||entryFor.get(goal)?.matches.has(b.id):selected===b;
  const row={b,files,matched,active};cloudRows.push(row);
  if(code&&active&&!goal)for(const p of matched)rays.push({row,p,...trace(b,p)})
 }
 if(code&&goal){
  const origin=cloudRows.find(r=>r.b===expanded)||cloudRows.find(r=>r.b===goal)||cloudRows.find(r=>r.active);
  if(origin)for(const p of chosen)if(shown.has(p))rays.push({row:origin,p,...trace(goal,p)})
 }
 rays.sort((a,b)=>b.rank-a.rank||b.n-a.n||a.p.localeCompare(b.p));
 const total=rays.length;if(!focusPath)rays.length=Math.min(total,W<600?8:18);
 cloudHint=cam().zoom<1.6?'点云看概要 · 放大至 160% 看需求': '点水珠查账本 · Shift 拖动平移';
 if(code&&focusPath)cloudHint=!shown.has(focusPath)?'当前筛选隐藏了该文件':total?'关联 '+total+' 朵云 · 详情查证据':'此帧未找到关联云';
 else if(code&&total)cloudHint+=' · 关联 '+rays.length+'/'+total;

}
// Cloud geometry is fixed in repository space. Use all slots, including historical vacancies.
const cloudCache=new Map;
// Layout uses the home camera only once. Every subsequent view projects the same xyz.
function skyGeometry(slots){
 const key=+narrow();
 if(cloudCache.has(key))return cloudCache.get(key);
 const fixed=new Map,placed=[];
 const candidates=ordered.map(b=>{
  const coords=b.files.map(p=>slots.get(p)).filter(Boolean);
  if(!coords.length)return {b,x:0,y:0,u:0,v:0,r:cloudRadius(b)};
  const centre=k=>coords.reduce((a,n)=>a+n[k],0)/coords.length;
  const x=centre('x'),y=centre('y');
  return {b,x,y,u:x*.961+y*.276,v:y*.961-x*.276,r:cloudRadius(b)}
 }).filter(Boolean);
 const sorted=candidates.slice().sort((a,b)=>a.u-b.u);
 for(const c of candidates){
  const {b,r}=c,span=key?310:505;
  const aim=.57*c.u+.43*span*(2*sorted.indexOf(c)/Math.max(1,sorted.length-1)-(sorted.length===1?0:1));
  let best,cost=Infinity;
  for(let i=0;i<420;i++){
   const u=clamp(aim+((i%35)-17)*31,-span,span);
   const v=clamp(c.v+((Math.floor(i/35)%3)-1)*129,key?-330:-250,key?330:250);
   const z=clamp((v*.505+182+Math.floor(i/105)*69)/.863,178,520);
   const top=v*.505-z*.863;
   let score=(aim-u)**2+.43*(v-c.v)**2+.5*(top+256)**2+10*Math.max(0,top+166)**2;
   for(const n of placed){
    const du=u-n.u,dv=v-n.v;
    const sep=Math.hypot(du/(r+n.r+100),(top-n.top)/145);
    const real=Math.hypot(du,dv,(z-n.z)*1.6)/(r+n.r+46);
    const side=Math.hypot(dv/(r+n.r+16),(-du*.54-(z-n.z)*.84)/97);
    const rot=Math.hypot((du*.7-dv*.72)/(r+n.r+26),((dv*.7+du*.72)*.56-(z-n.z)*.83)/108);
    score+=185000*Math.max(0,1-rot)**2;
    score+=1.6e6*Math.max(0,1-sep)**2+280000*Math.max(0,1-real)**2+26000*Math.max(0,1-side)**2
   }
   if(score<cost){cost=score;best={u,v,top,z,r,x:u*.961-v*.276,y:u*.276+v*.961}}
  }
  fixed.set(b,best);placed.push(best)
 }
 cloudCache.set(key,fixed);return fixed
}
// A smooth union of projected density fields. One light ramp for the whole cloud.
const mistCache=new Map;
function mist(n){
 const b=n.puff.b,active=n.puff.active;
 const dim=rapid||pointers.size?84:192;
 const key=[Math.round(cos*100),Math.round(sin*100),Math.round(tilt*100),active,dim].join('/');
 const old=mistCache.get(b);if(old?.key===key)return old;
 const test=b.category==='test',support=b.category==='support';
 const stretch=test?.86:support?1.07:1,thick=test?.87:support?.72:1;
 const seed=(ordered.indexOf(b)+1)*1.76;
 const lobes=[[0,0,-.065,.87,.24],[-.72,.04,-.035,.40,.15],[.72,-.05,-.07,.44,.15],
 [-.47,-.05,.074,.39,.225],[.34,.03,.113,.405,.24],[-.08+.19*Math.sin(seed),-.07,.185,.384,.315],
 [.12,.28,-.07,.51,.15],[-.93,-.09,-.086,.27,.09],[.99,.06,-.11,.31,.084]];
 const grid=new Float32Array(4096);
 let salt=1399+ordered.indexOf(b);
 for(let i=0;i<grid.length;i++){salt=(Math.imul(salt,1664525)+1013904223)>>>0;grid[i]=salt/2147483648-1}
 function noise(x,y){
  const i=Math.floor(x),j=Math.floor(y),a=(i&63)+64*(j&63),b=((i+1)&63)+64*(j&63);
  let u=x-i,v=y-j;u=u*u*(3-2*u);v=v*v*(3-2*v);
  return (grid[a]*(1-u)+grid[b]*u)*(1-v)+(grid[(a+64)&4095]*(1-u)+grid[(b+64)&4095]*u)*v
 }
 const parts=lobes.map(([u,v,z,a,h],i)=>{
  const dx=u*stretch,dy=v+.09*Math.sin(seed+i*1.6);
  const px=dx*cos-dy*sin,py=(dx*sin+dy*cos)*tilt-(z+.033*Math.sin(seed+i))*thick*lift;
  const rx=a*stretch,ry=Math.hypot(a*stretch*tilt,h*thick*lift);
  return [px,py,1/rx**2,1/ry**2,Math.min(rx,ry)]
 });
 const tile=old?.tile||document.createElement('canvas');
 const sample=192/dim;
 if(tile.width!==dim)tile.width=tile.height=dim;
 const g=tile.getContext('2d'),im=g.createImageData(dim,dim),data=im.data;
 let top=dim,bot=0,left=dim,right=0;
 const a=active?[118,116,157]:[69,117,143],light=active?[246,241,253]:[240,251,251];
 for(let iy=0;iy<dim;iy++){
  const y=((iy+.5)*sample-96)/60;
  for(let ix=0;ix<dim;ix++){
   const x=((ix+.5)*sample-96)/60;
   let d=-2;
   for(let i=0;i<parts.length;i++){
    const t=parts[i],dx=x-t[0],dy=y-t[1],f=(1-Math.sqrt(dx*dx*t[2]+dy*dy*t[3]))*t[4];
    const k=Math.max(0,.092-Math.abs(d-f));d=Math.max(d,f)+k*k/.368
   }
   if(d<-.145)continue;
   const wave=noise(x*4,y*6)+.43*noise(11*x,13*y)+.22*noise(23*x,21*y);
   d+=wave*.038;
   const edge=clamp((d+.068)/.159,0,1),density=edge*edge*(3-2*edge);
   if(density<.015)continue;
   const diffuse=clamp(.56-y*(1.04-.49*tilt)-x*.09+wave*.042+.18*d,.06,1);
   const alpha=density*(.64+.31*clamp(3*d+.18,0,1));
   const j=(iy*dim+ix)*4;
   for(let k=0;k<3;k++)data[j+k]=a[k]+(light[k]-a[k])*diffuse;
   data[j+3]=255*alpha;
   if(alpha>.16){top=Math.min(top,iy);bot=Math.max(bot,iy);left=Math.min(left,ix);right=Math.max(right,ix)}
  }
 }
 g.putImageData(im,0,0);
 const item={tile,key,top:top*sample,bot:bot*sample,left:left*sample,right:right*sample};mistCache.set(b,item);return item
}
function drawPuff(n){
 const row=n.puff,[x,y]=screen(n.x,n.y,n.z),k=n.r*S/60;
 const {tile,top,bot,left,right}=mist(n),target={o:row.b,cloud:true};
 ctx.save();ctx.globalAlpha=(hitsMap&&!matchCloud(row.b)?.1:row.active||hitsMap?1:selected||focusPath?.35:.87)*(1-.84*(row.fade||0));
 const stretch=1+.28*(row.fade||0);
 ctx.drawImage(tile,x-96*k*stretch,y-96*k*stretch,192*k*stretch,192*k*stretch);ctx.restore();
 const box={x:x+(left-96)*k,y:y+(top-96)*k,w:(right-left)*k,h:(bot-top)*k,target};
 hitAreas.push(box);
 if(row.fade>.65||hitsMap&&!matchCloud(row.b))return;
 const b=row.b,prefix=!b.files?'◎ ':b.category==='support'?'⚙ ':b.category==='test'?'✓ ':'';
 const title=String(b.short||b.title).trim(),max=W<560?8:14;
 const phrases=title.split(/[，、：｜（(\/ ·—]/).filter(s=>s.length>=3);
 const short=title.length<=max?title:phrases.find(s=>s.length<=max)||title.slice(0,max-1)+'…';
 const edge=focusPath&&rays.find(r=>r.row===row);
 label([x,box.y-13],prefix+short+(hitsMap?'  '+(byCloud.get(b)||[]).filter(accepts).length+'/'+cloudCount(b):cloudCount(b)?'  '+cloudCount(b):'  0 待归属')+(edge?' · ×'+edge.n:''),target,row.active?120:103,edge?['','#c4d0dd','#d4b2ff','#ffca84'][edge.rank]:row.active?'#ede4ff':'#d5edf3')
}
function placeClouds(slots,nodes){
 const fixed=skyGeometry(slots);
 for(const row of cloudRows){
  let q=fixed.get(row.b);
  if(!q&&!row.b.files){
   const slotsForGoal=row.b.paths.filter(p=>slots.has(p)&&!keyMap.has(p)).map(p=>slots.get(p));
   if(slotsForGoal.length)q={x:0,y:0,z:404,r:cloudRadius(row.b)};
   for(const n of slotsForGoal){q.x+=n.x/slotsForGoal.length;q.y+=n.y/slotsForGoal.length}
  }
  if(!q)continue;
  row.endpoint=null;row.drops=null;Object.assign(row,q);
  const {x,y,z,r,active}=row;
  row.drops=[];row.fade=cloudCount(row.b)&&!onlyGit?reveal()*.90:0;
  nodes.push({puff:row,x,y,z,r})
 }
 if(!onlyGit)unfold()
}
function skyPaint(loc){
 const motion=!matchMedia('(prefers-reduced-motion: reduce)').matches;
 const endpoint=selected&&!selected.files?cloudRows.find(r=>r.endpoint)?.endpoint:null;
 ctx.save();const scale=clamp(Math.sqrt(S/.8),.69,1.45);
 for(const {row,p,rank,n} of rays.slice().reverse()){
  const o=loc.get(p);if(!o?.f.active||!endpoint&&!row.r)continue;
  const dx=o.x-row.x,dy=o.y-row.y,spread=.64*row.r/Math.max(76,Math.hypot(dx,dy));
  const anchor=endpoint||{x:row.x+dx*spread,y:row.y+dy*spread,z:row.z-row.r*.245};
  const start=screen(anchor.x,anchor.y,anchor.z),end=screen(o.x,o.y,o.z);
  // Projection is affine. Lowering the control by twice the desired sag preserves both anchors.
  const sag=Math.min(32,.085*Math.hypot(anchor.x-o.x,anchor.y-o.y),.20*Math.abs(anchor.z-o.z));
  const [mx,my]=screen((anchor.x+o.x)/2,(anchor.y+o.y)/2,(anchor.z+o.z)/2-2*sag);
  const [a,b]=start,[x,y]=end;
  const rgb=rank===3?'#ffb667':rank===2?'#c4a1ff':'#a2b6c8';
  const width=(1.35+1.1*Math.min(3,n-1))*scale;
  ctx.globalAlpha=clamp(.93+.16*(scale-1)+.00026*depth(o),.64,1);ctx.setLineDash(rank===1?[4*scale,5*scale]:[]);ctx.lineCap='round';
  ctx.beginPath();ctx.moveTo(a,b);ctx.quadraticCurveTo(mx,my,x,y);
  ctx.lineWidth=width+4;ctx.strokeStyle=rgb+(rank===1?'0b':'24');ctx.stroke();
  ctx.lineWidth=width;ctx.strokeStyle=rgb+(rank===1?'99':'ef');ctx.stroke();
  if(rank>1){
   ctx.lineWidth=width*.24;ctx.strokeStyle='#fff8e685';ctx.stroke()
  }
  if(motion)flowBand(a,b,mx,my,x,y,width*1.12+.65,
   rank===3?'#fff0b8':rank===2?'#f4dbff':'#d4edff',
   .42*all.indexOf(p),.00148,rank===1?[4*scale,5*scale]:[])
  ctx.setLineDash([]);circle(end,width*.6+1,rgb)
 }
 ctx.restore();
}
const validSHA=s=>/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(s);
const pathOK=p=>typeof p==='string'&&p.split('/').every(k=>k&&k!=='.'&&k!=='..'&&!/[\x00-\x1f\x7f\\]/.test(k));
const encodePath=p=>p.split('/').map(encodeURIComponent).join('/');
function sourceButton(p='',sha=frame().sha,line=0,label=''){
 if(p&&!pathOK(p)||!p&&!validSHA(sha))return esc(label||p||sha);
 return '<button class="sourceLink" data-source="'+esc(p)+'" data-sha="'+(validSHA(sha)?sha:'')+'" data-line="'+(Number.isSafeInteger(line)&&line>0?line:0)+'">'+esc(label||p||sha.slice(0,12))+' ↗</button>'
}
function historyURL(root,sha,p='',line=0){
 if(!/^https:\/\/(github\.com|gitlab\.com)\/[\w.-]+(?:\/[\w.-]+)+$/.test(root)||!validSHA(sha)||p&&!pathOK(p))return '';
 return root+(root.startsWith('https://gitlab.com/')?'/-/':'/')+(p?'blob/':'commit/')+sha+(p?'/'+encodePath(p)+(line?'#L'+line:''):'')
}
function editorURL(ide,base,distro,p,line){
 if(!pathOK(p)||p.includes(':')||!['vscode','vscode-insiders','wsl'].includes(ide))return '';
 const root=base.trim().replaceAll('\\','/').replace(/\/+$/,'');
 const drive=/^[A-Za-z]:\//.test(root);
 if(!root||!drive&&!root.startsWith('/')||!pathOK(root.slice(drive?3:1))||root.slice(drive?2:0).includes(':'))return '';
 const abs=(drive?'/'+root.slice(0,2)+'/':'/')+encodePath(root.slice(drive?3:1)+'/'+p)+(line?':'+line:'');
 if(ide==='wsl')return !drive&&/^[a-zA-Z0-9][\w.-]*$/.test(distro)?'vscode://vscode-remote/wsl+'+distro+abs:'';
 return ide+'://file'+abs
}
function openSource(btn){
 stop();
 const p=btn.dataset.source,sha=btn.dataset.sha,line=Number(btn.dataset.line);
 const historical=validSHA(sha);
 const command=historical?'git show '+(p?"'"+(sha+':'+p).replaceAll("'","'\\''")+"'":sha):'';
 $('sourceTitle').textContent=historical?p?'历史文件':'快照提交':'工作树路径';
 $('sourcePath').textContent=p+(line?' · 引用方第 '+line+' 行':'');
 $('shaValue').textContent=sha;
 $('cmd').value=command||p;
 const linkTo=(id,url)=>{const a=$(id);a.hidden=!url;a.removeAttribute('href');if(url)a.setAttribute('href',url)};
 linkTo('webCommit',historyURL(A.verifiedWeb,sha));
 linkTo('webFile',p&&historyURL(A.verifiedWeb,sha,p,line));
 $('srcResult').textContent=historical?'在仓库根目录使用 Bash / WSL。只复制，不执行。':'无快照文件证据，仅提供路径。';
 for(const [id,v] of [['copySHA',sha],['copyPath',p],['copyShow',command]]){
  $(id).hidden=!v;$(id).onclick=async()=>{
   $('cmd').value=v;
   try{await navigator.clipboard.writeText(v);$('srcResult').textContent='已复制，未执行。'}
   catch{$('cmd').select();$('srcResult').textContent='请手动复制选中的内容。'}
  }
 }
 $('localBox').hidden=!p;
 const refresh=()=>{
  $('distro').hidden=$('ide').value!=='wsl';
  const url=editorURL($('ide').value,$('rootPath').value,$('distro').value,p,line);
  linkTo('localFile',url);
  $('localNote').textContent=url?'需已注册编辑器协议。路径或行号可能已变化。':'填写绝对路径，WSL 需发行版名。设置仅在本页有效。'
 };
 for(const k of ['ide','rootPath','distro'])$(k).oninput=refresh;
 refresh();$('sourceBox').showModal()
}
function evidence(o){
 return (o.gap?'<p>'+esc(o.gap)+'</p>':'')+(o.proof?.length?'<details><summary>来源与状态 · '+o.proof.length+'</summary>'+list(o.proof,r=>'<p>'+esc(r.label)+' · '+esc(r.source)+'<br>'+(r.base?sourceButton('',r.base)+'..':'')+(r.sha?sourceButton('',r.sha):'')+'</p>'+list(r.paths,fileButton))+'</details>':'')
}

let code=true,time=F.length-1,selected=null,focusPath='',hot=false,play=null,changedAt=0,prior=new Map,objects=[],scaleX,scaleY;
const all=[...new Set(F.flatMap(f=>Object.keys(f.rows)))].sort();
const paths=new Map,groups=new Map;
for(const p of all){
 const parts=p.split('/'),k=(A.districts||[]).find(q=>p.startsWith(q))?.slice(0,-1) || (parts.length===1?'根目录':parts.slice(0,parts.length>=3&&['core','src','lib','packages','apps','crates'].includes(parts[0])?2:1).join('/'));
 if(!groups.has(k))groups.set(k,[]);groups.get(k).push(p)
}
const districtPlan=new Map(Object.entries(A.cityPlan||{}).filter(([name])=>groups.has(name)));
const roleWeight={core:4,support:2,peripheral:1};
const priorityName={core:'核心',support:'支撑',peripheral:'外围'};
const zoneWeight=([name,files])=>districtPlan.size
 ? Math.pow(files.length,.37)*({core:3.4,support:1.8,peripheral:.85}[districtPlan.get(name)?.role]||1.4)
 : files.length;
const sorted=[...groups].sort((a,b)=>Number(districtPlan.has(b[0]))-Number(districtPlan.has(a[0]))||b[1].length-a[1].length);
const zones=sorted.length>12?[...sorted.slice(0,11),['其他',sorted.slice(11).flatMap(r=>r[1])]]:sorted;
const keyMap=new Map;
B.forEach(b=>b.files.forEach(p=>{if(!keyMap.has(p))keyMap.set(p,[]);keyMap.get(p).push(b)}));
// Stable topological order with projected module centres as tie breakers.
function arrange(){
 const pending=new Set(B),out=[];
 const centre=b=>b.files.reduce((x,p)=>x+(homeX.get(p)||0),0)/(b.files.length||1);
 const left=new Map(B.map(b=>[b,centre(b)]));
 while(pending.size){
  const blocked=new Set([...pending].flatMap(b=>b.links||[]));
  const choices=[...pending].filter(b=>!blocked.has(b.id));
  const first=(choices.length?choices:[...pending]).sort((a,b)=>(a.order??9999)-(b.order??9999)||left.get(a)-left.get(b)||B.indexOf(a)-B.indexOf(b))[0];
  out.push(first);pending.delete(first)
 }
 return out
}
function partition(zones,x,y,w,h,out=[]){
 if(!zones.length)return out;
 if(zones.length===1){out.push({x:x+w/2,y:y+h/2,w:w*.95,h:h*.91});return out}
 const total=zones.reduce((n,z)=>n+zoneWeight(z),0);
 let i=1,a=zoneWeight(zones[0]);
 while(i<zones.length-1&&Math.abs(a+zoneWeight(zones[i])-total/2)<Math.abs(a-total/2)){a+=zoneWeight(zones[i++])}
 const wide=w>=h,k=a/total;
 partition(zones.slice(0,i),x,y,wide?w*k:w,wide?h:h*k,out);
 return partition(zones.slice(i),wide?x+w*k:x,wide?y:y+h*k,wide?w*(1-k):w,wide?h:h*(1-k),out)
}
// Select a central district once from the same sampled history used by the city.
const zoneByPath=new Map(zones.flatMap(([,files],i)=>files.map(p=>[p,i])));
const neighbors=zones.map(()=>new Set());
for(const frame of F)for(const [from,to] of frame.edges){
 const a=zoneByPath.get(from),b=zoneByPath.get(to);
 if(a!=null&&b!=null&&a!==b){neighbors[a].add(b);neighbors[b].add(a)}
}
const serviceDistrict=/(^|\/)(tests?|docs?|scripts|bench(es)?|examples|fixtures|build)(\/|$)/i;
const central=zones.map(([name],i)=>({
 i,role:roleWeight[districtPlan.get(name)?.role]||0,
 center:districtPlan.get(name)?.island==='center',
 side:['west','east'].includes(districtPlan.get(name)?.island),
 service:serviceDistrict.test(name)||name==='其他'||name==='根目录',links:neighbors[i].size
})).sort((a,b)=>Number(b.center)-Number(a.center)||Number(a.side)-Number(b.side)||b.role-a.role||a.service-b.service||b.links-a.links||a.i-b.i)[0]?.i;

function cityLayout(x,y,w,h){
 const rivers=[],bridges=[],lots=[],islands=[];
 const place=(ids,rect)=>{
  if(!ids.length)return;
  partition(ids.map(i=>zones[i]),...rect).forEach((pad,j)=>{lots[ids[j]]=pad});
  if(districtPlan.size){
   const [x,y,w,h]=rect;
   const bevel=Math.min(w,h)*.021;
   islands.push([[x+bevel,y],[x+w-bevel,y],[x+w,y+bevel],[x+w,y+h-bevel],
    [x+w-bevel,y+h],[x+bevel,y+h],[x,y+h-bevel],[x,y+bevel]])
  }
 };
 const center=zones.map((_,i)=>i).filter(i=>i===central||districtPlan.get(zones[i][0])?.island==='center');
 const sides=zones.map((_,i)=>i).filter(i=>!center.includes(i));
 if(!sides.length||!districtPlan.size&&sides.length<2){
  place([...center,...sides],[x,y,w,h]);
  return {lots,rivers,bridges,islands}
 }
 const wings=[[],[]],weight=[0,0],unplaced=[];
 const add=(i,side)=>{wings[side].push(i);weight[side]+=zoneWeight(zones[i])};
 for(const i of sides){
  const island=districtPlan.get(zones[i][0])?.island;
  if(island==='west'||island==='east')add(i,island==='west'?0:1);
  else unplaced.push(i)
 }
 for(const i of unplaced)add(i,weight[0]<=weight[1]?0:1);
 const across=w>=h,span=across?w:h,channel=span*.036;
 const middle=center.reduce((sum,i)=>sum+zoneWeight(zones[i]),0),total=middle+weight[0]+weight[1];
 const available=span-channel*wings.filter(side=>side.length).length;
 const minSide=available*.14;
 const plannedMiddle=Math.max(available*.24,Math.min(available-minSide*wings.filter(side=>side.length).length,available*middle/total));
 const mid=districtPlan.size?plannedMiddle:available*Math.min(.56,Math.max(.28,middle/total));
 const remaining=available-mid;
 const west=!wings[0].length?0:!wings[1].length?remaining:districtPlan.size
  ? Math.min(remaining-minSide,Math.max(minSide,remaining*weight[0]/(weight[0]+weight[1]))) : remaining/2;
 const east=remaining-west;
 const rect=(offset,length)=>across?[x+offset,y,length,h]:[x,y+offset,w,length];
 const centerStart=west+(west?channel:0),centerEnd=centerStart+mid;
 place(wings[0],rect(0,west));
 place(center,rect(centerStart,mid));
 place(wings[1],rect(centerEnd+(east?channel:0),east));
 for(const [offset,sideIds] of [[west,wings[0]],[centerEnd,wings[1]]]){
  if(!sideIds.length)continue;
  const q=rect(offset,channel);
  const near=lots[sideIds.reduce((a,b)=>{
   const edge=across?'x':'y';
   return Math.abs(lots[a][edge]-(across?x:y)-offset)<Math.abs(lots[b][edge]-(across?x:y)-offset)?a:b
  })];
  rivers.push({x:q[0]+q[2]/2,y:q[1]+q[3]/2,w:q[2],h:q[3]});
  bridges.push(across?{x:q[0]+channel/2,y:near.y,w:channel+24,h:11}:{x:near.x,y:q[1]+channel/2,w:11,h:channel+24})
 }
 return {lots,rivers,bridges,islands}
}
// Bounds are shared by both terrain and the district partition.
const cityBounds=[[-440,-250,880,500],[-295,-365,590,730]];
function outskirts([x,y,w,h],lots){
 const roads=[];
 if(!lots.length)return {roads,props:[]};
 for(const side of [-1,1])for(const axis of ['x','y']){
  const alongX=axis==='x',cross=alongX?'y':'x';
  const half=alongX?'w':'h',crossHalf=alongX?'h':'w';
  const preferred=alongX?y+h*(side<0?.62:.44):x+w*(side<0?.48:.65);
  const edge=p=>p[axis]+side*p[half]/2;
  const outer=Math.max(...lots.map(p=>side*edge(p)));
  const candidates=lots.filter(p=>outer-side*edge(p)<1);
  const score=p=>Math.abs(p[cross]-preferred);
  const lot=candidates.reduce((best,p)=>score(p)<score(best)?p:best);
  const entry=Math.min(lot[cross]+lot[crossHalf]*.38,Math.max(preferred,lot[cross]-lot[crossHalf]*.38));
  roads.push({x:alongX?edge(lot):entry,y:alongX?entry:edge(lot),dx:alongX?side:0,dy:alongX?0:side})
 }
 const props=[];
 const random=i=>{const n=Math.sin(i*37.19+91.3)*23758.5453;return n-Math.floor(n)};
 for(let i=0;i<106;i++){
  const px=x-420+random(i*3)*(w+840),py=y-440+random(i*3+1)*(h+880);
  if(px>x-33&&px<x+w+33&&py>y-35&&py<y+h+35)continue;
  if(roads.some(r=>Math.abs(r.dx?(py-r.y):(px-r.x))<29))continue;
  props.push({x:px,y:py,s:4+random(i*3+2)*10,rock:i%3!==0})
 }
 return {roads,props}
}


function drawOutskirts(withSky){
 const floor=-6;
 const mist=withSky?screen(-610*sin,-610*cos,floor)[1]:-Infinity;
 const feather=Math.max(28,240*tilt*S);
 const opacity=y=>withSky?clamp((y-mist)/feather,0,1):1;
 const top=Math.max(0,mist);
 if(top>=H)return;
 const corners=[[0,top],[W,top],[W,H],[0,H]].map(([x,y])=>onPlane(x,y,floor));
 const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y);
 const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
 const cell=48*Math.pow(2,Math.ceil(Math.log2(Math.max(1/S,(x1-x0)/2800,(y1-y0)/2800))));
 ctx.save();
 ctx.beginPath();ctx.rect(0,top,W,H-top);ctx.clip();
 const gridPaint=ctx.createLinearGradient(0,top,0,Math.max(top+1,Math.min(H,top+feather)));
 gridPaint.addColorStop(0,opacity(top)===0?'#8ca8b300':'#8ca8b31c');
 gridPaint.addColorStop(1,'#8ca8b338');
 ctx.strokeStyle=gridPaint;ctx.lineWidth=.7;ctx.beginPath();
 function gridLine(x,y,u,v){
  ctx.moveTo(...screen(x,y,floor));ctx.lineTo(...screen(u,v,floor))
 }
 for(let x=Math.ceil(x0/cell)*cell;x<=x1;x+=cell)gridLine(x,y0,x,y1);
 for(let y=Math.ceil(y0/cell)*cell;y<=y1;y+=cell)gridLine(x0,y,x1,y);
 ctx.stroke();

 const {roads,props}=outskirtsPlans[+narrow()];
 for(const road of roads){
  const point=(distance,side)=>screen(road.x+road.dx*distance-road.dy*side,road.y+road.dy*distance+road.dx*side,floor);
  const length=890;
  const a=point(0,0),b=point(length,0);
  const asphalt=ctx.createLinearGradient(...a,...b);
  for(const t of [0,.33,.64,1]){
   const alpha=(1-t*t)*opacity(point(length*t,0)[1]);
   asphalt.addColorStop(t,'rgba(63,65,71,'+alpha*.92+')')
  }
  drawPath([point(0,-10),point(length,-10),point(length,10),point(0,10)],asphalt);
  if(S<.25||rapid)continue;
  for(let d=9;d<length*.74;d+=37){
   const p=point(d,0);
   if(p[0]<-20||p[0]>W+20||p[1]<top||p[1]>H)continue;
   ctx.globalAlpha=(1-d/length)*opacity(p[1])*.7;
   stroke([p,point(d+13,0)],'#c0aa82',1)
  }
  ctx.globalAlpha=1
 }
 if(!rapid)for(const p of props){
  const ground=screen(p.x,p.y,floor),[x,y]=ground;
  if(x<-14||x>W+14||y<top||y>H+14||p.s*S<1.8)continue;
  ctx.globalAlpha=opacity(y)*.7;
  if(p.rock){
   const a=screen(p.x-p.s,p.y,floor),b=screen(p.x+p.s*.67,p.y-p.s*.35,floor);
   const c=screen(p.x+p.s*.3,p.y+p.s*.56,floor),top=screen(p.x,p.y,floor+p.s*.46);
   drawPath([a,b,top],'#70736f');drawPath([b,c,top],'#555b59');
   drawPath([c,a,top],'#434b4a')
  }else{
   const top=screen(p.x,p.y,floor+p.s*.29);
   circle(top,p.s*S*.49,'#58634f');
   circle([top[0]-p.s*S*.32,top[1]+1],p.s*S*.33,'#454f42')
  }
 }
 ctx.restore()
}

const maxTowerSide=25;
const cityPlans=cityBounds.map(bounds=>decorateCity(cityLayout(...bounds)));
const outskirtsPlans=cityBounds.map((bounds,i)=>outskirts(bounds,cityPlans[i].lots));
function cityGround(plan){
 for(const outline of plan.islands){
  drawPath(outline.map(([x,y])=>screen(x,y,-5.7)),'#172c37','#42606c',.85)
 }
 for(const r of plan.rivers){
  drawPath(face(r,-5),'#245169','#3b7080',.7);
  const long=r.h>r.w;
  for(const offset of [-.22,.21]){
   const x=r.x+(long?r.w*offset:0),y=r.y+(long?0:r.h*offset);
   stroke([screen(x-(long?0:r.w*.46),y-(long?r.h*.46:0),-5),
    screen(x+(long?0:r.w*.46),y+(long?r.h*.46:0),-5)],'#78bdc13b',.8)
  }
 }
 for(const bridge of plan.bridges){
  tower(bridge,0,'#515960','#9aabae',false,-4);
  const wide=bridge.w>bridge.h;
  for(const side of [-1,1]){
   const x=bridge.x+(wide?0:side*bridge.w*.44),y=bridge.y+(wide?side*bridge.h*.44:0);
   stroke([screen(x-(wide?bridge.w/2:0),y-(wide?0:bridge.h/2),2),
    screen(x+(wide?bridge.w/2:0),y+(wide?0:bridge.h/2),2)],'#a4b1af',1)
  }
 }
}
function streetGrid(pad,nx,ny,w,h,marked){
 const x=pad.x,y=pad.y-pad.h*.06;
 const street=(cx,cy,width,height,vertical)=>{
  drawPath(face({x:cx,y:cy,w:width,h:height},.08),marked?'#353449':'#292f38');
  if(S*Math.min(width,height)<2.4)return;
  const length=vertical?height:width;
  for(let d=-length/2+5;d<length/2-5;d+=16){
   stroke([screen(cx+(vertical?0:d),cy+(vertical?d:0),.1),
    screen(cx+(vertical?0:d+5),cy+(vertical?d+5:0),.1)],'#c5ba927a',.7)
  }
 };
 // The trunk streets sit in building gutters. At overview scale omit alleys.
 const every=S<1.6?4:2;
 for(let i=1;i<nx;i++)if(i===Math.round(nx/2)||i%every===0)
  street(x+(i-nx/2)*w,y,w*.17,pad.h*.94,true);
 for(let i=1;i<ny;i++)if(i===Math.round(ny/2)||i%every===0)
  street(x,y+(i-ny/2)*h,pad.w*.95,h*.17,false);
 street(x,y+ny*h/2+pad.h*.045,pad.w*.96,pad.h*.047,false)
}
// Build stable world-space scenery once per layout. All features stay within the parcel.
function landscape(x,y,w,h,seed,water=true){
 const rand=i=>{const n=Math.sin((i+1)*78.233+seed*13.17)*43758.5453;return n-Math.floor(n)};
 const contour=(cx,cy,rx,ry,phase)=>Array.from({length:24},(_,i)=>{
  const a=i*Math.PI/12;
  const r=.89+.069*Math.sin(a*3+phase)+.039*Math.cos(a*5-phase);
  return [cx+Math.cos(a)*rx*r,cy+Math.sin(a)*ry*r]
 });
 const ellipse=(cx,cy,rx,ry)=>({cx,cy,rx,ry,shape:contour(cx,cy,rx,ry,seed)});
 const lawn=ellipse(x,y,w*.5,h*.5);
 const lake=water&&w*h>=4600&&Math.min(w,h)>=42?ellipse(x-w*.04,y+h*.035,w*.29,h*.27):null;
 const groves=Array.from({length:5},(_,i)=>ellipse(x+(rand(i)-.5)*w*.49,y+(rand(i+9)-.5)*h*.51,w*.17,h*.16));
 const plants=[];
 for(let i=0;i<64;i++){
  const px=x+(rand(100+i*3)-.5)*w*.86,py=y+(rand(101+i*3)-.5)*h*.86;
  const radius=Math.min(6,Math.min(w,h)*.055)*(.55+rand(102+i*3)*.45);
  if(Math.hypot((px-x)/lawn.rx,(py-y)/lawn.ry)>.73)continue;
  if(lake&&Math.hypot((px-lake.cx)/lake.rx,(py-lake.cy)/lake.ry)<1.17)continue;
  plants.push({x:px,y:py,radius,shade:i%3})
 }
 return {lawn,lake,groves,plants}
}
function drawLandscape(region){
 if(!region)return;
 const {lawn,lake,groves,plants}=region;
 const z=0;
 if(Math.min(lawn.rx,lawn.ry)*S<4)return;
 const point=screen(lawn.cx,lawn.cy,z),extent=(lawn.rx+lawn.ry)*S+12;
 if(point[0]<-extent||point[0]>W+extent||point[1]<-extent||point[1]>H+extent)return;
 const shape=(f,height=z)=>f.shape.map(([x,y])=>screen(x,y,height));
 drawPath(shape(lawn),'#29483d','#52735b',.8);
 groves.forEach((g,i)=>drawPath(shape(g,z+.02),['#355643','#32513e','#3c5b43'][i%3]));
 if(lake){
  drawPath(shape(lake,z+.07),'#234f58','#799077',1);
  for(const [offset,len] of [[-.32,.27],[.13,.47],[.38,.19]]){
   const y=lake.cy+lake.ry*offset,x=lake.cx+lake.rx*offset*.22;
   stroke([screen(x-lake.rx*len,y,z+.09),screen(x+lake.rx*len,y,z+.09)],'#78adb074',.85)
  }
 }
 for(const plant of plants){
  const {x,y,radius,shade}=plant;
  const height=cam().flat||rapid?0:Math.min(8,radius*1.55);
  const crown=screen(x,y,z+height),r=Math.max(1,radius*S);
  if(height&&r>=2)stroke([screen(x,y,z),crown],'#6f7259',Math.min(1.4,r*.32));
  circle(crown,r,['#506f50','#63845a','#416951'][shade]);
  if(height&&r>=2.5)circle([crown[0]-r*.19,crown[1]-r*.21],r*.62,'#91a87366')
 }
}
function fileParcel(path,x,y,w,h){
 const width=Math.min(w*.81,maxTowerSide),depth=Math.min(h*.81,maxTowerSide);
 const lotWidth=w*.81,lotDepth=h*.81;
 const marginX=lotWidth-width,marginY=lotDepth-depth;
 if(Math.max(marginX,marginY)<11)return {x,y,w:width,h:depth};
 let hash=2166136261;
 for(const ch of path)hash=Math.imul(hash^ch.codePointAt(0),16777619);
 hash=Math.imul(hash^(hash>>>16),0x45d9f3b);
 hash=Math.imul(hash^(hash>>>16),0x45d9f3b);
 hash=(hash^(hash>>>16))>>>0;
 const unit=shift=>((hash>>>shift)&255)/255;
 const centered=unit(24)<.17;
 const offsetX=centered?0:(unit(0)-.5)*.86*marginX;
 const offsetY=centered?0:(unit(8)-.5)*.86*marginY;
 const towerX=x+offsetX,towerY=y+offsetY;
 const left=x-lotWidth/2,right=x+lotWidth/2,top=y-lotDepth/2,bottom=y+lotDepth/2;
 const towerLeft=towerX-width/2,towerRight=towerX+width/2;
 const towerTop=towerY-depth/2,towerBottom=towerY+depth/2;
 // Four disjoint strips around the footprint. Leave paved circulation around planting.
 const clear=[
  [left,top,towerLeft,bottom], [towerRight,top,right,bottom],
  [towerLeft,top,towerRight,towerTop], [towerLeft,towerBottom,towerRight,bottom]
 ];
 const beds=clear
  .filter(([a,b,c,d])=>c-a>=8&&d-b>=8)
  .sort((a,b)=>(b[2]-b[0])*(b[3]-b[1])-(a[2]-a[0])*(a[3]-a[1]))
  .slice(0,unit(16)>.55?2:1)
  .map(([a,b,c,d],i)=>{
   const wide=c-a >= d-b;
   const bx=(a+c)/2,by=(b+d)/2;
   const bw=(c-a)*(wide?.49+unit(i*8)*.17:.48);
   const bh=(d-b)*(wide?.48:.49+unit(i*8)*.17);
   return {x:bx+(wide?(unit(8)-.5)*(c-a)*.23:0),y:by+(wide?0:(unit(0)-.5)*(d-b)*.23),
    w:bw,h:bh,wide,shade:(i+hash)%3}
  });
 return {x:towerX,y:towerY,w:width,h:depth,plaza:{x,y,w:lotWidth,h:lotDepth,beds,shade:hash%3}}
}
function drawPlaza(p){
 const [x,y]=screen(p.x,p.y,.04),extent=(p.w+p.h)*S/2+4;
 if(x<-extent||x>W+extent||y<-extent||y>H+extent||Math.min(p.w,p.h)*S<3)return;
 const stone=['#4a5455','#4d5757','#505956'][p.shade];
 drawPath(face(p,.04),stone,'#969b8b87',.65);
 for(const bed of p.beds){
  const {x,y,w,h,wide,shade}=bed;
  const a=w/2,b=h/2,r=Math.min(a,b)*.69;
  drawPath([[-a+r,-b],[a-r,-b],[a,-b+r],[a,b-r],[a-r,b],[-a+r,b],[-a,b-r],[-a,-b+r]]
   .map(([dx,dy])=>screen(x+dx,y+dy,.06)),['#496b50','#46644e','#3e5c4b'][shade]);
  if(rapid||Math.min(w,h)*S<2.1)continue;
  const size=Math.min(w,h),reach=Math.max(w,h);
  for(const offset of reach>size*2?[-.27,.06,.29]:[-.12,.2]){
   const tx=x+(wide?reach*offset:0),ty=y+(wide?0:reach*offset);
   const crown=screen(tx,ty,cam().flat?.08:Math.min(3.5,size*.32));
   circle(crown,Math.max(1.1,size*S*.28),'#789575')
  }
 }
}
function decorateCity(plan){
 const gardens=plan.lots.map((pad,i)=>{
  const count=zones[i][1].length,nx=Math.ceil(Math.sqrt(count*pad.w/pad.h)),ny=Math.ceil(count/nx);
  const unused=nx*ny-count,w=pad.w*.91/nx,h=pad.h*.77/ny;
  const parcels=zones[i][1].map((path,j)=>fileParcel(path,
   pad.x+(j%nx-(nx-1)/2)*w,pad.y+(Math.floor(j/nx)-(ny-1)/2)*h-pad.h*.06,w,h));
  return {nx,ny,w,h,parcels,
   vacant:landscape(pad.x,pad.y,pad.w*.94,pad.h*.91,i+31),
   spare:unused?landscape(pad.x+(nx-unused)*w/2,pad.y+(ny-1)*h/2-pad.h*.06,unused*w*.94,h*.92,i+61,false):null
  }
 });
 return {...plan,gardens}
}
const homeX=new Map;
cityPlans[0].lots.forEach((z,i)=>zones[i][1].forEach(p=>homeX.set(p,z.x+.28*z.y)));
const ordered=arrange();let manualPage=null;
const ids=[...B,...G],frame=()=>F[time],has=p=>Object.hasOwn(frame().rows,p);
const items=(o)=>o.files||o.paths||[];
const related=(b,g)=>g.blocks?.includes(b.id)||visiblePaths(g).some(p=>b.files.includes(p));
const list=(arr,fn)=>arr.map(fn).join('')||'<small>未找到记录</small>';
const link=(i,t,s='')=>'<button class="item" data-id="'+i+'"><span>'+esc(t)+'</span><small>'+esc(s)+'</small></button>';
const objButton=o=>link(ids.indexOf(o),o.title,o.id);
const fileButton=p=>!all.includes(p)?'<p>'+esc(p)+' · 未收录</p>':link(ids.length+all.indexOf(p),p,!has(p)?'此时点未收录':(frame().rows[p]??'?')+' 行')+(has(p)?sourceButton(p,frame().sha,0,'快照文件'):'');
function book(o){
 const r=Object.hasOwn(A.books,o.id)?A.books[o.id]:{};
 const block=(k,v)=>'<div class="block"><b>'+k+'</b><p>'+esc(v||'待补充')+'</p></div>';
 const fold=(k,v)=>'<details><summary>'+k+'</summary>'+v+'</details>';
 const more=r.extras==null?'待补充':!r.extras.length?'已核对，无额外工作':list(r.extras,x=>block('工作',x.what)+block('归属',x.origin)+block('类型',x.kind)+block('为何需要',x.why)+block('省略后果',x.without)+block('依据',x.evidence));
 return block('需求与意图 · '+esc(r.basis||'归属未知'),r.intent)+fold('原状与实现',block('原本',r.before)+block('实际',r.actual))+fold('补充工作 · '+(r.extras?.length??'待补充'),more)+fold('测试与证据',block('锁定的行为',r.tests)+block('出处',r.evidence))
}
const onlyGit=!G.length;
const indexTitle=onlyGit?'需求归属':'Goal 索引';
const filters={search:'',block:'',origin:'',state:'',book:''};
function ledgerState(g){
 const b=Object.hasOwn(A.books,g.id)?A.books[g.id]:{};
 const fields=['intent','before','actual','extras','tests','evidence'];
 const n=fields.filter(k=>b[k]!=null&&b[k]!=='').length;
 return !n?'待补充':n===fields.length?'已填写':'部分填写'
}
const indexRows=G.map((g,i)=>{
 const source=g.kind.startsWith('归纳')?'推断待核':g.kind.startsWith('DSH')?'DSH':'OpenSpec';
 const state=g.kind.split(' · ')[1]||'未知';
 const pinned=new Set(g.blocks||[]),matches=new Set(pinned);
 for(const p of items(g))for(const b of keyMap.get(p)||[])matches.add(b.id);
 const proof=g.proof||[],hit=proof.filter(r=>r.paths.length);
 const level=hit.some(r=>r.rank===3)?'主链记录':hit.some(r=>r.source.startsWith('.dsh-graph'))?'记录线索':hit.length?'路径线索':'文件待核';
 const shas=g.commits||[],first=shas[0];
 return {g,i:B.length+i,source,state,pinned,matches,level,history:first?first.slice(0,8)+(shas.length>1?' 等 '+shas.length+' 条':''):'未匹配提交',book:ledgerState(g)}
});
let expanded=null;
const byCloud=new Map(B.map(b=>[b,indexRows.filter(r=>r.matches.has(b.id)).sort((a,c)=>Number(c.pinned.has(b.id))-Number(a.pinned.has(b.id)))]));
const cloudCount=b=>byCloud.get(b)?.length??(b.files?0:1);
const cloudRadius=b=>35+Math.min(66,10*Math.log2(1+cloudCount(b)));
const reveal=()=>clamp((cam().zoom-1.55)/.65,0,1);
function chooseGroup(o){
 if(!o){expanded=null;return}
 if(o.files){expanded=o;return}
 const entry=indexRows[ids.indexOf(o)-B.length];
 if(!entry?.matches.has(expanded?.id))expanded=B.find(b=>entry?.pinned.has(b.id))||B.find(b=>entry?.matches.has(b.id));

}
// Current document status and sampled file evidence are independent.
const beadTones={
 mint:[[79,225,189],'青 · 已交付或现行'],
 sand:[[248,185,105],'琥珀 · 待办或提案'],
 blue:[[118,175,252],'蓝 · 进行中'],
 lilac:[[191,154,224],'紫 · 归档或终止'],
 slate:[[177,189,201],'灰 · 未知']
};
function beadTone(state){
 switch(String(state).trim().toLowerCase()){
 case 'delivered':case '现行规范':return 'mint';
 case 'backlog':case 'proposed':case '变更提案':return 'sand';
 case 'active':case 'in_progress':case 'in-progress':case 'in_review':case 'running':return 'blue';
 case 'archived':case 'cancelled':case 'canceled':case '归档变更':return 'lilac';
 default:return 'slate'
 }
}
const beadCache=new WeakMap();
function beadData(g){
 const cached=beadCache.get(g);
 if(cached?.time===time)return cached;
 const state=g.kind.split(' · ')[1]||'状态未知',tone=beadTone(state);
 const paths=new Set(visiblePaths(g).filter(has));
 const direct=[...paths].filter(p=>nowProof(g,p).some(r=>r.rank===3)).length;
 const count=paths.size||null,grade=direct?2:count?1:0;
 const scope=count?'本帧 '+count+' 个去重文件':'本帧范围未知';
 const level=direct?'亮 · '+direct+' 个有主链记录'+(count>direct?'，其余待核':''):count?'中 · 文件关联待核':'暗 · 无本帧文件证据';
 const factor=count ? .82+.32*Math.min(3,Math.log2(1+count)):1;
 const note=[state+'（文档）',scope,level].join(' · ');
 const data={time,tone,grade,factor,note,direct,count};
 beadCache.set(g,data);return data
}
const beadLegend='<span>◆ 主链路径 ≥ 2 · 范围不等于优先级</span>'+Object.values(beadTones).map(([rgb,name])=>'<span style="color:rgb('+rgb.join(',')+')">● '+name+'</span>').join('')+
 '<span>大小 · 本帧文件数，未知取默认</span><span>亮 → 暗 · 主链记录 / 待核 / 无文件证据</span><span>金边 · 选中</span>';
let cloudKey='',cloudHint='';
// Search indexes document identities. Membership is many-to-many, independent of frame evidence.
const entryFor=new Map(indexRows.map(r=>[r.g,r]));
const membershipCount=indexRows.reduce((n,r)=>n+r.matches.size,0);
for(const r of indexRows){
 r.versions=[...new Set((r.g.docs||[]).map(p=>p.match(/(?:^|\/)versions\/([^/]+)\//)?.[1]).filter(Boolean))];
 r.words=[r.g.id,r.g.title,...r.versions,...(r.g.commits||[])].join(' ').toLowerCase();
}
let hitsMap=null,foundRows=indexRows,lookupPage=0,pendingFocus=null,restoreMap=null,searchTime=-1;
const inScope=b=>!$('scope').value||$('scope').value===b.id;
const accepts=r=>!hitsMap||hitsMap.has(r);
const matchCloud=b=>!hitsMap||inScope(b)&&(byCloud.get(b)||[]).some(accepts);
const orderRows=(a,b)=>beadData(b.g).direct-beadData(a.g).direct||Number(b.pinned.size>0)-Number(a.pinned.size>0)||a.i-b.i;
function reach(r){
 const d=beadData(r.g).direct;
 return (d?'主链路径 '+d+' 个':'主链范围未知')+' · '+(r.pinned.size?'主线列入 '+r.pinned.size+' 云':'未列入主线')+(r.matches.size>r.pinned.size?' · 同路径待核 '+(r.matches.size-r.pinned.size):'')
}
function associations(o){
 const r=entryFor.get(o);if(!r)return '';
 return '<h3>关联云 · '+r.matches.size+'</h3><p>'+esc(reach(r))+'。仅统计本帧可见的主链证据路径，业务优先级未知。</p>'+
 B.filter(b=>r.matches.has(b.id)).map(b=>'<button class="item" data-jump="'+B.indexOf(b)+'">'+esc(b.title)+' · '+(r.pinned.has(b.id)?'主线列入':'同路径待核')+' ↗</button>').join('')
}
function results(){
 const box=$('matches'),n=foundRows.length;
 const start=lookupPage*12;
 box.innerHTML='<div class="findHead"><b>'+n+' 项 · 按主链文件数、主线列入、原顺序</b><button id="closeFind">收起</button></div>'+
 foundRows.slice(start,start+12).map(r=>'<button data-locate="'+r.i+'"><b>'+esc(r.g.title)+'</b><small>'+esc([r.g.id,r.state,...r.versions,reach(r)].join(' · '))+'</small></button>').join('')+
 (!n?'<p>没有匹配项，试试清除筛选。</p>':'')+
 (n>12?'<div class="findHead"><button id="findPrev" '+(!start?'disabled':'')+'>上一页</button>'+(lookupPage+1)+' / '+Math.ceil(n/12)+'<button id="findNext" '+(start+12>=n?'disabled':'')+'>下一页</button></div>':'');
 box.scrollTop=0;box.hidden=false
}
function searchMap(open=true){
 const q=$('findText').value.trim().toLowerCase(),scope=$('scope').value,state=$('findState').value,signal=$('signal').value;
 foundRows=indexRows.filter(r=>(!q||q.split(/\s+/).every(k=>r.words.includes(k)))&&(!state||r.state===state)&&(!scope||(scope==='@none'?!r.matches.size:r.matches.has(scope)))&&(!signal||(signal==='pin'?r.pinned.size:beadData(r.g).direct>=2))).sort(orderRows);
 hitsMap=q||scope||state||signal?new Set(foundRows):null;
 lookupPage=0;searchTime=time;cloudKey='';
 $('matchCount').textContent=foundRows.length+' / '+G.length+' Goal';
 $('matchCount').title=G.length+' 个独立 Goal · '+membershipCount+' 次云映射（含同路径待核）';
 if(open)results();else $('matches').hidden=true;
}
function remember(){
 if(!restoreMap)restoreMap={code,cloud,selected,focusPath,expanded,drawer:$('drawer').hidden,cameras:cameras.map(c=>({...c}))}
}
function showSky(){
 if(code)cloud=true;
 cam().flat=false
}
function resetSearch(){
 for(const id of ['findText','scope','findState','signal'])$(id).value='';
 pendingFocus=null;
 if(restoreMap){
  const r=restoreMap;restoreMap=null;
  cloud=r.cloud;selected=r.selected;focusPath=has(r.focusPath)?r.focusPath:'';expanded=r.expanded;
  r.cameras.forEach((c,i)=>Object.assign(cameras[i],c));$('drawer').hidden=r.drawer;
  $('goal').value=selected?ids.indexOf(selected):''
 }
 manualPage=null;searchMap(false);update()
}
function locate(r,b){
 if(!r)return;
 remember();$('matches').hidden=true;
 if(!accepts(r)||b&&!inScope(b)){
  for(const id of ['findText','scope','findState','signal'])$(id).value='';
  searchMap(false)
 }
 const scope=$('scope').value;
 const opts=B.filter(c=>r.matches.has(c.id));
 const dest=b||opts.find(c=>c.id===scope)||opts.find(c=>c===expanded)||opts.find(c=>r.pinned.has(c.id))||opts[0];
 if(dest){
  showSky();expanded=dest;pendingFocus={b:dest,g:r.g};cam().zoom=Math.max(3.1,Math.min(6,cam().zoom))
 }
 select(r.g,'',true)
}
function applySearch(){
 remember();searchMap();pendingFocus=null;
 if(hitsMap){
  showSky();hide();const b=B.find(c=>c.id===$('scope').value);
  if(b){pendingFocus={b};cam().zoom=2.85}
  else if(!selected||!accepts(entryFor.get(selected))){cam().target=null;cam().zoom=1}
  select(b||null,'',false)
 }else resetSearch()
}
function initFind(){
 if(onlyGit)return;
 $('finder').hidden=false;
 for(const b of B)$('scope').add(new Option(b.title,b.id));
 for(const v of new Set(indexRows.map(r=>r.state)))$('findState').add(new Option(v,v));
 $('findText').oninput=applySearch;
 $('findText').onfocus=()=>{searchMap()};
 $('findText').onkeydown=e=>{
  if(e.isComposing)return;
  if(e.key==='Escape')$('matches').hidden=true;
  if(e.key==='Enter'&&foundRows.length){const q=e.target.value.toLowerCase().trim();locate(foundRows.find(r=>r.g.id.toLowerCase()===q)||foundRows[0])}
 };
 for(const k of ['scope','findState','signal'])$(k).onchange=applySearch;
 $('matchCount').onclick=()=>{if($('matches').hidden)searchMap();else $('matches').hidden=true};
 $('resetFind').onclick=resetSearch;
 $('matches').onclick=e=>{
  const btn=e.target.closest('button');if(!btn)return;
  if(btn.dataset.locate)return locate(entryFor.get(ids[+btn.dataset.locate]));
  if(btn.id==='closeFind')$('matches').hidden=true;
  else{lookupPage+=btn.id==='findPrev'?-1:1;results()}
 };
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('#finder'))$('matches').hidden=true});
 searchMap(false)
}
// Stable coordinates. Layout and identity do not change with search or the camera.
function dropAt(row,entries,i){
 const n=entries.length,a=i*2.3999632297,r=n===1?0:row.r*Math.sqrt((i+.34)/n);
 const u=1.23*r*Math.cos(a),v=.79*r*Math.sin(a),h=n===1?0:row.r*.34*Math.sin(i*1.71+.1);
 const t=.505*v+.863*h;
 return {x:row.x+.961*u-.276*t,y:row.y+.276*u+.961*t,z:row.z-.863*v+.505*h,entry:entries[i]}
}
const positions=new WeakMap;
function cloudPoints(row){
 let p=positions.get(row.b);
 if(!p||p.x!==row.x||p.y!==row.y||p.z!==row.z){
  const entries=byCloud.get(row.b)||[];
  p={x:row.x,y:row.y,z:row.z,points:entries.map((r,i)=>dropAt(row,entries,i))};positions.set(row.b,p)
 }
 return p.points
}
function unfold(){
 const zoom=cam().zoom,points=[],kept=[],seen=new Set;
 const scope=$('scope').value,near=zoom>=1.6;
 if(near)for(const row of cloudRows){
  if(!row.r||!row.b.files||!inScope(row.b))continue;
  const [cx,cy]=screen(row.x,row.y,row.z);
  if(Math.abs(cx-W/2)>W/2+row.r*S*1.6+40||Math.abs(cy-H/2)>H/2+row.r*S*1.6+40)continue;
  for(const d of cloudPoints(row)){
   const r=d.entry;if(!accepts(r))continue;
   const [x,y]=screen(d.x,d.y,d.z);
   if(x<11||y<12||x>W-11||y>H-32)continue;
   d.px=x;d.py=y;d.row=row;d.meta=beadData(r.g);
   d.near=clamp(((depth(d)-depth(row))*lift+(d.z-row.z)*tilt)/row.r,-1,1);
   d.radius=Math.min(26,clamp(5.4*S,10,17)*d.meta.factor*(1+.055*d.near));
   d.pin=r.pinned.has(row.b.id);d.focus=row.b===expanded;
   points.push(d)
  }
 }
 points.sort((a,b)=>Number(b.entry.g===selected)-Number(a.entry.g===selected)||Number(b.focus)-Number(a.focus)||b.meta.direct-a.meta.direct||Number(b.pin)-Number(a.pin)||a.entry.i-b.entry.i);
 // The first zoom band reserves a caption and white space for every representative.
 const factor=clamp((zoom-1.6)/2.8,0,1);
 const stride=(1-factor)*148+51;
 const dense=zoom>=4.4;
 for(const d of points){
  const {row,entry:r,px:x,py:y,radius}=d;
  if(seen.has(r.g.id))continue;
  const tight=d.focus||!!scope||!!hitsMap;
  const gap=tight?stride*.68:stride;
  if(kept.some(k=>{
   const dx=Math.abs(k.px-x),dy=Math.abs(k.py-y);
   return dx*dx+dy*dy<(radius+k.radius+10)**2||!dense&&(dx/gap)**2+(dy/(gap*.58))**2<1
  }))continue;
  if(!dense&&!tight&&row.drops.length>=Math.ceil(1+factor*factor*24))continue;
  row.drops.push(d);kept.push(d);seen.add(r.g.id);
  if(r.g===selected)row.endpoint=d
 }
 const status=near?'可见 '+seen.size+' / '+foundRows.length+' Goal':'独立 '+G.length+' Goal';
 const msg=status+' · 全图 '+membershipCount+' 次映射';
 if($('density').textContent!==msg)$('density').textContent=msg;
}
// A sphere has a circular orthographic silhouette. Shade the normal field once per tint.
const glass=new Map;
function lens(tint){
 if(glass.has(tint))return glass.get(tint);
 const tile=document.createElement('canvas'),size=160;
 tile.width=tile.height=size;
 const g=tile.getContext('2d'),im=g.createImageData(size,size),pixels=im.data;
 const hue=beadTones[tint][0];
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
  const x=(i-79.5)/78,y=(j-79.5)/78,r=Math.hypot(x,y);
  if(r>=1)continue;
  const z=Math.sqrt(1-r*r),rim=(1-z)**2;
  const fresnel=Math.exp(-(((r-.969)/.022)**2));
  const upper=Math.exp(-(((r-.79)/.069)**2))*Math.max(0,-.53*x-.87*y)**3;
  const spot=Math.max(0,-.39*x-.59*y+.707*z)**155;
  const pin=Math.exp(-((x+.14)**2+(y+.71)**2)*640);
  const caustic=Math.exp(-(((r-.79)/.144)**2))*Math.max(0,.27*x+.97*y)**3;
  const shade=clamp(.4+.44*z+.14*y+.11*x,.33,1);
  const light=clamp(.74*upper+spot*1.24+.72*pin+.77*caustic+.46*fresnel,0,1);
  const alpha=clamp(.18+.24*r+.56*rim+.48*fresnel+.89*light,0,1);
  const k=(j*size+i)*4;
  for(let c=0;c<3;c++)pixels[k+c]=hue[c]*shade*(1-light*.83)+255*light*.83;
  pixels[k+3]=255*alpha
 }
 g.putImageData(im,0,0);glass.set(tint,tile);return tile
}
function drawDrops(){
 for(const row of cloudRows){
  if(!row.drops?.length)continue;
  const front=d=>depth(d)*lift+d.z*tilt;

  for(const d of row.drops.sort((a,b)=>front(a)-front(b))){
   const [x,y]=screen(d.x,d.y,d.z),r=d.entry,g=r.g,active=g===selected;
   const {radius,near}=d;
   const direct=r.pinned.has(row.b.id);
   const tint=d.meta.tone,side=radius*160/78;
   const color=active?'#ffdaa5':'#d1e2ec';
   ctx.save();ctx.globalAlpha=(.54+.46*row.fade)*[.52,.77,1][d.meta.grade];
   ctx.shadowColor='#010a1855';ctx.shadowOffsetY=radius*.22;ctx.shadowBlur=radius*.45;
   ctx.drawImage(lens(tint),x-side/2,y-side/2,side,side);ctx.restore();
   if(active||!direct||hitsMap||d.meta.direct>1){
    ctx.save();ctx.beginPath();ctx.arc(x,y,radius+4,-2.8,2.5);ctx.lineWidth=active?1.6:1;
    if(!direct&&!active)ctx.setLineDash([2,4]);if(active){ctx.shadowColor='#ffc379aa';ctx.shadowBlur=5}ctx.strokeStyle=active?'#ffd7a4':hitsMap?'#92fff4':d.meta.direct>1?'#9de7ff':'#b6d0df8c';ctx.stroke();ctx.restore()
   }
   const target={o:g,drop:true,entry:r,point:d};
   const pad=Math.max(11,radius+2),box={x:x-pad,y:y-pad,w:2*pad,h:2*pad,target};
   hitAreas.push(box);viewBoxes.push(box);
   if(rapid&&!active)continue;
   const limit=active?24:W<560?7:11;
   const title=g.title.length<=limit?g.title:g.title.slice(0,limit-1)+'…';
   const flag=g.kind.startsWith('归纳')?'推断 · ':!direct?'≈ ':'';
   const signal=d.meta.direct>1?' ◆':'';
   label([x,y+pad+17],flag+title+(active?' · '+g.id:signal),target,active?155:139+near,active?'#ffdfaf':'#e4f5fc')
  }
 }
}
function showIndex(block){
 stop();if(block)Object.assign(filters,{search:'',block:block.id,origin:'',state:'',book:''});
 else Object.assign(filters,{search:$('findText').value,block:$('scope').value==='@none'?'@unassigned':$('scope').value,origin:'',state:$('findState').value,book:''});
 select(block||null,'',true)
}
function mountIndex(block){
 const box=$('records');if(!box)return;
 if(onlyGit){
  const records=block?historyItems.filter(g=>g.paths.some(p=>block.files.includes(p))):historyItems;
  box.innerHTML='<h3>无结构化 Goal / 待补需求归属</h3><p>当前仅有代码与历史证据。提交不代表用户需求。</p><details><summary>Git 历史证据 · '+records.length+'</summary>'+records.map(g=>'<p>'+esc(g.title)+'</p><small>'+esc((g.commits||[]).join(' · '))+'</small>').join('')+'</details>';
  return
 }
 const distinct=k=>[...new Set(indexRows.map(r=>r[k==='origin'?'source':k]))];
 const opts=(name,title,pairs)=>'<select aria-label="'+title+'" id="pick-'+name+'">'+[['',title],...pairs].map(([k,v])=>'<option value="'+esc(k)+'">'+esc(v)+'</option>').join('')+'</select>';
 const menu=(name,title)=>opts(name,title,distinct(name).map(k=>[k,k]));
 if(block&&filters.block!==block.id)Object.assign(filters,{block:block.id,search:'',origin:'',state:'',book:''});
 box.innerHTML='<h3>'+indexTitle+' <span id="total"></span></h3><input id="lookup" type="search" placeholder="搜索 ID、标题或 SHA" aria-label="搜索 ID、标题或 SHA"><div class="facets">'+opts('block','全部能力',[['@unassigned','未分组 / 待归属'],...B.map(b=>[b.id,b.title])])+menu('state','全部状态')+menu('origin','全部来源')+menu('book','全部账本')+'</div><div id="results"></div>';
 let cap=45;
 function refresh(){
  const q=filters.search.trim().toLowerCase();
  const found=indexRows.filter(r=>(!hitsMap||accepts(r))&&(!filters.block||(filters.block==='@unassigned'?!r.pinned.size:r.matches.has(filters.block)))&&(!filters.origin||r.source===filters.origin)&&(!filters.state||r.state===filters.state)&&(!filters.book||r.book===filters.book)&&(!q||q.split(/\s+/).every(k=>r.words.includes(k))));
  $('total').textContent=found.length+' / '+G.length;
  const groups=[['已关联',true],['未分组 / 待归属',false]];
  let count=0,html='';
  for(const [name,pinned] of groups){
   const rows=found.filter(r=>filters.block&&filters.block!=='@unassigned'?r.pinned.has(filters.block)===pinned:!!r.pinned.size===pinned);
   if(!rows.length)continue;
   html+='<h4>'+(!pinned&&filters.block&&filters.block!=='@unassigned'?'同路径线索 · 待核':name)+' · '+rows.length+'</h4>';
   html+=rows.slice(0,cap).map(r=>'<button class="record" data-id="'+r.i+'"><span><b>'+esc(r.g.id)+'</b><small>'+r.book+'</small></span><strong>'+esc(r.g.title)+'</strong><small>'+esc([r.source,r.state,r.level,r.history].join(' · '))+'</small></button>').join('');
   count+=Math.min(rows.length,cap)
  }
  $('results').innerHTML=(html||'<p>暂无匹配记录 · 待补充</p>')+(count<found.length?'<button id="moreRows">显示更多</button>':'');
  if($('moreRows'))$('moreRows').onclick=()=>{cap+=45;refresh()}
 }
 $('lookup').value=filters.search;$('lookup').oninput=e=>{filters.search=e.target.value;refresh()};
 for(const k of ['block','state','origin','book']){
  const input=$('pick-'+k);input.value=filters[k];
  input.onchange=()=>{filters[k]=input.value;
   if(k==='block'){const b=B.find(b=>b.id===input.value);if(!b)code=false;select(b||null,'',true)}
   else refresh()
  }
 }
 refresh()
}
function promptPanel(g){

 return '<section class="request"><button id="copyGoal">'+'补充此 Goal 账本'+' · 复制指令</button><small id="notice" role="status">仅复制给 Agent 的指令，离线页不会执行。</small><textarea id="manual" readonly hidden aria-label="账本指令"></textarea><button id="previewPrompt">查看指令</button></section>'
}
function bindCopy(g){
 const btn=$('copyGoal');if(!btn)return;
 const msg='使用 repo-atlas，只补充现有地图的'+'需求'+' ID '+JSON.stringify(g.id)+'。仓库名 '+JSON.stringify(A.name)+'，地图基线 '+F[F.length-1].sha+'。若无法唯一确定仓库和原输出目录，请先问我。用原 facts.json 核对 ID，按技能 --render --ledger 和现有 YAML schema 建档或续填。仅查相关需求、提交、源码和测试。填写意图、原状、实际实现、逐项额外工作及其归属、为何需要、省略后果、测试锁定的行为和证据出处。区分明确要求、AI 补充与未知，区分用户流程防御、内部防护和开发治理。未知留空，保留已有内容，最后 --render 更新离线 HTML。不要改原仓库。';
 $('manual').value=msg;
 $('previewPrompt').onclick=()=>{$('manual').hidden=!$('manual').hidden;if(!$('manual').hidden)$('manual').select()};
 btn.onclick=async()=>{
  const status=$('notice'),manual=$('manual');
  try{await navigator.clipboard.writeText(manual.value);status.textContent='已复制 '+g.id+' 的指令，请粘贴到 Agent。未执行。'}
  catch{manual.hidden=false;manual.value=msg;manual.select();status.textContent='浏览器限制剪贴板，请手动复制下方指令。未执行。'}
 }
}

function documents(o){
 if(!o.documents?.length)return '<p>'+(o.docs||o.evidence||[]).map(p=>typeof p==='string'&&p.includes('/')?sourceButton(p,''):esc(p)).join(' · ')+'</p>';
 return o.documents.map(t=>'<p><small>'+esc(t.role)+'</small> '+sourceButton(t.path,'')+'</p>').join('')+
 (o.requirements?.length?'<h3>Requirement · 规范条款</h3>'+o.requirements.map(r=>'<p>'+esc(r.name)+'<br><small>'+esc(r.source)+'</small></p>').join(''):'')
}
let plot=null,land=[],currentLots=[],places=new Map;
const stamps=f=>f.date+' · '+f.sha.slice(0,9);
const landColors={'尚未观察':'#72879f','已迁址':'#78cabf','旧路径移除':'#e2ab8c','待核':'#b3afca','筛选隐藏':'#8799b3','部分迁址':'#8fc4c7'};
const firstFrame=new Map(all.map(p=>[p,F.findIndex(f=>Object.hasOwn(f.rows,p))]));
function assess(){
 const active=new Set(objects.filter(x=>x.active).map(x=>x.p));
 land=zones.map(([title,paths],index)=>{
  const records=paths.map(p=>{
   const first=firstFrame.get(p);
   let last=time;while(last>=0&&!Object.hasOwn(F[last].rows,p))last--;
   let kind=has(p)?active.has(p)?'可见':'筛选隐藏':last<0?'尚未观察':'待核';
   const event=last>=0&&last<time?F[last+1].exits?.[p]:null;
   if(event)kind=event[0]==='move'?'已迁址':event[0]==='removed'?'旧路径移除':'待核';
   return {p,kind,first,last,event}
  });
  const present=paths.filter(has).length,shown=paths.filter(p=>active.has(p)).length;
  const past=records.filter(r=>r.last>=0),moved=past.filter(r=>r.kind==='已迁址');
  const kind=shown?'可见':present?'筛选隐藏':!past.length?'尚未观察':moved.length===past.length?'已迁址':moved.length?'部分迁址':past.every(r=>r.kind==='旧路径移除')?'旧路径移除':'待核';
  return {title,paths,index,records,kind,present,shown,past,moved}
 })
}
function lotInfo(){
 const z=land[plot],f=frame(),last=Math.max(-1,...z.past.map(r=>r.last)),first=Math.min(...z.records.map(r=>r.first));
 const plan=districtPlan.get(z.title);
 const planning=plan?'<div class="block"><b>布局依据 · '+priorityName[plan.role]+'</b><p>'+esc(plan.reason)+'</p><small>'+plan.evidence.map(esc).join(' · ')+'</small></div>':'';
 const summary=last<0?'首次观察于后续快照':(last===time?'当前':'末次观察')+' · '+stamps(F[last])+' · '+z.paths.filter(p=>Object.hasOwn(F[last].rows,p)).length+' 文件';
 const why={'尚未观察':'未来快照有记录，更早版本可能超出采样范围。','筛选隐藏':'清除筛选即可恢复。当前版本仍有这些文件。','待核':'缺少可靠区间证据，可能受预算、同名新路径或旧缓存影响。'};
 $('content').innerHTML='<small>地块沿革 · '+z.kind+'</small><h2>'+esc(z.title)+'</h2><p>本帧 '+z.shown+' / '+z.present+' 可见 · 跨帧 '+z.paths.length+' 条路径</p><p>首次观察 · '+stamps(F[first])+'<br>'+summary+'</p><p>'+esc(why[z.kind]||'按文件汇总。旧路径消失不能证明功能删除。R 为两次快照间的 Git 相似度，不能确定迁移发生的精确时刻。')+'</p>'+planning+
 list(z.records,r=>{
  const e=r.event;return '<div class="block"><b>'+esc(r.p)+'</b><br><small>'+r.kind+' · 首见 '+stamps(F[r.first])+(r.last<0?'':' · 末见 '+stamps(F[r.last]))+'</small>'+
 (e?'<p>'+sourceButton(r.p,F[r.last].sha,0,'旧址 '+F[r.last].sha.slice(0,12))+' → '+sourceButton('',F[r.last+1].sha)+' · '+(e[0]==='move'?'Git R'+e[2]+'%'+fileButton(e[1]):e[0]==='removed'?'Git D · 旧路径移除':'同名新路径 · 迁移待核')+'</p>':'')+'</div>'
 });
 $('tabs').innerHTML='<button id="lotBack">返回城市</button>';$('lotBack').onclick=hide
}
function drawLand(z,pad){
 const tint=landColors[z.kind];
 ctx.save();ctx.setLineDash(z.kind==='尚未观察'?[2,6]:[6,5]);
 drawPath(face(pad),tint+'0c',tint+'aa',1.1);
 ctx.setLineDash([]);
 const dir=z.kind==='旧路径移除'?-1:1;
 if(z.kind!=='尚未观察')for(let i=-.8;i<.95;i+=.18){
  const a=Math.max(-.49,i-.49),b=Math.min(.49,i+.49);
  stroke([a,b].map(t=>screen(pad.x+t*pad.w,pad.y+dir*(t-i)*pad.h)),tint+'34',.8)
 }
 ctx.restore()
}
function moveArc(){
 if(plot==null||!code)return;
 const z=land[plot],r=z.moved.find(r=>places.has(r.event[1])&&has(r.event[1]));
 if(!r||z.present)return;
 const a=currentLots[plot],b=places.get(r.event[1]);
 arch(screen(a.x,a.y),screen(b.x,b.y,b.z),'#80e0ccec',2,4)
}

function details(){
 if(plot!=null&&code)return lotInfo();
 const el=$('content'),f=frame(),o=selected;
 if(focusPath){
  const p=focusPath,linked=cloudsFor(p),edges=f.edges.filter(e=>e[0]===p||e[1]===p);
  el.innerHTML='<small>文件 · '+styles[roles.get(p)??6][0]+'（路径推断） · '+f.sha.slice(0,10)+'</small><h2>'+sourceButton(p,has(p)?f.sha:'')+'</h2>' +sourceButton('',f.sha)+'<p>'+(has(p)?(f.rows[p]??'未知')+' 行 · '+workLabel(workData(p)):'当前快照未收录')+'</p>'+(has(p)?'<h3>文件头说明</h3><p>'+esc(f.headers?.[p]||('headers' in f?'未提供可识别说明':'该快照未采集文件头'))+'</p><small>'+esc(p)+' · '+esc(f.sha.slice(0,12))+'</small>':'')+(has(p)?defectDetails(p):'')+'<h3>关联云 · '+linked.length+'</h3>'+(linked.length?list(linked,b=>link(ids.indexOf(b),b.title,trace(b,p).note)):'<small>未找到此帧的能力映射或归属记录</small>')+'<h3>具体需求</h3>'+list(G.filter(x=>has(p)&&visiblePaths(x).includes(p)),x=>link(ids.indexOf(x),(x.files?'':x.id+' · ')+x.title,trace(x,p).note))+'<h3>静态引用线索</h3>'+list(edges,([a,b,l])=>link(ids.length+all.indexOf(a===p?b:a),(a===p?'→ ':'← ')+(a===p?b:a),'引用方 L'+l)+sourceButton(a,f.sha,l,'引用方 L'+l));
 }else if(o){
  const a=visiblePaths(o),k=o.kind||({explicit:'文档明确',inferred:'归纳候选'}[o.basis]||'未知');
  el.innerHTML='<small>'+esc(k)+' · '+esc(o.id)+'</small><h2>'+esc(o.title)+'</h2>'+documents(o)+
  (o.commits?'<p>提交线索 · '+(o.commits.map(x=>sourceButton('',x)).join(' / ')||'未匹配，时间未知')+'</p>':'')+
  (o.mentions?.length?'<small>文档明确提到的路径 · '+esc(o.mentions.join(' / '))+'</small>':'')+
  (o.files?'':'<p>'+esc(beadData(o).note)+'</p>'+promptPanel(o))+'<button id="toCity">高亮代码 · '+a.filter(has).length+' / '+a.length+' 路径</button>'+evidence(o)+(o.files?'<div id="records"></div>':book(o))+
  (o.files?'<details><summary>能力账本</summary>'+book(o)+'</details>':associations(o))+
  '<details><summary>路径证据 · '+a.length+'</summary>'+list(a,p=>fileButton(p)+'<small>'+esc(trace(o,p).note)+'</small>')+'</details>';
  bindCopy(o);$('toCity').onclick=()=>{cloud=true;cameras[1].flat=false;switchView(true);hide()};
 }else el.innerHTML=code?'<small>按当前指标降序 · 点击追溯</small><h2>文件排行</h2>'+list(objects.filter(x=>x.active).sort((a,b)=>b.value-a.value).slice(0,100),x=>link(ids.length+all.indexOf(x.p),x.p,x.value<0?'未知':x.value)):
 '<div id="records"></div><details><summary>全部能力</summary>'+list(B,objButton)+'</details>';
 mountIndex(o?.files?o:null);
 $('tabs').innerHTML='<button id="back">'+indexTitle+'</button><button id="info">口径</button>';
 $('back').onclick=()=>{code=false;showIndex()};$('info').onclick=info;
 el.scrollTop=0
}
function info(){
 stop();$('drawer').hidden=false;
 $('content').innerHTML='<h2>读图与边界</h2><p>暖窗表示当时窗口内有改动，底光表示至少两次，烟气标出至少三次的前六栋。新缓存还要求最近一次改动在最后 12 次内。活动与质量无关。环境仅供装饰，按本机时钟或所选时段显示，与 Git 日期无关。沿第一父链 '+A.count+' 次提交，等间隔选 '+F.length+' 个 Git 树。'+(A.shallow?'浅克隆，仅本地可见历史。':'')+'需求文档来自当前工作区。时间轴显示关联路径，不能据此推定需求完成日期。</p><p>点击空地查看采样区间。尚未观察、筛选隐藏和待核均不能证明路径被删除。已迁址依据 Git R，旧路径移除只说明路径消失。弧线是源文件引用线索。'+A.missing+' 条路径未纳入能力分区。</p><p>城市楼高对应物理行数，含注释与测试。频率来自最近 '+A.recent.length+' 个第一父提交内截至当时的同路径变化，窗口外为未知。热点取至少 500 行且至少 3 次变化，供复查。</p><p>Rust 外部模块声明与 crate/self/super 导入、Python 导入与 JS/TS 单行相对引用为静态推断，可能遗漏或误判。代码引用独立于云层。低于 160% 时，跨目录的去重有向文件对合并为最多 6 组蓝弧，每 3 对增加一段往返渐变光带，最多 3 段。只表示静态关系数量。关闭活动灯或开启减少动态效果时停止光带动画。放大或点楼查看具体引用，亮点在目标端，最多 100 条。无解析器时不画线。大于 1 MB 或二进制文件只留底座。</p><p>云体悬在跨帧文件中心附近，错层用于避让，高度无指标含义。地块面积按跨帧收录路径数分配。云半径按关联需求数对数缩放，约 92 条封顶。点击查看概要，放大至 160% 先显示少量带标题的代表水珠，优先展示本帧主链证据关联路径多的目标，其次是主线列入，再按原顺序。◆ 代表至少两条主链路径。业务优先级未知。同一需求可关联多朵云。同屏只画一颗水珠，优先放在当前聚焦的云中，详情列出全部映射。云标题数字与映射数包含同路径待核，搜索支持版本目录名，继续放大或平移查看密集区，水珠色相取自当前文档状态，随时间轴变化的是文件证据。半径按本帧去重关联文件数对数增长，7 个封顶，未找到文件时取默认值。最亮表示至少一个文件有主链集成、合并或交付记录，中亮为待核，较暗为无本帧文件证据。主链记录不保证全部文件归属。水珠只展示结构化目标、规范或明确建档的推断需求。提交仅作证据。云边数字为全期关联条目数，含同路径待核线索。⚙ 为支撑，✓ 为测试，◎ 为未归入能力的 Goal 路径。云层仅在城市 3D 可见。橙色为单个 Git 提交自身的变更路径或主链明确集成、交付字段，紫色为主线逐文件映射。灰虚线为待核线索。线宽按去重 SHA、无 SHA 时的来源以及逐文件映射合计，最少一档、四档封顶。点楼反查保留全部匹配云，云名后的 ×N 为该云与文件的来源数。能力只纳入 YAML 显式关联的目标，目录推断单独存在时记一档。流光往返不表示方向或调用。关联按当前需求文档投影，第一父链提交晚于当前帧时隐藏，其他证据时间未知。旧版 facts 需重新采集以获得时间过滤。详情可查出处。</p><p>提交标题提及 ID 是关联线索。补充工作须查证，不能自动认定为 AI 添加。详情中的文件路径可配合时间轴 SHA 用 git show 查看。</p>'
}
function stop(){clearInterval(play);play=null;$('play').textContent='播放'}
function hide(){plot=null;$('drawer').hidden=true;paint()}
function select(o,p='',open=true){
 stop();plot=null;manualPage=null;chooseGroup(o);selected=o;focusPath=p;$('goal').value=o?ids.indexOf(o):'';if(open)$('drawer').hidden=false;update()
}
function switchView(v){stop();code=v;hide();update()}
// Activity is independent of the display clock. Old caches report their exact partial window.
const workSwitch=$('lamps');
let lit=true,plumes=new Set();
workSwitch.onclick=()=>{lit=!lit;update()};
// Path hints only, in precedence order. All elevations end at the original z.
const styles=[
 ['测试','M2 10L7 3 12 10 17 3 22 10V19H2Z',/(^|\/)(__tests__|tests?|specs?|e2e)\/|(^|[\/._-])(test|spec)s?[._-]|(Test|Tests|Spec)\.[^.]+$/],
 ['类型 / 接口','M2 10H6V6H9V2H15V6H18V10H22V19H2Z',/\.d\.[cm]?ts$|\.(pyi|proto|idl)$|(^|[\/._-])(types?|interfaces?|typings)([\/._-])/i],
 ['配置 / 构建','M2 10L7 4H17L22 10V19H2Z',/(^|\/)(makefile|dockerfile|cargo.lock|package.json|build.rs|cmakelists.txt|tsconfig.*\.json)$|\.(toml|ini|ya?ml|cfg|config|gradle)$|[\/.]config[./]/i],
 ['文档','M2 10L22 3V19H2Z',/\.(mdx?|rst|adoc)$|(^|\/)docs?\/|(^|\/)(readme|license)(\.|$)/i],
 ['HTML / UI','M2 10L12 2 22 10V19H2Z',/\.(html?|vue|svelte|[jt]sx|s?css|less|astro)$|(^|\/)(ui|views|components)\//i],
 ['实现候选','M2 5H22V19H2Z',/(^|\/)(src|core|engine|lib|domain|logic)\/.*\.(rs|[cm]?[jt]s|go|py|cs|swift|c|cpp|cc|java|kt|rb|php)$|(^|\/)(main|lib|engine|core)\.(rs|go|py|js|ts|c|cpp)$/i],
 ['通用','M2 9H22V19H2ZM7 6H17',null]
];
const roles=new Map(all.map(p=>[p,styles.findIndex(r=>!r[2]||r[2].test(p))]));
const hiddenRoles=new Set;
const roofControls=$('roofControls');
roofControls.innerHTML=styles.map(([label,path],i)=>'<button data-role="'+i+'" aria-pressed="true"><svg viewBox="0 0 24 22" aria-hidden="true"><path d="'+path+'" fill="#316172" stroke="#b4e4eb" stroke-width="1.5"/></svg>'+label+'</button>').join('')+'<button data-role="all">全部显示</button>';
roofControls.onclick=e=>{
 const b=e.target.closest('[data-role]');if(!b)return;
 const v=b.dataset.role;
 if(v==='all')hiddenRoles.clear();
 else if(hiddenRoles.has(+v))hiddenRoles.delete(+v);else hiddenRoles.add(+v);
 if(plot!=null)plot=null;
 update();syncRoles()
};
function syncRoles(){
 for(const b of roofControls.querySelectorAll('button[aria-pressed]')){
  b.setAttribute('aria-pressed',String(!hiddenRoles.has(+b.dataset.role)))
 }
}

function legendItem(symbol,title,description){
 return '<div class="legend-item"><span class="legend-symbol '+symbol+'" aria-hidden="true"></span><div><strong>'+title+'</strong><p>'+description+'</p></div></div>'
}
function openLegend(){
 const legend=$('legend'),box=$('legendDialog'),metric=$('metric').value;
 const key=code?'city:'+metric+':'+showing():'goals';
 if(key!==legend.dataset.view){
  const item=legendItem;
  const colors={
   freq:'从冷色到暖色表示近期采样窗口内，同一文件路径改动次数由少到多。',
   size:'从冷色到暖色表示当前快照的物理行数由少到多。',
   in:'从冷色到暖色表示当前快照中，静态引用指向该文件的次数由少到多。'
  };
  const city=code?'<h3>地块、楼房与颜色</h3><div class="legend-items">'+
   item('plot','大地块面积',districtPlan.size?'本图采用项目布局规划。核心、支撑与外围的分级影响面积，采样文件数用于容纳文件。点地块可查看规划理由、证据和实际路径数。':'主要按各目录在全部采样快照中出现过的不同文件路径数分配。中央区和河道会影响布局，面积只供粗略比较。点地块可看当前文件数与跨帧路径数。')+
   item('tower','楼高与底面积','楼高按当前快照的物理行数换算，包含注释与测试代码。底面积由格子尺寸和楼底上限决定。')+
   item('heat','楼色 · '+esc($('metric').selectedOptions[0].text),colors[metric]+' 灰色或灰蓝色用于未知值或近期没有活动的文件。紫框标记选中或关联的路径。')+
   item('outline','斜纹与虚框','表示空地或筛选隐藏等状态。点地块可以区分尚未观察、迁址、旧路径移除和待核，并查看证据。')+
   '</div><h3>引用与近期活动</h3><div class="legend-items">'+
   item('reference','蓝弧与流光','蓝弧表示静态代码引用。概览中的渐变光带数量表示目录间引用数量，放大或点楼可看文件关系。流光不表示运行时流量。')+
   item('window','暖窗与烟气','暖窗表示当帧近期窗口内改动过。烟气标出至少改动 3 次的前 6 栋，新缓存还要求最后一次改动在最近 12 次提交内。')+
   item('defect-mark','外立面 · 缺陷记录','已核对且记录为零时用干净饰线，1–2 项显示磨损，3–4 项加裂纹，5 项起加少量火花。未知保持普通外墙。统计截至该帧的累计记录，包含历史上已修复的缺陷。')+
   '</div><h3>屋顶类型</h3><p>屋顶形状按文件路径推断用途。用地图上方的屋顶按钮筛选文件，地块位置保持稳定。</p>':'';
  const goals=!code||showing()?'<h3>功能云与需求</h3><div class="legend-items">'+
   item('cloud-mark','云的大小与数字','表示云关联的不同需求数，可以包含同路径待核线索。代码路径只是定位云的依据。')+
   item('evidence','云与楼之间的线','橙线表示提交路径等明确证据，紫线表示能力映射，灰色虚线表示待核。线越粗，来源越多。')+
   (onlyGit?'<p>此项目暂无结构化 Goal，可查看能力映射和 Git 时间轴。</p>':
    item('drop','需求水珠','放大至 160% 开始显示。同一个 Goal 同屏只显示一颗，所有关联云可在详情查看。颜色表示文档状态，大小表示本帧关联文件数，亮度表示证据等级，金边表示选中。')+
    '<div class="legend-states">'+beadLegend+'</div>')+'</div>':'';
  legend.innerHTML=city+goals;
  legend.dataset.view=key
 }
 box.showModal();
 $('showKey').setAttribute('aria-expanded','true')
}
$('showKey').onclick=openLegend;
$('legendDialog').onclose=()=>{
 $('showKey').setAttribute('aria-expanded','false');
 $('showKey').focus({preventScroll:true})
};
function building(n){
 const i=n.f.role,c=n.color,line=n.marked?violet:null,z=n.z,w=Math.min(n.w,n.h);
 if(i===5||w*S<8)return tower(n,z,c,line);
 const h=Math.min(z*.44,w*.36),base=z-h;
 if(i===6){tower(n,z,c,line);drawPath(face(n,z,.55),null,'#eaffff91',1);return}
 tower(n,base,c,line);
 if(i===1){
  tower({...n,w:n.w*.71,h:n.h*.71},base+h*.5,c,line,false,base);
  tower({...n,w:n.w*.42,h:n.h*.42},z,c,line,false,base+h*.5);return
 }
 const edge=line||(w*S<20?'#dcffff30':'#dcffff75');
 if(i===2){
  const a=face(n,base),b=face(n,z,.54);
  for(let k=0;k<4;k++){const j=(k+1)%4;if(a[j][0]<a[k][0]||!lift)drawPath([a[k],a[j],b[j],b[k]],shade(c,k%2?.64:.82),edge,.7)}
  drawPath(b,c,edge,.9);return
 }
 const profile=i===0?[0,1,0,1,0]:i===3?[0,1]:[0,1,0];
 const row=v=>profile.map((a,k)=>screen(n.x+n.w*(k/(profile.length-1)-.5),n.y+n.h*v,base+h*a));
 const a=row(-.5),b=row(.5),front=cos>0?b:a;
 const last=a.length-1;
 const side=sin>=0?last:0;
 if(lift)drawPath([a[side],b[side],...[-.5,.5].map(v=>screen(n.x+n.w*(side? .5:-.5),n.y-n.h*v,base))],shade(c,.65));
 if(lift)drawPath([...front,screen(n.x+n.w*.5,n.y+Math.sign(cos)*n.h*.5,base)],shade(c,.78),edge,.7);
 for(let k=0;k<last;k++){
  const j=sin>0?k:last-1-k;
  drawPath([a[j],a[j+1],b[j+1],b[j]],i===3?c:j%2?shade(c,.65):c,edge,.8)
 }
 if(i===3)stroke([a[1],b[1]],'#edffffce',1.65)
}
// Isolate the handful of moving marks. No redraw of the map between inputs.
const fxCanvas=$('effects'),fx=fxCanvas.getContext('2d'),reduce=matchMedia('(prefers-reduced-motion: reduce)');
let marks=[],flowing=false,tick,rapid=false,settle,cache=null,edgePlan=null;
function simplify(ms=180){
 rapid=true;clearTimeout(settle);settle=setTimeout(()=>{rapid=false;paint()},ms)
}
let fxDirty=false;
function effectFrame(){
 clearTimeout(tick);
 if(!fxDirty&&!marks.length)return;
 fxDirty=!!marks.length;
 if(document.hidden)return;
 fx.clearRect(0,0,W,H);
 for(const draw of marks)draw();
 if(marks.length&&!reduce.matches&&!rapid)tick=setTimeout(effectFrame,flowing?50:90)
}
function flowBand(x,y,mx,my,a,b,width,color,phase,speed,dash=[]){
 if(rapid||Math.max(x,a,mx)<0||Math.min(x,a,mx)>W||Math.max(y,b,my)<0||Math.min(y,b,my)>H)return;
 const chord=Math.hypot(a-x,b-y);
 if(chord<12)return;
 const spread=clamp(81/chord,.17,.27);
 const point=t=>{
  const u=1-t;
  return [u*u*x+2*u*t*mx+t*t*a,u*u*y+2*u*t*my+t*t*b]
 };
 flowing=true;
 marks.push(()=>{
  const center=.5+(.48-spread)*Math.cos(performance.now()*speed+phase);
  const lo=center-spread,hi=center+spread,span=hi-lo,u=1-lo;
  const start=point(lo),end=point(hi);
  const handle=[start[0]+span*(u*(mx-x)+lo*(a-mx)),start[1]+span*(u*(my-y)+lo*(b-my))];
  const gradient=fx.createLinearGradient(...start,...end);
  for(const [stop,opacity] of [[0,'00'],[.14,'25'],[.31,'ad'],[.46,'f1'],[.54,'ff'],[.68,'c5'],[.86,'49'],[1,'00']]){
   gradient.addColorStop(stop,color+opacity)
  }
  fx.save();
  fx.beginPath();
  if(dash.length){
   // Stroke the full curve so the evidence dashes remain aligned under the moving gradient.
   fx.setLineDash(dash);
   fx.moveTo(x,y);fx.quadraticCurveTo(mx,my,a,b)
  }else{
   fx.moveTo(...start);fx.quadraticCurveTo(...handle,...end)
  }
  fx.lineCap='round';fx.strokeStyle=gradient;fx.lineWidth=width+4;fx.globalAlpha=.33;fx.stroke();
  fx.lineWidth=width;fx.globalAlpha=1;fx.stroke();
  fx.restore()
 })
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(tick);else paint()});
reduce.addEventListener('change',paint);
function quad(x,y,a,b,u,v,color,marked){
 ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+a,y+b);ctx.lineTo(x+a+u,y+b+v);ctx.lineTo(x+u,y+v);ctx.closePath();
 ctx.fillStyle=color;ctx.fill();if(marked){ctx.lineWidth=2;ctx.strokeStyle=violet;ctx.stroke()}
}
function lean(n,x,y){
 const role=n.f.role,w=Math.min(n.w,n.h)*S;
 if(w>=8&&(role===1||role===2||role===6))return building(n);
 const a=n.w*S*cos,b=n.w*S*sin*tilt,u=-n.h*S*sin,v=n.h*S*cos*tilt,h=n.z*S*lift;
 const pitch=w>=8&&(role===0||role===3||role===4),rise=pitch?Math.min(h*.44,w*.36*lift):0,wall=h-rise;
 x-=(a+u)/2;y-=(b+v)/2+wall;
 const X=x+(a>=0?u:0),Y=y+(a>=0?v:0);
 if(wall){
  quad(X,Y,a,b,0,wall,n.wall);
  quad(x+(u<0?a:0),y+(u<0?b:0),u,v,0,wall,n.side)
 }
 if(!pitch)return quad(x,y,a,b,u,v,n.color,n.marked);
 const steps=role===0?4:role===3?1:2,dx=a/steps,dy=b/steps;
 if(rise){
  ctx.beginPath();ctx.moveTo(X,Y);
  for(let k=1;k<=steps;k++)ctx.lineTo(X+k*dx,Y+k*dy-(k%2)*rise);
  ctx.lineTo(X+a,Y+b);ctx.closePath();ctx.fillStyle=n.wall;ctx.fill();
  if(role===3&&u<0)quad(x+a,y+b,u,v,0,-rise,n.side)
 }
 for(let j=0;j<steps;j++){
  const k=sin>0?j:steps-1-j;
  quad(x+k*dx,y+k*dy-(k%2)*rise,dx,dy+(k%2?rise:-rise),u,v,k%2?n.side:n.color,n.marked)
 }
}
function workData(p){
 const f=frame(),recent=A.recent||[],span=f.workSpan??(f.freq?f.index+1-(A.count-recent.length):0);
 if(!(span>0)||!has(p))return {count:null,note:'本帧缺少近期记录 · 活动未知'};
 const data=f.work||f.freq,rec=Object.hasOwn(data,p)?data[p]:null;
 const count=f.work?(rec?.[0]||0):rec||0,age=f.work?rec?.[1]:null;
 return {count,age,span}
}
function workLabel({count,age,span,note}){
 return note||'截至本帧 '+span+' 次第一父提交 · 同路径变更 '+count+' 次'+(age!=null?' · 距最近变更 '+age+' 次提交':'')
}
const defectIndex=new Map(),reviewIndex=new Map();
for(const [rows,index] of [[A.defects,defectIndex],[A.defectReviews,reviewIndex]]){
 for(const row of rows||[]){
  if(!index.has(row.path))index.set(row.path,[]);
  index.get(row.path).push(row)
 }
}
let defectsOn=true,sparkPaths=new Set();
const defectsSwitch=$('defects');
defectsSwitch.onclick=()=>{defectsOn=!defectsOn;update()};
function defectData(path){
 const findings=(defectIndex.get(path)||[]).filter(r=>r.at<=time);
 const review=(reviewIndex.get(path)||[]).filter(r=>r.at<=time).reduce((last,r)=>!last||r.at>last.at?r:last,null);
 return {findings,review,count:findings.length|| (review?0:null)}
}
function defectLabel({count}){
 return count===null?'缺陷记录 · 未知':'累计已记录缺陷 · '+count+' 项'
}
function defectDetails(path){
 const record=defectData(path);
 return '<h3>缺陷记录</h3><p>'+defectLabel(record)+'。按文件路径统计截至本帧的记录。</p>'+
  (record.review?'<small>核对依据 · '+esc(record.review.evidence)+' '+sourceButton('',record.review.snapshot)+'</small>':'')+
  (record.findings.length?list(record.findings,r=>'<p><b>'+esc(r.id)+'</b> · '+esc(r.evidence)+' '+sourceButton('',r.snapshot)+'</p>'):'')
}
function drawDefectFacade(n){
 const count=n.f.defects.count;
 if(!defectsOn||cam().flat||n.dimmed||count===null||!n.f.active||n.z*lift*S<8)return;
 const ground=face(n);
 let side=0;
 for(let i=1;i<4;i++){
  if(ground[(i+1)%4][0]-ground[i][0]<ground[(side+1)%4][0]-ground[side][0])side=i
 }
 const top=face(n,n.z),a=ground[side],b=ground[(side+1)%4],u=top[side];
 const point=(along,up)=>[a[0]+(b[0]-a[0])*along,a[1]+(b[1]-a[1])*along+(u[1]-a[1])*up];
 if(a[0]-b[0]<4)return;
 const line=(coords,color,width)=>stroke(coords.map(([x,y])=>point(x,y)),color,width);
 if(count===0){
  line([[.12,.66],[.88,.66]],'#c7ffff99',1.15);
  line([[.12,.72],[.88,.72]],'#d5ffff55',.7);
  return
 }
 drawPath([[.17,.18],[.54,.14],[.71,.27],[.58,.48],[.25,.42]].map(([x,y])=>point(x,y)),
  count>=3?'#392b2ec7':'#635d4590');
 line([[.22,.51],[.60,.46],[.78,.55]],'#bfa38b9c',.85);
 if(count<3)return;
 const cracks=[[.09,.76],[.35,.66],[.29,.53],[.55,.41],[.48,.30],[.78,.2]];
 line(cracks,'#200f17e8',2.15);
 line([[.35,.66],[.64,.75],[.83,.64]],'#241621cc',1.4);
 if(count<5)return;
 const source=point(.35,.66);
 line([[.11,.12],[.86,.12]],'#f1ab72ad',1.15);
 const size=clamp(S*4,3.5,8);
 // A small warm fault indicator persists when animation is reduced.
 circle(source,size*.27,'#ffcb8b');
 if(rapid||reduce.matches||!sparkPaths.has(n.f.p))return;
 const phase=all.indexOf(n.f.p)*190;
 marks.push(()=>{
  const age=(performance.now()+phase)%2450;
  if(age>260)return;
  const t=age/260,[x,y]=source;
  fx.save();fx.globalAlpha=1-t;fx.strokeStyle='#ffd685';fx.lineWidth=1.2;fx.beginPath();
  for(const [dx,dy] of [[1.18,-.87],[-.7,-.72],[.31,-1.4]]){
   fx.moveTo(x+dx*size*t*.35,y+dy*size*t*.35);
   fx.lineTo(x+dx*size*(.67+t),y+dy*size*(.67+t))
  }
  fx.stroke();fx.restore()
 })
}
function drawActivity(n){
 const f=n.f;
 if(!lit||!code||cam().flat||!f?.active||!f.work.count)return;
 const {count,age}=f.work,level=Math.min(4,count),[x,y]=screen(n.x,n.y,n.z);
 if(x< -90||x>W+90||y< -60||y>H+120||n.w*S<3)return;
 const bright=scenery.value==='22'||(scenery.value==='local'&&(new Date().getHours()>=19||new Date().getHours()<6));
 const ground=face(n),height=n.z*S*lift;
 ctx.save();
 ctx.globalAlpha*=(bright?1:.9)*(age==null?1:1-.38*age/32);
 const amber='#ffbd68';
 ctx.shadowBlur=objects.length>300&&S<2?0:bright?9:5;ctx.shadowColor='#ffad38c9';
 if(count>1)drawPath(face(n,0,1+.025*level),null,'#ffa84588',Math.min(2,.55+level*.33));
 for(let i=0;i<4;i++){
  const a=ground[i],b=ground[(i+1)%4],span=a[0]-b[0];
  if(span<=2)continue;
  const cols=Math.min(10,Math.max(1,Math.floor(span/6))),rows=Math.max(1,Math.min(level,Math.floor(height/6)));
  for(let j=0;j<rows;j++)for(let k=0;k<cols;k++){
   if((k*3+j*2+i)%5>=level&&k!==Math.floor(cols/2))continue;
   const u=(k+.52)/cols,xx=a[0]-u*span,yy=a[1]+(b[1]-a[1])*u-height*(.5+j)/rows;
   const half=Math.min(3,span/cols*.26),slope=(a[1]-b[1])/span*half;
   stroke([[xx-half,yy-slope],[xx+half,yy+slope]],j%2?amber:'#ffda8a',clamp(height*.45/rows,1.25,3))
  }
 }
 if(plumes.has(f.p)){
  const [a,b]=screen(n.x+n.w*.18,n.y,n.z),h=clamp(6*S,4,10);
  ctx.shadowBlur=0;ctx.fillStyle='#433d40';ctx.fillRect(a-h*.23,b-h,h*.46,h);
  stroke([[a-h*.28,b-h],[a+h*.28,b-h]],amber,1.5);
  const motion=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  marks.push(()=>{
  const t=motion&&!reduce.matches?performance.now()/4000:.15;
  for(let j=0;j<5;j++){
   const v=(t+j/5+all.indexOf(f.p)*.13)%1;
   const xx=a+h*v*(1+.4*Math.sin(v*6)),yy=b-h*(1.5+v*4.4),r=h*(.48+.95*v);
   const fog=fx.createRadialGradient(xx,yy,0,xx,yy,r);
   fog.addColorStop(0,'rgba(235,231,214,'+(.36*(1-v))+')');fog.addColorStop(1,'rgba(235,231,214,0)');
   fx.fillStyle=fog;fx.fillRect(xx-r,yy-r,2*r,2*r)
  }
  })
 }
 ctx.restore()
}

let refsOn=true;
const refsSwitch=$('references');
refsSwitch.onclick=()=>{refsOn=!refsOn;update()};
function referenceArcs(loc){
 if(!code||!refsOn)return;
 const aggregate=cam().zoom<1.6&&!focusPath&&!relationFocus;
 if(rapid&&!focusPath&&!selected&&objects.length>250){
  let budget=14;
  for(const [a,b] of frame().edges){
   const u=loc.get(a),v=loc.get(b);
   if(!u?.f.active||!v?.f.active||u===v)continue;
   const p=screen(u.x,u.y,u.z),q=screen(v.x,v.y,v.z);
   if(Math.max(p[0],q[0])<0||Math.min(p[0],q[0])>W||Math.max(p[1],q[1])<0||Math.min(p[1],q[1])>H+145)continue;
   arch(p,q,u.marked||v.marked?'#89dfffcc':'#88cdff55',1,1.5);if(!--budget)break
  }
  return
 }
 if(!edgePlan||edgePlan.aggregate!==aggregate){
 const dir=p=>p.slice(0,Math.max(0,p.lastIndexOf('/'))),groups=new Map,seen=new Set,lines=[];
 for(const [a,b] of frame().edges){
  if(focusPath&&a!==focusPath&&b!==focusPath)continue;
  const u=loc.get(a),v=loc.get(b);
  if(!u?.f.active||!v?.f.active||u===v)continue;
  const key=a+'\0'+b;
  if(seen.has(key))continue;
  seen.add(key);
  if(relationFocus&&!u.marked&&!v.marked)continue;
  const both=u.marked&&v.marked;
  const hot=relationFocus?both:!!(focusPath||u.marked||v.marked);
  const da=dir(a),db=dir(b);
  const line={u,v,hot};
  lines.push(line);
  if(!aggregate||da===db)continue;
  const k=da<db?da+'\0'+db:db+'\0'+da;
  if(!groups.has(k))groups.set(k,{left:new Set,right:new Set,items:[],hot:false});
  const group=groups.get(k);
  group.left.add(da<db?u:v);group.right.add(da<db?v:u);
  group.items.push(line);group.hot||=hot
 }
 const bundles=[...groups.values()].filter(g=>g.items.length>=3).sort((a,b)=>b.hot-a.hot||b.items.length-a.items.length).slice(0,6);
 for(const g of bundles)for(const line of g.items)line.grouped=true;
 edgePlan={aggregate,bundles,lines:lines.filter(l=>!l.grouped).sort((a,b)=>b.hot-a.hot)}
 }
 const {bundles,lines}=edgePlan;
 const project=n=>screen(n.x,n.y,n.z);
 const centre=set=>[...set].reduce(([x,y],n)=>{const p=project(n);return [x+p[0]/set.size,y+p[1]/set.size]},[0,0]);
 let left=rapid&&!focusPath?15:100;
 for(const {u,v,hot} of lines){
  const p=project(u),q=project(v);
  if(Math.max(p[0],q[0])<0||Math.min(p[0],q[0])>W||Math.max(p[1],q[1])<0||Math.min(p[1],q[1])>H+145)continue;
  arch(p,q,relationFocus?(hot?'#78dcff80':'#759bac22'):hot?'#78dcffde':selected?'#83cef325':'#83cef35b',hot?1.8:1,hot?2.5:1.6);
  if(!--left)break
 }
 const motion=lit&&!cam().flat&&!document.hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
 for(const g of bundles){
  const [x,y]=centre(g.left),[a,b]=centre(g.right),n=g.items.length;
  const mx=(x+a)/2,my=(y+b)/2-clamp(Math.hypot(x-a,y-b)*.39,32,110);
  ctx.save();ctx.globalAlpha=selected&&!g.hot?.43:1;
  ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(mx,my,a,b);
  ctx.strokeStyle=g.hot?'#7ee6ff':'#73caffbd';ctx.lineWidth=1.3+Math.min(1.7,n*.13);ctx.stroke();
  const count=Math.min(3,Math.floor(n/3));
  for(let i=0;i<count;i++){
   if(motion)flowBand(x,y,mx,my,a,b,2.7,'#cef8ff',(i+.25)*Math.PI/count,.00125);
   else if(!rapid){const t=(i+1)/(count+1),u=1-t;circle([u*u*x+2*u*t*mx+t*t*a,u*u*y+2*u*t*my+t*t*b],1.9,'#cef8ff')}
  }
  ctx.restore()
 }
}

let relationFocus=false;
function update(reuse=false){
 if(!onlyGit&&searchTime!==time)searchMap(!$('matches').hidden);
 // Reuse spatial topology only for time changes with an identical path set.
 const old=reuse===true&&code&&cache&&cache.nodes.length===Object.keys(frame().rows).length&&cache.nodes.every(n=>has(n.f.p))?cache:null;
 cache=edgePlan=null;cloudKey='';
 refsSwitch.hidden=!code;refsSwitch.classList.toggle('active',refsOn);refsSwitch.setAttribute('aria-pressed',String(refsOn));
 const f=frame(),query=code?$('query').value.toLowerCase():'',metric=$('metric').value;
 const hits=new Set(focusPath?[focusPath]:visiblePaths(selected)),incoming=new Map;
 if(metric==='in')for(const [a,b] of f.edges)incoming.set(b,(incoming.get(b)||0)+1);
 objects=(old?objects.map(f=>f.p):all.filter(has)).map(p=>{
  const n=f.rows[p],c=f.freq?f.freq[p]||0:-1,value=metric==='freq'?c:metric==='size'?n??-1:incoming.get(p)||0;
  return {p,n,c,value,role:roles.get(p),work:workData(p),defects:defectData(p),hit:hits.has(p),active:(!code||!hiddenRoles.has(roles.get(p)))&&p.toLowerCase().includes(query)&&(!hot||n>=500&&c>=3)}
 });
 relationFocus=!!(code&&showing()&&selected&&!focusPath&&objects.some(f=>f.active&&f.hit));
 defectsSwitch.hidden=!code;defectsSwitch.disabled=cam().flat;
 defectsSwitch.setAttribute('aria-pressed',String(defectsOn));
 defectsSwitch.classList.toggle('active',defectsOn&&!cam().flat);
 sparkPaths=new Set(objects.filter(o=>o.active&&o.defects.count>=5&&(!relationFocus||o.hit))
  .sort((a,b)=>b.defects.count-a.defects.count).slice(0,4).map(o=>o.p));
 workSwitch.hidden=!code;workSwitch.disabled=cam().flat;workSwitch.setAttribute('aria-pressed',String(lit));workSwitch.classList.toggle('active',lit&&!cam().flat);
 plumes=new Set(objects.filter(f=>f.active&&f.work.count>=3&&(f.work.age==null||f.work.age<12)).sort((a,b)=>b.work.count-a.work.count).slice(0,6).map(f=>f.p));
 if(old){
  const fileMap=new Map(objects.map(f=>[f.p,f]));
  old.places.clear();
  old.t=null;
  for(const n of old.nodes){
   const p=n.f.p,f=fileMap.get(p);
   refreshNode(n,f,metric);
   if(f.active)old.places.set(p,n)
  }
  cache=old
 }
 assess();$('layers').hidden=false;$('cloud').hidden=!code;$('cloud').disabled=cam().flat;$('cloud').title='仅限 3D · 点选后显示文件映射';
 $('cloud').classList.toggle('active',showing());$('cloud').setAttribute('aria-pressed',String(showing()));
 $('clear').disabled=!(selected||focusPath||hot||query);
 $('codeTools').hidden=!code;roofControls.hidden=!code;$('code').classList.toggle('active',code);$('global').classList.toggle('active',!code);
 $('range').value=time;$('prev').disabled=!time;$('next').disabled=time===F.length-1;
 $('date').textContent=f.date+' · '+(time+1)+' / '+F.length;
 $('milestone').textContent=f.sha.slice(0,8)+'  '+f.title;$('milestone').title=f.title;
 $('marks').style.setProperty('--pos',(F.length===1?100:time*100/(F.length-1))+'%');
 const display=$('change');
 if(!display.children.length)display.innerHTML='<b></b><span></span><small></small>';
 const visible=objects.filter(f=>f.active).length,hiddenLinks=objects.filter(f=>!f.active&&f.hit).length;
 const text=[code?'可见 '+visible+' / '+objects.length+' 文件'+(objects.length!==f.total?' · 树 '+f.total:''):objects.length+' / '+f.total+' 文件', (focusPath|| (selected?selected.title:code?objects.reduce((v,x)=>v+(x.n||0),0).toLocaleString()+' 行 · '+f.edges.length+' 条引用线索':B.length+' 个功能块 · '+G.length+' 条需求与历史线索')),(code?(hiddenLinks?'关联中隐藏 '+hiddenLinks+' 个文件':hiddenRoles.size?'隐藏 '+hiddenRoles.size+' 类':visible+' 筛选命中'):Object.keys(A.books).length+' 份账本')];
 text.forEach((s,i)=>{if(display.children[i].textContent!==s)display.children[i].textContent=s});
 if(!$('drawer').hidden)details();paint()
}
const slotPlans=new Map;let lastStep=-Infinity;function go(i){const scrub=objects.length>250&&performance.now()-lastStep<650;lastStep=performance.now();if(scrub)simplify(320);prior=scrub?new Map:new Map(objects.map(x=>[x.p,x.n]));changedAt=scrub?-Infinity:performance.now();time=clamp(i,0,F.length-1);if(!has(focusPath))focusPath='';update(true)}
const heightFor=n=>n?4+Math.pow(Math.log2(n+1)/12,2)*65:2;
function refreshNode(n,f,metric){
 const baseTone=lit&&!cam().flat&&f.work.count===0&&metric==='freq'?'#465e70':f.value<0?'#526676':heat[Math.min(4,Math.floor(5*Math.log1p(f.value)/Math.log1p(metric==='size'?7000:40)))];
 n.f=f;n.marked=f.hit||f.p===focusPath;
 n.dimmed=relationFocus&&!n.marked;
 const tone=n.dimmed?shade(baseTone,.52):baseTone;
 if(n.color!==tone){n.color=tone;n.wall=shade(tone,.66);n.side=shade(tone,.45)}
 n.from=heightFor(prior.get(f.p));n.to=heightFor(f.n)
}
function render(now){
 busy=false;advanceKeyboard(now);marks=[];flowing=false;setup();grid();
 const key=+narrow()+':'+code+':'+cam().flat;
 if(cache?.key!==key){cache=null;edgePlan=null}
 const slots=slotPlans.get(key)||new Map;slotPlans.set(key,slots);
 const mobile=narrow(),sets=zones,cols=mobile?2:Math.max(1,Math.ceil(Math.sqrt(sets.length*1.45))),rows=Math.ceil(sets.length/cols);
 const plan=cityPlans[+mobile],lots=plan.lots;
 if(code)cityGround(plan);
 currentLots=lots;places=cache?.places||new Map;
 const dx=(mobile?590:880)/cols,dy=(mobile?730:500)/rows;
 const t=reduce.matches?1:clamp((performance.now()-changedAt)/600,0,1);
 if(t<1&&!rapid)paint();
 const metricMode=$('metric').value;
 const fileMap=cache?null:new Map(objects.map(x=>[x.p,x])),nodes=cache?.nodes||[],locations=cache?.locations||new Map;

 const hit=new Set(focusPath?[focusPath]:visiblePaths(selected));
 for(const [i,[title,files,o]] of sets.entries()){
  const pad=code?lots[i]:{x:(i%cols-(cols-1)/2)*dx,y:(Math.floor(i/cols)-(rows-1)/2)*dy,w:dx*.94,h:dy*.88};
  const marked=o&&selected===o||hit.size&&files.some(p=>hit.has(p)&&has(p))||o&&selected?.blocks?.includes(o.id);
  if(code){
   const dimDistrict=relationFocus&&!marked;
   if(dimDistrict)ctx.globalAlpha=.36;
   if(!cam().flat&&scenery.value!=='off'){
    ctx.save();ctx.shadowColor='#02091099';ctx.shadowBlur=Math.min(16,7*S);drawPath(face(pad,-6),'#0b1926b0');ctx.restore()
   }
   const z=land[i],garden=plan.gardens[i];
   const {nx,ny,w,h}=garden;
   if(!z.shown){
    if(!z.present)drawLandscape(garden.vacant);
    drawLand(z,pad)
   }else{
    tower(pad,0,marked?'#242238':dimDistrict?'#101e29':'#173344',marked?'#9173af':'#365c71',false,-6);
    drawLandscape(garden.spare);
    for(let j=0;j<files.length;j++){
     const plaza=garden.parcels[j].plaza;
     if(plaza&&has(files[j])&&(!relationFocus||hit.has(files[j])))drawPlaza(plaza)
    }
    streetGrid(pad,nx,ny,w,h,marked)
   }
  if(dimDistrict)ctx.globalAlpha=1;
  const target={zone:pad,title,lot:i};area(pad,0,target,dimDistrict?backgroundAreas:hitAreas);
  if(!dimDistrict&&(!showing()||!(selected||focusPath)||marked||S>1.2))label(screen(pad.x,pad.y+pad.h*(z.shown?.38:0)),title.slice(0,24)+'  '+(z.shown?z.shown+(z.present!==z.shown?'/'+z.present:''):z.kind),target,z.shown?92:90,landColors[z.kind]||(marked?violet:'#dbf5ff'),!!z.shown);
  }
  {
   if(cache)continue;
   const nx=Math.ceil(Math.sqrt(files.length*pad.w/pad.h)),ny=Math.ceil(files.length/nx),w=pad.w*.91/nx,h=pad.h*.77/ny;
   files.forEach((p,j)=>{
    const slot=(code?plan.gardens[i].parcels[j]:slots.get(p))||{x:pad.x+(j%nx-(nx-1)/2)*w,y:pad.y+(Math.floor(j/nx)-(ny-1)/2)*h-pad.h*.06};slots.set(p,slot);
    const f=fileMap.get(p);if(!code||!f)return;
    const n={x:slot.x,y:slot.y,wall:'',side:'',from:0,to:0,distance:0,w:slot.w,h:slot.h,z:0,color:'',marked:false,target:{p},f};
    refreshNode(n,f,metricMode);nodes.push(n);locations.set(p,n);if(f.active)places.set(p,n)
   })
  }
 }
 if(!cache)cache={key,lots,slots,nodes,locations,places};
 if(cache.t!==t){for(const n of nodes)n.z=n.to*t+n.from*(1-t);cache.t=t}
 const clouds=showing();
 const orderKey=clouds?null:cos+':'+sin;
 let order=cache.order;
 if(clouds||!order||cache.orderKey!==orderKey){
  order=nodes.slice();
  if(clouds){
   if(pendingFocus){
    const q=skyGeometry(slots).get(pendingFocus.b);
    if(q){
     const row={...q,b:pendingFocus.b};
     const p=pendingFocus.g&&cloudPoints(row).find(d=>d.entry.g===pendingFocus.g)||q;
     cam().target={x:p.x,y:p.y,z:p.z};aim(cam());
     pendingFocus=null;paint();return
    }
    pendingFocus=null
   }
   placeClouds(slots,order)
  }
  for(const n of order)n.distance=clouds?depth(n)*lift+(n.puff?n.z:n.z/2)*tilt:depth(n);
  order.sort((a,b)=>a.distance-b.distance);
  if(!clouds){cache.order=order;cache.orderKey=orderKey}
 }
 if(clouds&&code&&!focusPath)skyPaint(locations);
 const detailed=!rapid&&t===1,query=$('query').value;
 for(const n of order){
  if(n.puff){drawPuff(n);continue}
  const px=cx+(n.x*cos-n.y*sin)*S,py=cy+(n.x*sin+n.y*cos)*tilt*S,pad=(n.w+n.h)*S*.52+4;
  if(px+pad<0||px-pad>W||py+pad<0||py-pad-n.z*lift*S>H)continue;
  if(hiddenRoles.has(n.f.role))continue;
  const f=n.f,alpha=!f.active?.09:n.dimmed?.23:selected&&!n.marked?.56:1;
  if(alpha!==1)ctx.globalAlpha=alpha;
  if(detailed){building(n);if(!n.dimmed)drawActivity(n);drawDefectFacade(n)}else lean(n,px,py);if(alpha!==1)ctx.globalAlpha=1;
  if(f&&!f.active)continue;
  const areas=n.dimmed?backgroundAreas:hitAreas;
  if(detailed&&objects.length<250)area(n,n.z,n.target,areas);
  else areas.push({tower:n,target:n.target,px,py,pad,top:py-n.z*lift*S});
  if(f&&!n.dimmed&&(n.marked||detailed&&(hot||query||S>2.4))){
   const ray=showing()&&rays.find(r=>r.p===f.p);
   if(showing()&&S<1.5&&f.p!==focusPath&&(!ray||rays.indexOf(ray)>=3))continue;
   const tone=ray?['','#c4d0dd','#d4b2ff','#ffca84'][ray.rank]:n.marked?violet:'#d3ebf6';
   label(screen(n.x,n.y,n.z+8),f.p.split('/').pop()+(ray?(focusPath?' · '+rays.length+' 云':' ×'+ray.n):''),n.target,n.marked?111:50,tone)
  }
 }
 referenceArcs(locations);
 if(showing()&&code&&focusPath)skyPaint(locations);
 moveArc();if(showing()){
  drawDrops();
  const row=cloudRows.find(r=>r.b===expanded);
  if(!onlyGit&&cam().zoom>=1.6&&!focusPath)$('hint').textContent='先看主链路径较多的需求 · 继续放大或聚焦云看更多';
  if(row&&cam().zoom>=1.6&&cloudCount(row.b))$('hint').textContent=(selected&&!selected.files?selected.id+' · ':'')+'视野内 '+(row.drops||[]).filter(d=>d.px>=0&&d.px<W&&d.py>=0&&d.py<H).length+' / '+cloudCount(row.b)+' 项 · 继续放大或检索';
 }else if(!onlyGit)$('density').textContent=G.length+' 个独立 Goal · '+membershipCount+' 次映射';
 drawLabels();effectFrame();
}


const rgMode=false;
// Orthographic city renderer. World coordinates never depend on the Goal or the date.
const canvas=$('map'), ctx=canvas.getContext('2d'), heat=['#397d91','#4fbeb2','#b6d783','#f4ae59','#ff7056'], violet='#d3abff';
const cameras=[{},{},{}],cam=()=>cameras[rgMode?2:+code];
let W,H,S,cos,sin,tilt,lift,cx,cy,hitAreas=[],backgroundAreas=[],busy=false,labels=[],viewBoxes=[],districts,plots;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const screen=(x,y,z=0)=>[cx+(x*cos-y*sin)*S,cy+((x*sin+y*cos)*tilt-z*lift)*S];
const depth=o=>o.x*sin+o.y*cos;
const face=(o,z=0,m=1)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>screen(o.x+u*o.w*m/2,o.y+v*o.h*m/2,z));
const narrow=()=>canvas.clientWidth<560&&canvas.clientHeight>canvas.clientWidth;
function home(c,isCode){
 Object.assign(c,{target:null,zoom:1,angle:-.28,elev:isCode?.84:.92,scenic:false,pan:false,flat:false});
}
cameras.forEach((c,i)=>home(c,i===1));
function resetCamera(){const flat=cam().flat;home(cam(),code);cam().flat=flat;paint()}
function paint(){if(!busy){busy=true;requestAnimationFrame(render)}}
function setup(){
 W=canvas.clientWidth;H=canvas.clientHeight;
 const dpr=Math.min(2,devicePixelRatio||1);
 if(canvas.width!==Math.round(W*dpr)||canvas.height!==Math.round(H*dpr)){
  canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr)
 }
 if(fxCanvas.width!==canvas.width||fxCanvas.height!==canvas.height){fxCanvas.width=canvas.width;fxCanvas.height=canvas.height}
 fx.setTransform(dpr,0,0,dpr,0,0);
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
 const c=cam();
 // Use a lower orbit and an elevated world focus for the city panorama.
 // Freeze that basis once the user moves, even if the backdrop is toggled.
 if(code&&!c.target&&c.zoom===1&&c.angle===-.28&&c.elev===(c.scenic ? .385 : .84)){
  c.scenic=!narrow()&&!showing()&&scenery.value!=='off';
  c.elev=c.scenic ? .385 : .84
 }
 basis(c);
 const [width,height]=rgMode?(narrow()?[430,600]:[745,420]):narrow()?[620,790]:[930,565];
 const fitAngle=c.flat?0:code?.28:.24;
 const u=Math.abs(Math.cos(fitAngle)),v=Math.abs(Math.sin(fitAngle));
 const planKey=[W,manualPage,c.zoom>=1.6,showing()].join('/');
 if(cloudKey!==planKey){planClouds();cloudKey=planKey}
 const base=!code?Math.min((W-45)/(narrow()?850:1240),(H-70)/710):showing()?Math.min((W-46)/(narrow()?870:1200),(H-62)/(narrow()?705:675)):Math.min((W-26)/(width*u+height*v),(H-72)/((width*v+height*u)*(c.flat?1:c.scenic ? .59 : .75)+(c.flat?0:46)));
 c.unit=Math.max(.08,base);
 aim(c);
 hitAreas=[];backgroundAreas=[];labels=[];viewBoxes=[];
 $('flat').classList.toggle('active',c.flat);$('orbit').classList.toggle('active',!c.flat);
 $('pan').hidden=c.flat;$('pan').textContent=c.pan?'平移':'旋转';$('pan').classList.toggle('active',c.pan);
 $('scale').textContent=Math.round(c.zoom*100)+'%';
 let hint=showing()?cloudHint:(narrow()?'捏合缩放':'滚轮缩放')+' · 拖动'+(c.flat||c.pan?'平移':'旋转')+' · 点文件查 Goal';
 if(showing()&&onlyGit&&!focusPath)hint='点击云查看对应的历史证据';
 if(showing()&&!onlyGit&&c.zoom>=1.6&&!cloudRows.length)hint='平移定位云团';
 if(!c.flat&&!narrow()&&!(selected||focusPath))hint+=' · WASD 移动 · 空格拖动平移';
 if(!showing()&&(selected||focusPath))hint='点空白处或按 Esc 取消选择';
 if($('hint').textContent!==hint)$('hint').textContent=hint
}
function drawPath(pts,fill,line,width=1,close=true){
 ctx.beginPath();for(let i=0;i<pts.length;i++)i?ctx.lineTo(...pts[i]):ctx.moveTo(...pts[i]);if(close)ctx.closePath();
 if(fill){ctx.fillStyle=fill;ctx.fill()}
 if(line){ctx.lineWidth=width;ctx.strokeStyle=line;ctx.stroke()}
}
function stroke(pts,color,width=1){drawPath(pts,null,color,width,false)}
function circle([x,y],r,color){ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill()}
// Decorative only. Cache separately from the picking surface and the Git clock.
const scenery=$('scenery'),backdrop=document.createElement('canvas');
let skyKey='',clockTick;
function syncScenery(){
 clearInterval(clockTick);
 if(scenery.value==='local')clockTick=setInterval(()=>{
  if(!document.hidden&&!cam().flat)paint()
 },60000);
 paint()
}
scenery.onchange=syncScenery;
function atmosphere(){
 const c=cam(),mode=scenery.value;
 scenery.disabled=c.flat;
 if(c.flat||mode==='off'||W<1||H<1)return false;
 const now=new Date(),hour=mode==='local'?now.getHours()+now.getMinutes()/60:Number(mode);
 const key=[W,H,mode,hour,c.angle,tilt,cx,cy,S,code].join('/');
 if(key!==skyKey){
  skyKey=key;backdrop.width=W;backdrop.height=H;
  const g=backdrop.getContext('2d'),day=hour>=6&&hour<19,phase=day?(hour-6)/13:((hour+5)%24)/11;
  const twilight=day&&(hour<7.5||hour>=17);
  const palette=!day?['#040d21','#15274c','#49668a','#152841','#081321','#cceaff']:twilight?
   ['#141e3a','#714665','#ffa66e','#44334f','#101827','#ffedbb']:
   ['#0d3656','#3e819d','#b6dada','#244963','#0d2131','#fff8d6'];
  // Orthographic projection has no vanishing point. Extend the pad bases at
  // z=-6 into a finite haze band behind the entire city, with no hard seam.
  const floor=-6;
  const atDepth=d=>screen(-d*sin,-d*cos,floor)[1];
  const far=atDepth(810),mist=atDepth(610);
  const fade=clamp((.82-tilt)/.26,0,1),visibility=fade*fade*(3-2*fade);
  const gradient=(top,bottom,stops)=>{
   const grad=g.createLinearGradient(0,top,0,bottom);stops.forEach(([t,k])=>grad.addColorStop(t,k));return grad
  };
  const ground=gradient(atDepth(920),atDepth(-770),[[0,palette[3]],[.22,day?(twilight?'#493643':'#244155'):'#182a42'],[.49,day?'#142737':'#101f31'],[1,'#081321']]);

  if(visibility>0&&mist>0){
   g.save();
   const sky=gradient(far-340*S,far,[[0,palette[0]],[.72,palette[1]],[1,palette[2]]]);
   g.fillStyle=sky;g.fillRect(0,0,W,Math.max(0,mist));
   // Sample a distant azimuth panorama through the same camera basis.
   // Its tangent plane tracks pan and orthographic magnification.
   const bearing=(az,alt)=>{
    const a=az+c.angle,forward=Math.cos(a);
    if(forward<=.01)return null;
    const u=810*Math.tan(a),z=810*Math.tan(alt)/forward;
    return screen(u*cos-810*sin,-u*sin-810*cos,floor+z)
   };
   const glow=(x,y,r,color)=>{
    const grad=g.createRadialGradient(x,y,0,x,y,r);grad.addColorStop(0,color);grad.addColorStop(1,color.slice(0,7)+'00');
    g.fillStyle=grad;g.fillRect(x-r,y-r,r*2,r*2)
   };
   let seed=70;
   const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
   if(!day)for(let i=0;i<1850;i++){
    const q=bearing(rnd()*Math.PI*2,rnd()*.78),v=rnd();
    if(!q||q[0]<0||q[0]>W||q[1]<0||q[1]>far)continue;
    g.fillStyle=v>.91?'#e0ebffcf':'#ddeeff65';g.fillRect(...q,.55+v,.55+v);
    if(v>.96)glow(...q,5,'#a8caff50')
   }
   const orb=bearing(.28+(phase-.5)*1.36,.056+.114*Math.sin(phase*Math.PI));
   if(orb){
    const [sx,sy]=orb,r=16*S;
    glow(sx,sy,r*(twilight?13:8),palette[5]+(day?'7d':'45'));
    g.fillStyle=palette[5];g.beginPath();g.arc(sx,sy,r,0,Math.PI*2);g.fill();
    if(!day){g.fillStyle=sky;g.beginPath();g.arc(sx+r*.46,sy-r*.32,r*.91,0,Math.PI*2);g.fill()}
   }
   // Integer harmonics close the panorama after each full turn.
   for(let j=0;j<3;j++){
    const dist=815-j*60;
    g.fillStyle=gradient(far-105*S,mist,[[0,palette[0]],[.64,palette[3]],[1,palette[4]]]);
    g.globalAlpha=[.38,.66,.94][j];g.beginPath();g.moveTo(0,mist);
    for(let x=0;x<=W+2;x+=2){
     const u=(x-cx)/S,t=Math.atan2(u,dist)-c.angle+.37*j;
     const ridge=Math.abs(Math.sin(7*t+.55*Math.sin(13*t)))+.29*Math.sin(31*t)+.13*Math.sin(67*t)+.047*Math.sin(153*t)+.023*Math.sin(411*t);
     const z=9+(53-12*j)*Math.max(.04,ridge);
     g.lineTo(x,atDepth(dist)-z*lift*S)
    }
    g.lineTo(W,mist);g.fill()
   }
   g.restore();
   g.save();g.globalCompositeOperation='destination-in';g.globalAlpha=visibility;
   g.fillStyle=gradient(atDepth(770),mist,[[0,'#ffffff'],[.42,'#ffffffb0'],[1,'#ffffff00']]);g.fillRect(0,0,W,H);g.restore()
  }
  g.save();g.globalCompositeOperation='destination-over';g.fillStyle=ground;g.fillRect(0,0,W,H);g.restore();

 }
 ctx.save();ctx.globalAlpha=clamp(1-(cam().zoom-1.55)*.45,.26,1);ctx.drawImage(backdrop,0,0,W,H);ctx.restore();
 return true
}
function grid(){
 const withSky=atmosphere();
 if(code){drawOutskirts(withSky);return}
 if(withSky||rapid)return;
 const gap=clamp(32*S,16,64);
 ctx.fillStyle='#7abacf24';
 for(let x=cx%gap;x<W;x+=gap)for(let y=cy%gap;y<H;y+=gap)ctx.fillRect(x,y,1.35,1.35)
}
function shade(color,m){
 const k=color+m;if(shades.has(k))return shades.get(k);
 const v=parseInt(color.slice(1),16);
 const result='rgb('+[16,8,0].map(s=>Math.floor((v>>s&255)*m)).join(',')+')';shades.set(k,result);return result
}
const shades=new Map;
function tower(o,z,color,outline,details=false,base=0){
 const bottom=face(o,base),top=face(o,z);
 if(lift){
  for(let i=0;i<4;i++){
   const j=(i+1)%4;
   if(top[j][0]>=top[i][0])continue;
   const a=bottom[i],b=bottom[j],u=top[i],v=top[j];
   drawPath([a,b,v,u],shade(color,i%2?.45:.66),outline||shade(color,.78),outline?1.5:.6);
   if(details){
    const steps=Math.floor((z-base)/9);
    for(let k=1;k<steps;k++){
     const offset=k*lift*S*(z-base)/steps;
     stroke([[a[0],a[1]-offset],[b[0],b[1]-offset]],'#06152470',Math.max(1,S*2));
    }
   }
  }
 }
 drawPath(top,color,outline||'#d2f4ff55',outline?2:.7);
 if(details){
  drawPath(face(o,z,.76),shade(color,.83),'#e8ffff6a',.8);
  drawPath(face(o,z,.55),color);
 }
 return top
}
function road(a,b,active){
 const dx=Math.sign(b.x-a.x),dy=Math.sign(b.y-a.y);
 const p=screen(a.x+dx*a.w/2,a.y+dy*a.h/2),q=screen(b.x-dx*b.w/2,b.y-dy*b.h/2);
 const m=[(p[0]+q[0])/2,(p[1]+q[1])/2];
 ctx.setLineDash([5,4]);
 stroke([p,q],active?'#70ddcd':'#4c6674',2*S);
 ctx.setLineDash([]);const aa=Math.atan2(q[1]-p[1],q[0]-p[0]);
 drawPath([0,2.35,-2.35].map(t=>[m[0]+Math.cos(aa+t)*8*S,m[1]+Math.sin(aa+t)*8*S]),active?'#9cfbe9':'#67828d')
}
function area(o,z,target,areas){
 const bottom=face(o),top=face(o,z);
 const hull=top.concat(bottom).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 const side=points=>{let out=[];for(const p of points){
  while(out.length>1){const a=out.at(-2),b=out.at(-1);
   if((b[0]-a[0])*(p[1]-a[1])>(b[1]-a[1])*(p[0]-a[0]))break;
   out.pop()
  }out.push(p)
 }out.pop();return out};
 areas.push({pts:side(hull).concat(side(hull.reverse())),target})
}
function label(pt,text,target,rank,color,large=false){
 labels.push({pt,text,target,rank,color,large})
}
const widths=new Map;
function drawLabels(){
 labels.sort((a,b)=>b.rank-a.rank);
 for(const {pt:[px,py],text,target,color,large,rank} of labels){
  const size=target.drop?(W<600?11:13):target.cloud?(W<600?12:14):large?(W<600?12:14):(W<600?12:13),height=size+(large?13:9);
  ctx.font=(target.cloud?'500 ':large?'600 ':'500 ')+size+'px system-ui,sans-serif';
  const key=ctx.font+'|'+text;
  if(!widths.has(key)){if(widths.size>4000)widths.clear();widths.set(key,ctx.measureText(text).width)}
  const width=widths.get(key)+(large?23:14);
  const x=(large||target.drop)&&px>0&&px<W?clamp(px-width/2,5,W-width-5):px-width/2;
  const tx=x+width/2;
  if(x<-4||x+width>W+4)continue;
  for(const offset of (target.drop?[0,1,-Math.ceil((target.point.radius*2+36)/(height+4)),2]:target.cloud?[0,-1,-2,3]:rank>=90?[0,1,-1,2,-2]:[0])){
   const y=py-height/2+offset*(height+4);
   if(y<0||y+height>H||y<50&&x<295||y+height>H-31&&x<300||x+width>W-57&&y+height>H-136)continue;
   if(viewBoxes.some(b=>b.x<x+width+4&&b.x+b.w+4>x&&b.y<y+height+3&&b.y+b.h+3>y))continue;
   if(offset)stroke([[px,target.drop?target.point.py:py],[px,y+height/2]],color+'75',.8);
   if(target.cloud||target.drop){
    if(target.drop){ctx.beginPath();ctx.roundRect(x,y,width,height,6);ctx.fillStyle=target.o===selected?'#31281bef':'#091c2acd';ctx.fill()}
    ctx.save();ctx.shadowColor='#07131f';ctx.shadowBlur=5;ctx.fillStyle=color;ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(text,tx,y+height/2);ctx.restore();
    const box={x,y,w:width,h:height,target};viewBoxes.push(box);hitAreas.push(box);break
   }
   ctx.beginPath();ctx.roundRect(x,y,width,height,large?8:5);ctx.fillStyle=large?'#0c1928f5':'#091420e8';ctx.fill();
   ctx.strokeStyle=color+(showing()?'34':large?'af':'70');ctx.lineWidth=1;ctx.stroke();
   ctx.fillStyle=color;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,tx,y+height/2);
   const box={x,y,w:width,h:height,target};viewBoxes.push(box);hitAreas.push(box);break
  }
 }
}
function arch(p,q,color,width,dotRadius){
 const mid=[(p[0]+q[0])/2,(p[1]+q[1])/2-Math.min(145,Math.hypot(q[0]-p[0],q[1]-p[1])*.44)];
 ctx.beginPath();ctx.moveTo(...p);ctx.quadraticCurveTo(...mid,...q);
 ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();circle(q,dotRadius,color.slice(0,7))
}
// The optical axis intersects the navigation plane at the stored world target.
// Recompute the basis even between animation frames (wheel/pinch events can coalesce).
function basis(c){
 const a=c.flat?0:c.angle,e=showing()?clamp(c.elev-.31,.2,1.43):c.elev;
 cos=Math.cos(a);sin=Math.sin(a);tilt=c.flat?1:Math.sin(e);lift=c.flat?0:Math.cos(e)
}
function targetOf(c){
 return c.target||{x:0,y:0,z:!code?286:showing()?132:c.scenic?136:0}
}
function aim(c){
 const t=targetOf(c);
 S=c.unit*c.zoom;
 cx=W/2-(t.x*cos-t.y*sin)*S;
 cy=H/2-((t.x*sin+t.y*cos)*tilt-t.z*lift)*S
}
function onPlane(x,y,z){
 const u=(x-cx)/S,v=((y-cy)/S+z*lift)/tilt;
 return {x:u*cos+v*sin,y:v*cos-u*sin,z}
}
function panBy(dx,dy){
 const c=cam();basis(c);aim(c);
 c.target=onPlane(W/2-dx,H/2-dy,targetOf(c).z)
}
function center(o,zoom,z=0){
 const c=cam();c.target={x:o.x,y:o.y,z};c.zoom=zoom;tip.hidden=true;paint()
}
function anchor(t){
 if(!t)return null;
 if(t.zone)return {...t.zone,z:0};
 if(t.p)return places.get(t.p);
 if(t.drop)return t.point;
 if(t.cloud)return cloudRows.find(r=>r.b===t.o&&r.r);
 return null
}
function at(x,y){
 const hit=hitAt(hitAreas,x,y);
 // A ghost may overlap a selectable tower, but should never activate its ground tile.
 return hit?.zone&&hitAt(backgroundAreas,x,y)?undefined:hit
}
function hitAt(areas,x,y){
 return areas.findLast(b=>{

  if(b.tower){
   if(Math.abs(x-b.px)>b.pad||y>b.py+b.pad||y<b.top-b.pad)return false;
   const n=b.tower,a=onPlane(x,y,0),q=onPlane(x,y,n.z);
   let lo=0,hi=1;
   for(const k of ['x','y']){
    const r=(k==='x'?n.w:n.h)/2,d=q[k]-a[k],v=n[k]-a[k];
    if(!d){if(Math.abs(v)>r)return false;continue}
    lo=Math.max(lo,v/d-r/Math.abs(d));hi=Math.min(hi,v/d+r/Math.abs(d))
   }
   return lo<=hi
  }
  if(!b.pts)return x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h;
  let inside=false;
  for(let i=0,j=b.pts.length-1;i<b.pts.length;j=i++){
   const [ax,ay]=b.pts[i],[bx,by]=b.pts[j];
   if(ay>y!==by>y&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside
  }return inside
 })?.target
}
function zoomBy(factor,x,y){
 const c=cam(),z=clamp(c.zoom*factor,.45,showing()?36:10);
 if(z===c.zoom)return;
 basis(c);aim(c);
 const t=targetOf(c);
 if(x==null){
  const row=showing()&&factor>1&&cloudRows.find(r=>r.b===expanded&&r.r);
  if(row){
   const p=row.endpoint||row;
   c.target={x:t.x+.63*(p.x-t.x),y:t.y+.63*(p.y-t.y),z:t.z+.63*(p.z-t.z)}
  }
 }else{
  // A single screen ray has many possible depths. Prefer the hovered layer.
  const h=anchor(at(x,y))?.z??t.z;
  const k=1-c.zoom/z;
  c.target=onPlane(W/2+(x-W/2)*k,H/2+(y-H/2)*k,h)
 }
 c.zoom=z;tip.hidden=true;paint()
}
function projection(flat){const c=cam();if(c.flat===flat)return;stopKeyboard();c.flat=flat;update()}
$('flat').onclick=()=>projection(true);$('orbit').onclick=()=>projection(false);
$('full').onclick=resetCamera;$('pan').onclick=()=>{cam().pan=!cam().pan;paint()};
$('plus').onclick=()=>zoomBy(1.4);$('minus').onclick=()=>zoomBy(1/1.4);
canvas.onwheel=e=>{e.preventDefault();simplify();
 zoomBy(Math.exp(-clamp(e.deltaY,-220,220)*.0025),e.offsetX,e.offsetY)};
// The first click may open the drawer, resizing the map before click two.
function deselect(){
 if(!selected&&!focusPath&&plot==null)return;
 pendingFocus=null;firstAnchor=null;tip.hidden=true;
 if(restoreMap)Object.assign(restoreMap,{selected:null,focusPath:'',expanded:null,drawer:true});
 hide();select(null,'',false)
}
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape'||e.defaultPrevented||e.isComposing||pointers.size)return;
 if(e.target.closest('dialog,input,textarea,select,[contenteditable]')||document.querySelector('dialog[open]'))return;
 if(!$('matches').hidden){$('matches').hidden=true;return}
 deselect()
});
let firstAnchor;
canvas.onclick=e=>{
 if(moved||spaceGrab||e.detail===2)return;
 const hit=at(e.offsetX,e.offsetY);
 firstAnchor=anchor(hit);if(hit)activate(hit);else if(e.button===0&&!hitAt(backgroundAreas,e.offsetX,e.offsetY))deselect()
};
canvas.ondblclick=e=>{
 if(moved||spaceGrab)return;
 e.preventDefault();
 const q=firstAnchor||anchor(at(e.offsetX,e.offsetY));firstAnchor=null;
 if(q)center(q,Math.min(showing()?36:10,cam().zoom*1.6),q.z);
 else if(!hitAt(backgroundAreas,e.offsetX,e.offsetY))zoomBy(1.6,e.offsetX,e.offsetY)
};
const moveKeys=new Set();
let keyboardStart=0,keyboardFrame=0;
function stopKeyboard(){
 moveKeys.clear();
 keyboardStart=keyboardFrame=0
}
function advanceKeyboard(now){
 if(!moveKeys.size)return;
 if(cam().flat||document.activeElement!==canvas){stopKeyboard();return}
 const dt=Math.max(0,Math.min(40,now-keyboardFrame))/1000;
 keyboardFrame=now;
 const dx=Number(moveKeys.has('KeyA'))-Number(moveKeys.has('KeyD'));
 const dy=Number(moveKeys.has('KeyW'))-Number(moveKeys.has('KeyS'));
 if(dx||dy){
  const ramp=reduce.matches?1:.24+.76*Math.min(1,Math.max(0,now-keyboardStart)/140);
  const speed=Math.min(W,H)*.72*ramp*dt/Math.hypot(dx,dy);
  panBy(dx*speed,dy*speed);
  simplify()
 }
 paint()
}
canvas.onkeydown=e=>{
 const c=cam();
 if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
 if(e.code==='Space'&&!c.flat){
  spaceGrab=true;canvas.style.cursor=pointers.size?'grabbing':'grab';e.preventDefault();return
 }
 if(!c.flat&&['KeyW','KeyA','KeyS','KeyD'].includes(e.code)){
  e.preventDefault();
  if(!e.repeat){
   if(!moveKeys.size)keyboardFrame=keyboardStart=performance.now();
   moveKeys.add(e.code);paint()
  }
  return
 }
 const m={ArrowLeft:[1,0],ArrowRight:[-1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];
 if(m){if(e.repeat)simplify();panBy(m[0]*W*.1,m[1]*H*.1)}
 else if(e.key==='r'||e.key==='R')c.angle+=.2;
 else if(['+','=','-'].includes(e.key))zoomBy(e.key==='-'?.8:1.25);
 else return;
 e.preventDefault();paint()
};
const pointers=new Map();
let moved=false,spaceGrab=false;
function releaseGrab(){
 stopKeyboard();
 spaceGrab=false;
 if(!pointers.size)canvas.style.cursor="grab"
}
canvas.onblur=releaseGrab;
window.addEventListener("blur",releaseGrab);
window.addEventListener("keyup",e=>{
 if(e.code==="Space"){
  spaceGrab=false;
  if(!pointers.size)canvas.style.cursor="grab"
 }
 if(moveKeys.delete(e.code)&&!moveKeys.size)stopKeyboard()
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseGrab()});
canvas.onpointerdown=e=>{
 canvas.focus({preventScroll:true});
 tip.hidden=true;canvas.setPointerCapture(e.pointerId);
 pointers.set(e.pointerId,{x:e.offsetX,y:e.offsetY,startX:e.offsetX,startY:e.offsetY});moved=pointers.size>1||spaceGrab
};
canvas.onpointermove=e=>{
 const c=cam(),p=pointers.get(e.pointerId),x=e.offsetX,y=e.offsetY;
 if(!p){if(e.pointerType!=='touch')tooltip(x,y);return}
 if(!moved&&Math.hypot(x-p.startX,y-p.startY)<4)return;
 simplify();moved=true;canvas.style.cursor='grabbing';
 const dx=x-p.x,dy=y-p.y;
 if(pointers.size>1){
  const q=[...pointers.values()].find(v=>v!==p);
  zoomBy(Math.hypot(x-q.x,y-q.y)/Math.max(1,Math.hypot(p.x-q.x,p.y-q.y)),(p.x+q.x)/2,(p.y+q.y)/2);
  panBy(dx/2,dy/2)
 }else if(c.flat||c.pan||spaceGrab||e.shiftKey||e.buttons===2){panBy(dx,dy)}
 else{c.angle+=dx*.008;c.elev=clamp(c.elev+dy*.006,showing()?.51:.26,showing()?1.74:1.48)}
 p.x=x;p.y=y;paint()
};
canvas.onpointerleave=()=>tip.hidden=true;
canvas.onpointercancel=e=>pointers.delete(e.pointerId);
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onpointerup=e=>{
 const press=pointers.get(e.pointerId);
 pointers.delete(e.pointerId);canvas.style.cursor='grab';
 if(press&&Math.hypot(e.offsetX-press.startX,e.offsetY-press.startY)>=4)moved=true;
 if(moved){firstAnchor=null;paint()}
};
new ResizeObserver(paint).observe(canvas);
const tip=$('hover');
function activate(t){if(!t)return;if(t.zone){if(!land[t.lot].shown||districtPlan.has(land[t.lot].title)){stop();plot=t.lot;$('drawer').hidden=false;lotInfo();paint()}else center(t.zone,2.1);return}if(t.o?.files)return showIndex(t.o);if(t.drop)expanded=t.point.row.b;select(t.o||null,t.p||'',true)}
function hoverStat(icon,value,label){
 return '<span class="hover-stat"><span aria-hidden="true">'+icon+'</span><span class="hover-sr">'+esc(label)+' </span>'+esc(value)+'</span>'
}
function fileTooltip(file){
 const {p,n,role,work,defects}=file;
 const slash=p.lastIndexOf('/');
 const [kind,roof]=styles[role]||styles.at(-1);
 const header=frame().headers?.[p]?.trim();
 const links=showing()?cloudsFor(p).length:0;
 const icon='<svg viewBox="0 0 24 22" aria-hidden="true"><path d="'+roof+'" fill="#316172" stroke="#b4e4eb" stroke-width="1.5"/></svg>';
 return '<div class="hover-file-head">'+icon+'<strong>'+esc(p.slice(slash+1))+'</strong><span class="hover-sr">'+esc(kind)+'（路径推断）</span></div>'+
  (slash>=0?'<div class="hover-dir">'+esc(p.slice(0,slash+1))+'</div>':'')+
  (header?'<p class="hover-description">'+esc(header)+'</p>':'')+
  '<div class="hover-stats">'+
  (n==null?'':hoverStat('≡',n+' 行','物理行数'))+
  (work.count==null?'':hoverStat('↻',work.count,'近 '+work.span+' 次第一父提交内的文件改动次数'))+
  (defects.count==null?'':hoverStat('⚠',defects.count,'累计缺陷数'))+
  (links?hoverStat('☁',links,'关联云数量'):'')+'</div>'
}
function tooltip(x,y){
 const t=at(x,y);
 tip.hidden=!t;
 if(!t)return;
 const file=objects.find(f=>f.p===t.p);
 if(file){
  const html=fileTooltip(file);
  if(tip.innerHTML!==html)tip.innerHTML=html
 }else{
  const text=t.drop?[t.o.id,t.o.title,beadData(t.o).note,t.entry.book].join(' · '):t.cloud?
   t.o.title+(focusPath&&rays.some(r=>r.row.b===t.o)?' · '+rays.find(r=>r.row.b===t.o).note:'')+
   ' · '+cloudCount(t.o)+' 项需求 · 映射 '+items(t.o).length+' 条 · 点击追溯':t.o?.title||t.title;
  if(tip.firstElementChild||tip.textContent!==text)tip.textContent=text
 }
 tip.style.left=clamp(x+12,0,W-tip.offsetWidth)+'px';
 const below=y+14,above=y-tip.offsetHeight-10;
 tip.style.top=clamp(below+tip.offsetHeight<=H||above<0?below:above,0,Math.max(0,H-tip.offsetHeight))+'px'
}
initFind();
syncScenery();
$('brandName').textContent=A.name;
ids.forEach((o,i)=>$('goal').add(new Option((o.files?'能力 · ':o.id+' · ')+o.title,i)));
$('goal').onchange=e=>{const o=ids[e.target.value];if(o?.files)return showIndex(o);if(o&&entryFor.has(o))return locate(entryFor.get(o));select(o||null,'',!!o)};
$('cloud').onclick=()=>{cloud=!cloud;cam().elev=clamp(cam().elev,.26,1.48);hide();update()};
$('clear').onclick=()=>{if(!onlyGit){resetSearch();}hot=false;$('query').value='';$('hot').classList.remove('active');hide();select(null,'',false)};
$('global').onclick=()=>{code=false;if(selected){select(selected,'',true)}else showIndex()};$('findGoal').onclick=()=>{code=false;showIndex()};
$('findGoal').textContent=indexTitle+' · '+G.length;$('code').onclick=()=>switchView(true);
$('toggle').onclick=()=>{stop();if(!$('drawer').hidden)return hide();$('drawer').hidden=false;details();paint()};
$('content').onclick=e=>{const src=e.target.closest('[data-source]');if(src)return openSource(src);const dest=e.target.closest('[data-jump]');if(dest)return locate(entryFor.get(selected),B[+dest.dataset.jump]);const b=e.target.closest('[data-id]');if(b){const i=+b.dataset.id;if(i>=ids.length){const p=all[i-ids.length];code=true;select(null,p,true)}else if(ids[i]?.files)showIndex(ids[i]);else if(b.closest('#results')&&entryFor.has(ids[i]))locate(entryFor.get(ids[i]));else select(ids[i])}};
$('close').onclick=hide;$('help').onclick=()=>{details();info()};
$('hot').onclick=()=>{hot=!hot;$('hot').classList.toggle('active',hot);update()};
$('metric').onchange=update;$('query').oninput=update;
$('range').max=F.length-1;$('range').oninput=e=>{stop();go(+e.target.value)};
$('prev').onclick=()=>{stop();go(time-1)};$('next').onclick=()=>{stop();go(time+1)};
$('latest').onclick=()=>{stop();go(F.length-1)};
$('milestone').onclick=()=>{details();info();$('content').innerHTML='<h2>'+esc(frame().title)+'</h2><p>'+sourceButton('',frame().sha,0,frame().sha)+'</p><small>与上一个采样版本相比 · 按路径与 Git 对象</small>'+list(frame().delta,([s,p])=>link(ids.length+all.indexOf(p),p,s))};
$('play').disabled=F.length<2;
$('play').onclick=()=>{if(play)return stop();hide();if(time===F.length-1)go(0);$('play').textContent='暂停';play=setInterval(()=>{go(time+1);if(time===F.length-1)stop()},2300)};
$('marks').innerHTML=F.map(()=>'<i></i>').join('');
update();
