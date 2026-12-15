// What each field of the snowball pot form starts with (admin tidy, slice 6).
//
// These were written `editingPot?.x || 20` in the form, and `||` treats a saved
// 0 as "not there": a pot saved with a 0 increment reopened showing 20, and
// saving it again stored 20. `??` only falls back when the pot has no value (a
// new pot), so 0 stays 0.
import type { Database } from '@/types/database';

type SnowballPot = Database['public']['Tables']['snowball_pots']['Row'];

/** The six figures the form asks for. */
export type PotFigures = Pick<
  SnowballPot,
  | 'current_jackpot_amount'
  | 'current_max_calls'
  | 'base_jackpot_amount'
  | 'base_max_calls'
  | 'jackpot_increment'
  | 'calls_increment'
>;

/** A new pot's starting figures. */
export const NEW_POT_FIGURES: PotFigures = {
  current_jackpot_amount: 200,
  current_max_calls: 48,
  base_jackpot_amount: 200,
  base_max_calls: 48,
  jackpot_increment: 20,
  calls_increment: 2,
};

/** The form's starting values: the pot's own figures, or a new pot's where it has none. */
export function potFormDefaults(pot: Partial<PotFigures> | null | undefined): PotFigures {
  return {
    current_jackpot_amount: pot?.current_jackpot_amount ?? NEW_POT_FIGURES.current_jackpot_amount,
    current_max_calls: pot?.current_max_calls ?? NEW_POT_FIGURES.current_max_calls,
    base_jackpot_amount: pot?.base_jackpot_amount ?? NEW_POT_FIGURES.base_jackpot_amount,
    base_max_calls: pot?.base_max_calls ?? NEW_POT_FIGURES.base_max_calls,
    jackpot_increment: pot?.jackpot_increment ?? NEW_POT_FIGURES.jackpot_increment,
    calls_increment: pot?.calls_increment ?? NEW_POT_FIGURES.calls_increment,
  };
}
