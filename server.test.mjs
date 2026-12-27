import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {store,createServer} from './server.mjs';
import M from './model.js';
const sample=()=>({...M.blank(),title:'Synthetic evidence issue',owner:'Demo reviewer',testRef:'DEMO-1',description:'Fictional administrative sample.'});
test('SQLite stores issues, rejects stale changes, keeps revisions and validates closeout',()=>{
 const db=store();try{
  assert.equal(db.list().length,8);
  const first=db.save(sample(),0);assert.equal(first.ok,true);assert.equal(first.value.revision,1);
  const second=db.save({...first.value,status:'In progress'},1);assert.equal(second.value.revision,2);
  assert.equal(db.save({...first.value,title:'Stale edit'},1).status,409);
  assert.equal(db.save({...second.value,status:'Closed'},2).status,400);
  const h=db.revisions(first.value.id);assert.deepEqual(h.map(x=>x.revision),[2,1]);assert.equal(h[1].body.status,'Open');
  assert.equal(db.list().length,9);
 }finally{db.close();}
});
test('HTTP local session and CSRF gate; actual create, reload and revision API',async()=>{
 const db=store(),s=createServer({db,port:0});s.listen(0,'127.0.0.1');await once(s,'listening');const origin='http://127.0.0.1:'+s.address().port;
 try{
  assert.equal((await fetch(origin+'/api/state')).status,403);
  const page=await fetch(origin+'/'),html=await page.text(),cookie=page.headers.get('set-cookie').split(';')[0],csrf=html.match(/name="cx-csrf" content="([a-f0-9]+)"/)[1];
  assert.equal(page.status,200);assert.match(page.headers.get('content-security-policy'),/connect-src 'self'/);
  const headers={'Cookie':cookie,'Content-Type':'application/json','Origin':origin,'X-CX-CSRF':csrf};
  assert.equal((await fetch(origin+'/api/state',{headers})).status,200);
  const body=JSON.stringify({issue:sample(),expectedRevision:0});
  assert.equal((await fetch(origin+'/api/issues',{method:'POST',headers:{...headers,'Origin':'https://example.invalid'},body})).status,403);
  assert.equal((await fetch(origin+'/api/issues',{method:'POST',headers:{...headers,'X-CX-CSRF':'x'},body})).status,403);
  const created=await fetch(origin+'/api/issues',{method:'POST',headers,body});assert.equal(created.status,200);const saved=await created.json();
  const history=await (await fetch(origin+'/api/history/'+saved.value.id,{headers})).json();assert.equal(history.revisions.length,1);
  const data=await (await fetch(origin+'/api/state',{headers})).json();assert.ok(data.records.some(r=>r.id===saved.value.id));
  assert.equal((await fetch(origin+'/data/issues.sqlite',{headers})).status,404);
 }finally{await new Promise(r=>s.close(r));db.close();}
});
