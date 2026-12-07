import { Eye, EyeOff, LockKeyhole, ShieldCheck, CheckCircle2, Circle, LogOut, ArrowRight } from 'lucide-react';
import './change-password.css';
import { useState, type FormEvent } from 'react';
import { BrandMark } from '../../components/BrandMark';

export function ChangePasswordPage({ onChanged, onSignOut }: { onChanged: () => void; onSignOut: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (next !== confirm || next === current || next.length < 12) { setError('Choose a different password of at least 12 characters and confirm it.'); return; }
    setBusy(true); setError('');
    try {
      const csrf = document.cookie.split('; ').find(x => x.startsWith('kahe_csrf='))?.slice(10) || '';
      const r = await fetch('/api/auth/change-password', {method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/json','X-CSRF-Token':decodeURIComponent(csrf)},body:JSON.stringify({current_password:current,new_password:next})});
      if (!r.ok) { const d = await r.json(); throw new Error(typeof d.detail === 'string' ? d.detail : 'Password change failed.'); }
      onChanged();
    } catch(e) { setError(e instanceof Error ? e.message : 'Password change failed.'); }
    finally { setBusy(false); }
  }
  return (
    <div className="login-page password-change-page">
      <div className="login-card password-change-card">
        <div className="login-brand"><BrandMark/><span className="login-subtitle">SECURE INSTITUTIONAL ACCESS</span></div>
        <div className="pc-heading"><div className="pc-shield"><ShieldCheck size={24}/></div><div><span className="pc-eyebrow">FIRST-TIME SETUP</span><h2>Secure your account</h2></div></div>
        <p className="pc-description">Create a new password to protect your account and continue to your dashboard.</p>
        <form onSubmit={submit} className="pc-form">
          <PasswordField id="pc-current" label="Current password" placeholder="Enter your initial password" value={current} onChange={setCurrent} autoComplete="current-password"/>
          <PasswordField id="pc-new" label="New password" placeholder="Create a new password" value={next} onChange={setNext} autoComplete="new-password" minLength={12}/>
          <PasswordField id="pc-confirm" label="Confirm new password" placeholder="Re-enter your new password" value={confirm} onChange={setConfirm} autoComplete="new-password"/>
          <div className="pc-requirements" aria-live="polite"><strong>Password requirements</strong>
            {[[next.length >= 12, 'At least 12 characters'], [next.length > 0 && current.length > 0 && next !== current, 'Different from your initial password'], [next.length > 0 && next === confirm, 'Both new passwords match']].map(([ok,label])=><div key={String(label)} className={ok?'pc-met':''}>{ok?<CheckCircle2 size={15}/>:<Circle size={15}/>}<span>{label}</span></div>)}
          </div>
          {error&&<p role="alert" className="login-error">{error}</p>}
          <button className="button-primary sign-in pc-submit" disabled={busy}>{busy?'Updating password…':'Change password & continue'}<ArrowRight size={17}/></button>
        </form>
        <div className="pc-footer"><button type="button" className="pc-signout" onClick={onSignOut} disabled={busy}><LogOut size={15}/> Sign out</button></div>
      </div>
      <div className="login-legal">Hackathon Participation Management System <span>·</span> KAHE</div>
    </div>
  );
}

function PasswordField({id,label,placeholder,value,onChange,autoComplete,minLength}:{id:string;label:string;placeholder:string;value:string;onChange:(value:string)=>void;autoComplete:string;minLength?:number}) {
  const [visible,setVisible]=useState(false);
  return <div className="pc-field"><label htmlFor={id}>{label}</label><div className="input-wrap"><LockKeyhole size={17}/><input id={id} type={visible?'text':'password'} autoComplete={autoComplete} placeholder={placeholder} value={value} onChange={e=>onChange(e.target.value)} minLength={minLength} required/><button type="button" className="reveal-password" aria-label={(visible?'Hide ':'Show ')+label.toLowerCase()} aria-pressed={visible} onClick={()=>setVisible(!visible)}>{visible?<EyeOff size={17}/>:<Eye size={17}/>}</button></div></div>;
}
