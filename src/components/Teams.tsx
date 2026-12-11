import { teamTotals, TEAMS } from '../game/rules';
import type { PubPlayer } from '../net/protocol';
import { CountUp, cssVars, useGrow } from './fx';

/** Classement des équipes : barres colorées qui poussent, scores qui défilent */
export function TeamBars({ players, teams }: { players: PubPlayer[]; teams: number }) {
  const tt = teamTotals(players, teams);
  const max = Math.max(1, ...tt.map((t) => t.score));
  return (
    <div className="team-bars">
      {tt.map((t, i) => <TeamRow key={t.team} t={t} i={i} max={max} />)}
    </div>
  );
}

function TeamRow({ t, i, max }: { t: ReturnType<typeof teamTotals>[number]; i: number; max: number }) {
  const w = useGrow(Math.max(4, (t.score / max) * 100), 4);
  return (
    <div className="score-row team-row stagger-in" style={cssVars({ '--i': i })}>
      <span className="score-rank">{t.rank}</span>
      <span className="score-e">{TEAMS[t.team].emoji}</span>
      <span className="score-name">{TEAMS[t.team].name} <small className="muted">({t.members})</small></span>
      <div className="score-bar"><div style={{ width: `${w}%`, background: TEAMS[t.team].color }} /></div>
      <b className="score-pts"><CountUp value={t.score} from={0} ms={900} /></b>
    </div>
  );
}
