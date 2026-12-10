export function buildFinance(data) {
  const events=[], balances=[], warnings=[];
  const money=(v,where)=>{if(v===null||v===undefined||v===''||!Number.isFinite(Number(v))){warnings.push('Missing amount: '+where);return null;}const n=Math.round(Number(v)*100);if(!Number.isSafeInteger(n)||n<0){warnings.push('Invalid amount: '+where);return null;}return n;};
  const date=(v)=>{if(!v)return '';const s=String(v);if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;const d=new Date(s.replace(' ','T')+(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(s)?'+05:30':''));return Number.isNaN(+d)?'':new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Colombo',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);};
  const add=(id,type,kind,value,when,detail,sign=1)=>{const amount=money(value,id+' '+kind),day=date(when);if(amount===null)return;if(!day){warnings.push('Undated '+kind+': '+id);return;}events.push({id,type,kind,amount:amount*sign,date:day,detail:detail||''});};
  const bal=(id,type,kind,value,detail)=>{const amount=money(value,id+' '+kind);if(amount!==null&&amount!==0)balances.push({id,type,kind,amount,detail:detail||''});};
  const unique=(rows,key,label)=>{const seen=new Set();return (rows||[]).filter(row=>{const id=String(row[key]??'');if(!id||seen.has(id)){warnings.push('Missing/duplicate '+label+' ID: '+id);return false;}seen.add(id);return true;});};
  for(const o of unique(data.orders,'id','order')){
    const id=String(o.id),type=o.orderMode==='dropship'?(o.createdBy==='CAMY Admin'||o.createdByUserId?'Assisted COD':'Dropshipping'):'Other order',detail=o.entrepreneur||o.product||'',p=o.ledger||null,r=o.return||{},closed=['Cancelled','Rejected','Returned'].includes(o.status);
    if(o.orderMode!=='dropship'){warnings.push('Non-COD order excluded from finance totals: '+id);continue;}
    if(o.deliveredAt&&['Delivered','Returned','Exchange completed'].includes(o.status)){add(id,type,'Sales',o.amount,o.deliveredAt,detail);if(p&&p.camy_cost!=null)add(id,type,'CAMY retained sales',p.camy_cost,o.deliveredAt,detail);}
    if(o.status==='Returned'){const returned=r.receivedAt||o.returnedAt;if(o.deliveredAt){add(id,type,'Sales',o.amount,returned,detail,-1);if(p&&p.camy_cost!=null)add(id,type,'CAMY retained sales',p.camy_cost,returned,detail,-1);}else warnings.push('Returned order lacks original delivery date: '+id);}
    if(!p){warnings.push('Missing payout ledger: '+id);continue;}
    if(p.collected_at){add(id,type,'COD recorded collections',p.client_total,p.collected_at,detail);if(p.collection_status!=='collected')warnings.push('Collection status changed after recorded collection: '+id);}else if(p.collection_status==='collected')warnings.push('Collected COD has no recorded date: '+id);
    if(p.collection_status==='pending'&&!closed){bal(id,type,'COD awaiting collection',p.client_total,detail);}
    if(p.paid_at){add(id,type,'Commission paid',p.payout_amount,p.paid_at,detail);}
    if(p.payout_status==='pending_transfer'){if(p.collection_status==='collected'&&!p.paid_at)bal(id,type,'Commission payable',p.payout_amount,detail);else warnings.push('Payout status needs review: '+id);}
    if(p.payout_status==='reversal_required'){bal(id,type,'Commission reconciliation required',p.payout_amount,detail);warnings.push('Commission reversal/correction requires review: '+id);}
    if(r.refundStatus==='Refunded')add(id,type,'Refunds paid',r.refundAmount,r.refundedAt,detail);
    else if(r.refundStatus==='Pending')bal(id,type,'Refund payable',r.refundAmount,detail);
  }
  for(const s of unique(data.directSales,'id','direct sale')){
    const id=String(s.id),type='Direct sales',detail=s.customer||'';
    if(s.releasedAt)add(id,type,'Sales',s.total,s.releasedAt,detail);
    if(s.returnedAt&&s.releasedAt)add(id,type,'Sales',s.total,s.returnedAt,detail,-1);
    const verified=unique(s.payments,'id','payment').filter(p=>p.status==='Verified');
    let received=0,refunded=0,valid=true;
    for(const p of verified){const v=money(p.amount,id+' payment');if(v===null)valid=false;else received+=v;add(id,type,p.method==='cash'?'Direct cash':'Direct verified bank',p.amount,p.method==='cash'?(p.date||p.verifiedAt):p.verifiedAt,detail);}
    for(const r of unique(s.refunds,'id','refund')){const v=money(r.amount,id+' refund');if(v===null)valid=false;else refunded+=v;add(id,type,'Refunds paid',r.amount,r.date,detail);}
    const total=money(s.total,id+' total'),closed=['Cancelled','Returned'].includes(s.fulfilmentStatus)||s.businessStatus==='Cancelled';
    if(valid&&total!==null&&s.businessStatus!=='Draft'){
      if(!closed)bal(id,type,'Direct outstanding',Math.max(0,total-received)/100,detail);
      else bal(id,type,'Refund payable',Math.max(0,received-refunded)/100,detail);
      if(received>total||refunded>received)warnings.push('Direct payment reconciliation needed: '+id);
    }
    for(const p of (s.payments||[]).filter(p=>p.status==='Verification Pending'))bal(id,type,'Bank verification pending',p.amount,detail);
  }
  for(const s of unique(data.settlements,'id','settlement')){
    if(['Verified','Approved'].includes(s.status))add(s.id,'Credit','Credit settlements',s.amount,s.verifiedAt||s.reviewedAt,s.entrepreneurId);
    else if(['Pending','Pending verification','Payment review'].includes(s.status))bal(s.id,'Credit','Credit verification pending',s.amount,s.entrepreneurId);
  }
  for(const p of unique(data.people,'id','member')){
    bal(p.id,'Credit','Outstanding credit',p.used,p.name);
    bal(p.id,'Credit','Credit limit',p.credit,p.name);
    const used=money(p.used,p.id+' credit used'),limit=money(p.credit,p.id+' credit limit');if(used!==null&&limit!==null)bal(p.id,'Credit','Available credit',Math.max(0,limit-used)/100,p.name);
  }
  for(const r of unique(data.requests,'id','credit request')){
    if(r.status==='Dispatched'&&r.creditDueAt&&r.creditRepaymentStatus!=='Paid'&&date(r.creditDueAt)<date(data.asOf)){
      bal(r.id,'Credit','Past-due issued request value',r.total,r.entrepreneurId);
    }
  }
  return {events,balances,warnings};
}
export function summarize(model,from='',to='',type='All'){
  const events=model.events.filter(r=>(!from||r.date>=from)&&(!to||r.date<=to)&&(type==='All'||r.type===type));
  const balances=model.balances.filter(r=>type==='All'||r.type===type);
  const sum=(rows,kind)=>rows.filter(r=>r.kind===kind).reduce((a,r)=>a+r.amount,0);
  const e=k=>sum(events,k),b=k=>sum(balances,k);
  return {events,balances,sales:e('Sales'),retained:e('CAMY retained sales'),cod:e('COD recorded collections'),directCash:e('Direct cash'),directBank:e('Direct verified bank'),collected:e('COD recorded collections')+e('Direct cash')+e('Direct verified bank'),refunds:e('Refunds paid'),commissionPaid:e('Commission paid'),settled:e('Credit settlements'),commissionPayable:b('Commission payable'),codPending:b('COD awaiting collection'),directPending:b('Direct outstanding'),creditOutstanding:b('Outstanding credit'),refundPayable:b('Refund payable'),reconciliation:b('Commission reconciliation required'),bankPending:b('Bank verification pending')};
}

export function entrepreneurProfile(data,memberId){
  const id=String(memberId),same=r=>String(r.entrepreneurId??'')===id;
  const unique=rows=>{const seen=new Set();return (rows||[]).filter(r=>{const k=String(r.id??'');if(!k||seen.has(k))return false;seen.add(k);return true;});};
  const people=(data.people||[]).filter(p=>String(p.id)===id).slice(0,1);
  const orders=unique((data.orders||[]).filter(same)),directSales=unique((data.directSales||[]).filter(same)),settlements=unique((data.settlements||[]).filter(same)),requests=unique((data.requests||[]).filter(same));
  const source={...data,people,orders,directSales,settlements,requests};
  const model=buildFinance(source),totals=summarize(model),codOrders=orders.filter(o=>o.orderMode==='dropship'),otherOrders=orders.filter(o=>o.orderMode!=='dropship');
  const type=o=>o.orderMode!=='dropship'?'Other / legacy':(o.createdBy==='CAMY Admin'||o.createdByUserId?'Assisted COD':'Dropshipping');
  const sum=(rows)=>rows.reduce((a,r)=>a+r.amount,0);
  const byType=['Dropshipping','Assisted COD'].map(channel=>({channel,count:codOrders.filter(o=>type(o)===channel).length,sales:sum(model.events.filter(e=>e.type===channel&&e.kind==='Sales'))}));
  return {person:people[0]||null,orders,codOrders,otherOrders,directSales,settlements,requests,model,totals,byType,
    customerSales:sum(model.events.filter(e=>e.kind==='Sales'&&['Dropshipping','Assisted COD'].includes(e.type))),
    directPurchases:sum(model.events.filter(e=>e.kind==='Sales'&&e.type==='Direct sales')),
    orderCount:orders.length,deliveredCount:codOrders.filter(o=>['Delivered','Exchange completed'].includes(o.status)).length,
    openCount:orders.filter(o=>!['Delivered','Exchange completed','Returned','Rejected','Cancelled'].includes(o.status)).length,
    returnedCount:orders.filter(o=>o.status==='Returned').length,
    cancelledCount:orders.filter(o=>['Cancelled','Rejected'].includes(o.status)).length};
}

export function stockRequestModel(requests=[],people=[],asOf=''){
 const cents=v=>{if(v===null||v===undefined||v===''||!Number.isFinite(Number(v)))return null;const n=Math.round(Number(v)*100);return Number.isSafeInteger(n)&&n>=0?n:null;};
 const day=v=>String(v||'').slice(0,10),today=day(asOf),members=new Map((people||[]).map(p=>[String(p.id),p])),seen=new Set(),rows=[];
 for(const request of requests||[]){
   const id=String(request.id??'');if(!id||seen.has(id))continue;seen.add(id);
   const memberId=String(request.entrepreneurId??''),person=members.get(memberId),items=Array.isArray(request.items)?request.items:[];
   const amount=cents(request.total),status=String(request.status||'Unknown'),repayment=String(request.creditRepaymentStatus||'');
   const credit=request.creditMode===true||Boolean(request.creditIssuedAt||request.creditDueAt||repayment),unpaid=credit&&status==='Dispatched'&&repayment!=='Paid';
   const due=day(request.creditDueAt),overdue=unpaid&&Boolean(due&&today&&due<today);
   rows.push({...request,id,memberId,entrepreneurName:request.entrepreneurName||person?.name||memberId||'Unknown entrepreneur',amount,status,credit,unpaid,overdue,productCount:items.length,units:items.reduce((sum,item)=>sum+(Number.isFinite(Number(item.qty))?Number(item.qty):0),0)});
 }
 rows.sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||''))||a.id.localeCompare(b.id));
 const value=items=>items.reduce((sum,row)=>sum+(row.amount??0),0),pending=rows.filter(row=>row.status==='Pending'),approved=rows.filter(row=>row.status==='Approved'),dispatched=rows.filter(row=>row.status==='Dispatched'),unpaid=rows.filter(row=>row.unpaid),overdue=rows.filter(row=>row.overdue);
 return {rows,totalValue:value(rows),pending,approved,dispatched,unpaid,overdue,pendingValue:value(pending),approvedValue:value(approved),dispatchedValue:value(dispatched),unpaidValue:value(unpaid),overdueValue:value(overdue),units:rows.reduce((sum,row)=>sum+row.units,0)};
}

export function productCostModel(products,store={items:{}}){
 const cents=v=>{if(v===null||v===undefined||v==='')return null;const n=Math.round(Number(v)*100);return Number.isSafeInteger(n)&&n>=0?n:null;};
 const rows=(products||[]).map(p=>{
   const raw=store.items?.[String(p.id)],cost=raw&&raw.code===p.code&&Number.isSafeInteger(raw.unitCostCents)&&raw.unitCostCents>=0?raw.unitCostCents:null;
   const stock=Number(p.stock),qty=Number.isSafeInteger(stock)&&stock>=0&&p.stock!==null?stock:null;
   const billing=cents(p.billing_price),selling=cents(p.price);
   const gross=cost!==null&&billing!==null?billing-cost:null,margin=gross!==null&&billing>0?gross/billing*100:null;
   const multiply=(a,b)=>a!==null&&b!==null&&Number.isSafeInteger(a*b)?a*b:null;
   return {...p,cost,billing,selling,qty,gross,margin,stockCost:multiply(cost,qty),potentialGross:multiply(gross,qty),updatedAt:cost!==null?raw.updatedAt:null};
 });
 const total=(key)=>rows.reduce((n,r)=>n+(r[key]??0),0);
 return {rows,count:rows.length,units:total('qty'),missing:rows.filter(r=>r.cost===null).length,uncostedUnits:rows.filter(r=>r.cost===null).reduce((n,r)=>n+(r.qty??0),0),knownStockCost:total('stockCost'),knownPotentialGross:total('potentialGross'),grossMissing:rows.filter(r=>r.potentialGross===null).length,low:rows.filter(r=>r.qty!==null&&r.qty>0&&r.qty<=5).length,out:rows.filter(r=>r.qty===0).length};
}
export function parseCostCSV(text,products){
 // Excel-compatible comma-separated CSV, with quoted cells, escaped quotes and CRLF.
 const input=String(text).replace(/^\uFEFF/,'');const records=[];let row=[],cell='',quoted=false,closed=false;
 const pushCell=()=>{row.push(cell);cell='';closed=false;};
 const pushRow=()=>{pushCell();if(row.some(c=>c.trim()!==''))records.push(row);row=[];};
 for(let i=0;i<input.length;i++){const c=input[i];
   if(quoted){if(c==='"'){if(input[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;continue;}
   if(c===','){pushCell();continue;}if(c==='\n'||c==='\r'){if(c==='\r'&&input[i+1]==='\n')i++;pushRow();continue;}
   if(closed)throw Error('Unexpected text after a quoted CSV cell.');
   if(c==='"'){if(cell!=='')throw Error('Invalid quote in CSV.');quoted=true;}else cell+=c;
 }
 if(quoted)throw Error('Unclosed quoted CSV field.');if(cell!==''||row.length||closed)pushRow();
 if(!records.length)throw Error('Empty cost sheet.');
 const header=records.shift().map(x=>x.trim().toLowerCase().replace(/\s+/g,' '));
 const codeIndex=header.indexOf('product code'),costIndex=header.indexOf('unit cost');
 if(codeIndex<0||costIndex<0||header.filter(x=>x==='product code').length!==1||header.filter(x=>x==='unit cost').length!==1)throw Error('Use the template headers Product Code and Unit Cost.');
 if(records.length>1000)throw Error('Maximum 1,000 rows per sheet.');
 const map=new Map((products||[]).map(p=>[String(p.code),p])),seen=new Set(),rows=[],errors=[];
 records.forEach((r,i)=>{const code=(r[codeIndex]??'').trim(),value=(r[costIndex]??'').trim(),line=i+2;
   if(r.length!==header.length){errors.push('Row '+line+': wrong number of columns.');return;}
   if(!value)return; // Blank cost does not overwrite existing data.
   const p=map.get(code);if(!p){errors.push('Row '+line+': unknown product '+code);return;}
   if(seen.has(code)){errors.push('Row '+line+': duplicate product '+code);return;}seen.add(code);
   if(!/^(0|[1-9][0-9]{0,8})(?:\.[0-9]{1,2})?$/.test(value)){errors.push('Row '+line+': invalid unit cost for '+code);return;}
   rows.push({code,productId:String(p.id),unitCost:value});
 });
 if(!rows.length&&!errors.length)errors.push('No unit costs entered.');
 return {rows,errors};
}
