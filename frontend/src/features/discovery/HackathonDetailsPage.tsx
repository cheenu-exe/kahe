import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Trophy, CheckCircle, Layers, FileText, CalendarDays, MapPin } from 'lucide-react';
import './discovery.css';

type HackathonDetail = {
  poster_url?: string | null; banner_url?: string | null;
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

const SECTION_NAMES = ['Event Overview','About the Event','Event Timeline','Prize Pool','Prize Distribution','Additional Rewards','Themes & Domains','Open Innovation','Participant Benefits','Registration Information','Eligibility','Rules and Guidelines','Resources','Contact Information'];
function StructuredDescription({ description, tags }: { description?: string | null; tags?: string[] }) {
  const sections: { title: string; lines: string[] }[] = [{ title: 'About the Event', lines: [] }];
  for (const raw of (description || '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    const heading = line.replace(/^#{1,6}\s+/, '').replace(/\*\*/g, '').replace(/:$/, '').trim();
    const title = SECTION_NAMES.find(name => name.toLowerCase() === heading.toLowerCase());
    if (title) sections.push({ title, lines: [] });
    else if (line && !/^\|?[\s:|-]+\|?$/.test(line)) sections[sections.length - 1].lines.push(line);
  }
  if (!sections.some(s => s.title === 'Themes & Domains') && tags?.length) sections.push({title:'Themes & Domains',lines:tags});
  const clean = (line: string) => line.replace(/^[-*]\s+|^\d+\.\s+/, '').replace(/\*\*/g, '');
  const cells = (line: string) => line.split('|').map(s => s.trim()).filter(Boolean);
  return <div className="event-editorial">{sections.filter(s => s.lines.length).map((section,index) => {
    const prize = section.title === 'Prize Pool' || section.title === 'Prize Distribution';
    const themes = section.title === 'Themes & Domains';
    const benefits = section.title === 'Participant Benefits' || section.title === 'Additional Rewards';
    const resources = section.title === 'Resources';
    const lines = section.lines.filter(line => !/^\|\s*(Position|Resource)\s*\|/i.test(line));
    return <section className="event-editorial-section" key={index}><h2>{section.title}</h2>
      <div className={prize ? 'event-prize-grid' : themes ? 'event-theme-grid' : benefits ? 'event-benefit-grid' : resources ? 'event-resource-grid' : 'event-copy'}>
      {lines.map((raw,i) => {
        const line = clean(raw); const columns = cells(line);
        if (prize) return <div className="event-prize-tile" key={i}><Trophy size={18}/><strong>{columns.length > 1 ? columns[1] : line}</strong>{columns.length > 1 && <small>{columns[0]}</small>}</div>;
        if (themes) return <div className="event-theme-tile" key={i}><Layers size={18}/><span>{line}</span></div>;
        if (benefits) return <div className="event-benefit" key={i}><CheckCircle size={16}/><span>{line}</span></div>;
        if (resources) { const url = httpUrl(line.match(/https?:\/\/[^\s|)]+/)?.[0]); return <div className="event-resource" key={i}><FileText size={18}/>{url ? <a href={url} target="_blank" rel="noopener noreferrer">{columns.length > 1 ? columns[0] : line}<ArrowUpRight size={14}/></a> : <span>{line}</span>}</div>; }
        return <p key={i}>{columns.length > 1 ? columns.join(' · ') : line}</p>;
      })}
      </div></section>;
  })}{!description?.trim() && <p>No description was provided by the source.</p>}</div>;
}

export function EventDetails({ event }: { event: HackathonDetail }) {
  const poster = httpUrl(event.poster_url) || httpUrl(event.banner_url);
  const [failedPoster,setFailedPoster] = useState<string|null>(null);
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
    {poster && failedPoster !== poster ? <img className="event-poster" src={poster} alt={`${event.title || "Hackathon"} event poster`} loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailedPoster(poster)}/> : <div className="event-poster">{poster ? "Source image could not load" : "Source poster unavailable"}</div>}
    <div className="detail-cards">
      <Card title="When and where" rows={[['Event dates', eventDates || 'Dates not listed'], ...(showLocation ? [['Location', event.location || 'Location to be announced'] as [string, string | null | undefined]] : []), ['Mode', mode]]}/>
      <Card title="Who can join" rows={[['Team size', event.team_size], ['Eligibility', event.eligibility], ['Organizer', event.organizer]]}/>
      <Card title="Registration" rows={[['Opens', opens], ['Closes', closes]]}/>
      <Card title="Prize pool" rows={[['Total', event.prize_pool_text]]}/>
    </div>
    {canRegister && eventUrl && link !== eventUrl && <a className="detail-text-link" href={eventUrl} target="_blank" rel="noopener noreferrer">Open event page <ArrowUpRight size={14}/></a>}
    {missing.length > 0 && <div className="detail-note">Not listed by the source: {missing.join(', ')}</div>}
    <StructuredDescription description={event.description_text} tags={event.tags}/>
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
