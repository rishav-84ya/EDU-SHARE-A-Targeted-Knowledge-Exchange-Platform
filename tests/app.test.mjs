import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {unstable_dev} from 'wrangler'

test('EDU-SHARE student and teacher journeys', {timeout:120000},async t=>{
 const endpoint=process.env.TEST_ORIGIN
 if(endpoint)assert.match(endpoint,/^http:\/\/127\.0\.0\.1:\d+$/)
 const worker=endpoint?null:await unstable_dev('worker.js',{local:true,port:0,ip:'127.0.0.1',persist:false,experimental:{disableExperimentalWarning:true},logLevel:'error'})
 t.after(async()=>{if(worker)await worker.stop()})
 const base=endpoint||'http://127.0.0.1:'+worker.port
 function client(){
  let cookie=''
  return async (route,body,status=200,header=true)=>{
   const headers={cookie}
   if(header)headers['X-Edu']='1'
   if(body&&!(body instanceof FormData)) {headers['Content-Type']='application/json';body=JSON.stringify(body)}
   const r=await fetch(base+'/api/'+route,{method:body?'POST':'GET',headers,body})
   if(r.status!==status)assert.fail(route+' expected '+status+', got '+r.status+' '+(await r.text()).slice(0,120))
   if(r.headers.has('set-cookie')){
    assert.match(r.headers.get('set-cookie'),/httponly/i)
    cookie=r.headers.get('set-cookie').split(';')[0]
   }
   return route.startsWith('file')?r:r.json()
  }
 }
 for(const path of ["/","/style.css","/app.js","/campus.webp"])assert.equal((await fetch(base+path)).status,200,path)
 for(const path of ["/project.sql","/db_connect.php","/queries.json"])assert.equal((await fetch(base+path)).status,404,path)
 const student=client(),teacher=client(),other=client()
 const account=role=>({name:'Test '+role,email:randomUUID()+'@example.org',password:randomUUID(),role,university_id:1})
 const learner=account('student'),staff=account('teacher')
 assert.equal((await student('state')).user,null)
 await student('file?id=1',undefined,401)
 await student('register',learner,403,false)
 assert.equal((await teacher('state')).teacherRegistration,true)
 await teacher('register',{...staff,email:'invalid'},400)
 const newcomer=client(),college='Campus '+randomUUID()
 await newcomer('register',{...account('teacher'),university_id:'new',college})
 const state=await newcomer('state')
 assert.equal(state.universities.find(x=>x.name===college).id,state.user.university_id)
 await newcomer('academic',{table:'departments',parent:1,name:'Other campus'},403)
 await newcomer('academic',{table:'departments',parent:state.user.university_id,name:'Own campus'})
 await teacher('register',staff);await student('register',learner)
 await other('register',account('teacher'))
 await student('register',learner,409)
 await student('academic',{table:'departments',name:'No'},403)
 const dept={table:'departments',name:randomUUID(),parent:1}
 await teacher('academic',dept)
 dept.id=(await teacher('state')).departments.find(d=>d.name===dept.name).id
 await other('academic',{...dept,name:'Changed'},403)
 await other('academic',{...dept,remove:true},403)
 await teacher('academic',{...dept,name:'Renamed'})
 assert.ok((await teacher('state')).departments.some(d=>d.name==='Renamed'))
 await teacher('academic',{...dept,remove:true})
 await teacher('academic',{table:'universities',id:1,remove:true},403)
 assert.equal((await student('state')).teachers.length>=2,true)
 assert.equal((await student('favorite',{kind:'university',id:1})).saved,true)
 const data='Lecture notes '.repeat(40000)
 const upload=(bad=false)=>{
   const f=new FormData()
   f.set('title','Search trees');f.set('subject_id','1')
   f.append('files[]',new Blob([data]),'lesson.txt')
   f.append('files[]',new Blob([bad?'invalid':'%PDF-1.4\n%%EOF']),'page.pdf')
   return f
 }
 await student('upload',upload(),403)
 await teacher('upload',upload(true),415)
 assert.equal((await student('state')).materials.length,0)
 assert.equal((await teacher('upload',upload())).uploaded,2)
 const st=await student('state')
 assert.equal(st.materials.length,2);assert.equal(st.notices.length,1)
 await student('read',{});assert.equal((await student('state')).notices.length,0)
 const mid=st.materials.find(m=>m.filename==='lesson.txt').id
 const file=await student('file?id='+mid+'&download=1')
 assert.match(file.headers.get('Content-Disposition'),/attachment/)
 assert.equal(await file.text(),data)
 assert.equal((await student('favorite',{kind:'material',id:mid})).saved,true)
 assert.ok((await student('state')).materials.find(m=>m.id===mid).saved)
 assert.equal((await student('favorite',{kind:'material',id:mid})).saved,false)
 await other('delete',{id:mid},403)
 await teacher('delete',{id:mid});await student('file?id='+mid,undefined,404)
 await student('logout',{});await student('file?id='+mid,undefined,401)
 await student('login',{...learner,password:randomUUID()},401)
 await student('login',learner)
 assert.equal((await student('state')).user.full_name,learner.name)
 const alias=await fetch(base+'/home/dashboard.php',{redirect:'manual'})
 assert.equal(alias.status,302);assert.match(alias.headers.get('location'),/#dashboard$/)
})
test('public SQL has no export data or duplicate favorites',()=>{
 const schema=readFileSync('project.sql','utf8')
 assert.doesNotMatch(schema,/INSERT INTO|user_favorites|@/i)
 assert.match(schema,/FOREIGN KEY/)
})
