import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import './expandable-description.css';

export function descriptionHeight(full: number, limit: number, expanded: boolean) {
  return expanded ? full : Math.min(full, limit);
}

export function ExpandableDescription({ children }: { children: ReactNode }) {
  const id = useId();
  const content = useRef<HTMLDivElement>(null);
  const limit = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [size, setSize] = useState<{ full: number; limit: number } | null>(null);

  useLayoutEffect(() => {
    const body = content.current;
    const cap = limit.current;
    if (!body || !cap) return;
    const measure = () => {
      const full = Math.ceil(body.getBoundingClientRect().height);
      const preview = Math.floor(cap.getBoundingClientRect().height);
      setSize(previous => previous?.full === full && previous.limit === preview ? previous : { full, limit: preview });
      if (full <= preview) setExpanded(false);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    observer.observe(cap);
    return () => observer.disconnect();
  }, []);

  const overflowing = !!size && size.full > size.limit;
  const height = size ? descriptionHeight(size.full, size.limit, expanded) : undefined;
  return <div className="hd-expandable-description">
    <div ref={limit} className="hd-description-limit" aria-hidden="true"/>
    <div id={id} className="hd-description-window" data-collapsed={overflowing && !expanded} style={{ height }}>
      <div ref={content} className="hd-copy hd-description-body">{children}</div>
    </div>
    {overflowing && <button type="button" className="hd-description-toggle" aria-expanded={expanded} aria-controls={id} onClick={()=>setExpanded(value=>!value)}>
      {expanded ? <>Read Less <ChevronUp size={16} aria-hidden="true"/></> : <>… Read More <ChevronDown size={16} aria-hidden="true"/></>}
    </button>}
  </div>;
}
