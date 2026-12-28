"""Replay the authoring pipeline in a private directory without overwriting the course.

The short check uses the existing index keys of packs it does not synthesize.
--full-audio also reconstructs those indexes, all MP3 packs and the offline N1
track. Neither run plays audio, downloads a dictionary or starts a web server.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SCRATCH = ROOT / '.scratch'
SAMPLE = {'pitch', 'onyomi', 'kana', 'day1', 'cue'}


def digest(path):
    raw = path.read_bytes()
    if path.suffix == '.json':
        raw = raw.replace(b'\r\n', b'\n')
    return hashlib.sha256(raw).digest()


def check(folder, full):
    groups = {p.stem[6:] for p in (ROOT / 'content').glob('voice-*.json')}
    selected = groups if full else SAMPLE
    # contrast is a hand-authored input. All other narration sources are
    # produced by the scripts below. Exclude their snapshots before copying.
    generated = {
        'public/library.json', 'public/glossary.json', 'public/furigana.json',
        'content/intro-ruby.json', 'content/dictionary-ruby.json',
        *(f'content/voice-{g}.json' for g in groups if g != 'contrast'),
        *(f'src/data/voice-{g}.json' for g in selected),
        *(f'public/voice/{g}.pack' for g in selected),
    }
    if full:
        generated.update({'public/voice/n1-listening.mp3', 'src/data/n1-timeline.json'})

    def skip(base, names):
        return [name for name in names if name == '__pycache__' or
                (Path(base) / name).relative_to(ROOT).as_posix() in generated]

    for name in ['scripts', 'src', 'content']:
        shutil.copytree(ROOT / name, folder / name, ignore=skip)
    for name in ['package.json', 'tsconfig.json']:
        shutil.copy2(ROOT / name, folder / name)
    (folder / 'public/voice').mkdir(parents=True)
    shutil.copy2(ROOT / 'public/dictionary.json', folder / 'public/dictionary.json')
    if any((folder / p).exists() for p in generated):
        raise RuntimeError('Generated data present before authoring')

    def run(*args, timeout=None):
        print('Running', ' '.join(args[1:]), flush=True)
        subprocess.run(args, check=True, cwd=folder, timeout=timeout,
                       stdout=sys.stdout, stderr=sys.stderr,
                       env={**os.environ, 'PYTHONUTF8': '1'},
                       creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))

    def py(file, *args, **opts):
        run(sys.executable, '-B', 'scripts/' + file, *args, **opts)

    def ts(file):
        run('node', '--import', 'tsx', 'scripts/' + file)

    ts('compile.ts')
    py('annotate.py', '--release-glossary')
    py('intro-ruby.py')
    for name in ['kana-voices.ts', 'special-voices.ts', 'n1-cues.ts']:
        ts(name)
    py('teaching-voices.py', '--align-only')
    py('on-reading.py')
    py('voice.py', *sorted(selected - {'onyomi', 'teaching', 'examples'}))
    py('teaching-voices.py')
    if full:
        py('voice.py', 'teaching')
        py('example-voices.py', '--prepare', '--render', '--verify')
        py('n1-track.py', timeout=28)
    else:
        py('example-voices.py', '--prepare')

    changed = [name for name in sorted(generated) if not (folder / name).is_file() or
               digest(folder / name) != digest(ROOT / name)]
    if changed:
        raise RuntimeError('Regenerated files differ: ' + ', '.join(changed))
    keys = sum(len(json.loads((folder / f'src/data/voice-{g}.json').read_bytes())) for g in selected)
    print(json.dumps({'matched': len(generated), 'packs': len(selected), 'voiceKeys': keys,
                      'timedTrack': full, 'jsonLineEndingsNormalized': True}))


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--full-audio', action='store_true', help='rebuild all packs and the timed mix')
    options = cli.parse_args()
    SCRATCH.mkdir(exist_ok=True)
    if SCRATCH.resolve() != SCRATCH or not (ROOT / 'node_modules/tsx').is_dir():
        raise RuntimeError('Run npm ci first and use a project-local .scratch directory')
    with tempfile.TemporaryDirectory(prefix='author-check-', dir=SCRATCH) as temp:
        target = Path(temp).resolve()
        if target.parent != SCRATCH or target != Path(temp):
            raise RuntimeError('Unexpected temporary directory')
        check(target, options.full_audio)
