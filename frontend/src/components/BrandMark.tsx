export function BrandMark({ compact = false }: { compact?: boolean }) {
  return <div className={`brand ${compact ? 'brand-compact' : ''}`}>{compact ? <img src="/kahe-logo.svg" alt="KAHE institution logo" width={42} height={42} style={{ display: 'block', flex: '0 0 42px', objectFit: 'contain' }}/> : <div className="brand-mark">H</div>}<div><strong>{compact ? 'KAHE Portal' : 'Hackathon Portal'}</strong><span>KAHE · PARTICIPATION</span></div></div>;
}
