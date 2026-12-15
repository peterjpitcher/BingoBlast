import * as React from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

interface BoardCellInput {
  isSelected: boolean;
  isCalled: boolean;
  isLastCalled: boolean;
}

/** How one number looks and is read out, on the board and on the claim grid alike. */
export function getBoardCellState({ isSelected, isCalled, isLastCalled }: BoardCellInput): { className: string; label: string } {
  // Anything tapped that is not called is the fault the host needs to see, so
  // it is the loudest state. Uncalled is sunk and quiet.
  if (isSelected) {
    return isCalled
      ? { className: 'border-2 border-anchor-cream-text bg-anchor-cream-text font-bold text-anchor-green-deep', label: 'selected, called' }
      : { className: 'border-2 border-white bg-anchor-danger font-bold text-white', label: 'selected, NOT called' };
  }
  if (isLastCalled) {
    return { className: 'border-2 border-anchor-gold-bright bg-anchor-gold-bright font-bold text-anchor-charcoal', label: 'last ball called' };
  }
  if (isCalled) {
    return { className: 'border border-anchor-gold-bright bg-anchor-green-raised font-semibold text-anchor-cream-text', label: 'called' };
  }
  return { className: 'border border-anchor-gold-bright/[0.12] bg-anchor-green-deep text-anchor-sage', label: 'not called' };
}

interface NumberBoardProps {
  calledNumbers: ReadonlySet<number>;
  lastCalled: number | null;
  /** The numbers tapped for a claim. Empty while calling. */
  selectedNumbers?: readonly number[];
  /** Set while checking a claim: the cells become buttons. */
  onToggle?: (num: number) => void;
  disabled?: boolean;
  /** The server has not started the check yet, so taps are refused: shown dimmed. */
  isStarting?: boolean;
}

const CELL =
  'relative flex min-h-0 min-w-0 items-center justify-center rounded-card p-0 font-sans text-lg tabular-nums transition-colors duration-150 ease-anchor';

/** Every number from 1 to 90, ten across, filling the height it is given. */
export function NumberBoard({ calledNumbers, lastCalled, selectedNumbers = [], onToggle, disabled = false, isStarting = false }: NumberBoardProps): React.ReactElement {
  return (
    <div role={onToggle ? 'group' : 'list'} aria-label="Numbers 1 to 90" aria-busy={isStarting} className={cn('grid min-h-0 flex-1 auto-rows-[minmax(0,1fr)] grid-cols-10 gap-1', isStarting && 'opacity-40')}>
      {Array.from({ length: 90 }, (_, i) => i + 1).map((num) => {
        const isSelected = selectedNumbers.includes(num);
        const isCalled = calledNumbers.has(num);
        const cell = getBoardCellState({ isSelected, isCalled, isLastCalled: num === lastCalled });
        const content = (
          <>
            {num}
            {isCalled && (
              <Check aria-hidden="true" strokeWidth={3.5} className="pointer-events-none absolute right-0.5 top-0.5 h-2.5 w-2.5" />
            )}
          </>
        );
        return onToggle ? (
          <button
            key={num}
            type="button"
            onClick={() => onToggle(num)}
            aria-pressed={isSelected}
            aria-label={`${num}, ${cell.label}`}
            disabled={disabled}
            className={cn(CELL, 'cursor-pointer disabled:cursor-default', cell.className)}
          >
            {content}
          </button>
        ) : (
          <div key={num} role="listitem" aria-label={`${num}, ${cell.label}`} className={cn(CELL, cell.className)}>
            {content}
          </div>
        );
      })}
    </div>
  );
}
