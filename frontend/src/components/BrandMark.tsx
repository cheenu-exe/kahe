export function BrandMark({ compact = false }: { compact?: boolean }) {
  return <div className={`brand ${compact ? 'brand-compact' : ''}`}><div className="brand-mark">H</div><div><strong>{compact ? 'KAHE Portal' : 'Hackathon Portal'}</strong><span>KAHE · PARTICIPATION</span></div></div>;
}
