import { useEffect, useState, type FormEvent } from 'react';

const empty = {name:'',roll_number:'',email:'',department:'',academic_year:'',batch:''};
type Student = {id:number; name:string; email:string; roll_number:string|null; department:string|null; academic_year:string|null; batch:string|null; is_active:boolean; must_change_password:boolean};
const fields = [['name','Student name'],['roll_number','Roll number'],['email','College email'],['department','Department'],['academic_year','Graduation year'],['batch','Batch']] as const;

export function StudentRegistry({onImport,admin}:{onImport:()=>void;admin:boolean}) {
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
 const visible=rows.filter(r=>[r.name,r.email,r.roll_number,r.department,r.batch].some(v=>v?.toLowerCase().includes(search.toLowerCase())));
 return <div className="ws-stack">
 <div className="ws-toolbar"><input aria-label="Search students" placeholder="Search students" value={search} onChange={e=>setSearch(e.target.value)}/><button className="button-secondary" onClick={onImport}>Import students</button><button className="button-primary" onClick={()=>{setAdding(true);setNotice('');setError('');}}>+ Add Student</button></div>
 {error&&<p role="alert" className="ws-unavailable">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {adding&&<section className="panel ws-panel"><h2>Add Student</h2><form onSubmit={submit}><div className="ws-grid two">{fields.map(([key,label])=><label key={key} className="ws-field">{label}<input required type={key==='email'?'email':'text'} value={form[key]} maxLength={key==='email'?254:key==='roll_number'?64:key==='academic_year'?4:160} onChange={e=>setForm(old=>({...old,[key]:e.target.value}))}/></label>)}</div><p>Initial password: uppercase roll number. Password change is required on first login.</p><div className="ws-tabs"><button type="button" className="button-secondary" disabled={busy} onClick={()=>{setAdding(false);setForm(empty);}}>Cancel</button><button className="button-primary" disabled={busy}>{busy?'Creating…':'Add Student'}</button></div></form></section>}
 <section className="panel ws-panel"><h2>Student records</h2><button className="button-secondary" disabled={loading} onClick={()=>void load()}>Refresh</button><div className="ws-table-wrap"><table><thead><tr>{['Student','Roll number','Email','Year','Department','Batch','Account status'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{visible.map(r=><tr key={r.id}><td>{r.name}</td><td>{r.roll_number||'—'}</td><td>{r.email}</td><td>{r.academic_year||'—'}</td><td>{r.department||'—'}</td><td>{r.batch||'—'}</td><td>{!r.is_active?'Inactive':r.must_change_password?'First login pending':'Active'}</td></tr>)}{!visible.length&&<tr><td colSpan={7} className="ws-empty">{loading?'Loading students…':'No matching students.'}</td></tr>}</tbody></table></div></section></div>;
}
