import itertools, json, os, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public' / 'main' / 'data' / 'diff'
SOURCES = {'type-layouts': '.cpp', 'decompiled-pseudocode': '.c', 'globals': '.cpp'}

def find_dir(name, ext):
    env = os.getenv(name.upper().replace('-', '_') + '_DIR')
    paths = ([Path(env)] if env else []) + [ROOT / 'sources' / name, ROOT.parents[1] / name]
    return next((p for p in paths if p.is_dir() and next(p.glob(f'*/*/*{ext}'), None)), None)

def dirs(path):
    return sorted((p for p in path.iterdir() if p.is_dir() and not p.name.startswith('.')), key=lambda p: p.name.lower())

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

def build_local(base, src, ext):
    modules = {}
    for release in dirs(src):
        module_names = []
        for module in dirs(release):
            files = sorted((p.name for p in module.iterdir() if p.is_file() and p.suffix.lower() == ext), key=str.lower)
            if files:
                module_names.append(module.name)
                save_names(base / 'names' / release.name / f'{module.name}.txt', files)
        if module_names:
            modules[release.name] = module_names
    return {'releases': list(modules), 'modules': modules}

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
    src = find_dir(name, ext)

    base = OUT / name
    tmp = OUT / f'.{name}.tmp'
    if tmp.is_dir():
        shutil.rmtree(tmp)

    index = build_local(tmp, src, ext) if src else build_remote(tmp, name, ext)
    save(tmp / 'index.json', index)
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
