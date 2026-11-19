/**
 * Grey placeholder shapes shown while a page loads, so the layout appears at once
 * instead of a line of text. Screen readers hear the hidden "Loading…" text instead.
 */
export function BoardSkeleton() {
  return (
    <div className="skeleton-board" aria-busy="true">
      <p className="visually-hidden">Loading board…</p>
      <div className="skeleton skeleton-heading" />
      <div className="columns">
        {[3, 2, 4].map((cards, i) => (
          <div key={i} className="column" aria-hidden="true">
            <div className="skeleton skeleton-line" />
            {Array.from({ length: cards }, (_, j) => (
              <div key={j} className="skeleton skeleton-card" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function BoardListSkeleton() {
  return (
    <div className="board-grid" aria-busy="true">
      <p className="visually-hidden">Loading boards…</p>
      {[0, 1, 2].map((i) => (
        <div key={i} className="skeleton skeleton-tile" aria-hidden="true" />
      ))}
    </div>
  );
}
