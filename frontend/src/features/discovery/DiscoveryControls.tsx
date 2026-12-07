import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, LayoutGrid, List, PanelsTopLeft } from 'lucide-react';
import { defaultAdvancedFilters, type AdvancedValues } from './advancedFilters';
import './discovery-controls.css';

type Option = {value:string;label:string;disabled?:boolean};
const opts=(values:string[]):Option[]=>values.map(value=>({value,label:value}));
export function AdvancedFilters({initial,platforms,districts,onClose,onApply}:{initial:AdvancedValues;platforms:string[];districts:Option[];onClose:()=>void;onApply:(value:AdvancedValues)=>void}){
  const [draft,setDraft]=useState(initial);
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const node=dialog.current;node?.showModal();return()=>{node?.close();};},[]);
  const field=(key:keyof AdvancedValues,label:string,options:Option[])=><label className={'df-field '+(key==='sort'?'df-full':'')} key={key}><span>{label}</span><select value={draft[key]} onChange={e=>setDraft(old=>({...old,[key]:e.target.value}))}>{options.map(o=><option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}</select></label>;
  return <dialog ref={dialog} className="df-dialog" aria-labelledby="df-title" onCancel={e=>{e.preventDefault();onClose();}}>
    <header><div><h2 id="df-title">Advanced Filters</h2><p>Choose the criteria for your hackathon discovery results.</p></div><button className="button-secondary" type="button" onClick={onClose}>Close</button></header>
    <div className="df-fields">
      {field('platform','Platform',[{value:'All platforms',label:'All Platforms'},...opts(platforms)])}
      {field('mode','Event mode',[{value:'All modes',label:'Any Mode'},...opts(['Hybrid','Online']),{value:'On-campus',label:'Offline'}])}
      {field('district','District or location',[{value:defaultAdvancedFilters().district,label:'All Districts'},...districts,...(draft.district!==defaultAdvancedFilters().district&&!districts.some(x=>x.value===draft.district)?[{value:draft.district,label:'Previously selected location'}]:[])])}
      {field('status','Registration status',opts(['Any Status','Registration Open','Registration Upcoming','Registration Closed']))}
      {field('fee','Entry fee',[...opts(['Any Fee']),{value:'Free',label:'Free — source field unavailable',disabled:true},{value:'Paid',label:'Paid — source field unavailable',disabled:true}])}
      {field('deadline','Registration deadline',opts(['Any Deadline','Today','Within 7 Days','Within 15 Days','Within 30 Days']))}
      {field('dates','Event dates',opts(['Any Event Date','This Week','This Month','Next Month','Upcoming Events']))}
      {field('team','Team size',opts(['Any Team Size','Individual','2 Members','3 Members','4 Members','5 or More Members']))}
      {field('eligibility','Eligibility',opts(['Any Eligibility','School Students','College Students','Undergraduate Students','Postgraduate Students','Open to All']))}
      {field('prize','Prize pool',opts(['Any Prize Pool','Below ₹10,000','₹10,000 – ₹50,000','₹50,000 – ₹1,00,000','Above ₹1,00,000']))}
      {field('sort','Sorting preference',opts(['Default','Registration Deadline — Earliest First','Event Date — Earliest First','Recently Added','Prize Pool — Highest First','Prize Pool — Lowest First','Event Name — A to Z','Event Name — Z to A']).map(o=>o.value==='Recently Added'?{...o,label:'Recently Added — source timestamp unavailable',disabled:true}:o))}
    </div>
    <footer><div><button type="button" className="button-secondary" onClick={()=>setDraft(defaultAdvancedFilters())}>Reset Filters</button><button type="button" className="button-primary" onClick={()=>onApply(draft)}>Apply Filters</button></div><p>Filter availability depends on the event data returned by the source.</p></footer>
  </dialog>;
}
export function LayoutPicker({value,onChange}:{value:string;onChange:(value:string)=>void}){
  const [open,setOpen]=useState(false);const root=useRef<HTMLDivElement>(null);const button=useRef<HTMLButtonElement>(null);
  useEffect(()=>{if(!open)return;const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);},[open]);
  return <div className="df-layout" ref={root} onKeyDown={e=>{if(e.key==='Escape'){setOpen(false);button.current?.focus();}}}><button ref={button} type="button" className="button-secondary" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><PanelsTopLeft size={16}/> Layout <ChevronDown size={15}/></button>{open&&<div className="df-layout-options" role="group" aria-label="Event layout">{[['grid','Grid View'],['list','List View']].map(([key,label])=><button type="button" key={key} aria-pressed={value===key} onClick={()=>{onChange(key);setOpen(false);button.current?.focus();}}>{key==='grid'?<LayoutGrid size={16}/>:<List size={16}/>} {label}{value===key&&<Check size={16}/>}</button>)}</div>}</div>;
}
