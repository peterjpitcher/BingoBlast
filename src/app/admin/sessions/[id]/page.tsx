import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { redirect, notFound } from 'next/navigation';
import SessionDetail from './session-detail';
import type { Database } from '@/types/database';
import { isUuid } from '@/lib/utils';
import { readStaffProfile } from '@/lib/auth/staff-role';
import { reportError } from '@/lib/report-error';
import { Card, Kicker } from '@anchor-nights/kit/ui';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { LoadFailed } from '../../load-failed';

interface PageProps {
  params: Promise<{ id: string }>;
}

type WinnerWithGame = Database['public']['Tables']['winners']['Row'] & {
  game: Pick<Database['public']['Tables']['games']['Row'], 'name' | 'game_index'> | null;
};

export default async function SessionDetailPage({ params }: PageProps) {
  const { id } = await params;

  if (!isUuid(id)) {
    notFound();
  }

  const supabase = await createClient();
  
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { data: profile } = await readStaffProfile(supabase);

  if (profile?.role !== 'admin') {
    redirect('/host');
  }

  // Fetch Session
  const { data: session, error: sessionError } = await supabase
    .from('sessions')
    .select('*')
    .eq('id', id)
    .single<Database['public']['Tables']['sessions']['Row']>();

  // "No such session" (the read matched no row) is a 404. Any other failure is
  // a failed read, which is not the same thing and must not look like one.
  if (sessionError && sessionError.code !== 'PGRST116') {
    await reportError({ scope: 'admin:session' }, sessionError);
    return <SessionLoadFailed />;
  }
  if (!session) {
    notFound();
  }

  // Fetch Games for this session (including game_states so UI can gate actions on status)
  const { data: games, error: gamesError } = await supabase
    .from('games')
    .select('*, game_states(*)')
    .eq('session_id', id)
    .order('game_index', { ascending: true });

  // Fetch Snowball Pots (for dropdowns). Archived pots are excluded: a new game
  // must not be linked to a retired pot, and the reverse (an already-linked game
  // keeping its pot) is exactly what archiving preserves.
  const { data: snowballPots, error: potsError } = await supabase
    .from('snowball_pots')
    .select('id, name, current_jackpot_amount, current_max_calls')
    .is('archived_at', null)
    .order('name');

  // Fetch winners for this session so admins can review prize status after game completion
  const { data: winnersRaw, error: winnersError } = await supabase
    .from('winners')
    .select(`
      *,
      game:games (name, game_index)
    `)
    .eq('session_id', id)
    .order('created_at', { ascending: false });

  // A page that could not read the games, the winners or the pots must not
  // draw "No games configured", "No winners recorded" or "£0.00 paid out" (or
  // offer to add a game that may clash with ones it cannot see). Say so, report
  // each failure, and draw nothing else.
  const failures: Array<[string, unknown]> = [];
  if (gamesError) failures.push(['admin:session:games', gamesError]);
  if (winnersError) failures.push(['admin:session:winners', winnersError]);
  if (potsError) failures.push(['admin:session:pots', potsError]);
  if (failures.length > 0) {
    for (const [scope, error] of failures) await reportError({ scope }, error);
    return <SessionLoadFailed />;
  }

  const winners: WinnerWithGame[] = (winnersRaw ?? []) as WinnerWithGame[];

  // The admin layout draws the header, the footer and the page container. The
  // page header (back link, name, status, actions) is drawn by SessionDetail,
  // because its actions are client-side.
  return (
    <SessionDetail
      session={session}
      initialGames={games || []}
      snowballPots={snowballPots || []}
      winners={winners}
    />
  );
}

/** The session page when a read failed: a way back and the plain message, nothing that could be mistaken for data. */
function SessionLoadFailed(): React.ReactElement {
  return (
    <>
      <div className="flex min-w-0 flex-col gap-1.5">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 self-start text-sm font-semibold text-anchor-gold-bright transition-colors duration-150 hover:text-anchor-cream-text"
        >
          <ChevronLeft aria-hidden="true" size={16} strokeWidth={2} />
          All sessions
        </Link>
        <Kicker>Admin</Kicker>
        <h1 className="text-[44px] leading-none text-anchor-cream-text">Session</h1>
      </div>
      <Card>
        <LoadFailed />
      </Card>
    </>
  );
}
