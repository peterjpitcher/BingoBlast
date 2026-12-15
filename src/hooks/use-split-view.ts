'use client';

import { useSyncExternalStore } from 'react';

/**
 * When the host's live game is two panes. The same rule as the `split` variant
 * in globals.css: src/hooks/use-split-view.test.ts checks the two agree.
 */
export const SPLIT_VIEW_QUERY =
  '(min-width: 800px) and (min-height: 480px), (min-width: 640px) and (max-width: 799.98px) and (min-height: 760px)';

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(SPLIT_VIEW_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/**
 * Whether the two-pane layout is showing. Only for what CSS cannot do, which is
 * choosing where the claim is drawn. False during the server render.
 */
export function useSplitView(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(SPLIT_VIEW_QUERY).matches,
    () => false,
  );
}
