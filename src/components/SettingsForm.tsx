import { CAP_TOURNOI } from '../game/epreuves';
import { TEAMS } from '../game/rules';
import { INTEGRE } from '../integre/etat';
import { DEFAULT_SETTINGS, isQuizz, isTime, MODE_LISTEN, type GameSettings, type TypedScoring } from '../types';

const SCORINGS: { id: TypedScoring; label: string; help: (s: GameSettings) => string }[] = [
  { id: 'rapidite', label: '⚡ Rapidité', help: (s) => `Jusqu'à ${s.maxPoints} pts : plus tu réponds vite, plus tu marques (au moins ${Math.max(1, Math.round(s.maxPoints / 2))}).` },
  { id: 'podium', label: '🥇 Podium', help: () => '1er : 5 pts, 2e : 3 pts, 3e : 2 pts, ensuite 1 pt.' },
  { id: 'premier', label: '🏁 Premier seulement', help: (s) => `Seul le premier qui trouve marque ${s.maxPoints} pts.` },
  { id: 'fixe', label: '🟰 Points fixes', help: (s) => `Tous ceux qui trouvent marquent ${s.maxPoints} pts, peu importe quand.` },
];

function Num({ label, value, onChange, min, max, step = 1, unit }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; unit?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      <div className="num">
        <button type="button" className="btn btn-sm" onClick={() => onChange(Math.max(min, value - step))}>−</button>
        <b>{value}{unit}</b>
        <button type="button" className="btn btn-sm" onClick={() => onChange(Math.min(max, value + step))}>+</button>
      </div>
    </label>
  );
}

/** Réglages d'une partie : mode de jeu, durées, barème */
export function SettingsForm({ value, onChange }: { value: GameSettings; onChange: (s: GameSettings) => void }) {
  const s = { ...DEFAULT_SETTINGS, ...value };
  const set = (p: Partial<GameSettings>) => onChange({ ...s, ...p });
  const time = isTime(s);
  const quizz = isQuizz(s); // QuizzBuzz : toujours au buzzer, points selon le niveau
  return (
    <div className="col settings-form">
      {!quizz && !INTEGRE && <div className="field"><span>Jeu</span>
        <div className="seg">
          <button type="button" className={`seg-btn ${!time ? 'on' : ''}`} onClick={() => set({ target: 'titre' })}>🎵 BlindBuzz : trouver le titre</button>
          <button type="button" className={`seg-btn ${time ? 'on' : ''}`} onClick={() => set({ target: 'annee', mode: 'ecrit', listenTime: s.mode === 'ecrit' ? s.listenTime : MODE_LISTEN.ecrit })}>⏱️ TimeBuzz : trouver l'année</button>
        </div>
        {time && <small className="muted">L'œuvre est affichée dès le début : chacun tape une seule année. Plus on est proche, plus on marque (les musiques difficiles pardonnent plus d'écart).</small>}
      </div>}
      {!time && !quizz && (
      <div className="mode-pick">
        <button type="button" className={`mode-btn ${s.mode === 'buzzer' ? 'on' : ''}`} onClick={() => set({ mode: 'buzzer', listenTime: s.mode === 'buzzer' ? s.listenTime : MODE_LISTEN.buzzer })}>
          <span className="mode-ico">🔴</span>
          <b>Buzzer</b>
          <small>Le premier qui buzze répond à voix haute, puis vérifie sur son téléphone s'il avait bon.</small>
        </button>
        <button type="button" className={`mode-btn ${s.mode === 'ecrit' ? 'on' : ''}`} onClick={() => set({ mode: 'ecrit', listenTime: s.mode === 'ecrit' ? s.listenTime : MODE_LISTEN.ecrit })}>
          <span className="mode-ico">⌨️</span>
          <b>Réponse écrite</b>
          <small>Tout le monde tape le nom de l'œuvre sur son téléphone : tous ceux qui trouvent marquent.</small>
        </button>
      </div>
      )}

      <div className="grid-3">
        <Num label={quizz ? 'Buzz : temps pour buzzer' : 'Écoute'} value={s.listenTime} onChange={(v) => set({ listenTime: v })} min={5} max={60} unit=" s" />
        <Num label={quizz ? 'Réponse affichée' : 'Fiche affichée'} value={s.revealTime} onChange={(v) => set({ revealTime: v })} min={2} max={20} unit=" s" />
        <Num label="Classement toutes les" value={s.scoresEvery} onChange={(v) => set({ scoresEvery: v })} min={0} max={50} step={5} unit={s.scoresEvery ? (quizz ? ' questions' : ' musiques') : ' (fin)'} />
      </div>

      {quizz && (
        <>
          <label className="check"><input type="checkbox" checked={!!s.tournoi} onChange={(e) => set({ tournoi: e.target.checked, ...(e.target.checked ? { teams: 0 as const } : {}) })} /> 🏆 Tournoi : les trois épreuves d'affilée, les derniers sortent à la fin de chacune</label>
          <div className="grid-3">
            <Num label="4 à la suite : temps par joueur" value={s.tempsSuite ?? 60} onChange={(v) => set({ tempsSuite: v })} min={20} max={120} step={10} unit=" s" />
            <Num label="Face à face : questions" value={s.duelQuestions ?? 8} onChange={(v) => set({ duelQuestions: v })} min={2} max={20} />
            {s.tournoi && <Num label="Tournoi : qualifié d'office au buzz à" value={s.capTournoi ?? CAP_TOURNOI} onChange={(v) => set({ capTournoi: v })} min={0} max={50} unit={(s.capTournoi ?? CAP_TOURNOI) ? ' pts' : ' (sans cap)'} />}
          </div>
          {!s.tournoi && <label className="check"><input type="checkbox" checked={!!s.duelTous} onChange={(e) => set({ duelTous: e.target.checked })} /> ⚔️ Tout le monde joue le face à face (sinon, seulement les deux meilleurs scores)</label>}
        </>
      )}

      {time ? (
        <div className="grid-3">
          <Num label="Points pour l'année exacte" value={s.maxPoints} onChange={(v) => set({ maxPoints: v })} min={1} max={100} />
        </div>
      ) : s.mode === 'buzzer' ? (
        <div className="grid-3">
          <Num label="Temps pour répondre" value={s.answerTime} onChange={(v) => set({ answerTime: v })} min={3} max={30} unit=" s" />
          {!quizz && <Num label="Bonne réponse" value={s.pointsRight} onChange={(v) => set({ pointsRight: v })} min={1} max={20} unit=" pts" />}
          <Num label="Mauvaise réponse" value={s.pointsWrong} onChange={(v) => set({ pointsWrong: v })} min={-10} max={0} unit=" pts" />
        </div>
      ) : (
        <>
          <div className="field"><span>Barème</span>
            <div className="seg">
              {SCORINGS.map((o) => (
                <button key={o.id} type="button" className={`seg-btn ${s.typedScoring === o.id ? 'on' : ''}`} onClick={() => set({ typedScoring: o.id })}>{o.label}</button>
              ))}
            </div>
            <small className="muted">{SCORINGS.find((o) => o.id === s.typedScoring)?.help(s)}</small>
          </div>
          <div className="grid-3">
            {s.typedScoring !== 'podium' && <Num label="Points max" value={s.maxPoints} onChange={(v) => set({ maxPoints: v })} min={1} max={100} />}
            <label className="check"><input type="checkbox" checked={s.showWrong} onChange={(e) => set({ showWrong: e.target.checked })} /> Afficher les mauvaises réponses à l'écran</label>
          </div>
        </>
      )}

      {!(quizz && s.tournoi) && <div className="field"><span>Équipes</span>
        <div className="seg">
          {([0, 2, 3, 4] as const).map((n) => (
            <button key={n} type="button" className={`seg-btn ${s.teams === n ? 'on' : ''}`} onClick={() => set({ teams: n })}>
              {n === 0 ? '👤 Chacun pour soi' : `${TEAMS.slice(0, n).map((t) => t.emoji).join('')} ${n} équipes`}
            </button>
          ))}
        </div>
        <small className="muted">{s.teams ? 'Chaque joueur choisit son équipe sur son téléphone. Le score d\'équipe = la somme des points des membres.' : 'Chacun joue pour son propre score.'}</small>
      </div>}
      <div className="col" style={{ gap: 8 }}>
        <label className="check"><input type="checkbox" checked={s.specials} onChange={(e) => set({ specials: e.target.checked })} /> ✨ Manches spéciales {time || quizz ? '(points doublés)' : '(points doublés, musique accélérée, extrait éclair, bonus artiste)'}</label>
        <label className="check"><input type="checkbox" checked={s.finalTriple} onChange={(e) => set({ finalTriple: e.target.checked })} /> 🔥 Dernière {quizz ? 'question' : 'musique'} : points ×3</label>
        {!INTEGRE && <label className="check"><input type="checkbox" checked={s.gages} onChange={(e) => set({ gages: e.target.checked })} /> 🎲 Un gage pour le dernier</label>}
      </div>
    </div>
  );
}
