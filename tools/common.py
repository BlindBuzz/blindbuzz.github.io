"""Outils de construction de la banque Buzzik à partir de vidéos de blind test.

Dossier de travail : BlindTest/.tmp/work/<slug>/ (vignettes 1 image/s, feuilles contact, résultats).
"""
import json
import os
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / '.tmp' / 'work'
VIDEOS = Path(r'E:\Banque Blindtest')
COPIES = ROOT / '.tmp' / 'videos'  # copie renommée d'une vidéo qui porte le même nom qu'une ancienne (l'original à la racine est alors ignoré)
BIN = Path(os.environ['LOCALAPPDATA']) / 'Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.1-full_build/bin'
FFMPEG = str(BIN / 'ffmpeg.exe')
FFPROBE = str(BIN / 'ffprobe.exe')
FONT = r'C:\Windows\Fonts\arialbd.ttf'


def slugify(s: str) -> str:
    s = unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode()
    s = re.sub(r'[^a-zA-Z0-9]+', '-', s).strip('-').lower()
    return s[:60] or 'video'


def videos(new_only: bool = False):
    """[(slug, chemin)] des vidéos du dossier, sous-dossiers compris (« vague 1 » = vidéos déjà traitées).
    new_only : seulement celles à la racine (la nouvelle vague)."""
    out = []
    copies = sorted(COPIES.glob('*')) if COPIES.exists() else []
    tailles = {c.stat().st_size for c in copies}
    for p in copies + sorted(VIDEOS.iterdir() if new_only else VIDEOS.rglob('*')):
        if p.is_file() and p not in copies and p.stat().st_size in tailles:
            continue
        if p.is_file() and p.suffix.lower() in ('.mp4', '.mkv', '.webm', '.mov'):
            out.append((slugify(p.stem), p))
    return out


def video_by_name(name: str) -> Path:
    """Chemin d'une vidéo d'après son nom de fichier, où qu'elle soit rangée"""
    for _, p in videos():
        if p.name == name:
            return p
    return VIDEOS / name


def video_by_slug(slug: str) -> Path:
    for s, p in videos():
        if s == slug:
            return p
    sys.exit(f'Vidéo inconnue : {slug}')


def duration(path: Path) -> float:
    r = subprocess.run([FFPROBE, '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(path)], capture_output=True, text=True)
    return float(r.stdout.strip() or 0)


def fmt(t: float) -> str:
    t = int(round(t))
    return f'{t // 60}:{t % 60:02d}'


def load_json(p: Path, default=None):
    try:
        return json.loads(p.read_text(encoding='utf-8'))
    except Exception:
        return default
