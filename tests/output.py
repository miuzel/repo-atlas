"""Exercise the actual CLI with throwaway worktrees and old-style caches."""
import json, shutil, subprocess, sys, tempfile
from pathlib import Path

script = Path(__file__).resolve().parents[1] / 'scripts/atlas.py'

def run(repo, *args, reject=False):
    cmd = [sys.executable, '-I', script, repo, *args]
    proc = subprocess.run(cmd, capture_output=True, text=True, cwd=repo)
    assert (proc.returncode != 0) == reject, (cmd, proc.stderr)
    return proc.stderr

def git(repo, *args):
    subprocess.run(['git', '-C', repo, *args], check=True)

with tempfile.TemporaryDirectory() as folder:
    tmp = Path(folder).resolve()
    for n in ('one', 'two'):
        r = tmp/n/'demo'
        (r/'src').mkdir(parents=True)
        (r/'src/main.py').write_text(f'"""Project {n} module."""')
        git(r, 'init', '-q')
        git(r, 'add', 'src')
        git(r, '-c', 'user.name=QA', '-c', 'user.email=qa@example.invalid', 'commit', '-qm', n)
    repo = tmp/'one/demo'
    out = repo/'tmp/repo-atlas'
    assert 'not ignored' in run(repo/'src')
    assert (out/'atlas.html').is_file() and not (repo/'.gitignore').exists()
    (repo/'.gitignore').write_text('/tmp/\n')
    assert 'not ignored' not in run(repo, '--render')
    run(repo, '--headers-only')
    for dest in (tmp/'outside', repo/'reports/map'):
        run(repo, dest)
        shutil.copyfile(dest/'candidates.yaml', dest/'mainline.yaml')
        facts = json.loads((dest/'facts.json').read_text())
        facts.pop('headerProfile', None)
        for frame in facts['frames']:
            frame.pop('headers', None)
        (dest/'facts.json').write_text(json.dumps(facts))
        run(repo, dest, '--render')
        run(repo, dest, '--headers-only')
        assert (dest/'mainline.yaml').read_bytes() == (dest/'candidates.yaml').read_bytes()
        assert 'src/main.py' in json.loads((dest/'facts.json').read_text())['frames'][-1]['headers']
    for dest in (repo, repo/'.git/atlas', repo/'src'):
        run(repo, dest, reject=True)
    for flags in ([], ['--render'], ['--headers-only']):
        assert 'Cached snapshot' in run(r, tmp/'outside', *flags, reject=True)
    git(repo, 'add', '-f', 'tmp/repo-atlas/atlas.html')
    (out/'atlas.html').unlink()
    assert 'tracked' in run(repo, '--render', reject=True)
    assert not (out/'atlas.html').exists()
    print('PASS default, ignore, internal/external, legacy, headers, root, metadata, source, foreign cache, tracked')
