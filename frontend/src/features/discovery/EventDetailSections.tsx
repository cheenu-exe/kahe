import { FallbackPoster } from './FallbackPoster';
import { useState, type ReactNode } from 'react';
import { Award, Trophy, Medal, Layers, FileText, CalendarDays, MapPin, Users, GraduationCap, Wallet, Clock, Globe, Shield, ShieldCheck, HeartPulse, Gamepad2, Glasses, Truck, Network, CheckCircle, Info, BookOpen, ExternalLink, Mail, Utensils, Bed, type LucideIcon } from 'lucide-react';

export type Prize = { label: string; amount: string };
type Resource = { label: string; url: string };
export const httpUrl = (raw?: string | null) => { try { const u = new URL(raw || ''); return ['http:', 'https:'].includes(u.protocol) ? u.href : null; } catch { return null; } };
export function isThemeName(value: string) {
  const name = value.split(/\s+·\s+|:\s+|\s+–\s+/)[0].trim();
  return !!name && name.length <= 75 && name.split(/\s+/).length <= 9 && !/[.!?;:]$/.test(name) && !/^(this|these|there|participants?|teams?|we|you|the event|the hackathon|our|each|all participants)\b/i.test(name) && !/\b(?:may also|will receive|can choose|features|including|empowering|submitting|are encouraged)\b/i.test(name);
}
export function parseDescription(description?: string | null, tags?: string[]) {
  const groups: Record<string, string[]> = {};
  const prizes: Prize[] = [];
  const resources: Resource[] = [];
  const add = (name: string, line: string) => { const list = groups[name] ||= []; if (!list.some(x => x.toLowerCase() === line.toLowerCase())) list.push(line); };
  let section = 'About the Event';
  for (const raw of (description || '').split(/\r?\n/)) {
    const line = raw.trim().replace(/^#{1,6}\s+|^[-*]\s+|^\d+\.\s+/, '').replace(/\*\*/g, '').trim();
    if (!line || /^[|:\s-]+$/.test(line)) continue;
    const heading = line.replace(/:$/, '').toLowerCase();
    if (/^(about( the| this)? event|about|overview|event overview)$/.test(heading)) { section = 'About the Event'; continue; }
    if (/^(prizes?( pool| distribution| information| and rewards)?|rewards|additional rewards)$/.test(heading)) { section = 'Prize Information'; continue; }
    if (/^(themes?( & domains| and domains| & challenges| and challenges)?|domains|tracks)$/.test(heading)) { section = 'Themes'; continue; }
    if (/^(participant benefits|what participants (get|will receive)|what you get|benefits|perks)$/.test(heading)) { section = 'What Participants Will Receive'; continue; }
    if (/^(open innovation|event timeline|schedule|registration information|eligibility|rules and guidelines|contact information|contact|resources|event resources|additional information|accommodation|food arrangements|important instructions)$/.test(heading)) { section = line.replace(/:$/, ''); continue; }
    const url = httpUrl(line.match(/https?:\/\/[^\s|)>\]]+/)?.[0]);
    if (url) { const label = line.split(/https?:\/\//)[0].replace(/[|:[\]()]/g, '').trim() || 'Event resource'; if (!resources.some(r => r.url === url)) resources.push({ label, url }); continue; }
    if (/^(?:position|resource|field|theme)\s*\|/i.test(line.replace(/^\|\s*/, ''))) continue;
    const clean = line.replace(/^\|\s*|\s*\|$/g, '').replace(/\s*\|\s*/g, ' · ');
    const amount = clean.match(/(?:₹|INR\s*|Rs\.?\s*|\$|€|£)\s*[\d,]+(?:\.\d+)?(?:\s*(?:lakh|lac|k))?/i);
    const rank = clean.match(/\b(?:first runner[- ]?up|second runner[- ]?up|[12](?:st|nd) runner[- ]?up|(?:first|second|third|1st|2nd|3rd) (?:prize|place)|winner|custom (?:problem statements?|ps)(?: winners?)?|special category|track prize)\b/i);
    if (amount && rank && clean.length < 150) { const label = clean.slice(0, amount.index).replace(/[\s:·–-]+$/, '') || rank[0]; if (!prizes.some(p => p.label.toLowerCase() === label.toLowerCase() && p.amount === amount[0])) prizes.push({label, amount: amount[0]}); continue; }
    if (section === 'Themes' && !isThemeName(clean)) { add('Theme context', clean); continue; }
    add(section, clean);
  }
  for (const tag of tags || []) if (typeof tag === 'string' && isThemeName(tag.trim())) add('Themes', tag.trim());
  return { groups, prizes, resources };
}
function iconFor(label: string): LucideIcon {
  const s = label.toLowerCase();
  if (/cyber|security/.test(s)) return ShieldCheck;
  if (/defen[cs]e/.test(s)) return Shield;
  if (/blockchain|network/.test(s)) return Network;
  if (/health|medical/.test(s)) return HeartPulse;
  if (/fintech|finance|fee|wallet/.test(s)) return Wallet;
  if (/edu?tech|education|eligib|academic|mentor/.test(s)) return GraduationCap;
  if (/game/.test(s)) return Gamepad2;
  if (/ar\/vr|virtual reality|augmented reality/.test(s)) return Glasses;
  if (/logistic|supply chain/.test(s)) return Truck;
  if (/certificate|award|recognition/.test(s)) return Award;
  if (/team|organizer|participant/.test(s)) return Users;
  if (/date|opens|closes|schedule|timeline/.test(s)) return CalendarDays;
  if (/location|venue/.test(s)) return MapPin;
  if (/duration/.test(s)) return Clock;
  if (/contact|email/.test(s)) return Mail;
  if (/food|meal/.test(s)) return Utensils;
  if (/accommodation/.test(s)) return Bed;
  if (/mode|website|registration link/.test(s)) return Globe;
  if (/brochure|rulebook|documentation|problem statement/.test(s)) return BookOpen;
  return Layers;
}
export function InformationSection({title, icon: Icon = Info, children}: {title: string; icon?: LucideIcon; children: ReactNode}) {
  return <section className="hd-section"><h2><span className="hd-icon"><Icon size={22}/></span>{title}</h2>{children}</section>;
}
export function InformationRows({rows}: {rows: Array<[string, string | null | undefined]>}) {
  return <dl className="hd-grid">{rows.filter(([,value]) => value != null && value !== '').map(([label,value]) => { const Icon = iconFor(label); return <div className="hd-info" key={label}><Icon size={20}/><div><dt>{label}</dt><dd>{value}</dd></div></div>; })}</dl>;
}
export function EventOverview({rows}: {rows: Array<[string, string | null | undefined]>}) { return <InformationSection title="Event Overview" icon={CalendarDays}><InformationRows rows={rows}/></InformationSection>; }
export function Eligibility({rows}: {rows: Array<[string, string | null | undefined]>}) { return rows.some(([,v])=>v) ? <InformationSection title="Registration & eligibility" icon={GraduationCap}><InformationRows rows={rows}/></InformationSection> : null; }
export function EventBanner({eventKey, title, poster, banner, candidates = []}: {eventKey: string; title?: string; poster?: string|null; banner?: string|null; candidates?: string[]}) {
  const [failed, setFailed] = useState<string[]>([]);
  const urls = [...new Set([poster,banner,...candidates].map(httpUrl).filter((u): u is string => !!u))];
  const current = urls.find(u=>!failed.includes(u));
  return <div className="hd-banner">{current ? <img src={current} alt={(title || 'Hackathon') + ' event poster'} loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(old=>[...old,current])}/> : <FallbackPoster eventKey={eventKey}/>}</div>;
}
export function PrizeCard({prize, index}: {prize: Prize; index: number}) {
  const Icon = index === 0 ? Trophy : index < 3 ? Medal : Award;
  return <div className="hd-prize"><span className="hd-icon"><Icon size={24}/></span><h3>{prize.label}</h3><strong>{prize.amount}</strong></div>;
}
export function PrizeDistribution({total, prizes, notes}: {total?: string|null; prizes: Prize[]; notes: string[]}) {
  if (!total && !prizes.length && !notes.length) return null;
  return <InformationSection title="Prize Distribution" icon={Trophy}>
    {total && <div className="hd-total"><Trophy size={32}/><div><span>Total Prize Pool</span><strong>{total}</strong></div></div>}
    {prizes.length > 0 && <div className="hd-grid hd-prizes">{prizes.map((p,i)=><PrizeCard key={p.label+p.amount} prize={p} index={i}/>)}</div>}
    {notes.length > 0 && <div className="hd-notes"><h3>Prize Information</h3><ParticipantBenefits items={notes}/></div>}
  </InformationSection>;
}
export function ParticipantBenefits({items}: {items: string[]}) { return <div className="hd-grid">{items.map(item=>{ const Icon = iconFor(item); return <div className="hd-info" key={item}>{Icon === Layers ? <CheckCircle size={20}/> : <Icon size={20}/>}<div><h3>{item.split(/:\s+|\s+·\s+/)[0]}</h3>{item.split(/:\s+|\s+·\s+/).length > 1 && <p>{item.split(/:\s+|\s+·\s+/).slice(1).join(' · ')}</p>}</div></div>; })}</div>; }
export function ThemeCard({theme}: {theme: string}) {
  const [name,...rest] = theme.split(/\s+·\s+|:\s+|\s+–\s+/);
  const Icon = iconFor(name);
  return <article className="hd-theme"><span className="hd-icon"><Icon size={26}/></span><h3>{name}</h3>{rest.length>0 && <p>{rest.join(' · ')}</p>}</article>;
}
export function ThemesGrid({themes, context = []}: {themes:string[]; context?:string[]}) { return <InformationSection title="Themes & Domains" icon={Layers}>{context.length > 0 && <div className="hd-theme-context">{context.map(line=><p key={line}>{line}</p>)}</div>}{themes.length ? <div className="hd-grid hd-themes">{themes.map(theme=><ThemeCard key={theme} theme={theme}/>)}</div> : <p className="hd-muted">Themes not listed by the source.</p>}</InformationSection>; }
export function EventResources({resources}: {resources: Resource[]}) { return resources.length ? <InformationSection title="Event Resources" icon={FileText}><div className="hd-grid">{resources.map(r=>{const Icon = iconFor(r.label); return <div className="hd-resource" key={r.url}><span className="hd-icon"><Icon size={20}/></span><h3>{r.label}</h3><a className="button-secondary" href={r.url} target="_blank" rel="noopener noreferrer">Open resource <ExternalLink size={15}/></a></div>;})}</div></InformationSection> : null; }
export function AdditionalInformation({groups}: {groups: Array<[string,string[]]>}) { return <>{groups.map(([name,items])=><InformationSection key={name} title={name} icon={iconFor(name)}><ParticipantBenefits items={items}/></InformationSection>)}</>; }
