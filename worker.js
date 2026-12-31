import { DurableObject } from 'cloudflare:workers'
import schema from './sqlite.json'
import q from './queries.json'
import config from './config.json'

const headers = {
  'Cache-Control':'private, no-store',
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
}
const json = (data,status=200,extra={})=>Response.json(data,{status,headers:{...headers,...extra}})
function check(ok,message='Invalid request',status=400){
  if(!ok) throw new Response(JSON.stringify({error:message}),{status,headers:{...headers,'Content-Type':'application/json'}})
}
const id = v=>{ const n=Number(v);check(Number.isSafeInteger(n)&&n>0);return n }
const field=(v,max)=>{check(typeof v==='string'&&v.trim()&&v.trim().length<=max,'Check the required fields');return v.trim()}
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('')
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)))
const bytes=s=>new TextEncoder().encode(s)
const digest=async s=>hex(await crypto.subtle.digest('SHA-256',bytes(s)))
async function hash(password,salt){
  const key=await crypto.subtle.importKey('raw',bytes(password),'PBKDF2',false,['deriveBits'])
  const result=await crypto.subtle.deriveBits({name:'PBKDF2',salt:bytes(salt),hash:'SHA-256',iterations:100000},key,256)
  return salt+':'+hex(result)
}
function equal(a,b){
  return a.length===b.length && crypto.subtle.timingSafeEqual(bytes(a),bytes(b))
}
export default {
 async fetch(req,env){
  const url=new URL(req.url),path=url.pathname
  if(path==='/health')return json({service:'EDU-SHARE',version:2,storage:!!env.CAMPUS,teacherRegistration:true})
  if(path.startsWith('/api/')){
   if(!env.CAMPUS)return json({error:'Storage binding missing'},503)
   if(req.method==='POST'&&(req.headers.get('X-Edu')!=='1'||(req.headers.has('Origin')&&req.headers.get('Origin')!==url.origin)))
    return json({error:'Use this site to submit forms'},403)
   if(Number(req.headers.get('content-length'))>11*1024*1024)return json({error:'Upload too large'},413)
   return env.CAMPUS.getByName('library-v2').fetch(req)
  }
  const alias=config.aliases[path.split('/').pop()]
  if(typeof alias==='string')return Response.redirect(url.origin+'/#'+alias,302)
  const asset=await env.ASSETS.fetch(req)
  const res=new Response(asset.body,asset)
  for(const [key,value] of Object.entries(headers))res.headers.set(key,value)
  return res
 }
}

export class Campus extends DurableObject {
 constructor(ctx,env){
  super(ctx,env)
  this.run=(sql,...p)=>ctx.storage.sql.exec(sql,...p)
  this.rows=(...a)=>this.run(...a).toArray()
  this.one=(...a)=>this.rows(...a)[0]
  this.tx=fn=>ctx.storage.transactionSync(fn)
  this.run('CREATE TABLE IF NOT EXISTS versions(v INTEGER PRIMARY KEY)')
  if(!this.one('SELECT v FROM versions WHERE v=2'))this.tx(()=>{
    this.run(schema.schema)
    if(!this.one('SELECT v FROM versions WHERE v=1')){
     this.run(schema.seed)
     this.run('INSERT INTO versions VALUES(1)')
    }
    this.run('INSERT INTO versions VALUES(2)')
  })
 }
 async fetch(req){
  try{return await this.handle(req)}
  catch(e){
   if(e instanceof Response)return e
   if(/constraint/i.test(e.message))return json({error:'Duplicate or referenced record. Check the selection.'},409)
   console.error('EDU request failed',e.name)
   return json({error:'Unable to process request'},500)
  }
 }
 async handle(req){
  const url=new URL(req.url), action=url.pathname.slice(5),now=Date.now()
  const {run,rows,one,tx}=this
  const token=req.headers.get('Cookie')?.match(/(?:^|;\s*)edu=([a-f0-9]{64})(?:;|$)/)?.[1]||''
  const key=await digest(token),user=one(q.auth,key,now)
  const cookie=(val,ttl)=>({'Set-Cookie':'edu='+val+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+ttl+(url.protocol==='https:'?'; Secure':'')})
  if(req.method==='GET'){
   if(action==='state'){
    const result={user:user||null,universities:rows(q.universities),teacherRegistration:true}
    if(user)Object.assign(result,{departments:rows(q.departments),courses:rows(q.courses),subjects:rows(q.subjects),
     owned:rows(q.owned,user.id),materials:rows(q.materials,user.id),schools:rows(q.schools,user.id),teachers:rows(q.teachers),summary:one(q.summary),notices:rows(q.notices,user.id)})
    return json(result)
   }
   check(user,'Sign in first',401)
   if(action==='file'){
    const mid=id(url.searchParams.get('id')),m=one('SELECT filename FROM materials WHERE id=?',mid)
    check(m,'File not found',404)
    const ext=m.filename.split('.').pop().toLowerCase()
    const mode=['txt','pdf'].includes(ext)&&!url.searchParams.has('download')?'inline':'attachment'
    return new Response(new Blob(rows(q.chunks,mid).map(c=>c.data)),{headers:{...headers,
     'Content-Type':config.types[ext],'Content-Security-Policy':"sandbox; default-src 'none'",
     'Content-Disposition':mode+'; filename="'+m.filename+'"'}})
   }
   check(false,'Not found',404)
  }
  check(req.method==='POST','Method not allowed',405)
  if(action==='logout'){run('DELETE FROM sessions WHERE token=?',key);return json({ok:true},200,cookie('',0))}
  const upload=action==='upload'
  let body
  try{body=upload?await req.formData():await req.json()}catch{check(false,'Malformed submission')}
  check(body&&typeof body==='object')
  if(['register','login'].includes(action)){
   const address=await digest(req.headers.get('CF-Connecting-IP')||'local')
   run('DELETE FROM attempts WHERE expires<=?',now)
   run('INSERT INTO attempts(address,hits,expires) VALUES (?,1,?) ON CONFLICT(address) DO UPDATE SET hits=hits+1',address,now+600000)
   check(one('SELECT hits FROM attempts WHERE address=?',address).hits<=30,'Try again in 10 minutes',429)
   const mail=field(body.email,190).toLowerCase()
   check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)&&typeof body.password==='string'&&body.password.length>=10&&bytes(body.password).length<=72,'Enter a valid email and a password of 10–72 bytes')
   let uid
   if(action==='register'){
    const role=body.role
    check(['teacher','student'].includes(role))
    const name=field(body.name,100),password=await hash(body.password,random())
    uid=tx(()=>{
     let school
     if(body.university_id==='new'){
      const college=field(body.college,140)
      school=one(q.college,college)?.id??one(q.newCollege+' RETURNING id',college).id
     }else school=id(body.university_id)
     check(one('SELECT id FROM universities WHERE id=?',school),'Select a college or university')
     return one(q.register+' RETURNING id',name,mail,password,role,school).id
    })
   }else{
    const who=one(q.login,mail)
    const candidate=await hash(body.password,who?.password.split(':')[0]||random())
    check(who&&equal(candidate,who.password),'Incorrect email or password',401)
    uid=who.id
   }
   const next=random(),nextKey=await digest(next)
   run('DELETE FROM sessions WHERE expires<=? OR token=?',now,key)
   run(q.session,nextKey,uid,now+86400000)
   return json({ok:true},200,cookie(next,86400))
  }
  check(user,'Sign in first',401)
  if(action==='favorite'){
   const school=body.kind==='university'
   check(school||body.kind==='material')
   const table=school?'university_favorites':'material_favorites',col=school?'university_id':'material_id',ref=id(body.id)
   check(one('SELECT id FROM '+(school?'universities':'materials')+' WHERE id=?',ref),'No longer available',404)
   const saved=!one('SELECT 1 FROM '+table+' WHERE user_id=? AND '+col+'=?',user.id,ref)
   run(saved?'INSERT INTO '+table+'(user_id,'+col+') VALUES (?,?)':'DELETE FROM '+table+' WHERE user_id=? AND '+col+'=?',user.id,ref)
   return json({saved})
  }
  if(action==='read'){run('DELETE FROM notices WHERE user_id=?',user.id);return json({ok:true})}
  check(user.user_type==='teacher','Teacher access required',403)
  if(action==='delete'){
   check(run(q.remove,id(body.id),user.id).rowsWritten,'Only the uploader can delete this file',403)
   return json({ok:true})
  }
  if(action==='academic'){
   const table=body.table
   check(typeof table==='string'&&Object.hasOwn(config.parents,table))
   const parent=config.parents[table]
   if(body.id){
    const ref=id(body.id)
    check(one(q.owner,table,ref)?.user_id===user.id,'Only the creator can edit this entry',403)
    if(body.remove===true)tx(()=>{
     run('DELETE FROM '+table+' WHERE id=?',ref)
     run(q.release,table,ref)
    })
    else run('UPDATE '+table+' SET name=? WHERE id=?',field(body.name,140),ref)
   }else{
    const values=[field(body.name,140)]
    let fields='name'
    if(parent){fields+=','+parent;values.push(id(body.parent))}
    if(parent){
     const school=table==='departments'?values[1]:one(table==='courses'?q.departmentScope:q.courseScope,values[1])?.university_id
     check(school===user.university_id,'Choose your own college',403)
    }
    if(table==='subjects'){fields+=',semester';values.push(id(body.semester));check(values[2]<=12)}
    tx(()=>{
     const row=one('INSERT INTO '+table+'('+fields+') VALUES ('+values.map(()=>'?').join(',')+') RETURNING id',...values)
     run(q.claim,table,row.id,user.id)
    })
   }
   return json({ok:true})
  }
  if(upload){
   const subject=id(body.get('subject_id')),scope=one(q.scope,subject)
   check(scope?.university_id===user.university_id,'Use a subject in your university',403)
   const title=field(body.get('title'),160),desc=String(body.get('description')||'')
   const files=body.getAll('files[]')
   check(desc.length<=2000&&files.length&&files.length<=5&&files.reduce((s,f)=>s+f.size,0)<=10485760,'Choose up to 5 files, 10 MiB total')
   const parts=[]
   for(const file of files){
    check(file.size>0,'Empty file')
    const data=await file.arrayBuffer()
    parts.push([verify(file.name,data),data])
   }
   tx(()=>{
    for(const [name,data] of parts){
     const mid=one(q.insert+' RETURNING id',title,desc,name,data.byteLength,new Date().toISOString(),subject,user.id).id
     for(let pos=0;pos<data.byteLength;pos+=524288)run('INSERT INTO chunks VALUES (?,?,?)',mid,pos,data.slice(pos,pos+524288))
    }
    run(q.notify,'New upload: '+title,scope.university_id,user.id)
   })
   return json({uploaded:parts.length})
  }
  check(false,'Not found',404)
 }
}
function verify(name,data){
 const ext=name.split('.').pop().toLowerCase()
 const signature=hex(data.slice(0,8))
 let valid=false
 if(ext==='pdf')valid=signature.startsWith('255044462d')
 if(ext==='txt'){try{valid=!new TextDecoder('utf-8',{fatal:true}).decode(data).includes('\0')}catch{}}
 if(['doc','xls','ppt'].includes(ext))valid=signature==='d0cf11e0a1b11ae1'
 if(['docx','xlsx','pptx'].includes(ext)){
  const marker={docx:'word/',xlsx:'xl/',pptx:'ppt/'}[ext]
  valid=signature.startsWith('504b0304')&&new TextDecoder().decode(data).includes(marker)
 }
 check(valid&&name.includes('.')&&name.length<=200,'Unsupported file or format mismatch',415)
 return name.replace(/[^a-zA-Z0-9._ -]/g,'_')
}
