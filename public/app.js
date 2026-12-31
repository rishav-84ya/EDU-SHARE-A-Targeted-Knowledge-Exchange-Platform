const $=s=>document.querySelector(s)
const main=$('main'),nav=$('nav')
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const tables=['universities','departments','courses','subjects']
const labels=['University','Department','Course','Subject']
const keys=['university_id','department_id','course_id','subject_id']
const art='<img class="art" src="/campus.webp" alt="A university rising from the pages of an open book">'
let data,user,teacher,page,filters={},timer,busy=false
function message(s){
 clearTimeout(timer);$('#message').textContent=s
 timer=setTimeout(()=>$('#message').textContent='',6500)
}
async function api(route,body){
 const json=!(body instanceof FormData)
 const res=await fetch('/api/'+route,{method:body?'POST':'GET',headers:{'X-Edu':'1',...(body&&json?{'Content-Type':'application/json'}:{})},body:body&&json?JSON.stringify(body):body})
 const value=await res.json().catch(()=>({error:'The service is unavailable. Please retry.'}))
 if(!res.ok||value.error){
  if(res.status===401&&user){user=null;location.hash='login';render()}
  throw Error(value.error||'Request failed')
 }
 return value
}
const link=(hash,title,cls='')=>'<a href="#'+hash+'" class="'+cls+'" '+(hash===page?'aria-current="page"':'')+'>'+title+'</a>'
const btn=(act,title,id='',cls='')=>'<button type="button" data-act="'+act+'" data-id="'+id+'" class="'+cls+'">'+title+'</button>'
const input=(label,name,type='text',attrs='')=>'<label>'+label+'<input type="'+type+'" name="'+name+'" required '+attrs+'></label>'
function select(label,name,rows,value='',required=true){
 return '<label>'+label+'<select name="'+name+'" '+(required?'required':'')+'><option value="">'+(required?'Choose…':'All')+'</option>'+rows.map(x=>'<option value="'+x.id+'" '+(x.id==value?'selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select></label>'
}
const sizes=n=>n>=1048576?(n/1048576).toFixed(1)+' MB':Math.ceil(n/1024)+' KB'
const schoolName=id=>esc(data.universities.find(u=>u.id==id)?.name)
function welcome(){
 return '<section class="hero"><div><span class="tag">The shared campus library</span><h1>One library.<br><em>Many campuses.</em></h1><p>Find lecture notes, past papers and reading lists shared by teachers across universities.</p><div class="row">'+link('register','Create an account &nbsp; →','btn primary')+link('login','Sign in','btn')+'</div></div>'+art+'</section><section class="steps">'+[
 ['Find your subject','Filter by university, department, course and semester.'],['Build a reading list','Save the files you need and follow a campus for new uploads.'],['Share a lesson','Teachers can publish materials for students across campuses.']
 ].map(([h,p],i)=>'<div><h3><span>0'+(i+1)+'</span>'+h+'</h3><p>'+p+'</p></div>').join('')+'</section>'
}
function auth(){
 const signup=page==='register'
 return '<section class="auth"><div class="panel"><span class="tag">Campus access</span><h1>'+(signup?'Join the library':'Welcome back')+'</h1><form id="'+page+'">'+
 (signup?input('Full name','name','text','maxlength="100" autocomplete="name"')+select('College or university','university_id',[...data.universities,{id:'new',name:'My college is not listed'}])+'<div id="college-field" hidden></div>'+
 '<label>Account type<select name="role"><option value="student">Student</option><option value="teacher">Teacher</option></select></label>':'')+
 input('Email','email','email','autocomplete="email" maxlength="190"')+input('Password · 10 or more characters','password','password','minlength="10" maxlength="72" autocomplete="'+(signup?'new':'current')+'-password"')+
 '<button type="submit">'+(signup?'Create account':'Sign in')+'</button><p>'+(signup?link('login','Already registered? Sign in'):link('register','Create an account'))+'</p></form></div>'+art+'</section>'
}
function cards(list){
 if(!list.length)return '<div class="empty">No materials here yet. '+(page==='saved'?link('library','Browse the library'):teacher?link('upload','Upload a resource'):'Check your filters or come back after a teacher uploads materials.')+'</div>'
 return list.map(m=>{
 const url='/api/file?id='+m.id,ext=m.filename.split('.').pop().toUpperCase()
 return '<article><div class="row between"><span class="pill">'+esc(ext)+' · '+sizes(m.bytes)+'</span><small>Semester '+m.semester+'</small></div><h3>'+esc(m.title)+'</h3><small>'+esc(m.subject)+' · '+esc(m.course)+'<br>'+esc(m.university)+' · '+esc(m.full_name)+'</small><p>'+esc(m.description)+'</p><small>'+esc(m.filename)+' · '+esc(m.upload_date.slice(0,10))+'</small><div class="row tools">'+
 (['PDF','TXT'].includes(ext)?'<a target="_blank" rel="noopener" href="'+url+'">Preview ↗</a>':'')+'<a href="'+url+'&download=1">Download</a>'+btn('material',m.saved?'Unsave':'Save',m.id)+(m.user_id===user.id?btn('delete','Delete',m.id,'danger'):'')+'</div></article>'
 }).join('')
}
function choices(){
 return tables.map((table,i)=>select(labels[i],keys[i],data[table].filter(x=>!i||!filters[keys[i-1]]||x[keys[i-1]]==filters[keys[i-1]]),filters[keys[i]],false)).join('')+
 select('Semester','semester',Array.from({length:12},(_,i)=>({id:i+1,name:i+1})),filters.semester,false)
}
function results(){
 const term=(filters.search||'').trim().toLowerCase()
 const list=data.materials.filter(m=>[...keys,'semester'].every(k=>!filters[k]||filters[k]==m[k])&&[m.title,m.description,m.filename,m.university,m.department,m.course,m.subject,m.full_name].join(' ').toLowerCase().includes(term))
 $('#count').textContent=list.length+' material'+(list.length===1?'':'s')
 $('#list').innerHTML=cards(list)
}
function library(){
 return '<div class="row between"><div><span class="tag">All campuses</span><h1>Material library</h1></div>'+(teacher?link('upload','+ Upload','btn primary'):'')+'</div><label class="search">Search materials<input type="search" name="search" placeholder="Title, subject, teacher or university" value="'+esc(filters.search)+'"></label><div class="filters">'+choices()+'</div><div class="row between"><b id="count"></b>'+btn('clear','Clear filters')+'</div><div id="list" class="grid"></div>'
}
function schools(saved=false){
 return '<div class="grid">'+(data.universities.map(u=>{
  const following=data.schools.some(s=>s.university_id===u.id)
  if(saved&&!following)return ''
  const people=data.teachers.filter(p=>p.university_id===u.id).map(p=>esc(p.full_name))
  return '<article><h3>'+esc(u.name)+'</h3><small>Teachers</small><p>'+(people.join(', ')||'No teachers yet')+'</p><div class="row tools">'+btn('browse','View materials',u.id)+btn('university',following?'Unfollow':'Follow',u.id)+'</div></article>'
 }).join('')||'<p>Follow a campus to receive updates.</p>')+'</div>'
}
function dashboard(){
 const mine=data.materials.filter(m=>m.user_id===user.id),stats=data.summary
 return '<span class="tag">'+esc(user.user_type)+' · '+schoolName(user.university_id)+'</span><h1>'+esc(user.full_name)+'</h1><div class="stats"><div><b>'+stats.total+'</b>Materials</div><div><b>'+stats.contributors+'</b>Contributors</div><div><b>'+sizes(stats.bytes)+'</b>Shared files</div></div><div class="row between"><h2>Updates</h2>'+(data.notices.length?btn('read','Clear updates'):'')+'</div>'+
 (data.notices.map(n=>'<p>'+esc(n.message)+'</p>').join('')||'<p>Follow a campus to see new uploads here.</p>')+
 (teacher?'<div class="row between"><h2>My uploads</h2>'+link('upload','+ Upload','btn primary')+'</div><div class="grid">'+cards(mine)+'</div>':'')+
 '<h2 class="sub">Campuses & teachers</h2>'+schools()
}
function pathName(i,item){
 if(!i)return item.name
 const parent=data[tables[i-1]].find(p=>p.id===item[keys[i-1]])
 return pathName(i-1,parent)+' / '+item.name+(i===3?' · Sem '+item.semester:'')
}
function upload(){
 const subjects=data.subjects.filter(s=>data.courses.some(c=>c.id===s.course_id&&data.departments.some(d=>d.id===c.department_id&&d.university_id===user.university_id)))
 return '<div class="single"><h1>Share materials</h1><p>'+schoolName(user.university_id)+' · '+link('manage','Manage subjects')+'</p><form class="panel" id="upload">'+input('Title','title','text','maxlength="160"')+
 select('Subject', 'subject_id',subjects.map(s=>({id:s.id,name:pathName(3,s)})))+'<label>Description<textarea name="description" maxlength="2000" rows="4"></textarea></label>'+
 input('Files','files[]','file','multiple accept=".txt,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx"')+'<small>PDF, text or Office documents. Up to 5 files, 10 MiB total. Only share materials you have permission to distribute. All signed-in users can access them.</small><button type="submit">Publish materials</button></form></div>'
}
function manage(){
 const campus=[data.universities.filter(x=>x.id===user.university_id)]
 for(let i=1;i<4;i++)campus.push(data[tables[i]].filter(x=>campus[i-1].some(p=>p.id===x[keys[i-1]])))
 return '<div class="single"><h1>Academic catalog</h1><p>Add departments, courses and subjects for '+schoolName(user.university_id)+'. You can edit entries you created.</p>'+tables.map((table,i)=>
 '<details '+(sessionStorage.catalog===table?'open':'')+'><summary>'+labels[i]+' · '+data[table].length+'</summary><form data-table="'+table+'">'+(i?select(labels[i-1],'parent',campus[i-1].map(p=>({id:p.id,name:pathName(i-1,p)}))):'')+
 (i===3?input('Semester','semester','number','min="1" max="12"'):'')+input('New '+labels[i].toLowerCase(),'name','text','maxlength="140"')+'<button type="submit">Add '+labels[i].toLowerCase()+'</button></form>'+
 data[table].filter(item=>data.owned.some(x=>x.kind===table&&x.item_id===item.id)).map(item=>'<form class="edit" data-table="'+table+'" data-id="'+item.id+'">'+input(esc(pathName(i,item)),'name','text','maxlength="140" value="'+esc(item.name)+'"')+'<button type="submit">Rename</button>'+btn('remove','Remove',item.id,'danger')+'</form>').join('')+'</details>').join('')+'</div>'
}
function render(){
 page=location.hash.slice(1)||'library'
 teacher=user?.user_type==='teacher'
 nav.innerHTML=user?link('library','Library')+link('saved','Saved')+link('dashboard','Dashboard')+(teacher?link('manage','Catalog')+link('upload','Upload','btn primary'):'')+btn('logout','Sign out'):link('login','Sign in')+link('register','Join free','btn primary')
 if(!user)main.innerHTML=['login','register'].includes(page)?auth():welcome()
 else if(page==='dashboard')main.innerHTML=dashboard()
 else if(page==='saved')main.innerHTML='<h1>Saved materials</h1><div class="grid">'+cards(data.materials.filter(m=>m.saved))+'</div><h2>Followed campuses</h2>'+schools(true)
 else if(teacher&&page==='upload')main.innerHTML=upload()
 else if(teacher&&page==='manage')main.innerHTML=manage()
 else{main.innerHTML=library();results()}
}
async function refresh(){
 data=await api('state');user=data.user;render()
}
function go(hash){
 if(location.hash==='#'+hash)render()
 else location.hash=hash
}
async function perform(fn){
 if(busy)return
 busy=true
 document.querySelectorAll('button').forEach(b=>b.disabled=true)
 try{await fn()}catch(e){message(e.message)}
 finally{busy=false;document.querySelectorAll('button').forEach(b=>b.disabled=false)}
}
main.oninput=({target})=>{
 if(target.name==='search'){filters.search=target.value;results()}
}
main.onchange=({target})=>{
 if(target.name==='university_id'&&target.form?.id==='register'){
  const box=$('#college-field')
  box.hidden=target.value!=='new'
  box.innerHTML=box.hidden?'':input('College or university name','college','text','maxlength="140" autocomplete="organization"')
 }
 if(target.closest('.filters')){
  filters[target.name]=target.value
  const i=keys.indexOf(target.name)
  if(i>=0)keys.slice(i+1).forEach(k=>delete filters[k])
  $('.filters').innerHTML=choices();results()
 }
}
main.onsubmit=e=>{
 e.preventDefault()
 const form=e.target,fields=new FormData(form),route=form.id||'academic'
 const payload=Object.fromEntries(fields)
 if(route==='academic'){
  payload.table=form.dataset.table;payload.id=form.dataset.id;sessionStorage.catalog=payload.table
 }
 perform(async()=>{
  await api(route,route==='upload'?fields:payload)
  filters={}
  await refresh()
  if(route!=='academic')go(route==='upload'?'dashboard':'library')
  message(route==='upload'?'Materials published':route==='academic'?'Catalog updated':'Signed in')
 })
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button[data-act]')
 if(!b)return
 const act=b.dataset.act,id=b.dataset.id
 if(act==='clear'||act==='browse'){filters=act==='browse'?{university_id:id}:{};go('library');return}
 if(['remove','delete'].includes(act)&&!confirm('Permanently delete this item?'))return
 perform(async()=>{
  if(act==='remove'){
   sessionStorage.catalog=b.form.dataset.table
   await api('academic',{table:b.form.dataset.table,id,remove:true})
  }else if(['material','university'].includes(act))await api('favorite',{id,kind:act})
  else await api(act,{id})
  if(act==='logout'){filters={};go('library')}
  await refresh()
 })
})
window.onhashchange=()=>{if(data)render();window.scrollTo(0,0)}
window.addEventListener('pageshow',e=>{if(e.persisted)refresh().catch(err=>message(err.message))})
refresh().catch(()=>{main.innerHTML='<h1>Library unavailable</h1><p>Please try again shortly.</p><a href="/">Retry</a>'})
