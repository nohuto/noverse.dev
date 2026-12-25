import json, os, sys, time, urllib.error, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PROJECTS = ROOT / 'src' / 'data' / 'projects.json'
MEDIA_SOURCES = ROOT / 'src' / 'data' / 'media-sources.json'
MEDIA_CACHE = ROOT / 'src' / 'data' / 'media-cache.json'
HEADERS = {'User-Agent': 'Mozilla/5.0'}

def warn(message):
    print(f'[update-repo-descs] {message}', file=sys.stderr)

def load_json(path):
    return json.loads(path.read_text(encoding='utf-8'))

def save_projects(projects):
    rows = (f'  {json.dumps(project)}' for project in projects)
    PROJECTS.write_text('[\n' + ',\n'.join(rows) + '\n]\n', encoding='utf-8')

def fetch_description(repo):
    headers = dict(HEADERS, Accept='application/vnd.github+json')
    if os.getenv('GITHUB_TOKEN'):
        headers['Authorization'] = f'Bearer {os.getenv("GITHUB_TOKEN")}'
    try:
        request = urllib.request.Request(f'https://api.github.com/repos/{repo}', headers=headers)
        with urllib.request.urlopen(request, timeout=20) as response:
            return json.load(response)['description']
    except Exception as error:
        warn(f'{repo}: {error}, keeping the current description')

def update_descriptions():
    projects = load_json(PROJECTS)
    for project in projects:
        if project.get('repo'):
            description = fetch_description(project['repo'])
            if description:
                project['description'] = description
            time.sleep(0.3)
    save_projects(projects)

def download(url, target, cache):
    headers = dict(HEADERS)
    path = ROOT / target
    entry = cache.get(url, {})
    if path.is_file() and entry.get('etag'):
        headers['If-None-Match'] = entry['etag']
    try:
        request = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(request, timeout=60) as response:
            data = response.read()
            if path.suffix == '.mp4' and path.is_file() and path.read_bytes() != data:
                path.with_suffix('.av1.mp4').unlink(missing_ok=True)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
            if response.headers.get('ETag'):
                cache[url] = {'etag': response.headers['ETag']}
    except urllib.error.HTTPError as error:
        if error.code != 304:
            warn(f'{url}: {error}, keeping {target}')
    except Exception as error:
        warn(f'{url}: {error}, keeping {target}')

def update_media():
    cache = load_json(MEDIA_CACHE)
    for source in load_json(MEDIA_SOURCES):
        download(source['url'], source['path'], cache)
        time.sleep(0.2)
    MEDIA_CACHE.write_text(json.dumps(cache, indent=2), encoding='utf-8')

if __name__ == '__main__':
    update_descriptions()
    update_media()
