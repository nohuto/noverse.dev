import itertools, json, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public' / 'main' / 'data' / 'diff'
SOURCES = {'type-layouts': '.cpp', 'pseudocode': '.c', 'globals': '.cpp'}

def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=True, separators=(',', ':')), encoding='utf-8')

def save_names(path, names):
    previous = ''
    rows = []
    for name in names:
        prefix = 0
        limit = min(len(previous), len(name))
        while prefix < limit and previous[prefix] == name[prefix]:
            prefix += 1
        rows.append(f'{prefix}\t{name[prefix:]}')
        previous = name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text('\n'.join(rows), encoding='utf-8', newline='\n')

def build_remote(base, name, ext):
    modules = {}
    with tempfile.TemporaryDirectory() as tmp:
        repo = Path(tmp) / 'repo'
        subprocess.run([
            'git', 'clone', '--quiet', '--depth=1', '--filter=blob:none',
            '--single-branch', '--branch=main',
            '--no-checkout', f'https://github.com/nohuto/{name}.git', str(repo),
        ], check=True)
        with subprocess.Popen([
            'git', '-C', str(repo), '-c', 'core.quotepath=false',
            'ls-tree', '-r', '--name-only', 'HEAD',
        ], stdout=subprocess.PIPE, text=True, encoding='utf-8') as process:
            paths = (line.rstrip('\n').split('/') for line in process.stdout)
            files = (p for p in paths if len(p) == 3 and p[2].lower().endswith(ext) and not p[0].startswith('.'))
            for (release, module), group in itertools.groupby(files, key=lambda p: (p[0], p[1])):
                save_names(base / 'names' / release / f'{module}.txt', sorted((p[2] for p in group), key=str.lower))
                modules.setdefault(release, []).append(module)
        if process.returncode:
            raise subprocess.CalledProcessError(process.returncode, process.args)

    releases = sorted(modules, key=str.lower)
    return {'releases': releases, 'modules': {release: sorted(modules[release], key=str.lower) for release in releases}}

def build(name, ext):
    base = OUT / name
    tmp = OUT / f'.{name}.tmp'
    if tmp.is_dir():
        shutil.rmtree(tmp)

    save(tmp / 'index.json', build_remote(tmp, name, ext))
    if base.is_dir():
        shutil.rmtree(base)
    shutil.move(str(tmp), str(base))

if __name__ == '__main__':
    names = sys.argv[1:] or SOURCES
    unknown = set(names) - SOURCES.keys()
    if unknown:
        raise SystemExit(f'unknown source - {", ".join(sorted(unknown))}')
    for name in names:
        build(name, SOURCES[name])
