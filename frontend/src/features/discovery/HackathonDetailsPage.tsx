import { useEffect, useState, useId, useRef } from 'react';
import { ArrowLeft, ArrowUpRight, CalendarDays, MapPin, BookOpen, Award } from 'lucide-react';
import { EventBanner, EventOverview, Eligibility, InformationSection, PrizeDistribution, ParticipantBenefits, ThemesGrid, EventResources, AdditionalInformation, parseDescription, type Prize } from './EventDetailSections';
import './discovery.css';
import './event-details.css';
import { ExpandableDescription } from './ExpandableDescription';

type HackathonDetail = {
  poster_url?: string | null; banner_url?: string | null; poster_urls?: string[];
  prize_pool?: { total_prize_pool?: number | null; distribution?: { position: string; amount: number | null }[] } | string | null;
  min_team_size?: number | null; max_team_size?: number | null;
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

export const DETAIL_TABS = [
  ['overview','Overview'], ['themes','Themes'], ['prizes','Prize Distribution'],
  ['benefits','Participant Benefits'], ['registration','Registration & Eligibility'], ['resources','Event Resources']
] as const;
type DetailTab = typeof DETAIL_TABS[number][0];
export function EventDetails({ event }: { event: HackathonDetail }) {
  const [tab, setTab] = useState<DetailTab>('overview');
  const tabId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activate = (index: number, focus = false) => {
    setTab(DETAIL_TABS[index][0]);
    const button = tabRefs.current[index];
    if (focus) button?.focus({preventScroll:true});
    button?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'auto'});
  };
  const { groups, prizes, resources } = parseDescription(event.description_text, event.tags);
  const pool = typeof event.prize_pool === 'object' ? event.prize_pool : null;
  const prizeCards: Prize[] = prizes.length ? prizes : (pool?.distribution || []).flatMap(p => p.position && p.amount != null ? [{label:p.position,amount: new Intl.NumberFormat('en-IN').format(p.amount)}] : []);
  const total = event.prize_pool_text || (pool?.total_prize_pool != null ? new Intl.NumberFormat('en-IN').format(pool.total_prize_pool) : null);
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
    <EventBanner key={event.id} eventKey={event.id || event.title} title={event.title} poster={event.poster_url} banner={event.banner_url} candidates={event.poster_urls}/>
    {canRegister && eventUrl && link !== eventUrl && <a className="detail-text-link" href={eventUrl} target="_blank" rel="noopener noreferrer">Open event page <ArrowUpRight size={14}/></a>}
    <div className="hd-tabs" role="tablist" aria-label="Event details sections" aria-orientation="horizontal">
      {DETAIL_TABS.map(([key,label],index)=><button key={key} ref={node=>{tabRefs.current[index]=node;}} type="button" role="tab" id={tabId+'-'+key} aria-controls={tabId+'-panel-'+key} aria-selected={tab===key} tabIndex={tab===key?0:-1} onClick={()=>activate(index)} onKeyDown={e=>{
        let next=index;
        if(e.key==='ArrowRight') next=(index+1)%DETAIL_TABS.length;
        else if(e.key==='ArrowLeft') next=(index+DETAIL_TABS.length-1)%DETAIL_TABS.length;
        else if(e.key==='Home') next=0;
        else if(e.key==='End') next=DETAIL_TABS.length-1;
        else return;
        e.preventDefault(); activate(next,true);
      }}>{label}</button>)}
    </div>
    <div className="hd-tab-panel" role="tabpanel" id={tabId+'-panel-'+tab} aria-labelledby={tabId+'-'+tab} tabIndex={0}>
      <div className="hd-content" key={tab}>
        {tab==='overview' && <>
          <InformationSection title="About the Event" icon={BookOpen}><ExpandableDescription>{groups['About the Event']?.length ? groups['About the Event'].map(line=><p key={line}>{line}</p>) : <p className="hd-muted">Description not listed by the source.</p>}</ExpandableDescription></InformationSection>
          <EventOverview rows={[["Organizer",event.organizer],["Event mode",mode],["Location",showLocation ? event.location : null],["Event dates",eventDates],["Duration",event.duration]]}/>
        </>}
        {tab==='themes' && <ThemesGrid themes={groups.Themes || []} context={groups['Theme context'] || []}/>}
        {tab==='prizes' && (total || prizeCards.length || groups['Prize Information']?.length ? <PrizeDistribution total={total} prizes={prizeCards} notes={groups['Prize Information'] || []}/> : <InformationSection title="Prize Distribution"><p className="hd-muted">Prize information not listed by the source.</p></InformationSection>)}
        {tab==='benefits' && <InformationSection title="Participant Benefits" icon={Award}>{groups['What Participants Will Receive']?.length ? <ParticipantBenefits items={groups['What Participants Will Receive']}/> : <p className="hd-muted">Participant benefits not listed by the source.</p>}</InformationSection>}
        {tab==='registration' && <>
          <Eligibility rows={[["Registration status",state==='unknown'?'Not listed':state==='open'?'Open':state==='closed'?'Closed':'Not yet open'],["Registration start",opens],["Registration deadline",closes],["Registration fee",event.registration_fee == null ? null : String(event.registration_fee)],["Team size",event.team_size],["Minimum team size",event.min_team_size == null ? null : String(event.min_team_size)],["Maximum team size",event.max_team_size == null ? null : String(event.max_team_size)],["Eligibility",event.eligibility]]}/>
          <AdditionalInformation groups={Object.entries(groups).filter(([name])=>/registration|eligibility|rules|instructions|accommodation|food|additional information|open innovation/i.test(name))}/>
        </>}
        {tab==='resources' && <>
          <EventResources resources={[...resources,...(eventUrl && !resources.some(r=>r.url===eventUrl) ? [{label:'Official event website',url:eventUrl}] : []),...(registerUrl && registerUrl!==eventUrl && !resources.some(r=>r.url===registerUrl) ? [{label:'Registration link',url:registerUrl}] : [])]}/>
          <AdditionalInformation groups={Object.entries(groups).filter(([name])=>/^(contact|resources|event resources)/i.test(name))}/>
          {!resources.length && !eventUrl && !registerUrl && !Object.keys(groups).some(name=>/^(contact|resources|event resources)/i.test(name)) && <InformationSection title="Event Resources"><p className="hd-muted">Resources not listed by the source.</p></InformationSection>}
        </>}
      </div>
    </div>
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
    <EventDetails key={id} event={event}/>
  </div>;
}
