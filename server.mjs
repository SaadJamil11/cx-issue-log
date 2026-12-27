import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFileSync,mkdirSync} from 'node:fs';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import M from './model.js';
const root=path.dirname(fileURLToPath(import.meta.url));
const files={'/':'index.html','/app.js':'app.js','/model.js':'model.js','/styles.css':'styles.css'};
const mime={'index.html':'text/html; charset=utf-8','app.js':'text/javascript; charset=utf-8','model.js':'text/javascript; charset=utf-8','styles.css':'text/css; charset=utf-8'};
const CSP="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const token=()=>randomBytes(32).toString('hex');
const same=(a,b)=>typeof a==='string'&&/^[a-f0-9]{64}$/.test(a)&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export function store(filename=':memory:',base=new Date()){
 const db=new DatabaseSync(filename);
 db.exec('PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS issues(id TEXT PRIMARY KEY,body TEXT NOT NULL,revision INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS revisions(issue_id TEXT NOT NULL REFERENCES issues(id),revision INTEGER NOT NULL,at TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(issue_id,revision)); CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL)');
 const insert=db.prepare('INSERT INTO issues VALUES (?,?,?)'),history=db.prepare('INSERT INTO revisions VALUES (?,?,?,?)');
 if(!db.prepare("SELECT value FROM settings WHERE key='seeded'").get()){
  db.exec('BEGIN IMMEDIATE');
  try{for(const r of M.seed(base)){const body=JSON.stringify(r);insert.run(r.id,body,1);history.run(r.id,1,base.toISOString(),body);}db.prepare("INSERT INTO settings VALUES ('seeded','yes')").run();db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
 }
 const list=()=>db.prepare('SELECT body,revision FROM issues ORDER BY id').all().map(r=>({...JSON.parse(r.body),revision:r.revision}));
 const revisions=id=>db.prepare('SELECT revision,at,body FROM revisions WHERE issue_id=? ORDER BY revision DESC').all(id).map(r=>({...r,body:JSON.parse(r.body)}));
 function save(input,expected,base=new Date()){
  db.exec('BEGIN IMMEDIATE');
  try{
   const records=list(),old=input?.id?records.find(r=>r.id===input.id):null;
   if(input?.id&&(!old||expected!==old.revision)){db.exec('ROLLBACK');return {ok:false,status:409,errors:{form:'This record changed or is missing. Reopen it before saving.'}};}
   if(!input?.id&&expected!==0){db.exec('ROLLBACK');return {ok:false,status:400,errors:{form:'Invalid new record revision.'}};}
   const r=M.upsert(records,input,base);
   if(!r.ok){db.exec('ROLLBACK');return {...r,status:400};}
   const revision=(old?.revision||0)+1,body=JSON.stringify(r.value);
   if(old)db.prepare('UPDATE issues SET body=?,revision=? WHERE id=?').run(body,revision,r.value.id);else insert.run(r.value.id,body,revision);
   history.run(r.value.id,revision,base.toISOString(),body);db.exec('COMMIT');
   return {ok:true,value:{...r.value,revision},records:list()};
  }catch(e){db.exec('ROLLBACK');throw e;}
 }
 return {list,revisions,save,close:()=>db.close()};
}
export function createServer({db,port=47833}){
 const secret=token(),csrf=token();let actualPort=port;
 const server=http.createServer(async(req,res)=>{
  const send=(status,body,type='application/json; charset=utf-8',extra={})=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','Content-Security-Policy':CSP,'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...extra});res.end(type.startsWith('application/json')?JSON.stringify(body):body);};
  const host='127.0.0.1:'+actualPort;
  if(req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!==host)return send(403,{error:'Local access only'});
  const method=req.method,url=req.url;
  if(method==='GET'&&files[url]){
   const name=files[url];let body=readFileSync(path.join(root,name));
   const extra={};
   if(url==='/'){body=body.toString('utf8').replace("connect-src 'none'","connect-src 'self'").replace('<title>','<meta name="cx-csrf" content="'+csrf+'"><title>');extra['Set-Cookie']='cxsession='+secret+'; HttpOnly; SameSite=Strict; Path=/';}
   return send(200,body,mime[name],extra);
  }
  if(!same((req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('cxsession='))?.slice(10),secret))return send(403,{error:'Open the local application first'});
  try{
   if(method==='GET'&&url==='/api/state')return send(200,{records:db.list()});
   const match=/^\/api\/history\/(CX-\d{4,})$/.exec(url);
   if(method==='GET'&&match)return send(200,{revisions:db.revisions(match[1])});
   if(method==='POST'&&url==='/api/issues'){
    if(req.headers.origin!=='http://'+host||!same(req.headers['x-cx-csrf'],csrf)||req.headers['content-type']!=='application/json')return send(403,{error:'Invalid local request'});
    let chunks=[],size=0;for await(const chunk of req){size+=chunk.length;if(size>32768){send(413,{error:'Request too large'});return;}chunks.push(chunk);}
    let data;try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return send(400,{error:'Invalid JSON'});}
    if(!data||!data.issue||typeof data.issue!=='object'||!Number.isInteger(data.expectedRevision))return send(400,{error:'Invalid issue or revision'});
    const result=db.save(data.issue,data.expectedRevision);
    return send(result.ok?200:result.status,result);
   }
   return send(404,{error:'Not found'});
  }catch{return send(500,{error:'Local request failed'});}
 });
 server.on('listening',()=>{actualPort=server.address().port;});
 return server;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const data=path.join(root,'data');mkdirSync(data,{recursive:true});const db=store(path.join(data,'issues.sqlite'));
 const port=Number(process.env.CX_PORT||47833);if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid port');
 const server=createServer({db,port});server.listen(port,'127.0.0.1',()=>console.log('Cx Issue Log full-stack: http://127.0.0.1:'+port+'/'));
}

