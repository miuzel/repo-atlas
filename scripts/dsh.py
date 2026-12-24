"""Read selected local DSH evidence, never evaluate reports or repository code."""
import json,re,subprocess,yaml
from functools import lru_cache

def enrich(root,goals,log,changes,pool,txt,eligible):
    by_id={k:g for k,g in goals.items() if g['kind'].startswith('DSH')}
    order={s:i for i,(s,*_) in enumerate(log)}
    fields={'candidate_commit':'候选','candidate_sha':'候选','integration_commit':'集成记录','integrated_commit':'集成记录',
            'integration_sha':'集成记录','merge_commit':'合并记录','merged_commit':'合并记录','delivery_commit':'交付记录',
            'delivered_commit':'交付记录','accepted_commit':'验收记录','reviewed_commit':'评审记录','accepted_sha':'验收记录'}
    @lru_cache(None)
    def verify(raw):
        if not re.fullmatch('[0-9a-fA-F]{7,64}',raw) or verify.cache_info().currsize>=320:return None
        try:
            matches=txt('rev-parse','--disambiguate='+raw.lower()).splitlines()
            if len(matches)!=1:return None
            sha=matches[0]
            if sha not in order and txt('cat-file','-t',sha).strip()!='commit':return None
            if not sha.lower().startswith(raw.lower()) or not re.fullmatch('[0-9a-f]{40,64}',sha):return None
            if sha not in order and not txt('for-each-ref','--contains='+sha,'--count=1','--format=%(refname)','refs/heads','refs/remotes','refs/tags').strip():return None
            return sha
        except subprocess.CalledProcessError:return None
    @lru_cache(None)
    def paths(sha,base):
        if base and base!=sha:
            try:
                if txt('merge-base',base,sha).strip()==base:
                    return txt('diff','--no-ext-diff','--no-textconv','--no-renames','--name-only','-z',base,sha).split('\0'),base
            except subprocess.CalledProcessError:pass
        if sha in changes:return changes[sha],None
        return txt('diff-tree','--root','--no-commit-id','--no-renames','--diff-merges=first-parent','-r','--name-only','-z',sha).split('\0'),None
    def add(g,src,label,files=(),sha=None,rank=1,base=None):
        ok=sorted(set(p for p in files if isinstance(p,str) and p in pool and eligible(p)))
        g['proof'].append(dict(source=src,label=label,paths=ok,sha=sha,rank=rank,base=base,at=order.get(sha)))
        g['paths'].extend(ok)
        if sha and sha not in g['commits']:g['commits'].append(sha)
    # Legacy report lines are claims. Never treat test environments as changed files.
    hx=r'([0-9a-f]{7,64})(?![\w-])'
    candidate=re.compile(r'^(?:[-*+]\s+)?(?:worktree\b.{0,500}?[，,;；]\s*)?(?:candidate_commit|candidate_sha|候选提交|commit)(?:\s*[:：=]\s*|\s+)[*\x60]{0,2}'+hx,re.I)
    baseline=re.compile(r'(?:基线|baseline(?:_commit)?)\s*[:：=]?\s*[*\x60]{0,2}'+hx,re.I)
    evidence=re.compile(r'^(?:[-*+]\s+)?\x60?evidence\s*[:：]\s*suite=([\w.-]{1,80})\s+.*?\bcommit='+hx,re.I)
    def legacy(g,f,bases):
        src=f.relative_to(root).as_posix()
        att=f.stem.removeprefix('results-')
        seen=set();claims=[];fence=False
        for number,line in enumerate(f.read_text('utf-8-sig',errors='replace').splitlines(),1):
            line=line.strip()
            if line.startswith(('~~~','\x60\x60\x60')):fence=not fence;continue
            if fence or len(line)>2048:continue
            where=src+'#L'+str(number)
            test=evidence.match(line)
            if test:
                key=(test[1],test[2])
                if key in seen:continue
                if len(seen)>=12:continue
                seen.add(key)
                sha=verify(test[2])
                add(g,where,'测试证据 · '+test[1]+(' · 不归属文件' if sha else ' · 未验证或超限 '+test[2]),sha=sha)
                continue
            match=candidate.match(line)
            if not match:continue
            base=baseline.search(line,match.end())
            if not base and not re.search(r'worktree|候选提交|candidate_',line[:match.start(1)],re.I):continue
            claims.append((where,match[1],base[1] if base else ''))
            if len(claims)>4:break
        if not claims:return
        if len(claims)>4 or len({c[1].lower() for c in claims})>1:
            add(g,src,'候选记录冲突或超限 · 无路径绑定');return
        where,raw,_=claims[0];sha=verify(raw)
        if not sha:
            add(g,where,'候选自报 · 未验证或超限 '+raw);return
        supplied={c[2] for c in claims if c[2]}
        if att in bases:supplied.add(bases[att])
        resolved={verify(x) for x in supplied}
        if None in resolved or len(resolved)>1:
            add(g,where,'候选自报 · 基线未核验或冲突',sha=sha);return
        base=next(iter(resolved),None)
        parents=txt('rev-list','--parents','-n','1',sha).split()[1:]
        if len(parents)!=1 or base==sha:
            add(g,where,'候选自报 · 合并、无父或等于基线，不绑定文件',sha=sha);return
        files,b=paths(sha,base or parents[0])
        if not b:
            add(g,where,'候选自报 · 祖先关系未核验',sha=sha);return
        add(g,where,'候选自报 · '+('明确基线' if base else '直接父提交')+' · 交付未确认',files,sha,1,b)
    def record(g,m,src,kind):
        if not isinstance(m,dict) or str(m.get('goal',m.get('goal_id',g['id'])))!=g['id']:return
        local=dict(fields)
        if kind.startswith(('attempt','review','accept','delivery','integration')):
            local['commit']=kind+' · 提交线索'
            local['sha']=kind+' · SHA 线索'
        if kind=='review.fast_track':local['head']='快速评审现场'
        if kind.startswith('attempt') and (m.get('candidate_commit') or m.get('candidate_sha')):local.pop('commit',None)
        bound=None
        for k,role in local.items():
            if not m.get(k):continue
            raw=str(m[k]);sha=verify(raw)
            if not sha:
                add(g,src+'#'+k,role+' · 未验证或超限 '+(raw[:12] if re.fullmatch('[a-fA-F0-9]+',raw) else ''));continue
            if role in ('验收记录','快速评审现场') or (kind.startswith(('accept','goal.accept')) and '线索' in role):
                add(g,src+'#'+k,role+' · 仅核验，不归属文件',sha=sha);continue
            bound=sha
            base=None
            if role=='候选' or '线索' in role or role=='快速评审现场':
                base=verify(str(m.get('candidate_base_commit') or m.get('baseline_sha') or m.get('baseline_commit') or ''))
                if base==sha:add(g,src+'#'+k,role+' · 等于基线',[],sha);continue
            files,b=paths(sha,base)
            rank=3 if sha in order and role in ('集成记录','合并记录','交付记录') else 1
            add(g,src+'#'+k,role+(' · 第一父链' if sha in order else ' · 其他可达提交')+(' · 区间' if b else ' · 单提交'),files,sha,rank,b)
        for k in ('changed_files','changed_paths','files','modified_files'):
            if isinstance(m.get(k),list):
                add(g,src+'#'+k,kind+' · 记录路径，归属待核',[x.get('path') if isinstance(x,dict) else x for x in m[k]],bound)
        for k in ('integration','delivery','accept','review','git_truth','evidence','git','accepted','delivered'):
            if isinstance(m.get(k),dict) and src.count('#')<2:record(g,m[k],src+'#'+k,kind if k in ('git_truth','evidence','git') else k)
    for g in goals.values():
        g['proof']=[]
        for sha in list(g['commits']):add(g,'Git','标题线索',changes.get(sha,()),sha)
        if g['mentions']:add(g,'需求文档','路径提及',g['mentions'])
    for g in by_id.values():
        for rel in g['docs']:
            p=root/rel
            files=[p];bases={}
            if p.name=='goal.md':
                reports=[p.parent/'results.md'] if (p.parent/'results.md').is_file() else []
                reports.extend(sorted((f for f in p.parent.glob('results-att-*.md') if re.fullmatch(r'results-att-[0-9]{3,12}\.md',f.name)),reverse=True))
                if len(reports)>16:add(g,rel,'旧版结果截断 · 最多 16 份')
                for pat in ('attempts/*/attempt.md','reviews/*.md','accept*.md','delivery*.md','integration*.md','attempts/*/delivery.md','attempts/*/accept.md'):
                    files.extend(sorted(p.parent.glob(pat),reverse=True))
                files[1:1]=reports[:16]
                files[1:81]=sorted(files[1:81],key=lambda f:f.name.startswith('results'))
            if len(files)>81:add(g,rel,'记录截断 · 最多 80 份附属文件')
            for f in files[:81]:
                if f.resolve()!=f or not f.is_file() or f.stat().st_size>512000:continue
                src=f.relative_to(root).as_posix()
                if f.name.startswith('results'):
                    legacy(g,f,bases);continue
                block=re.match(r'^---\s*\n(.*?)\n---',f.read_text('utf-8-sig',errors='replace'),re.S)
                if not block:continue
                try:m=yaml.safe_load(block[1])
                except (yaml.YAMLError,RecursionError):continue
                if f.name=='attempt.md' and isinstance(m,dict) and m.get('baseline_commit') and str(m.get('goal',g['id']))==g['id'] and str(m.get('id',f.parent.name))==f.parent.name:
                    bases[f.parent.name]=str(m['baseline_commit'])
                record(g,m,src,'review' if f.parent.name=='reviews' else f.stem)
    ev=root/'.dsh-graph/events.jsonl'
    if by_id and ev.is_file() and ev.resolve()==ev:
        with ev.open('rb') as f:
            if ev.stat().st_size>8000000:
                f.seek(-8000000,2);f.readline()
                print('DSH events: only last 8 MB')
            for line in f:
                try:e=json.loads(line)
                except (ValueError,UnicodeError,RecursionError):continue
                if not isinstance(e,dict):continue
                kind=str(e.get('event',''));g=by_id.get(str(e.get('goal')))
                if not g or not re.match(r'^(attempt|review|accept|delivery|integration|goal\.(?:accept|deliver|integrat))',kind):continue
                src='.dsh-graph/events.jsonl · '+kind+' '+str(e.get('ts',''))[:25]
                n=len(g['proof']);record(g,e.get('details',{}),src,kind)
                if len(g['proof'])==n and re.search('accept|passed|deliver|integrat',kind):add(g,src,'流程记录 · 无路径绑定')
    for g in goals.values():
        g['paths']=sorted(set(g['paths']))
        if g['id'] in by_id and not any(a['paths'] and a['source'].startswith('.dsh-graph') for a in g['proof']):
            g['gap']='未解析到可定位的 DSH 文件证据，可能缺记录、格式不同或超出采样'
