'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const M=require('./model.js');
const base=new Date(2026,11,26,12,0,0);
const clone=x=>JSON.parse(JSON.stringify(x));
const draft=()=>({...M.blank(base),title:'Fictional document reference issue',owner:'Demo records lead',system:'Documentation',testRef:'DEMO-DOC-999',description:'Administrative sample observation.'});
test('fictional seed contains eight valid, unique records and expected metrics',()=>{
 const rows=M.seed(base);
 assert.equal(rows.length,8);assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
 assert.ok(rows.every(r=>M.validate(r,base).ok),JSON.stringify(rows.map(r=>M.validate(r,base).errors)));
 assert.deepEqual(M.metrics(rows,base),{total:8,active:6,priority:3,ready:1,overdue:2,closed:2,closedPercent:25});
});
test('date parsing rejects impossible dates and checks chronology',()=>{
 assert.equal(M.dateValid('2024-02-29'),true);assert.equal(M.dateValid('2026-02-29'),false);
 assert.equal(M.dateValid('2026-13-01'),false);assert.equal(M.dateValid('2026-12-26'),true);
 let r=draft();r.identifiedDate='2026-12-27';assert.match(M.validate(r,base).errors.identifiedDate,/future/i);
 r=draft();r.dueDate='2026-12-25';assert.match(M.validate(r,base).errors.dueDate,/precede/i);
});
test('mandatory issue fields and enumerated status/category values',()=>{
 const incomplete=M.validate(M.blank(base),base);
 assert.equal(incomplete.ok,false);for(const key of ['title','owner','testRef','description'])assert.ok(incomplete.errors[key]);
 const bad=M.validate({...draft(),severity:'Urgent',status:'Done',system:'Unrecognized'},base);
 assert.ok(bad.errors.severity);assert.ok(bad.errors.status);assert.ok(bad.errors.system);
});
test('ready for retest requires documented resolution and actual retest requirement',()=>{
 let r={...draft(),status:'Ready for retest'};
 assert.equal(M.validate(r,base).ok,false);assert.ok(M.validate(r,base).errors.resolution);
 r.resolution='Fictional evidence record corrected.';assert.equal(M.validate(r,base).ok,true);
 r.retestRequired=false;assert.ok(M.validate(r,base).errors.retestRequired);
});
test('closeout gate rejects pending or failed retest and requires dated evidence',()=>{
 const r={...draft(),status:'Closed',resolution:'Fictional correction recorded.',retestResult:'Pending'};
 assert.ok(M.validate(r,base).errors.retestResult);
 r.retestResult='Failed';assert.ok(M.validate(r,base).errors.retestResult);
 r.retestResult='Passed';assert.ok(M.validate(r,base).errors.retestDate);assert.ok(M.validate(r,base).errors.retestRef);
 r.retestDate='2026-12-27';r.retestRef='DEMO-RT-999';assert.ok(M.validate(r,base).errors.retestDate);
 r.retestDate='2026-12-26';assert.equal(M.validate(r,base).ok,true);
});
test('documentation-only closeout requires resolution and explicit no-retest rationale',()=>{
 let r={...draft(),status:'Closed',retestRequired:false,retestResult:'Not required'};
 const b=M.validate(r,base);assert.ok(b.errors.resolution);assert.ok(b.errors.retestReason);
 r.resolution='Fictional caption corrected.';r.retestReason='Documentation-only change; no functional result affected.';
 assert.equal(M.validate(r,base).ok,true);
});
test('create and edit preserve stable ID and original record creation',()=>{
 const rows=M.seed(base);let save=M.upsert(rows,draft(),base);assert.equal(save.ok,true);
 assert.equal(save.value.id,'CX-0009');assert.equal(save.records.length,9);
 const newer=new Date(2026,11,26,13,0,0);const edit=M.upsert(save.records,{...save.value,status:'In progress'},newer);
 assert.equal(edit.ok,true);assert.equal(edit.records.length,9);assert.equal(edit.value.id,'CX-0009');
 assert.equal(edit.value.createdAt,save.value.createdAt);assert.notEqual(edit.value.updatedAt,save.value.updatedAt);
 const invalid=M.upsert(edit.records,{...edit.value,status:'Closed'},newer);
 assert.equal(invalid.ok,false);assert.equal(invalid.records,edit.records);
});
test('search, category, owner, status, overdue and ordering filters',()=>{
 const rows=M.seed(base);
 assert.equal(M.filterRecords(rows,{search:'demo-fpt-014'},base).length,1);
 assert.equal(M.filterRecords(rows,{status:'Closed'},base).length,2);
 assert.equal(M.filterRecords(rows,{severity:'High'},base).length,2);
 assert.equal(M.filterRecords(rows,{system:'Documentation',owner:'Cx documentation lead'},base).length,2);
 const overdue=M.filterRecords(rows,{overdue:true,sort:'due'},base);
 assert.equal(overdue.length,2);assert.ok(overdue.every(r=>M.overdue(r,base)));assert.equal(overdue[0].id,'CX-0001');
 assert.equal(M.filterRecords(rows,{sort:'severity'},base)[0].severity,'Critical');
 assert.equal(M.filterRecords(rows,{search:'no matching issue'},base).length,0);
});
test('CSV sanitizes formulas, whitespace prefixes, commas, quotes and newlines',()=>{
 assert.equal(M.csvCell('=SUM(1,2)'),'"\''+'=SUM(1,2)"');
 assert.match(M.csvCell('  +42'),/^"'/);assert.match(M.csvCell('\t@bad'),/^"'/);
 assert.match(M.csvCell('\uFF1Dmalicious'),/^"'/);
 assert.equal(M.csvCell('a,"b"'),'\"a,\"\"b\"\"\"');
 const row={...draft(),id:'CX-0010',title:'=2+2',description:'first line\n"second"'};
 const csv=M.csv([row]);assert.equal(csv.charCodeAt(0),0xfeff);
 assert.match(csv,/"Issue ID","Title"/);assert.match(csv,/"CX-0010","'=2\+2"/);assert.match(csv,/"first line\n""second"""/);
 assert.ok(csv.endsWith('\r\n'));
});
test('local storage loads validated records, safely leaves corrupt data untouched and handles denied storage',()=>{
 const mem=new Map(),storage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v)};
 let loaded=M.load(storage,base);assert.equal(loaded.source,'demo');assert.equal(mem.size,0);
 const rows=M.upsert(loaded.records,draft(),base).records;assert.equal(M.persist(storage,rows,base).ok,true);
 loaded=M.load(storage,base);assert.equal(loaded.source,'saved');assert.equal(loaded.records.length,9);
 mem.set(M.STORAGE_KEY,'not valid JSON');const broken=M.load(storage,base);assert.equal(broken.writable,false);assert.equal(mem.get(M.STORAGE_KEY),'not valid JSON');
 const denied={getItem(){throw new Error('denied')},setItem(){throw new Error('denied')}};
 assert.equal(M.load(denied,base).writable,false);assert.equal(M.persist(denied,rows,base).ok,false);
});
test('offline entry point includes required controls, no remote resources or network client',()=>{
 const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8'),js=fs.readFileSync(path.join(__dirname,'app.js'),'utf8');
 for(const id of ['newIssue','exportBtn','issueRows','mActive','mReady','mOverdue','search','fStatus','fSeverity','fOwner','issueForm','testRef','resolution','retestRequired','retestDate','retestRef','retestReason'])assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(html,/connect-src 'none'/);assert.doesNotMatch(html,/(?:src|href)="https?:/i);
 assert.doesNotMatch(js,/\b(?:XMLHttpRequest|WebSocket|EventSource)\s*\(/);assert.match(js,/if\(!backend\)throw Error/);assert.doesNotMatch(js,/fetch\(['"]https?:/i);
 assert.match(js,/M\.upsert/);assert.match(js,/M\.csv/);assert.match(js,/textContent/);
});
