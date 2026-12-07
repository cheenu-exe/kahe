import { fallbackPosterCandidates, isFallbackPoster } from './fallbackPosters';
import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Trophy, CheckCircle, Layers, FileText, CalendarDays, MapPin } from 'lucide-react';
import './discovery.css';

type HackathonDetail = {
  poster_url?: string | null; banner_url?: string | null; poster_urls?: string[];
  title?: string; platform?: string; mode?: string; location?: string | null;
  event_start_date?: string | null; event_end_date?: string | null;
  registration_start?: string | null; registration_deadline?: string | null;
  url?: string; event_url?: string | null; registration_url?: string | null;
  organizer?: string | null; team_size?: string | null; eligibility?: string | null;
  prize_pool_text?: string | null; duration?: string | null; registration_fee?: string | number | null; description_text?: string | null; tags?: string[];
};
const httpUrl = (raw?: string | null) => { try { const url = new URL(raw || ''); return ['http:', 'https:'].includes(url.protocol) ? url.href : null; } catch { return null; } };
// A date without a time is read as local time; endOfDay keeps a deadline open through that day.
const parseDate = (raw?: string | null, endOfDay = false) => { if (!raw) return null; const parsed = new Date(raw.length === 10 ? `${raw}T${endOfDay ? '23:59:59' : '00:00:00'}` : raw); return Number.isNaN(parsed.valueOf()) ? null : parsed; };
const format = (value: Date | null) => value ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(value) : null;
const MODES: Record<string, string> = { online: 'Online', offline: 'On-campus', hybrid: 'Hybrid' };

function registrationState(event: HackathonDetail) {
  const opens = parseDate(event.registration_start); const closes = parseDate(event.registration_deadline, true);
  if (closes && closes.valueOf() < Date.now()) return 'closed';
  if (opens && opens.valueOf() > Date.now()) return 'upcoming';
  return closes ? 'open' : 'unknown';
}

function Card({ title, rows }: { title: string; rows: Array<[string, string | null | undefined]> }) {
  const filled = rows.filter(([, value]) => value);
  return filled.length ? <section className="panel detail-panel"><h2>{title}</h2><dl>{filled.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section> : null;
}

function StructuredDescription({ description, tags }: { description?: string | null; tags?: string[] }) {
  const groups: Record<string,string[]> = {};
  const prizes: {label:string; amount:string}[] = [];
  const resources: {label:string; url:string}[] = [];
  const add = (key:string,line:string) => { const list = groups[key] ||= []; if (!list.includes(line)) list.push(line); };
  let section = 'About the Event';
  for (const raw of (description || '').split(/\r?\n/)) {
    const line = raw.trim().replace(/^#{1,6}\s+|^[-*]\s+|^\d+\.\s+/,'').replace(/\*\*/g,'').trim();
    if (!line || /^[|:\s-]+$/.test(line)) continue;
    const heading = line.replace(/:$/,'').toLowerCase();
    if (/^(about( the| this)? event|about|overview|event overview)$/.test(heading)) { section='About the Event'; continue; }
    if (/^(prizes?( pool| distribution| and rewards)?|rewards|additional rewards)$/.test(heading)) { section='Prize Information'; continue; }
    if (/^(themes?( & domains| and domains)?|themes & challenges|domains|tracks|themes and challenges)$/.test(heading)) { section='Themes & Domains'; continue; }
    if (/^(participant benefits|what participants get|what you get|benefits|perks)$/.test(heading)) { section='What Participants Get'; continue; }
    if (/^(open innovation|event timeline|schedule|registration information|eligibility|rules and guidelines|contact information|contact|resources|event resources)$/.test(heading)) { section=line.replace(/:$/,''); continue; }
    const url = httpUrl(line.match(/https?:\/\/[^\s|)]+/)?.[0]);
    if (url) { resources.push({label:line.split(url)[0].replace(/[|:[\]]/g,'').trim() || 'Event resource',url}); continue; }
    const amount = line.match(/(?:₹|INR\s*|Rs\.?\s*)[\d,]+(?:\.\d+)?(?:\s*(?:lakh|lac|k))?/i);
    const rank = line.match(/\b(?:first runner[- ]?up|second runner[- ]?up|[12](?:st|nd) runner[- ]?up|winner|custom (?:problem statements?|ps)(?: winners?)?)\b/i);
    if (amount && rank && line.length < 130) { if (!prizes.some(p=>p.label.toLowerCase()===rank[0].toLowerCase())) prizes.push({label:rank[0],amount:amount[0]}); continue; }
    if (/^(?:position|resource|field)\s*\|/i.test(line.replace(/^\|\s*/,''))) continue;
    if (section==='Themes & Domains' && (line.length>65 || /[.!?]$/.test(line))) section='Additional Information';
    if (section==='Prize Information' && !amount) section='Additional Information';
    add(section,line.replace(/^\|\s*|\s*\|$/g,'').replace(/\s*\|\s*/g,' · '));
  }
  for (const tag of tags || []) if (tag.length<=65) add('Themes & Domains',tag);
  const order=['About the Event','Prize Distribution','Themes & Domains','What Participants Get'];
  const copy=(name:string)=><section className="event-editorial-section" key={name}><h2>{name}</h2><div className="event-copy">{groups[name].map((line,i)=><p key={i}>{line}</p>)}</div></section>;
  return <div className="event-editorial">
    {groups['About the Event'] ? copy('About the Event') : null}
    {prizes.length>0 && <section className="event-editorial-section"><h2>Prize Distribution</h2><div className="event-prize-grid">{prizes.map(p=><div className="event-prize-tile" key={p.label}><Trophy size={18}/><strong>{p.amount}</strong><small>{p.label}</small></div>)}</div></section>}
    {groups['Themes & Domains']?.length>0 && <section className="event-editorial-section"><h2>Themes & Domains</h2><div className="event-theme-grid">{groups['Themes & Domains'].map(t=><div className="event-theme-tile" key={t}><Layers size={18}/><span>{t}</span></div>)}</div></section>}
    {groups['What Participants Get']?.length>0 && <section className="event-editorial-section"><h2>What Participants Get</h2><div className="event-benefit-grid">{groups['What Participants Get'].map(t=><div className="event-benefit" key={t}><CheckCircle size={16}/><span>{t}</span></div>)}</div></section>}
    {Object.keys(groups).filter(k=>!order.includes(k)).map(copy)}
    {resources.length>0 && <section className="event-editorial-section"><h2>Event Resources</h2><div className="event-resource-grid">{resources.map((r,i)=><div className="event-resource" key={i}><FileText size={18}/><a href={r.url} target="_blank" rel="noopener noreferrer">{r.label}<ArrowUpRight size={14}/></a></div>)}</div></section>}
  </div>;
}

export function EventDetails({ event }: { event: HackathonDetail }) {
  const [failedPosters,setFailedPosters] = useState<ReadonlySet<string>>(()=>new Set());
  const poster = [...new Set([httpUrl(event.poster_url), httpUrl(event.banner_url), ...(event.poster_urls || []).map(httpUrl), ...fallbackPosterCandidates(event.title)])].find((url): url is string => Boolean(url && !failedPosters.has(url)));
  const state = registrationState(event);
  const eventUrl = httpUrl(event.event_url) || httpUrl(event.url);
  const registerUrl = httpUrl(event.registration_url);
  const canRegister = state === 'open' || state === 'unknown';
  const link = (canRegister && registerUrl) || eventUrl;
  const start = format(parseDate(event.event_start_date)); const end = format(parseDate(event.event_end_date));
  const eventDates = start && end ? (start === end ? start : `${start} – ${end}`) : start ? `Starts ${start}` : end ? `Ends ${end}` : null;
  const opens = format(parseDate(event.registration_start)); const closes = format(parseDate(event.registration_deadline));
  const mode = MODES[(event.mode || '').toLowerCase()] || null;
  const showLocation = mode !== 'Online';
  const missing = ([['organizer', event.organizer], ['team size', event.team_size], ['eligibility', event.eligibility], ['registration start', opens], ['registration end', closes], ['prize pool', event.prize_pool_text]] as const).filter(([, value]) => !value).map(([label]) => label);
  return <>
    <header className="panel detail-hero event-editorial-hero">
      <div>
        <div className="detail-kicker">{event.platform || 'Hackathon'}{mode ? ` · ${mode}` : ''}</div>
        <h1>{event.title || 'Untitled hackathon'}</h1>
        {state !== 'unknown' && <span className={`event-state ${state === 'upcoming' ? 'unknown' : state}`}>{state === 'open' ? 'Registration open' : state === 'closed' ? 'Registration closed' : 'Registration not yet open'}</span>}
        {event.organizer && <p>Organized by {event.organizer}</p>}
        <div className="event-meta">{eventDates && <span><CalendarDays size={15}/>{eventDates}</span>}{showLocation && event.location && <span><MapPin size={15}/>{event.location}</span>}{event.registration_fee != null && <span>{String(event.registration_fee)}</span>}</div>
        <div className="event-stat-grid">{event.prize_pool_text && <div><small>Total prize pool</small><strong>{event.prize_pool_text}</strong></div>}{event.duration && <div><small>Hackathon duration</small><strong>{event.duration}</strong></div>}</div>
      </div>
      {link ? <a className="button-primary" href={link} target="_blank" rel="noopener noreferrer">{canRegister && registerUrl ? 'Register' : 'View event page'} <ArrowUpRight size={15}/></a> : <span className="detail-note">Event link not available</span>}
    </header>
    {poster ? <img className="event-poster" style={{maxHeight:220,objectFit:"contain"}} src={poster} alt={isFallbackPoster(poster) ? "Illustrative hackathon image (not official poster)" : `${event.title || "Hackathon"} event poster`} loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailedPosters(old=>new Set([...old,poster]))}/> : <div className="event-poster">{poster ? "Source image could not load" : "Source poster unavailable"}</div>}
    {poster && isFallbackPoster(poster) && <small>Illustrative image — not the official event poster</small>}
    {canRegister && eventUrl && link !== eventUrl && <a className="detail-text-link" href={eventUrl} target="_blank" rel="noopener noreferrer">Open event page <ArrowUpRight size={14}/></a>}
    {missing.length > 0 && <div className="detail-note">Not listed by the source: {missing.join(', ')}</div>}
    <StructuredDescription description={event.description_text} tags={event.tags}/>
    <Card title="Registration & eligibility" rows={[['Team size',event.team_size],['Eligibility',event.eligibility],['Opens',opens],['Closes',closes]]}/>
  </>;
}

export function HackathonDetailsPage({ id, onBack, initialEvent }: { id: string; onBack: () => void; initialEvent?: HackathonDetail | null }) {
  const [event, setEvent] = useState<HackathonDetail | null>(() => initialEvent ?? null); const [loading, setLoading] = useState(() => !initialEvent); const [error, setError] = useState(''); const [notFound, setNotFound] = useState(false);
  useEffect(() => { const controller = new AbortController(); setError(''); setNotFound(false);
    if (initialEvent) { setEvent(initialEvent); setLoading(false); return () => controller.abort(); }
    setLoading(true); setEvent(null);
    fetch(`/api/discovery/hackathons/${encodeURIComponent(id)}`, { credentials: 'same-origin', signal: controller.signal })
      .then(async response => { if (response.status === 404) { setNotFound(true); return null; } if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.detail || `Could not load event (HTTP ${response.status}).`); } return response.json(); })
      .then(data => { if (data) setEvent(data.event ?? data.data ?? data); }).catch(cause => { if (cause.name !== 'AbortError') setError(cause instanceof Error ? cause.message : 'Unable to load event details.'); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id]);
  if (loading) return <div className="panel detail-state" role="status">Loading event details…</div>;
  if (notFound) return <div className="panel detail-state"><h2>Event not found</h2><p>This event may have been removed or its link may be incorrect.</p><button className="button-secondary" onClick={onBack}>Back to discovery</button></div>;
  if (error || !event) return <div className="panel detail-state" role="alert"><h2>Event details unavailable</h2><p>{error || 'The event response was empty.'}</p><button className="button-secondary" onClick={onBack}>Back to discovery</button></div>;
  return <div className="hackathon-detail">
    <button className="detail-back" onClick={onBack}><ArrowLeft size={16}/> Back to discovery</button>
    <EventDetails event={event}/>
  </div>;
}
