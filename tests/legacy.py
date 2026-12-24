from pathlib import Path
import tempfile,subprocess,sys,json
with tempfile.TemporaryDirectory() as tmp:
 t=Path(tmp).resolve();r=t/'demo';r.mkdir()
 def git(*args):return subprocess.check_output(['git','-C',r,*args]).decode().strip()
 git('init','-q');git('config','user.email','qa@example.invalid');git('config','user.name','QA')
 def save(p):
  (r/p).write_text('fn main() {}');git('add',p);git('commit','-qm','change');return git('rev-parse','HEAD')
 a=save('main.rs');b=save('parser.rs');c=save('color.rs');d=save('release.rs')
 for i in (29,30,31,32):
  goal='g-%03d'%i;folder=r/'.dsh-graph/versions/v0.29.1/goals'/goal
  att=folder/'attempts/att-001';att.mkdir(parents=True)
  (folder/'goal.md').write_text(f'---\nid: {goal}\nstatus: delivered\n---\n')
  (att/'attempt.md').write_text(f'---\nid: att-001\ngoal: {goal}\nbaseline_commit: {a[:7]}\nresult: done\n---\n')
  (folder/'results.md').write_text(f'- `evidence: suite=linux-gates fmt=0 passed=600 failed=0 commit={d[:7]}`\n- `evidence: suite=pty-bytes identical=yes gap=0 commit={c[:7]}`\nignore hash {a[:7]}\n- commit={b[:7]}\n')
  if i==29:(folder/'results-att-001.md').write_text(f'- worktree demo，分支 demo，commit **{c[:7]}**（基线 {a[:7]}）')
  if i==31:(folder/'results-att-001.md').write_text(f'- worktree demo，分支 demo，commit **{c[:7]}**（基线 {b[:7]}）')
  if i==32:(folder/'results-att-002.md').write_text(f'- candidate_commit: {b[:7]}\n')
 (r/'.dsh-graph/events.jsonl').write_text(json.dumps(dict(event='review.passed',goal='g-029',details={})))
 status=git('status','--porcelain')
 subprocess.run([sys.executable,'-I',Path(__file__).resolve().parents[1]/'scripts/atlas.py',r,t/'out'],check=True)
 data=json.loads((t/'out/facts.json').read_text())
 assert len(data['goals'])==4
 for g in data['goals']:
  print(g['id'],g['paths'],[x['label'] for x in g['proof']])
  tests=[x for x in g['proof'] if '测试证据' in x['label']]
  assert [x['sha'] for x in tests]==[d,c] and not any(x['paths'] for x in tests)
  assert g['paths']=={'g-029':['color.rs','parser.rs'],'g-032':['parser.rs']}.get(g['id'],[])
  if g['id']=='g-029':assert any(x['sha']==c and x['base']==a and x['rank']==1 and '#L1' in x['source'] for x in g['proof'])
 assert status==git('status','--porcelain')
 print('PASS')
