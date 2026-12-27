(function(){
 'use strict';
 const M=window.CxLog,$=id=>document.getElementById(id);
 if(!M){$('storageText').textContent='Local model script failed to load. Open index.html in an ordinary desktop browser.';return;}
 const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=String(text);return e;};
 const append=(parent,...children)=>{for(const c of children)parent.append(c);return parent;};
 let storage=null;try{storage=window.localStorage;}catch(_){}
 const csrf=document.querySelector('meta[name="cx-csrf"]')?.content;
 const backend=Boolean(csrf);
 let state=backend?{records:[],writable:false,notice:'Connecting to local database.'}:M.load(storage),records=state.records,editing=null,toastTimer,saving=false;
 if(backend){$('modeBadge').textContent='Local SQLite';$('storageFooter').textContent='Records saved on this computer.';$('newIssue').disabled=true;}
 const statusClass={'Open':'stat-open','In progress':'stat-progress','Ready for retest':'stat-ready','Closed':'stat-closed'};
 const severityClass={'Critical':'sev-critical','High':'sev-high','Medium':'sev-medium','Low':'sev-low'};
 const retClass={'Pending':'ret-pending','Passed':'ret-passed','Failed':'ret-failed','Not required':'ret-none'};
 const fields=['title','system','severity','status','owner','identifiedDate','dueDate','testRef','description','resolution','retestResult','retestDate','retestRef','retestReason'];
 const dateDisplay=d=>{if(!M.dateValid(d))return '—';const [y,m,k]=d.split('-').map(Number);return new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric'}).format(new Date(y,m-1,k));};
 const makeButton=(label,fn,cls)=>{const b=el('button',cls,label);b.type='button';b.addEventListener('click',fn);return b;};
 function fillOptions(select,values,firstLabel){
  select.replaceChildren();
  if(firstLabel){const o=el('option','',firstLabel);o.value='';select.append(o);}
  for(const value of values){const o=el('option','',value);o.value=value;select.append(o);}
 }
 fillOptions($('fStatus'),M.STATUSES,'All statuses');fillOptions($('fSeverity'),M.SEVERITIES,'All severities');fillOptions($('fSystem'),M.SYSTEMS,'All categories');
 fillOptions($('status'),M.STATUSES);fillOptions($('severity'),M.SEVERITIES);fillOptions($('system'),M.SYSTEMS);
 function storageStatus(notice,warning=false){$('storageText').textContent=notice;$('storageStrip').classList.toggle('warn',warning);}
 storageStatus(state.notice,!state.writable);
 function toast(message,warn=false){
  const node=$('toast');node.textContent=message;node.classList.toggle('warn',warn);node.hidden=false;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>node.hidden=true,3500);
 }
 function getFilters(){return {search:$('search').value,status:$('fStatus').value,severity:$('fSeverity').value,system:$('fSystem').value,owner:$('fOwner').value,sort:$('fSort').value,overdue:$('fOverdue').checked};}
 function renderOwners(){
  const old=$('fOwner').value,owners=[...new Set(records.map(r=>r.owner))].sort((a,b)=>a.localeCompare(b));
  fillOptions($('fOwner'),owners,'All parties');if(owners.includes(old))$('fOwner').value=old;
 }
 function renderMetrics(){
  const m=M.metrics(records);
  $('mActive').textContent=m.active;$('mPriority').textContent=m.priority;$('mReady').textContent=m.ready;$('mOverdue').textContent=m.overdue;
  $('mPercent').textContent=m.closedPercent+'%';$('mClosed').textContent=m.closed+' of '+m.total+' closed';$('progress').value=m.closedPercent;
 }
 function renderTable(){
  const filtered=M.filterRecords(records,getFilters()),tbody=$('issueRows');tbody.replaceChildren();
  $('recordCount').textContent=filtered.length+' of '+records.length+' issues';
  $('tableCount').textContent=filtered.length+' visible record'+(filtered.length===1?'':'s');
  $('exportScope').textContent='CSV contains '+filtered.length+' visible record'+(filtered.length===1?'':'s')+'.';
  $('exportBtn').disabled=filtered.length===0;
  $('emptyState').hidden=filtered.length!==0;
  for(const r of filtered){
   const tr=el('tr'),issue=el('td','issue-main'),link=makeButton(r.title,()=>openEditor(r.id),'issue-link');
   append(issue,link,el('span','issue-meta',r.id+' · '+r.system));
   const severity=el('td');severity.append(el('span','pill '+severityClass[r.severity],r.severity));
   const status=el('td');status.append(el('span','pill '+statusClass[r.status],r.status));
   const due=el('td'),late=M.overdue(r);due.append(el('span',late?'due-over':'due-normal',dateDisplay(r.dueDate)));
   if(late)due.append(el('span','due-sub','Overdue'));
   const ret=el('td');ret.append(el('span','ret-label '+retClass[r.retestResult],r.retestRequired?r.retestResult:'Not required'));
   const action=el('td');action.append(makeButton('Review →',()=>openEditor(r.id),'row-action'));
   append(tr,issue,severity,status,el('td','',r.owner),due,el('td','',r.testRef),ret,action);tbody.append(tr);
  }
 }
 function render(){renderOwners();renderMetrics();renderTable();}
 function clearFilters(){
  $('search').value='';for(const k of ['fStatus','fSeverity','fSystem','fOwner'])$(k).value='';
  $('fSort').value='priority';$('fOverdue').checked=false;renderTable();
 }
 function clearErrors(){
  document.querySelectorAll('[data-error-for]').forEach(n=>n.textContent='');
  document.querySelectorAll('.invalid').forEach(n=>{n.classList.remove('invalid');n.removeAttribute('aria-invalid');});
  $('formSummary').hidden=true;$('formSummary').textContent='';
 }
 function showErrors(errors){
  clearErrors();
  $('formSummary').textContent=errors.form||'Review the highlighted fields before saving.';
  $('formSummary').hidden=false;
  let first=null;
  for(const [key,message] of Object.entries(errors)){
   const control=$(key),small=document.querySelector('[data-error-for="'+key+'"]');
   if(small)small.textContent=message;
   if(control){control.classList.add('invalid');control.setAttribute('aria-invalid','true');if(!first&&!control.closest('[hidden]'))first=control;}
  }
  if(first)first.focus();else $('formSummary').scrollIntoView({block:'nearest'});
 }
 function retestUI(){
  const required=$('retestRequired').value==='yes';
  for(const key of ['retestResultLabel','retestDateLabel','retestRefLabel'])$(key).hidden=!required;
  $('retestReasonLabel').hidden=required;
  const status=$('status').value;
  $('gateHint').textContent=status==='Closed'?(required?'Closeout check: resolution, passing retest, observed retest date and evidence reference are required.':'Closeout check: resolution and a documented reason why a retest is not required.'):(status==='Ready for retest'?'Ready for retest: document the resolution before recording test results.':'Closeout requires a documented resolution and retest evidence or a documented no-retest rationale.');
 }
 async function request(url,options={}){if(!backend)throw Error('Local backend not enabled');const r=await fetch(url,{cache:'no-store',...options}),j=await r.json();return {status:r.status,...j};}
 async function refreshBackend(){const result=await request('/api/state');if(result.status!==200)throw Error(result.error||'Database unavailable');records=result.records;state.writable=true;storageStatus('Connected to local SQLite database. Changes and revisions stay on this computer.');$('newIssue').disabled=false;render();}
 async function showHistory(id){const target=$('historyList');target.replaceChildren(el('p','metric-detail','Loading saved revisions...'));try{const result=await request('/api/history/'+encodeURIComponent(id));if(editing?.id!==id)return;if(result.status!==200)throw Error(result.error||'History unavailable');target.replaceChildren();for(const [i,v] of result.revisions.entries()){const row=el('details','history-row');row.append(el('summary','', 'Revision '+v.revision+' | '+v.body.status+' | '+new Date(v.at).toLocaleString()));const older=result.revisions[i+1]?.body;const keys=fields.concat('retestRequired');for(const k of keys)if(!older||older[k]!==v.body[k])row.append(el('p','',k+': '+(older?String(older[k]??'')+' -> ':'')+String(v.body[k]??'')));target.append(row);}}catch(e){target.replaceChildren(el('p','metric-detail',e.message));}}
 function openEditor(id){
  editing=id?records.find(r=>r.id===id):null;
  if(id&&!editing){toast('Issue no longer found.',true);return;}
  const v=editing||M.blank();
  $('dialogId').textContent=editing?editing.id:'New record';
  $('dialogTitle').textContent=editing?'Review issue':'New issue';
  for(const key of fields)$(key).value=v[key]??'';
  $('retestRequired').value=v.retestRequired?'yes':'no';
  $('retestResult').value=v.retestRequired?v.retestResult:'Pending';
  clearErrors();retestUI();$('historySection').hidden=!(backend&&editing);$('issueDialog').showModal();if(backend&&editing)showHistory(editing.id);
 }
 function closeEditor(){$('issueDialog').close();editing=null;}
 function getIssue(){
  const v={id:editing?.id||'',createdAt:editing?.createdAt||'',updatedAt:editing?.updatedAt||''};
  for(const key of fields)v[key]=$(key).value;
  v.retestRequired=$('retestRequired').value==='yes';if(!v.retestRequired)v.retestResult='Not required';
  return v;
 }
 $('issueForm').addEventListener('submit',async event=>{
  event.preventDefault();if(saving)return;
  if(backend){saving=true;$('saveIssue').disabled=true;try{const result=await request('/api/issues',{method:'POST',headers:{'Content-Type':'application/json','X-CX-CSRF':csrf},body:JSON.stringify({issue:getIssue(),expectedRevision:editing?.revision||0})});if(!result.ok){showErrors(result.errors||{form:result.error||'Save failed'});return;}records=result.records;closeEditor();render();toast('Issue saved to local database. Revision '+result.value.revision+' recorded.');}catch(e){showErrors({form:e.message});}finally{saving=false;$('saveIssue').disabled=false;}return;}
  const result=M.upsert(records,getIssue());
  if(!result.ok){showErrors(result.errors);return;}
  records=result.records;
  let status=state;
  if(state.writable){const saved=M.persist(storage,records);status={...state,writable:saved.ok,source:saved.ok?'saved':'session',notice:saved.notice};state=status;}
  storageStatus(status.notice,!status.writable);
  const label=editing?'Issue updated.':'Issue '+result.value.id+' created.';
  closeEditor();render();toast(label+(state.writable?' Saved locally.':' Session only; export CSV to retain.'),!state.writable);
 });
 $('newIssue').addEventListener('click',()=>openEditor(null));$('closeDialog').addEventListener('click',closeEditor);$('cancelDialog').addEventListener('click',closeEditor);
 $('issueDialog').addEventListener('close',()=>{editing=null;});
 $('retestRequired').addEventListener('change',retestUI);$('status').addEventListener('change',retestUI);
 for(const key of ['fStatus','fSeverity','fSystem','fOwner','fSort','fOverdue'])$(key).addEventListener('change',renderTable);
 $('search').addEventListener('input',renderTable);$('clearFilters').addEventListener('click',clearFilters);$('emptyClear').addEventListener('click',clearFilters);
 $('exportBtn').addEventListener('click',()=>{
  const rows=M.filterRecords(records,getFilters());if(!rows.length){toast('No visible records to export.',true);return;}
  const file=new Blob([M.csv(rows)],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(file),a=el('a');
  a.href=url;a.download='cx-issue-log-demo-'+M.today()+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  toast('CSV export requested for '+rows.length+' fictional record'+(rows.length===1?'':'s')+'.');
 });
 if(backend)refreshBackend().catch(e=>{storageStatus('Database unavailable: '+e.message,true);render();});else render();
})();
