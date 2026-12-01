import {buildFinance,summarize} from './model.mjs';
const $=id=>document.getElementById(id),fmt=n=>'Rs. '+(n/100).toLocaleString('en-LK',{minimumFractionDigits:2,maximumFractionDigits:2}),el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;};
let csrf='',data=null,model=null,page='Dashboard',loading=false,report=null,reportPage=0,reportQuery='';
const pages=['Dashboard','Sales','Collections','Commissions','Credit & settlements','Returns & refunds','Entrepreneurs','Products','Reports','Data quality'];
const kinds={'Sales':['Sales','CAMY retained sales'],'Collections':['COD recorded collections','Direct cash','Direct verified bank','COD awaiting collection','Direct outstanding','Bank verification pending'],'Commissions':['Commission paid','Commission payable','Commission reconciliation required'],'Credit & settlements':['Credit settlements','Outstanding credit','Credit limit','Available credit','Credit verification pending','Past-due issued request value'],'Returns & refunds':['Refunds paid','Refund payable']};
async function api(action,body){const response=await fetch('api.php?action='+action,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:body===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:body===undefined?undefined:JSON.stringify(body)});const j=await response.json();if(!response.ok){const e=new Error(j.message||'Request failed');e.status=response.status;throw e;}return j;}
function showLogin(){data=model=null;if($('reportDialog').open)$('reportDialog').close();report=null;$('view').replaceChildren();$('stamp').textContent='';$('app').hidden=true;$('login').hidden=false;$('loginForm').reset();}
function showApp(){$('login').hidden=true;$('app').hidden=false;load();}
async function init(){try{const s=await api('session');csrf=s.csrf;if(s.authenticated)showApp();else showLogin();}catch(e){$('loginError').textContent=e.message;}}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();const b=e.currentTarget.querySelector('button');b.disabled=true;$('loginError').textContent='';try{const f=new FormData(e.currentTarget),s=await api('login',{email:f.get('email'),password:f.get('password')});csrf=s.csrf;showApp();}catch(e){$('loginError').textContent=e.message;}finally{b.disabled=false;}});
$('logout').onclick=async()=>{try{await api('logout',{});showLogin();await init();}catch(e){$('status').textContent=e.message;}};
function localDay(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Colombo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
$('from').value=localDay().slice(0,7)+'-01';$('to').value=localDay();
for(const n of pages){const b=el('button',n);b.onclick=()=>{page=n;render();};$('nav').append(b);}
async function load(){if(loading)return;loading=true;$('refresh').disabled=true;$('status').textContent='Loading current CAMY records…';try{const next=await api('data');data=next;model=buildFinance(data);$('status').textContent='';$('stamp').textContent='Updated '+new Date(data.asOf).toLocaleString('en-LK',{timeZone:'Asia/Colombo'});render();}catch(e){data=model=null;$('view').replaceChildren();$('stamp').textContent='';$('status').textContent=e.message;if(e.status===401){showLogin();await init();}}finally{loading=false;$('refresh').disabled=false;}}
$('refresh').onclick=load;for(const id of ['from','to','type'])$(id).onchange=()=>{if(id!=='type')$('period').value='custom';render();};

const labels={'Sales':'Net delivered sales','CAMY retained sales':'CAMY retained COD value','COD recorded collections':'Recorded COD collections','Direct cash':'Direct cash received','Direct verified bank':'Verified bank receipts','COD awaiting collection':'COD awaiting collection','Direct outstanding':'Direct payment due','Bank verification pending':'Bank proof awaiting review','Commission paid':'Commission paid','Commission payable':'Commission due','Commission reconciliation required':'Commission under review','Credit settlements':'Verified repayments','Outstanding credit':'Outstanding credit','Credit limit':'Total credit limit','Available credit':'Unused limit before reservations','Credit verification pending':'Repayments awaiting review','Past-due issued request value':'Past-due request value','Refunds paid':'Refunds paid','Refund payable':'Refunds due'};
const currentKinds=new Set(['COD awaiting collection','Direct outstanding','Bank verification pending','Commission payable','Commission reconciliation required','Outstanding credit','Credit limit','Available credit','Credit verification pending','Past-due issued request value','Refund payable']);
const descriptions={Dashboard:'A clear overview of CAMY’s financial activity.',Sales:'Delivered sales and CAMY’s retained COD value.',Collections:'Money recorded as received and payments still due.',Commissions:'Entrepreneur payouts and amounts requiring review.','Credit & settlements':'Outstanding credit, repayments and requests that need attention.','Returns & refunds':'Refund payments and outstanding refund obligations.',Entrepreneurs:'Current member account balances.',Products:'Current product catalogue and warehouse availability.',Reports:'Choose a report, review its records, then download it.','Data quality':'Source records that need to be checked before using the totals.'};
const palette=['#bc1936','#4772a7','#27977e','#e3a044','#8b78bc','#64748b'];
const cents=v=>v==null||v===''||!Number.isFinite(Number(v))?null:Math.round(Number(v)*100);
const sum=rows=>rows.reduce((n,r)=>n+r.amount,0);
const fmtMaybe=n=>n===null?'Unknown':fmt(n);
function setPeriod(){const today=localDay(),y=Number(today.slice(0,4)),m=Number(today.slice(5,7)),p=$('period').value;
  const iso=(yr,mo,day)=>new Date(Date.UTC(yr,mo-1,day)).toISOString().slice(0,10);
  $('fromLabel').hidden=$('toLabel').hidden=p!=='custom';
  if(p==='month'){$('from').value=today.slice(0,7)+'-01';$('to').value=today;}
  else if(p==='today'){$('from').value=$('to').value=today;}
  else if(p==='last'){$('from').value=iso(y,m-1,1);$('to').value=iso(y,m,0);}
  else if(p==='year'){$('from').value=y+'-01-01';$('to').value=today;}
  else if(p==='all'){$('from').value=$('to').value='';}
  render();
}
$('period').onchange=setPeriod;
function section(title,sub){const p=el('section',undefined,'panel');p.append(el('h2',title));if(sub)p.append(el('p',sub,'muted panel-sub'));return p;}
function selected(){return summarize(model,$('from').value,$('to').value,$('type').value);}
function scope(current=false){return current?'Current balances • all dates • '+$('type').value:'Period: '+($('from').value||'Earliest')+' to '+($('to').value||'Latest')+' • '+$('type').value;}
function makeReport(title,keys,s=selected()){
  const dated=keys.filter(k=>!currentKinds.has(k)),current=keys.filter(k=>currentKinds.has(k)),rows=[];
  for(const r of s.events.filter(r=>dated.includes(r.kind)).sort((a,b)=>b.date.localeCompare(a.date)))rows.push([r.date,r.id,r.type,labels[r.kind]||r.kind,r.detail,r.amount/100]);
  for(const r of s.balances.filter(r=>current.includes(r.kind)))rows.push(['Current',r.id,r.type,labels[r.kind]||r.kind,r.detail,r.amount/100]);
  const onlyCurrent=!dated.length;
  return {title,scope:dated.length&&current.length?scope()+' • Current rows are not date-filtered':scope(onlyCurrent),headers:['Date / basis','Record ID','Channel','Transaction / balance','Details','Amount (LKR)'],rows,moneyCols:[5],keys,flags:model.warnings.length};
}
function item(title,amount,keys,sub){return {title,amount,keys,sub};}
function cardGrid(items,where=$('view')){const grid=el('div',undefined,'tiles');for(const q of items){const b=el('button',undefined,'tile metric');b.type='button';const top=el('div',undefined,'metric-top');top.append(el('span',q.title),el('span','↗','metric-arrow'));b.append(top,el('strong',fmt(q.amount)),el('small',q.sub|| (q.keys.every(k=>currentKinds.has(k))?'Current balance':'Selected period')));b.onclick=()=>openReport(makeReport(q.title,q.keys));grid.append(b);}where.append(grid);}
function svgNode(tag,attrs={},content){const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(content!==undefined)n.textContent=content;return n;}
function chartFrame(title,sub){const p=section(title,sub);p.classList.add('chart-panel');return p;}
function chartSvg(title,w=560,h=235){const svg=svgNode('svg',{viewBox:'0 0 '+w+' '+h,role:'img','aria-label':title,class:'chart-svg'});svg.append(svgNode('title',{},title));return svg;}
function short(n){return new Intl.NumberFormat('en-LK',{notation:'compact',maximumFractionDigits:1}).format(n/100);}
function bars(title,sub,values){
  const p=chartFrame(title,sub);
  if(!values.length||values.every(v=>v[1]===0)){p.append(el('div','No recorded values for this view.','chart-empty'));return p;}
  const w=560,h=235,left=64,right=18,top=18,bottom=43,plot=h-top-bottom,available=w-left-right,lo=Math.min(0,...values.map(v=>v[1])),hi=Math.max(0,...values.map(v=>v[1])),span=hi-lo||1,Y=v=>top+(hi-v)/span*plot,base=Y(0),svg=chartSvg(title,w,h);
  for(let i=0;i<=4;i++){const v=lo+span*i/4,y=Y(v);svg.append(svgNode('line',{x1:left,x2:w-right,y1:y,y2:y,stroke:'#e5e9ef'}),svgNode('text',{x:left-8,y:y+4,'text-anchor':'end',fill:'#657285','font-size':11},short(v)));}
  svg.append(svgNode('line',{x1:left,x2:w-right,y1:base,y2:base,stroke:'#a8b2c0','stroke-width':1.4}));
  const step=available/values.length,bw=Math.min(48,step*.62);
  values.forEach(([name,n],i)=>{const x=left+step*(i+.5),y=Y(n),rect=svgNode('rect',{x:x-bw/2,y:Math.min(y,base),width:bw,height:Math.max(Math.abs(base-y),n===0?0:1),rx:3,fill:palette[i%palette.length]});rect.append(svgNode('title',{},name+': '+fmt(n)));svg.append(rect,svgNode('text',{x,y:h-16,'text-anchor':'middle','font-size':10,fill:'#647084'},name.length>15?name.slice(0,13)+'…':name));});
  p.append(svg);const legend=el('div',undefined,'chart-legend');values.forEach(([name,n],i)=>{const row=el('div',undefined,'legend-item'),dot=el('span',undefined,'dot c'+i%palette.length);row.append(dot,el('span',name),el('strong',fmt(n)));legend.append(row);});p.append(legend);return p;
}
function trend(title,sub,periods,series){
 const p=chartFrame(title,sub);if(!periods.length||series.every(s=>s.values.every(v=>v===0))){p.append(el('div','No transactions in the selected period.','chart-empty'));return p;}
 const w=660,h=260,left=65,right=20,top=20,bottom=40,plot=h-top-bottom,all=series.flatMap(s=>s.values),lo=Math.min(0,...all),hi=Math.max(0,...all),span=hi-lo||1,Y=v=>top+(hi-v)/span*plot,X=i=>left+(w-left-right)*(periods.length===1?.5:i/(periods.length-1)),svg=chartSvg(title,w,h);
 for(let i=0;i<=4;i++){const v=lo+span*i/4,y=Y(v);svg.append(svgNode('line',{x1:left,x2:w-right,y1:y,y2:y,stroke:'#e5e9ef'}),svgNode('text',{x:left-8,y:y+4,'text-anchor':'end',fill:'#657285','font-size':11},short(v)));}
 svg.append(svgNode('line',{x1:left,x2:w-right,y1:Y(0),y2:Y(0),stroke:'#a8b2c0'}));
 periods.forEach((m,i)=>svg.append(svgNode('text',{x:X(i),y:h-14,'text-anchor':'middle',fill:'#647084','font-size':10},m)));
 series.forEach((s,i)=>{const color=palette[i];svg.append(svgNode('polyline',{points:s.values.map((v,j)=>X(j)+','+Y(v)).join(' '),fill:'none',stroke:color,'stroke-width':3,'stroke-linecap':'round','stroke-linejoin':'round'}));s.values.forEach((v,j)=>{const dot=svgNode('circle',{cx:X(j),cy:Y(v),r:4,fill:color,stroke:'#fff','stroke-width':1.5});dot.append(svgNode('title',{},periods[j]+' '+s.name+': '+fmt(v)));svg.append(dot);});});
 p.append(svg);const legend=el('div',undefined,'chart-legend horizontal');series.forEach((s,i)=>{const r=el('div',undefined,'legend-item');r.append(el('span',undefined,'dot c'+i),el('span',s.name));legend.append(r);});p.append(legend);
 const detail=el('details',undefined,'chart-details');detail.append(el('summary','View chart values'));const tbl=makeTable(['Month',...series.map(s=>s.name)],periods.map((m,i)=>[m,...series.map(s=>s.values[i]/100)]),series.map((s,i)=>i+1));detail.append(tbl);p.append(detail);return p;
}
function donut(title,sub,values){if(values.some(v=>v[1]<0))return bars(title,sub,values);const p=chartFrame(title,sub),total=values.reduce((a,v)=>a+v[1],0);if(total<=0){p.append(el('div','No recorded values for this view.','chart-empty'));return p;}
 const wrap=el('div',undefined,'donut-wrap'),svg=chartSvg(title,220,220),radius=73,c=2*Math.PI*radius;svg.append(svgNode('circle',{cx:110,cy:110,r:radius,fill:'none',stroke:'#edf0f4','stroke-width':29}));let offset=0;
 values.forEach(([name,n],i)=>{if(n<=0)return;const len=c*n/total,r=svgNode('circle',{cx:110,cy:110,r:radius,fill:'none',stroke:palette[i%palette.length],'stroke-width':29,'stroke-dasharray':len+' '+(c-len),'stroke-dashoffset':-offset,transform:'rotate(-90 110 110)'});r.append(svgNode('title',{},name+': '+fmt(n)));svg.append(r);offset+=len;});
 svg.append(svgNode('text',{x:110,y:105,'text-anchor':'middle',fill:'#647084','font-size':12},'Total LKR'),svgNode('text',{x:110,y:126,'text-anchor':'middle',fill:'#182230','font-size':19,'font-weight':700},short(total)));wrap.append(svg);const legend=el('div',undefined,'chart-legend');values.forEach(([name,n],i)=>{const r=el('div',undefined,'legend-item');r.append(el('span',undefined,'dot c'+i%palette.length),el('span',name),el('strong',fmt(n)));legend.append(r);});wrap.append(legend);p.append(wrap);return p;
}
function chartGrid(...charts){const g=el('div',undefined,'charts');g.append(...charts);$('view').append(g);}
function makeTable(headers,rows,moneyCols=[]){const scroll=el('div',undefined,'scroll'),t=el('table'),thead=el('thead'),tr=el('tr');for(const h of headers)tr.append(el('th',h));thead.append(tr);t.append(thead);const tbody=el('tbody');for(const row of rows){const tr=el('tr');row.forEach((v,i)=>{const isMoney=moneyCols.includes(i);tr.append(el('td',isMoney&&typeof v==='number'?fmt(Math.round(v*100)):v??'—',isMoney?'num':''));});tbody.append(tr);}t.append(tbody);scroll.append(t);if(!rows.length)scroll.append(el('p','No matching records.','chart-empty'));return scroll;}
function openReport(r){report=r;reportPage=0;reportQuery='';$('reportTitle').textContent=r.title;$('reportScope').textContent=r.scope;renderReport();if(!$('reportDialog').open)$('reportDialog').showModal();}
function matchingReport(){if(!report)return [];const q=reportQuery.trim().toLowerCase();return report.rows.filter(r=>!q||r.some(v=>String(v??'').toLowerCase().includes(q)));}
function renderReport(){if(!report)return;const body=$('reportBody');body.replaceChildren();if(report.flags)body.append(el('p',report.flags+' source data flags exist. Review Data quality before using totals.','notice'));
 const tools=el('div',undefined,'report-tools'),search=el('input');search.type='search';search.placeholder='Search report records';search.setAttribute('aria-label','Search report records');search.value=reportQuery;search.oninput=()=>{reportQuery=search.value;reportPage=0;updateReportRows();};tools.append(search);body.append(tools);
 const grid=el('div');grid.id='reportRows';body.append(grid);const pag=el('div',undefined,'pagination');pag.id='reportPagination';body.append(pag);updateReportRows();}
function updateReportRows(){if(!report)return;const rows=matchingReport(),size=25,max=Math.max(1,Math.ceil(rows.length/size));reportPage=Math.min(reportPage,max-1);$('reportRows').replaceChildren(makeTable(report.headers,rows.slice(reportPage*size,(reportPage+1)*size),report.moneyCols));const p=$('reportPagination');p.replaceChildren();const prev=el('button','Previous','secondary'),next=el('button','Next','secondary');prev.disabled=reportPage===0;next.disabled=reportPage>=max-1;prev.onclick=()=>{reportPage--;updateReportRows();};next.onclick=()=>{reportPage++;updateReportRows();};p.append(prev,el('span','Page '+(reportPage+1)+' of '+max,'muted'),next);$('reportCount').textContent=rows.length+' matching records • downloads include all matching rows';$('downloadReport').disabled=!rows.length;$('printReport').disabled=!rows.length;}
$('closeReport').onclick=()=>$('reportDialog').close();
$('reportDialog').addEventListener('close',()=>{report=null;reportQuery='';$('reportBody').replaceChildren();});
function csvCell(v){if(typeof v==='number'&&Number.isFinite(v))return String(v);let t=String(v??'');if(/^[\s\uFEFF]*[=+\-@]/.test(t))t="'"+t;return '"'+t.replaceAll('"','""')+'"';}
$('downloadReport').onclick=()=>{if(!report)return;const rows=matchingReport();if(!rows.length)return;const csv='\uFEFF'+[[report.title],[report.scope],['Source data flags',report.flags||0],report.headers,...rows].map(r=>r.map(csvCell).join(',')).join('\r\n'),url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=el('a');a.href=url;a.download='camy-'+report.title.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('printReport').onclick=()=>{if(!report)return;const p=el('section',undefined,'print-sheet');p.append(el('h1','CAMY Finance | '+report.title),el('p',report.scope),el('p','Source data flags: '+(report.flags||0)),makeTable(report.headers,matchingReport(),report.moneyCols));document.body.append(p);const clean=()=>{p.remove();window.removeEventListener('afterprint',clean);};window.addEventListener('afterprint',clean);window.print();clean();};
function reportCard(title,description,get){const b=el('button',undefined,'report-card');const icon=el('span','▤','report-icon');const box=el('div');box.append(el('h3',title),el('p',description,'muted'));b.append(icon,box,el('span','View report →','report-link'));b.onclick=()=>openReport(get());return b;}
function reportGrid(items){const g=el('div',undefined,'report-grid');g.append(...items);$('view').append(g);}
function dataReport(type){const people=type==='Entrepreneurs',rows=people?data.people.map(p=>[p.id,p.name,p.stage??'',cents(p.sales)===null?null:cents(p.sales)/100,cents(p.credit)===null?null:cents(p.credit)/100,cents(p.used)===null?null:cents(p.used)/100]):data.products.map(p=>[p.code,p.name,p.category,cents(p.price)===null?null:cents(p.price)/100,p.stock]);return {title:people?'Entrepreneur accounts':'Products & warehouse',scope:'Current records • date and channel filters do not apply',headers:people?['Member ID','Name','Stage','Verified sales','Credit limit','Outstanding']:['Code','Product','Category','Catalogue price','Available stock'],rows,moneyCols:people?[3,4,5]:[3],flags:model.warnings.length};}
function qualityReport(){return {title:'Data quality',scope:'All current source records',headers:['Source data flag'],rows:model.warnings.map(w=>[w]),moneyCols:[],flags:0};}
function overviewReportCards(){reportGrid(Object.entries(kinds).map(([p,keys])=>reportCard(p,descriptions[p],()=>makeReport(p,keys))).concat([reportCard('Entrepreneur accounts',descriptions.Entrepreneurs,()=>dataReport('Entrepreneurs')),reportCard('Products & warehouse',descriptions.Products,()=>dataReport('Products')),reportCard('Data quality',descriptions['Data quality'],qualityReport)]));}
function monthSeries(s){
 const months=[...new Set(s.events.map(e=>e.date.slice(0,7)))].sort().slice(-12);
 if(!months.length)return [[],[]];const first=months[0],last=months.at(-1),a=new Date(first+'-01T00:00:00Z'),b=new Date(last+'-01T00:00:00Z'),filled=[];
 while(a<=b){filled.push(a.toISOString().slice(0,7));a.setUTCMonth(a.getUTCMonth()+1);}const periods=filled.slice(-12);
 const vals=keys=>periods.map(m=>sum(s.events.filter(e=>e.date.startsWith(m)&&keys.includes(e.kind))));
 return [periods,[{name:'Net delivered sales',values:vals(['Sales'])},{name:'Recorded collections',values:vals(['COD recorded collections','Direct cash','Direct verified bank'])}]];
}
function render(){
 if(!model)return;$('view').replaceChildren();$('title').textContent=page;[...$('nav').children].forEach(b=>{b.classList.toggle('active',b.textContent===page);if(b.textContent===page)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
 const f=$('from').value,t=$('to').value;if(f&&t&&f>t){$('view').append(el('div','Start date must be before end date.','notice'));return;}
 const s=selected(),ev=k=>sum(s.events.filter(r=>r.kind===k)),bal=k=>sum(s.balances.filter(r=>r.kind===k)),metric=k=>item(labels[k]||k,currentKinds.has(k)?bal(k):ev(k),[k]);
 $('view').append(el('p',descriptions[page]||'','page-intro'));
 if(model.warnings.length&&page!=='Data quality'){const note=el('div',undefined,'quality-banner');note.append(el('span',model.warnings.length+' data quality flags need review.'));const b=el('button','View issues →','text-button');b.onclick=()=>openReport(qualityReport());note.append(b);$('view').append(note);}
 if(page==='Dashboard'){
 cardGrid([metric('Sales'),item('Sales collections',s.collected,['COD recorded collections','Direct cash','Direct verified bank'],'Selected period • excludes credit repayments'),metric('Outstanding credit'),metric('Commission payable')]);
 const [months,series]=monthSeries(s);chartGrid(trend('Sales & collections','Last 12 months of activity within the selected period',months,series),donut('Sales by channel','Net delivered sales after returns',['Dropshipping','Assisted COD','Direct sales'].filter(x=>$('type').value==='All'||$('type').value===x).map(x=>[x,sum(s.events.filter(e=>e.kind==='Sales'&&e.type===x))])));
 chartGrid(donut('Payment methods','Recorded sales collections only',[['COD',s.cod],['Cash',s.directCash],['Bank',s.directBank]]),bars('Amounts requiring attention','Current balances — not additive',[['COD due',s.codPending],['Direct due',s.directPending],['Credit',s.creditOutstanding],['Payout due',s.commissionPayable]]));
 const p=section('More financial details','Select a card to open its source records.');cardGrid(['Commission paid','Credit settlements','COD awaiting collection','Direct outstanding','Refunds paid','Refund payable','Commission reconciliation required','Bank verification pending'].map(metric),p);$('view').append(p);
 $('view').append(el('p','Net profit is unavailable without actual product acquisition costs and company expenses. Recorded COD collections are not bank-reconciled receipts.','muted'));return;}
 if(page==='Credit & settlements'){
 cardGrid(['Outstanding credit','Credit settlements','Credit verification pending'].map(metric));const credit=bal('Outstanding credit'),unused=bal('Available credit'),limit=bal('Credit limit');
 chartGrid(bars('Credit overview','Current limit, outstanding and unused credit (before reservations)',[['Credit limit',limit],['Outstanding',credit],['Unused limit',unused]]),bars('Repayment attention','These balances can overlap; do not add them.',[['Pending review',bal('Credit verification pending')],['Past-due requests',bal('Past-due issued request value')]]));
 if(bal('Past-due issued request value')>credit||bal('Credit verification pending')>credit)$('view').append(el('p','Request / pending repayment values exceed the current credit balance. Review the underlying records; these are not additional debt.','notice'));
 const more=section('Additional credit details','Current balances, regardless of date range.');cardGrid(['Credit limit','Available credit','Past-due issued request value'].map(metric),more);$('view').append(more);
 reportGrid([reportCard('Credit & settlement report','View dated repayments and current credit balances.',()=>makeReport(page,kinds[page])),reportCard('Entrepreneur accounts','View outstanding balances by member.',()=>dataReport('Entrepreneurs'))]);return;
 }
 if(kinds[page]){
 const keys=kinds[page],dated=keys.filter(k=>!currentKinds.has(k)),current=keys.filter(k=>currentKinds.has(k));cardGrid(keys.map(metric));const charts=[];
 if(dated.length)charts.push(bars('Recorded activity','Selected period',dated.map(k=>[labels[k]||k,ev(k)])));
 if(current.length)charts.push(bars('Current balances','Not date-filtered; categories may overlap',current.map(k=>[labels[k]||k,bal(k)])));
 chartGrid(...charts);reportGrid([reportCard(page+' report','Preview transactions and balances before exporting.',()=>makeReport(page,keys))]);return;}
 if(page==='Reports'){overviewReportCards();return;}
 if(page==='Entrepreneurs'||page==='Products'){const r=dataReport(page),p=section(r.title,r.scope);p.append(makeTable(r.headers,r.rows.slice(0,10),r.moneyCols));$('view').append(p);reportGrid([reportCard('Full '+r.title.toLowerCase(),r.rows.length+' records available',()=>dataReport(page))]);if(page==='Products')$('view').append(el('p','Catalogue price is not acquisition cost or inventory valuation.','muted'));return;}
 if(page==='Data quality'){const r=qualityReport();$('view').append(makeTable(r.headers,r.rows));return;}
}
init();
setInterval(()=>{if(!$('app').hidden&&!document.hidden&&!$('reportDialog').open)load();},60000);
