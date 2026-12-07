import './discovery-skeleton.css';

export function shouldShowDiscoverySkeleton(loading: boolean, eventCount: number) {
  return loading && eventCount === 0;
}

export function DiscoverySkeleton({ layout, progress }: { layout: string; progress: string }) {
  return <>
    <div className={'event-grid discovery-skeleton-grid '+(layout==='list'?'list-view':'')} aria-hidden="true">
      {Array.from({length:3},(_,index)=><article className="panel event-card discovery-skeleton-card" key={index}>
        <div className="event-poster discovery-skeleton-poster discovery-shimmer"/>
        <div className="discovery-skeleton-copy">
          <div className="discovery-skeleton-title discovery-shimmer"/>
          <div className="discovery-skeleton-detail discovery-shimmer"/>
        </div>
      </article>)}
    </div>
    <section className="panel discovery-loading-status" role="status" aria-live="polite" aria-atomic="true">
      <strong>Fetching opportunities</strong>
      <span>{progress}</span>
    </section>
  </>;
}
