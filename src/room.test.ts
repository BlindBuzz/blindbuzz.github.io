import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Msg, PubRoom } from './net/protocol';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() }; };
vi.stubGlobal('localStorage', mem()); vi.stubGlobal('sessionStorage', mem());
vi.stubGlobal('window', globalThis); vi.stubGlobal('navigator', {});
const { Room, appuiSuite, reponseValide } = await import('./room');

let sent: Msg[] = [], recv: (m: Msg) => void, ouverts = 0, fermes = 0;
const canal = () => { ouverts++; return { send: (m: Msg) => { sent.push(m); }, onMessage: (cb: (m: Msg) => void) => { recv = cb; }, onStatus: (cb: (s: 'online') => void) => cb('online'), close: () => { fermes++; } }; };
const tic = () => new Promise<void>((r) => queueMicrotask(() => r()));
const salle = () => { const r = new Room(canal); r.ouvrir(); return r; };
const hello = (pid: string, name = pid) => recv({ t: 'hello', pid, name, emoji: '🦊' });
const dernier = () => ([...sent].reverse().find((m) => m.t === 'room') as { s: PubRoom }).s;

describe('salle de la soirée', () => {
  beforeEach(() => { vi.useRealTimers(); localStorage.clear(); sessionStorage.clear(); sent = []; ouverts = 0; fermes = 0; });

  it('garde le code, les joueurs et la connexion d\'un jeu à l\'autre', async () => {
    const r = salle(); const pin = r.view().pin;
    hello('a', 'Léa'); hello('b', 'Tom');
    const j1 = r.attacher(); const recus: Msg[] = []; j1.onMessage((m) => recus.push(m));
    expect(r.presents().map((p) => p.name)).toEqual(['Léa', 'Tom']);
    recv({ t: 'buzz', pid: 'a' }); expect(recus.at(-1)).toEqual({ t: 'buzz', pid: 'a' });
    j1.close(); await tic();
    expect(r.ouvrir().pin).toBe(pin); const j2 = r.attacher(); j2.close();
    expect([ouverts, fermes]).toEqual([1, 0]);
    expect(dernier().players.map((p) => p.pid)).toEqual(['a', 'b']);
  });
  it('une partie fermée ne parle plus et ne ferme pas celle d\'après', () => {
    const r = salle(); const vieux = r.attacher(), neuf = r.attacher(); vieux.close(); sent = [];
    vieux.send({ t: 'kick', to: 'x' }); expect(sent).toHaveLength(0);
    neuf.send({ t: 'kick', to: 'x' }); expect(sent).toHaveLength(1); expect(r.view().enPartie).toBe(true);
  });
  it('page rechargée : même salle, mêmes joueurs, même télécommande ; après 12 h, nouvelle salle', () => {
    const r = salle(); hello('a'); const { pin } = r.view(), cle = r.remoteKey; r.pause();
    const r2 = new Room(canal); r2.reprendre();
    expect(r2.view()).toMatchObject({ statut: 'active', pin }); expect(r2.remoteKey).toBe(cle); expect(r2.view().players).toHaveLength(1); r2.pause();
    const d = JSON.parse(localStorage.getItem('buzzik.room')!); d.at = Date.now() - 13 * 3600_000; localStorage.setItem('buzzik.room', JSON.stringify(d));
    const r3 = new Room(canal); r3.reprendre(); expect(r3.view().statut).toBe('off');
  });
  it('le mode test ne remplace pas la vraie salle et ne prévient personne', () => {
    const r = salle(); const { pin } = r.view(); sent = [];
    expect(r.ouvrir({ local: true }).pin).not.toBe(pin); expect(sent.some((m) => m.t === 'closed')).toBe(false);
    expect(r.ouvrir({ local: false }).pin).toBe(pin);
  });
  it('terminer prévient les téléphones et oublie la salle', () => {
    const r = salle(); const { pin } = r.view(); r.terminer();
    expect(sent.at(-1)).toEqual({ t: 'closed' }); expect(localStorage.getItem('buzzik.room')).toBeNull(); expect(r.ouvrir().pin).not.toBe(pin);
  });
  it('deux fois le même prénom : numéroté ; absent depuis longtemps : sa place est rendue', () => {
    const r = salle(); hello('a', 'Léa'); hello('b', 'léa');
    expect(r.view().players.map((p) => p.name)).toEqual(['Léa', 'léa 2']);
    vi.useFakeTimers(); vi.setSystemTime(Date.now() + 60_000); hello('c', 'Léa');
    expect(sent.at(-1)).toEqual({ t: 'rejoin', to: 'c', as: 'a', emoji: '🦊' });
    // pas encore de réponse : la question est reposée, aucun joueur fantôme
    recv({ t: 'ping', pid: 'c', name: 'Léa', emoji: '🦊' }); expect(sent.at(-1)).toMatchObject({ t: 'rejoin', to: 'c', as: 'a' }); expect(r.view().players).toHaveLength(2);
    // « Non, je suis quelqu'un d'autre »
    recv({ t: 'hello', pid: 'c', name: 'Léa', emoji: '🦊', neuf: true }); expect(r.view().players.map((p) => p.name)).toEqual(['Léa', 'léa 2', 'Léa 3']);
  });
  it('les mots secrets ne partent jamais dans l\'état public', async () => {
    const r = salle(); hello('a'); hello('b'); sent = [];
    r.poser('q', { k: 'info', titre: 'T', prive: { a: { texte: 'PANDA' }, b: { texte: 'KOALA' } } }); await tic();
    expect(JSON.stringify(sent.filter((m) => m.t === 'room'))).not.toMatch(/PANDA|KOALA/);
    expect(sent.filter((m) => m.t === 'prive')).toHaveLength(2);
    sent = []; recv({ t: 'besoin', pid: 'a' }); expect(sent).toMatchObject([{ t: 'prive', to: 'a', x: { texte: 'PANDA' } }]);
  });
  it('un vote par personne, seulement les personnes concernées, sans dire quoi', async () => {
    const r = salle(); ['a', 'b', 'c'].forEach((p) => hello(p));
    r.poser('v', { k: 'choix', titre: 'T', pour: ['a', 'b'], options: [{ v: 'oui', label: 'O' }, { v: 'non', label: 'N' }] }); await tic();
    const id = r.view().q!.id;
    recv({ t: 'rep', pid: 'a', id, v: 'oui' }); recv({ t: 'rep', pid: 'a', id, v: 'non' }); recv({ t: 'rep', pid: 'c', id, v: 'oui' });
    recv({ t: 'rep', pid: 'b', id, v: 'triche' }); recv({ t: 'rep', pid: 'b', id: 'vieux', v: 'oui' }); recv({ t: 'rep', pid: 'inconnu', id, v: 'oui' });
    expect(r.view().q!.reps).toEqual([{ pid: 'a', v: 'oui' }]); await tic(); expect(dernier().q).toMatchObject({ recu: ['a'] }); expect(dernier().q).not.toHaveProperty('reps');
  });
  it('retirer une vieille question ne touche pas la nouvelle ; « Suivant » est réservé au meneur', () => {
    const r = salle(); hello('a'); hello('b'); const f = vi.fn();
    r.poser('1', { k: 'info', titre: 'A' }); r.poser('2', { k: 'info', titre: 'B', suite: 'Suivant' }); r.retirer('1'); r.surSuite('2', f);
    const id = r.view().q!.id; const B = appuiSuite({ titre: 'B', suite: 'Suivant' }); recv({ t: 'rep', pid: 'b', id, v: B }); expect(f).not.toHaveBeenCalled();
    recv({ t: 'rep', pid: 'a', id, v: appuiSuite({ titre: 'B', suite: 'Révéler' }) }); expect(f).not.toHaveBeenCalled(); // bouton d'avant
    recv({ t: 'rep', pid: 'a', id, v: B }); recv({ t: 'rep', pid: 'a', id, v: B }); expect(f).toHaveBeenCalledTimes(1);
  });
  it('valide nombre, chrono et texte', () => {
    const v = (k: 'nombre' | 'chrono' | 'texte' | 'info', x: string) => reponseValide({ k, titre: '' }, 'a', x);
    expect([v('nombre', '10'), v('nombre', '11'), v('chrono', '7.123'), v('chrono', 'NaN'), v('texte', '  '), v('info', 'x')]).toEqual(['10', null, '7.12', null, null, null]);
  });
});
