import html, json, os, re, shutil, sys, time, urllib.error, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PROJECTS = ROOT / 'src' / 'data' / 'projects.json'
MEDIA_SOURCES = ROOT / 'src' / 'data' / 'media-sources.json'
MEDIA_CACHE = ROOT / 'src' / 'data' / 'media-cache.json'
HEADERS = {'User-Agent': 'Mozilla/5.0'}

def warn(message):
    print(f'[update-repo-descs] {message}', file=sys.stderr)

def load_json(path, default):
    return json.loads(path.read_text(encoding='utf-8')) if path.is_file() else default

def save_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=True), encoding='utf-8')

def save_projects(projects):
    rows = (f'  {json.dumps(project, ensure_ascii=True)}' for project in projects)
    PROJECTS.write_text('[\n' + ',\n'.join(rows) + '\n]\n', encoding='utf-8')

def get(url, headers=HEADERS, timeout=20):
    request = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read().decode('utf-8', 'ignore')

def clean_description(value, repo):
    if not value:
        return ''
    text = html.unescape(str(value).strip())
    text = text.split(' Contribute to ', 1)[0].strip()
    suffix = f' - {repo}'
    if text.endswith(suffix):
        text = text[:-len(suffix)].rstrip()
    return text

def readme_description(markdown):
    text = re.sub(r'<!--.*?-->', '', markdown, flags=re.S)
    for block in re.split(r'\n\s*\n', text):
        lines = [line.strip() for line in block.splitlines()]
        lines = [line for line in lines if line and not line.startswith('#') and not line.startswith('![')]
        if not lines:
            continue
        text = ' '.join(lines)
        text = re.sub(r'[`*_]', '', text)
        text = re.sub(r'!\[([^\]]*)\]\([^)]+\)', r'\1', text)
        text = re.sub(r'\[([^\]]+)\]\([^)]+\)', r'\1', text)
        return html.unescape(text).strip()
    return ''

def fetch_readme(repo):
    for branch in ('main', 'master'):
        try:
            description = readme_description(get(f'https://raw.githubusercontent.com/{repo}/{branch}/README.md'))
        except Exception:
            continue
        if description:
            return description
    return ''

def fetch_description(repo):
    headers = dict(HEADERS, Accept='application/vnd.github+json')
    if os.getenv('GITHUB_TOKEN'):
        headers['Authorization'] = f'Bearer {os.getenv("GITHUB_TOKEN")}'
    try:
        data = json.loads(get(f'https://api.github.com/repos/{repo}', headers))
        description = clean_description(data.get('description'), repo) if isinstance(data, dict) else ''
        if description:
            return description
    except Exception as error:
        warn(f'{repo}: GitHub API failed ({error}), trying the repo page')
    try:
        match = re.search(r'<meta name="description" content="([^"]+)"', get(f'https://github.com/{repo}'))
        description = clean_description(match.group(1), repo) if match else ''
    except Exception as error:
        warn(f'{repo}: repo page failed ({error}), trying the README')
        description = ''
    return description or fetch_readme(repo)

def update_descriptions():
    projects = json.loads(PROJECTS.read_text(encoding='utf-8'))
    if not isinstance(projects, list):
        raise RuntimeError(f'{PROJECTS} must have a JSON array')
    descriptions = {}
    missing = []
    for project in projects:
        if not isinstance(project, dict) or not project.get('repo'):
            continue
        repo = project['repo']
        description = fetch_description(repo)
        if description:
            descriptions[repo] = description
        else:
            missing.append(repo)
        time.sleep(0.3)

    if missing:
        raise RuntimeError(f'couldnt get descriptions for - {", ".join(missing)}')

    for project in projects:
        if isinstance(project, dict) and descriptions.get(project.get('repo')):
            project['description'] = descriptions[project['repo']]

    save_projects(projects)

def download(url, target, cache):
    headers = dict(HEADERS)
    path = ROOT / target
    entry = cache.get(url, {})
    if path.is_file() and entry.get('etag'):
        headers['If-None-Match'] = entry['etag']
    if path.is_file() and entry.get('last_modified'):
        headers['If-Modified-Since'] = entry['last_modified']
    try:
        request = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(request, timeout=60) as response:
            path.parent.mkdir(parents=True, exist_ok=True)
            partial = path.with_suffix(path.suffix + '.tmp')
            with open(partial, 'wb') as file:
                shutil.copyfileobj(response, file)
            partial.replace(path)
            cached = cache.setdefault(url, {})
            if response.headers.get('ETag'):
                cached['etag'] = response.headers['ETag']
            if response.headers.get('Last-Modified'):
                cached['last_modified'] = response.headers['Last-Modified']
    except urllib.error.HTTPError as error:
        if error.code != 304:
            warn(f'{url}: {error}, keeping {target}')
    except Exception as error:
        warn(f'{url}: {error}, keeping {target}')

def update_media():
    sources = load_json(MEDIA_SOURCES, [])
    if not sources:
        return
    cache = load_json(MEDIA_CACHE, {})
    for source in sources:
        if source.get('url') and source.get('path'):
            download(source['url'], source['path'], cache)
            time.sleep(0.2)
    save_json(MEDIA_CACHE, cache)

if __name__ == '__main__':
    update_descriptions()
    update_media()
