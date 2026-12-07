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
  return <div className="login-page"><div className="login-card"><BrandMark/><h2>Secure your account</h2><p>Change your initial password to continue.</p><form onSubmit={submit}><label>Current password<input type="password" autoComplete="current-password" value={current} onChange={e=>setCurrent(e.target.value)} required/></label><label>New password<input type="password" autoComplete="new-password" minLength={12} value={next} onChange={e=>setNext(e.target.value)} required/></label><label>Confirm password<input type="password" autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} required/></label>{error&&<p role="alert" className="login-error">{error}</p>}<button className="button-primary sign-in" disabled={busy}>Change password &amp; continue</button></form><button className="button-secondary" onClick={onSignOut}>Sign out</button></div></div>;
}
