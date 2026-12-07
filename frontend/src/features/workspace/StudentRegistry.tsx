import { useEffect, useState, type FormEvent } from 'react';

const empty = {name:'',roll_number:'',email:'',department:'',academic_year:'',batch:''};
type Student = {id:number; name:string; email:string; roll_number:string|null; department:string|null; academic_year:string|null; batch:string|null; is_active:boolean; must_change_password:boolean};
const fields = [['name','Student name'],['roll_number','Roll number'],['email','College email'],['department','Department'],['academic_year','Graduation year'],['batch','Batch']] as const;

export function StudentRegistry({onImport,admin}:{onImport:()=>void;admin:boolean}) {
 const [selected,setSelected]=useState<Student|null>(null);
 const [rows,setRows]=useState<Student[]>([]);
 const [form,setForm]=useState(empty);
 const [adding,setAdding]=useState(false);
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [search,setSearch]=useState('');
 async function load(){
  setLoading(true);setError('');
  try{const r=await fetch('/api/students',{credentials:'same-origin'});if(!r.ok)throw new Error('Unable to load student records.');setRows(await r.json());}
  catch(e){setError(e instanceof Error?e.message:'Unable to load records.');}finally{setLoading(false);}
 }
 useEffect(()=>{if(admin)void load();},[admin]);
 async function submit(e:FormEvent){
  e.preventDefault();setBusy(true);setError('');setNotice('');
  try{
   const csrf=document.cookie.split('; ').find(x=>x.startsWith('kahe_csrf='))?.slice('kahe_csrf='.length);
   const r=await fetch('/api/students',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':decodeURIComponent(csrf||'')},body:JSON.stringify({...form,roll_number:form.roll_number.trim().toUpperCase()})});
   const data=await r.json();
   if(!r.ok)throw new Error(typeof data.detail==='string'?data.detail:'Check the student details and try again.');
   setRows(old=>[...old,data].sort((a,b)=>a.name.localeCompare(b.name)));setForm(empty);setAdding(false);setNotice('Student account created successfully.');
  }catch(e){setError(e instanceof Error?e.message:'Account creation failed.');}finally{setBusy(false);}
 }
 if(!admin)return <section className="panel ws-panel"><p>Student account management is restricted to administrators.</p></section>;
 if(selected)return <StudentOverview student={selected} onBack={()=>setSelected(null)} onRemoved={()=>{setSelected(null);void load();}}/>;
 const visible=rows.filter(r=>[r.name,r.email,r.roll_number,r.department,r.batch].some(v=>v?.toLowerCase().includes(search.toLowerCase())));
 return <div className="ws-stack">
 <div className="ws-toolbar"><input aria-label="Search students" placeholder="Search students" value={search} onChange={e=>setSearch(e.target.value)}/><button className="button-secondary" onClick={onImport}>Import students</button><button className="button-primary" onClick={()=>{setAdding(true);setNotice('');setError('');}}>+ Add Student</button></div>
 {error&&<p role="alert" className="ws-unavailable">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {adding&&<section className="panel ws-panel"><h2>Add Student</h2><form onSubmit={submit}><div className="ws-grid two">{fields.map(([key,label])=><label key={key} className="ws-field">{label}<input required type={key==='email'?'email':'text'} value={form[key]} maxLength={key==='email'?254:key==='roll_number'?64:key==='academic_year'?4:160} onChange={e=>setForm(old=>({...old,[key]:e.target.value}))}/></label>)}</div><p>Initial password: uppercase roll number. Password change is required on first login.</p><div className="ws-tabs"><button type="button" className="button-secondary" disabled={busy} onClick={()=>{setAdding(false);setForm(empty);}}>Cancel</button><button className="button-primary" disabled={busy}>{busy?'Creating…':'Add Student'}</button></div></form></section>}
 <section className="panel ws-panel"><h2>Student records</h2><button className="button-secondary" disabled={loading} onClick={()=>void load()}>Refresh</button><div className="ws-table-wrap"><table><thead><tr>{['Student','Roll number','Email','Year','Department','Batch','Account status'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{visible.map(r=><tr key={r.id}><td><button type="button" className="button-secondary" onClick={()=>setSelected(r)}>{r.name} →</button></td><td>{r.roll_number||'—'}</td><td>{r.email}</td><td>{r.academic_year||'—'}</td><td>{r.department||'—'}</td><td>{r.batch||'—'}</td><td>{!r.is_active?'Inactive':r.must_change_password?'First login pending':'Active'}</td></tr>)}{!visible.length&&<tr><td colSpan={7} className="ws-empty">{loading?'Loading students…':'No matching students.'}</td></tr>}</tbody></table></div></section></div>;
}

type Overview = {student:Student;registered:number|null;upcoming:number|null;achievements:number|null;participated:number;history:{event_id:string;event_title:string;approved_at:string}[]};
function StudentOverview({student,onBack,onRemoved}:{student:Student;onBack:()=>void;onRemoved:()=>void}){
 const [data,setData]=useState<Overview|null>(null);
 const [error,setError]=useState('');
 const [tab,setTab]=useState('Participated');
 const [removing,setRemoving]=useState(false);
 const [roll,setRoll]=useState('');
 const [confirmation,setConfirmation]=useState('');
 const [busy,setBusy]=useState(false);
 useEffect(()=>{let active=true;fetch('/api/students/'+student.id,{credentials:'same-origin',cache:'no-store'}).then(async r=>{if(!r.ok)throw new Error('Unable to load student overview.');return r.json();}).then(d=>{if(active)setData(d);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[student.id]);
 const s=data?.student||student;
 const canRemove=!!s.roll_number&&roll===s.roll_number&&confirmation==='CONFIRM'&&!busy;
 async function remove(e:FormEvent){
  e.preventDefault();if(!canRemove)return;setBusy(true);setError('');
  try{const csrf=document.cookie.split('; ').find(x=>x.startsWith('kahe_csrf='))?.slice('kahe_csrf='.length)||'';
   const r=await fetch('/api/students/'+s.id+'/remove',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':decodeURIComponent(csrf)},body:JSON.stringify({roll_number:roll,confirmation})});
   if(!r.ok){const d=await r.json();throw new Error(typeof d.detail==='string'?d.detail:'Unable to remove student.');}onRemoved();
  }catch(e){setError(e instanceof Error?e.message:'Unable to remove student.');}finally{setBusy(false);}
 }
 return <div className="ws-stack"><div className="ws-toolbar"><button className="button-secondary" onClick={onBack}>← Student registry</button></div>
 <section className="panel ws-panel"><h2>{s.name}</h2><p>{s.email}</p><p>{s.roll_number||'Roll number unavailable'} · {s.department||'Department unavailable'} · {s.batch||'Batch unavailable'}</p><p>{s.is_active?'Active account':'Inactive account'}</p></section>
 {error&&<p role="alert" className="ws-unavailable">{error}</p>}
 <div className="ws-grid two">{[['Total registered',data?.registered],['Verified participation',data?.participated],['Upcoming registered',data?.upcoming],['Achievements',data?.achievements]].map(([label,value])=><section key={label} className="panel ws-panel"><h3>{label}</h3><h2>{value??'—'}</h2>{value==null&&<p>{data?'Not tracked yet':'Loading / unavailable'}</p>}</section>)}</div>
 <section className="panel ws-panel"><h2>Hackathon activity</h2><div className="ws-tabs">{['All registrations','Participated','Upcoming','Achievements'].map(t=><button key={t} className={tab===t?'button-primary':'button-secondary'} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</div>
 {tab==='Participated'?<div className="ws-table-wrap"><table><thead><tr><th>Hackathon</th><th>Verified on</th></tr></thead><tbody>{data?.history.map(h=><tr key={h.event_id}><td>{h.event_title}</td><td>{new Date(h.approved_at).toLocaleDateString()}</td></tr>)}{data&&!data.history.length&&<tr><td colSpan={2}>No verified participation records.</td></tr>}</tbody></table></div>:<p>{tab==='Achievements'?'Winner, runner-up, finalist and special award records are not tracked yet.':'Registration records are not tracked yet.'}</p>}</section>
 <section className="panel ws-panel" style={{borderColor:'#b45353'}}><h2>Danger zone</h2><p>Remove account access and revoke sessions. Academic history is retained.</p>{s.is_active&&<button className="button-secondary" style={{color:'#b42318'}} disabled={!s.roll_number} onClick={()=>setRemoving(true)}>Remove student</button>}{!s.roll_number&&<p>A roll number is required before removal.</p>}
 {removing&&<form onSubmit={remove} className="ws-stack"><h3>Confirm removal of {s.name}</h3><p>Enter the exact roll number <strong>{s.roll_number}</strong> and type <strong>CONFIRM</strong>.</p><label className="ws-field">Student roll number<input value={roll} onChange={e=>setRoll(e.target.value)} required autoComplete="off"/></label><label className="ws-field">Type CONFIRM<input value={confirmation} onChange={e=>setConfirmation(e.target.value)} required autoComplete="off"/></label><div className="ws-tabs"><button type="button" className="button-secondary" disabled={busy} onClick={()=>{setRemoving(false);setRoll('');setConfirmation('');}}>Cancel</button><button className="button-primary" style={{background:'#b42318',color:'#fff'}} disabled={!canRemove}>{busy?'Removing…':'Remove student account'}</button></div></form>}</section></div>;
}
