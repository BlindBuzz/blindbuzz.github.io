import { teamTotals, TEAMS } from '../game/rules';
import type { PubPlayer } from '../net/protocol';

/** Classement des équipes : barres colorées */
export function TeamBars({ players, teams }: { players: PubPlayer[]; teams: number }) {
  const tt = teamTotals(players, teams);
  const max = Math.max(1, ...tt.map((t) => t.score));
  return (
    <div className="team-bars">
      {tt.map((t, i) => (
        <div key={t.team} className="score-row team-row slide-up" style={{ animationDelay: `${i * 90}ms` }}>
          <span className="score-rank">{t.rank}</span>
          <span className="score-e">{TEAMS[t.team].emoji}</span>
          <span className="score-name">{TEAMS[t.team].name} <small className="muted">({t.members})</small></span>
          <div className="score-bar"><div style={{ width: `${Math.max(4, (t.score / max) * 100)}%`, background: TEAMS[t.team].color }} /></div>
          <b className="score-pts">{t.score}</b>
        </div>
      ))}
    </div>
  );
}
