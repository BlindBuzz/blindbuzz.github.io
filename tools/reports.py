"""Signalements d'erreur envoyés depuis le site (bouton « ⚠️ Erreur ? » de la révélation ou de la télécommande).

Usage :
  py -3 tools/reports.py            liste les signalements en ligne (+ ceux gardés en local : voir plus bas)
  py -3 tools/reports.py --done     efface en ligne les signalements listés (après les avoir corrigés dans corrections.json)
Les corrections se font dans .tmp/work/corrections.json, puis build_bank.py et upload_bank.py.
"""
import json
import sys

from upload_bank import call  # même code administrateur et même fonction en ligne

BANK = json.loads((__import__('common').ROOT / 'public' / 'bank' / 'bank.json').read_text(encoding='utf-8'))
BY_ID = {t['id']: t for t in BANK['tracks']}
# QuizzBuzz : l'identifiant « q-<thème>-<code> » ne contient pas la question, on le recalcule comme src/quizz.ts
def id_question(theme, q):
    a, b = 5381, 52711
    u = q.encode('utf-16-le')
    for i in range(0, len(u), 2):
        c = u[i] | u[i + 1] << 8
        a = ((a * 33) ^ c) & 0xffffffff
        b = (b * 31 + c) & 0xffffffff
    def b36(n):
        s = ''
        while n or not s:
            s = '0123456789abcdefghijklmnopqrstuvwxyz'[n % 36] + s
            n //= 36
        return s
    return f'q-{theme}-{b36(a)}{b36(b)}'
for f in BANK.get('quizz', []):
    for th in f['themes']:
        for l in th['q']:
            BY_ID[id_question(th['id'], l[0])] = {'title': f'{l[0]} -> {l[1]}', 'category': 'quizz ' + th['id']}

for th, ind, r, *_ in BANK.get('quizzLongues', []):
    BY_ID[id_question('f-' + th, ind[0])] = {'title': f'{ind[0]} … -> {r}', 'category': 'face à face ' + th}
for titre, _, qs in BANK.get('quizzSuite', []):
    for l in qs:
        BY_ID[id_question('s', l[0])] = {'title': f'{l[0]} -> {l[1]}', 'category': '4 à la suite : ' + titre}

reports = call('reports')['reports']
if not reports:
    print('aucun signalement')
    sys.exit(0)
for r in sorted(reports, key=lambda x: x.get('at', '')):
    t = BY_ID.get(r.get('id'), {})
    src = t.get('source') or {}
    print(f"{r.get('at', '')[:16]}  {r.get('id')}  « {t.get('title', '?')} » ({t.get('category', '?')}, {t.get('year', '?')})")
    print(f"    {r.get('text', '')}")
    print(f"    source : {src.get('video', '?')} @ {src.get('at', '?')}")
if '--done' in sys.argv:
    print(call('reports-done', [r['path'] for r in reports]))
