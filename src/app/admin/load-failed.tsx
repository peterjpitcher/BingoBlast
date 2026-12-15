import React from 'react';
import { cn } from '@/lib/utils';

/** What an admin page says when a read failed, instead of showing an empty list. */
export const LOAD_FAILED_MESSAGE = 'Could not load this. Refresh to try again.';

interface LoadFailedProps {
  className?: string;
}

/**
 * A failed read is not "nothing there": an empty list, a £0.00 total or "No
 * pots defined" would all be read as the truth. The page that could not read
 * shows this instead, and has already sent the failure to reportError.
 */
export function LoadFailed({ className }: LoadFailedProps): React.ReactElement {
  return (
    <p role="alert" className={cn('px-5 py-8 text-[15px] text-anchor-danger-text', className)}>
      {LOAD_FAILED_MESSAGE}
    </p>
  );
}
