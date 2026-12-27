/* Commissioning issue-log prototype. Offline, fictional administrative records only. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CxLog=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const STORAGE_KEY='cx-issue-log-prototype-v1',VERSION=1;
 const SEVERITIES=['Critical','High','Medium','Low'];
 const STATUSES=['Open','In progress','Ready for retest','Closed'];
 const SYSTEMS=['Mechanical','Electrical','Controls','Documentation','General'];
 const RESULTS=['Pending','Passed','Failed','Not required'];
 const text=(v,limit)=>typeof v==='string'?v.trim().slice(0,limit):'';
 const today=(date=new Date())=>date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
 function dateValid(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const [y,m,d]=value.split('-').map(Number),dt=new Date(Date.UTC(y,m-1,d));
  return y>=1900&&y<=2100&&dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===d;
 }
 function shift(offset,base=new Date()){
  const d=new Date(base.getFullYear(),base.getMonth(),base.getDate()+offset);
  return today(d);
 }
 function blank(base=new Date()){
  return {id:'',title:'',system:'General',severity:'Medium',status:'Open',owner:'',identifiedDate:today(base),dueDate:'',testRef:'',description:'',resolution:'',retestRequired:true,retestResult:'Pending',retestDate:'',retestRef:'',retestReason:'',createdAt:'',updatedAt:''};
 }
 function validate(input,base=new Date()){
  const errors={};const v=blank(base);if(!input||typeof input!=='object')return {ok:false,errors:{form:'Invalid record.'},value:v};
  const req=(key,label,limit)=>{v[key]=text(input[key],limit);if(!v[key])errors[key]=label+' is required.';else if(input[key].trim().length>limit)errors[key]=label+' must be at most '+limit+' characters.';};
  const opt=(key,label,limit)=>{v[key]=text(input[key],limit);if(typeof input[key]==='string'&&input[key].trim().length>limit)errors[key]=label+' must be at most '+limit+' characters.';};
  const choice=(key,values,label)=>{v[key]=input[key];if(!values.includes(v[key]))errors[key]='Select a valid '+label+'.';};
  const date=(key,label,required=false)=>{v[key]=typeof input[key]==='string'?input[key]:'';if(!v[key]&&required)errors[key]=label+' is required.';else if(v[key]&&!dateValid(v[key]))errors[key]='Enter a valid '+label.toLowerCase()+'.';};
  v.id=text(input.id,24);
  req('title','Issue title',110);choice('system',SYSTEMS,'category');choice('severity',SEVERITIES,'severity');choice('status',STATUSES,'status');
  req('owner','Responsible party',90);date('identifiedDate','Identified date',true);date('dueDate','Target date');
  req('testRef','Test / document reference',100);req('description','Issue description',1600);opt('resolution','Resolution summary',1600);
  if(typeof input.retestRequired!=='boolean')errors.retestRequired='Choose whether retest is required.';
  v.retestRequired=input.retestRequired!==false;
  v.retestResult=v.retestRequired?input.retestResult:'Not required';
  if(v.retestRequired&&!['Pending','Passed','Failed'].includes(v.retestResult))errors.retestResult='Select a valid retest result.';
  date('retestDate','Retest date');opt('retestRef','Retest evidence reference',140);opt('retestReason','No-retest rationale',500);
  v.createdAt=text(input.createdAt,40);v.updatedAt=text(input.updatedAt,40);
  const now=today(base);
  if(dateValid(v.identifiedDate)&&v.identifiedDate>now)errors.identifiedDate='Identified date cannot be in the future.';
  if(dateValid(v.identifiedDate)&&dateValid(v.dueDate)&&v.dueDate<v.identifiedDate)errors.dueDate='Target date cannot precede the identified date.';
  if(dateValid(v.identifiedDate)&&dateValid(v.retestDate)&&v.retestDate<v.identifiedDate)errors.retestDate='Retest date cannot precede the identified date.';
  if(v.retestRequired&&['Passed','Failed'].includes(v.retestResult)){
   if(!v.retestDate)errors.retestDate='Enter the observed retest date.';
   else if(dateValid(v.retestDate)&&v.retestDate>now)errors.retestDate='Observed retest cannot be in the future.';
   if(!v.retestRef)errors.retestRef='Enter a retest evidence reference.';
  }
  if(v.status==='Ready for retest'){
   if(!v.resolution)errors.resolution='Record the proposed resolution before retest.';
   if(!v.retestRequired)errors.retestRequired='A ready-for-retest issue must require retest.';
   if(v.retestResult==='Passed')errors.retestResult='Retest already passed. Use Closed after recording evidence.';
  }
  if(v.status==='Closed'){
   if(!v.resolution)errors.resolution='Closed issues require a resolution summary.';
   if(v.retestRequired){
    if(v.retestResult!=='Passed')errors.retestResult='Closed issues requiring retest must have a passing result.';
    if(!v.retestDate)errors.retestDate='Closed issues requiring retest must record the retest date.';
    if(!v.retestRef)errors.retestRef='Closed issues requiring retest must include an evidence reference.';
   }else if(!v.retestReason)errors.retestReason='Document why retest is not required before closing.';
  }
  return {ok:Object.keys(errors).length===0,errors,value:v};
 }
 function nextId(records){
  const max=records.reduce((n,r)=>{const m=/^CX-(\d+)$/.exec(r.id);return m?Math.max(n,Number(m[1])):n;},0);
  return 'CX-'+String(max+1).padStart(4,'0');
 }
 function upsert(records,input,base=new Date()){
  const check=validate(input,base);
  if(!check.ok)return {...check,records};
  const v=check.value,stamp=base.toISOString(),old=v.id?records.find(r=>r.id===v.id):null;
  if(v.id&&!old)return {ok:false,errors:{form:'Record not found. Reopen the issue list.'},value:v,records};
  const saved={...v,id:old?.id||nextId(records),createdAt:old?.createdAt||stamp,updatedAt:stamp};
  const next=old?records.map(r=>r.id===old.id?saved:r):[...records,saved];
  return {ok:true,errors:{},value:saved,records:next};
 }
 const overdue=(r,base=new Date())=>r.status!=='Closed'&&dateValid(r.dueDate)&&r.dueDate<today(base);
 function metrics(records,base=new Date()){
  const open=records.filter(r=>r.status!=='Closed'),closed=records.length-open.length;
  return {total:records.length,active:open.length,priority:open.filter(r=>r.severity==='Critical'||r.severity==='High').length,ready:open.filter(r=>r.status==='Ready for retest').length,overdue:open.filter(r=>overdue(r,base)).length,closed,closedPercent:records.length?Math.round(100*closed/records.length):0};
 }
 function filterRecords(records,filters={},base=new Date()){
  const needle=String(filters.search||'').trim().toLowerCase();
  const out=records.filter(r=>{
   if(filters.status&&r.status!==filters.status)return false;
   if(filters.severity&&r.severity!==filters.severity)return false;
   if(filters.system&&r.system!==filters.system)return false;
   if(filters.owner&&r.owner!==filters.owner)return false;
   if(filters.overdue&&!overdue(r,base))return false;
   return !needle||[r.id,r.title,r.system,r.owner,r.testRef,r.description,r.resolution,r.retestRef].join(' ').toLowerCase().includes(needle);
  });
  const rank=r=>SEVERITIES.indexOf(r.severity);
  const due=r=>r.dueDate||'9999-99-99';
  switch(filters.sort){
   case 'due':return out.sort((a,b)=>Number(a.status==='Closed')-Number(b.status==='Closed')||due(a).localeCompare(due(b))||rank(a)-rank(b)||a.id.localeCompare(b.id));
   case 'severity':return out.sort((a,b)=>Number(a.status==='Closed')-Number(b.status==='Closed')||rank(a)-rank(b)||due(a).localeCompare(due(b))||a.id.localeCompare(b.id));
   case 'newest':return out.sort((a,b)=>b.identifiedDate.localeCompare(a.identifiedDate)||b.id.localeCompare(a.id));
   default:return out.sort((a,b)=>Number(a.status==='Closed')-Number(b.status==='Closed')||rank(a)-rank(b)||due(a).localeCompare(due(b))||a.id.localeCompare(b.id));
  }
 }
 function seed(base=new Date()){
  const rows=[
   {title:'Missing approval reference in test package',system:'Documentation',severity:'Critical',status:'Open',owner:'Cx documentation lead',identifiedDate:shift(-8,base),dueDate:shift(-2,base),testRef:'DEMO-FPT-001',description:'The fictional acceptance package has a checklist but no reference to the approved procedure revision. Administrative follow-up is required before the record can be considered complete.'},
   {title:'Trend review record needs independent retest',system:'Mechanical',severity:'High',status:'Ready for retest',owner:'Fictional test lead',identifiedDate:shift(-6,base),dueDate:shift(1,base),testRef:'DEMO-FPT-014',description:'The sample test evidence and summary report use different record identifiers. Retest or evidence review is needed to reconcile the administrative record.',resolution:'Updated the draft evidence index with the matching fictional test reference. Independent retest evidence is pending.'},
   {title:'Inconsistent timestamps across evidence records',system:'Controls',severity:'High',status:'In progress',owner:'Records coordinator',identifiedDate:shift(-5,base),dueDate:shift(-1,base),testRef:'DEMO-TR-008',description:'Two sample inspection records carry different timestamps for the same fictional check. Responsible party is reviewing record provenance.',resolution:'Review in progress; no resolution verified.'},
   {title:'Verification checklist not attached',system:'Electrical',severity:'Medium',status:'Open',owner:'Fictional test lead',identifiedDate:shift(-3,base),dueDate:today(base),testRef:'DEMO-CHK-022',description:'The example issue references a checklist, but the demonstration record does not include the checklist number.'},
   {title:'Reviewer sign-off field incomplete',system:'Documentation',severity:'Medium',status:'In progress',owner:'Cx documentation lead',identifiedDate:shift(-3,base),dueDate:shift(4,base),testRef:'DEMO-DOC-011',description:'The sample handover summary lacks the reviewer disposition. Documentation follow-up only.',retestRequired:false,retestResult:'Not required'},
   {title:'Summary classification differs between reports',system:'General',severity:'Low',status:'Open',owner:'Records coordinator',identifiedDate:shift(-1,base),dueDate:shift(7,base),testRef:'DEMO-RPT-004',description:'The fictional issue category in the closeout summary differs from the issue register. Align the administrative classification after review.'},
   {title:'Retest evidence indexed and reviewed',system:'Mechanical',severity:'Medium',status:'Closed',owner:'Fictional test lead',identifiedDate:shift(-12,base),dueDate:shift(-4,base),testRef:'DEMO-FPT-003',description:'Fictional discrepancy in evidence indexing was identified during sample review.',resolution:'The example evidence index was reconciled and record completeness checked.',retestRequired:true,retestResult:'Passed',retestDate:shift(-4,base),retestRef:'DEMO-RT-003 / fictional evidence'},
   {title:'Acceptance photo label typo corrected',system:'General',severity:'Low',status:'Closed',owner:'Document reviewer',identifiedDate:shift(-9,base),dueDate:shift(-6,base),testRef:'DEMO-PH-007',description:'A fictional photo caption contained a typographical mismatch.',resolution:'Caption corrected; document review recorded.',retestRequired:false,retestResult:'Not required',retestReason:'Documentation-only typographical correction; no underlying functional test result changed.'}
  ];
  return rows.map((r,i)=>({...blank(base),...r,id:'CX-'+String(i+1).padStart(4,'0'),createdAt:base.toISOString(),updatedAt:base.toISOString()}));
 }
 function load(storage,base=new Date()){
  const records=seed(base);
  try{
   if(!storage||typeof storage.getItem!=='function')return {records,writable:false,source:'session',notice:'Browser storage unavailable. Demo stays in memory; export to keep a copy.'};
   const raw=storage.getItem(STORAGE_KEY);
   if(raw===null)return {records,writable:true,source:'demo',notice:'Fictional sample loaded. First edit is saved locally in this browser.'};
   const parsed=JSON.parse(raw);
   if(!parsed||parsed.version!==VERSION||!Array.isArray(parsed.records)||parsed.records.length>2000)throw new Error('Invalid local format');
   const ids=new Set();for(const r of parsed.records){
    if(!r||typeof r.id!=='string'||!/^CX-\d{4,}$/.test(r.id)||ids.has(r.id)||!validate(r,base).ok)throw new Error('Invalid local record');
    ids.add(r.id);
   }
   return {records:parsed.records,writable:true,source:'saved',notice:'Existing local issue log loaded from this browser.'};
  }catch(_){return {records,writable:false,source:'safe_demo',notice:'Stored data could not be read or validated. Existing storage was left untouched; showing a temporary fictional sample. Export any new work before closing.'};}
 }
 function persist(storage,records,base=new Date()){
  try{
   if(!storage||typeof storage.setItem!=='function')throw new Error('Storage unavailable');
   storage.setItem(STORAGE_KEY,JSON.stringify({version:VERSION,savedAt:base.toISOString(),records}));
   return {ok:true,notice:'Saved locally in this browser. No network connection.'};
  }catch(_){return {ok:false,notice:'Could not save to browser storage. Current work remains in this session; export a CSV copy.'};}
 }
 function csvCell(value){
  let s=String(value??'').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g,'');
  // Prevent spreadsheet formula execution, including whitespace/control-prefixed input.
  if(/^[\s\uFEFF]*[=+\-@＝＋－＠]/u.test(s)||/^[\t\r\n]/.test(s))s="'"+s;
  return '"'+s.replace(/"/g,'""')+'"';
 }
 function csv(records){
  const columns=[['Issue ID','id'],['Title','title'],['Category','system'],['Severity','severity'],['Status','status'],['Responsible party','owner'],['Identified date','identifiedDate'],['Target date','dueDate'],['Test reference','testRef'],['Description','description'],['Resolution','resolution'],['Retest required','retestRequired'],['Retest result','retestResult'],['Retest date','retestDate'],['Retest evidence','retestRef'],['No-retest rationale','retestReason'],['Updated (UTC)','updatedAt']];
  return '\uFEFF'+columns.map(c=>csvCell(c[0])).join(',')+'\r\n'+records.map(r=>columns.map(c=>csvCell(c[1]==='retestRequired'?(r[c[1]]?'Yes':'No'):r[c[1]])).join(',')).join('\r\n')+'\r\n';
 }
 return {STORAGE_KEY,VERSION,SEVERITIES,STATUSES,SYSTEMS,RESULTS,today,dateValid,blank,validate,upsert,nextId,overdue,metrics,filterRecords,seed,load,persist,csvCell,csv};
});
