"""Read-only Git sampler and offline renderer. Python >=3.10, Git and PyYAML."""
import argparse, ast, collections, hashlib, json, os, posixpath, re, subprocess
from pathlib import Path
import yaml
import sys
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
import rust, dsh, headers

base=Path(__file__).resolve().parents[1]
parse=argparse.ArgumentParser(description=__doc__)
parse.add_argument("--version", action="version", version="Repo Atlas v2.7.0")
parse.add_argument("repo",type=Path)
parse.add_argument("output",type=Path,nargs="?",help="Dedicated folder (default: <Git root>/tmp/repo-atlas/)")
parse.add_argument("--frames",type=int,default=12,choices=range(2,33))
parse.add_argument("--files",type=int,default=1800)
parse.add_argument("--window",type=int,default=160)
parse.add_argument("--ledger",metavar="ID")
parse.add_argument("--render",action="store_true")
parse.add_argument("--git-only",action="store_true")
parse.add_argument("--no-web",action="store_true",help="Omit repository web links")
parse.add_argument("--headers-only",action="store_true",help="Refresh only latest snapshot header descriptions and re-render")
opt=parse.parse_args()
if opt.headers_only and opt.render:parse.error("Use --headers-only without --render")
root=opt.repo.resolve()
def git(*args):
    return subprocess.check_output(["git","--no-pager","-c","core.fsmonitor=false","-C",str(root),*args])
def txt(*args):return git(*args).decode("utf-8","replace")
def slug(key):return hashlib.sha256(key.encode()).hexdigest()[:16]
# Anchor the default at the worktree root even when called from a subdirectory.
# Explicit offline renders still work with a cache and no source checkout.
def worktree(path):
    return next((p for p in (path,*path.parents) if (p/".git").exists()),None)

if not opt.render or not opt.output or worktree(root):
    root=Path(txt("rev-parse","--show-toplevel").strip()).resolve()
out=(opt.output or root/"tmp"/"repo-atlas").resolve()
if not opt.output and not out.is_relative_to(root):
    raise SystemExit("Default tmp points outside the workspace. Choose an explicit output directory.")
owner=worktree(out)
if out in (root,base,owner) or any(p.lower()==".git" for p in out.parts):
    raise SystemExit("Choose a dedicated output directory, not a project root or Git metadata")
if (root/".git").exists():
    for flag in ("--absolute-git-dir","--git-common-dir"):
        if out.is_relative_to(Path(txt("rev-parse","--path-format=absolute",flag).strip()).resolve()):
            raise SystemExit("Refusing output inside Git metadata")
if opt.files<1 or opt.window<1:raise SystemExit("Positive limits required")
facts=out/"facts.json"
if out.exists() and any(p.is_symlink() for p in out.iterdir()):
    raise SystemExit("Refusing linked output entries")
# Check the index before writing any generated file, including locally deleted paths.
if owner:
    names=["atlas.html"]
    if not opt.render:names+=["facts.json","header-profile.json"]
    if not (opt.render or opt.headers_only):names+=["candidates.yaml","overview.txt"]
    if opt.ledger:names.append("ledgers/"+slug(opt.ledger)+".yaml")
    paths=[(out/f).relative_to(owner).as_posix() for f in names]
    if subprocess.check_output(["git","--literal-pathspecs","-c","core.fsmonitor=false","-C",str(owner),"ls-files","-z","--",*paths]):
        raise SystemExit("Output would overwrite tracked files. Choose another directory.")
if facts.exists():
    try:
        cached=json.loads(facts.read_text(encoding="utf8"))
        saved=cached["frames"][-1]["sha"]
        if not re.fullmatch(r"[0-9a-f]{40}|[0-9a-f]{64}",saved):raise ValueError
    except (KeyError,ValueError,TypeError,IndexError):
        raise SystemExit("Unrecognized facts.json. Choose a dedicated Repo Atlas directory.")
    if (root/".git").exists() and subprocess.run(
            ["git","-C",str(root),"cat-file","-e",saved+"^{commit}"],
            env=dict(os.environ,GIT_NO_LAZY_FETCH="1"),stderr=subprocess.DEVNULL).returncode:
        raise SystemExit("Cached snapshot not found in this repository. Check the project or use another output directory.")
elif opt.render or opt.headers_only:
    raise SystemExit("Missing facts.json. Supply your existing output directory or collect first.")
elif out.exists() and any(out.iterdir()):
    raise SystemExit("Use an empty directory for the first collection")
if not opt.output and subprocess.run(["git","-C",str(root),"check-ignore","-q","--","tmp/repo-atlas/"]).returncode:
    print("Note: tmp/repo-atlas/ is not ignored by Git. Keep private map files out of commits.",file=sys.stderr)
out.mkdir(parents=True,exist_ok=True)
def write(path,data):
    tmp=path.with_suffix(path.suffix+".new")
    with tmp.open("x",encoding="utf8") as f:f.write(data)
    tmp.replace(path)
def yamlfile(p):return yaml.safe_load(p.read_text(encoding="utf-8-sig")) or {}
def head(text,default):
    m=re.search(r"(?m)^#{1,2}\s+(.+)",text)
    return (m[1].strip() if m else default)[:140]
def docs():
    goals={}
    notes=[]
    for pattern in ["README*","CHANGELOG*"]+([] if opt.git_only else [
        ".dsh-graph/**/goal.md",".dsh-graph/backlog/*.md",".dsh-graph/backlog/archived/*.md",
        "openspec/specs/*/spec.md","openspec/changes/*/proposal.md","openspec/changes/archive/*/proposal.md",
        "openspec/changes/**/specs/*/spec.md","openspec/changes/*/tasks.md","openspec/changes/archive/*/tasks.md"]):
        for p in sorted(root.glob(pattern)):
            if not p.is_file() or p.is_symlink() or p.resolve()!=p or p.stat().st_size>512000:continue
            rel=p.relative_to(root).as_posix()
            text=p.read_bytes().decode("utf-8-sig","replace").replace("\r\n","\n")
            if "/" not in rel:
                notes.extend([rel+" · "+s[:100] for s in re.findall(r"(?m)^#{1,3}\s+(.+)",text)[:12]])
                continue
            if rel.startswith(".dsh-graph/"):
                m=re.match(r"^---\s*\n(.*?)\n---",text,re.S)
                try:meta=yaml.safe_load(m[1]) if m else {}
                except yaml.YAMLError:meta={}
                if not isinstance(meta,dict):meta={}
                key=str(meta.get("id") or meta.get("goal_id") or (p.parent.name if p.name=="goal.md" else p.stem))
                name=str(meta.get("title") or head(text,key))
                kind="DSH 目标 · "+str(meta.get("status") or ("backlog" if "/backlog/" in rel else "状态未知"))
            else:
                change="/changes/" in rel
                key=(posixpath.dirname(rel).split("/specs/")[0].split("/")[-1] if change else "spec/"+p.parent.name)
                if change:key=re.sub(r"^\d{4}-\d\d-\d\d-","",key)
                kind="OpenSpec · "+("归档变更" if "/archive/" in rel else "变更提案" if change else "现行规范")
                name=head(text,key)
            item=goals.setdefault(key,dict(id=key,title=name[:150],kind=kind,docs=[],commits=[],paths=[]))
            item["docs"].append(rel)
            item.setdefault("mentions",[]).extend(re.findall(r"`([\w./-]+\.[a-zA-Z0-9]+)`",text))
            if rel.startswith("openspec/"):
                role={"proposal.md":"提案","tasks.md":"任务清单","spec.md":"增量规范" if change else "现行规范"}[p.name]
                if p.name=="tasks.md" and len(item["docs"])==1 and "/archive/" not in rel:
                    item["kind"]="OpenSpec · 变更任务"
                item.setdefault("documents",[]).append(dict(path=rel,role=role))
                if p.name=="spec.md":
                    for ln,line in enumerate(text.splitlines(),1):
                        h=re.match(r"^###\s+(?:Requirement|需求)\s*[:：]\s*(.+)",line,re.I)
                        if h:item.setdefault("requirements",[]).append(dict(name=h[1][:160],source=rel+"#L"+str(ln),role=role))
    return goals,notes
def code(p):
    return Path(p).suffix.lower() in ".ts .js .jsx .tsx .mjs .cjs .py .rs .go .java .kt .cs .c .cpp .h .rb .php .swift .vue .svelte .scala .lua .dart .sh .sql .css .html .ex .clj .r .jl .zig .hpp .m .mm .hs .pl .groovy .fs .erl .asm .sol .yaml .toml".split()
def eligible(p):
    return not set(p.split("/"))&{".dsh-graph","openspec","node_modules","vendor",".git","dist","build","target",".venv","__pycache__"} and not re.search(r"(^|/)(\.env|id_rsa)|\.(pem|key|lock|min\.js|map)$",p)
def group(p):
    parts=p.split("/")
    if len(parts)==1:return "根目录"
    return "/".join(parts[:2]) if len(parts)>2 and parts[0] in ("src","lib","packages","apps","core","crates","cmd","internal") else parts[0]
def edges(p,b,paths):
    if b"\0" in b:return []
    s=b.decode("utf8","replace")
    result={}
    def add(q,l):
        if q in paths and q!=p:result.setdefault(q,l)
    if p.endswith(".py"):
        try:tree=ast.parse(s)
        except (SyntaxError,ValueError,RecursionError):return []
        for node in ast.walk(tree):
            if isinstance(node,ast.Import):mods=[a.name for a in node.names];prefix=""
            elif isinstance(node,ast.ImportFrom):
                mods=[node.module] if node.module else [a.name for a in node.names]
                prefix=posixpath.dirname(p)+"/"+"../"*(node.level-1) if node.level else ""
            else:continue
            for mod in mods:
                q=posixpath.normpath(prefix+mod.replace(".","/"))
                for ext in (".py","/__init__.py"):add(q+ext,node.lineno)
    elif re.search(r"\.[cm]?[jt]sx?$",p):
        for l,line in enumerate(s.splitlines(),1):
            m=re.match(r"""^\s*(?:import\s+|export\s+)[^;]*?['"](\.\.?/[^'"]+)['"]""",line)
            if not m:continue
            q=posixpath.normpath(posixpath.join(posixpath.dirname(p),m[1]))
            for target in [q]+[re.sub(r"\.js$","",q)+ext for ext in (".ts",".tsx",".js",".jsx","/index.ts","/index.js")]:
                if target in paths:add(target,l);break
    return list(result.items())
def transitions(before,after):
    # One bounded rename search per sampled interval, never per historical commit.
    missing=set(before["rows"])-set(after["rows"])
    if not missing:return {}
    args=["diff","--no-ext-diff","--no-textconv","--name-status","-z","-M70%","-l200",before["sha"],after["sha"],"--"]
    try:parts=iter(txt(*args).rstrip("\0").split("\0"))
    except subprocess.CalledProcessError:return {}
    removed={};added=set()
    for status in parts:
        if not status:break
        p=next(parts)
        if status.startswith("R"):
            q=next(parts)
            if p in missing:removed[p]=["move",q,int(status[1:])]
        elif status=="D" and p in missing:removed[p]=["removed"]
        elif status=="A":added.add(posixpath.basename(p))
    for p,record in list(removed.items()):
        if record[0]=="removed" and posixpath.basename(p) in added:removed[p]=["uncertain"]
    return removed

def root_labels():
    path=out/'mainline.yaml'
    extra=yamlfile(path).get('header_fields',[]) if path.exists() else []
    return extra if isinstance(extra,list) else []

def refresh_headers():
    d=cached
    frame=d['frames'][-1];sha=frame['sha']
    if not re.fullmatch(r'[0-9a-f]{40}|[0-9a-f]{64}',sha):raise SystemExit('Invalid snapshot SHA')
    # Only exact paths already present in the saved snapshot, regular blobs only.
    blobs={}
    with subprocess.Popen(['git','-C',str(root),'cat-file','--batch'],stdin=subprocess.PIPE,stdout=subprocess.PIPE) as batch:
        for entry in git('ls-tree','-rlz',sha).split(b'\0'):
            if not entry:continue
            meta,name=entry.split(b'\t',1);mode,_,oid,size=meta.split()
            p=name.decode('utf8','replace')
            if not mode.startswith(b'100') or p not in frame['rows'] or not eligible(p) or not code(p) or int(size)>1000000:continue
            batch.stdin.write(oid+b'\n');batch.stdin.flush()
            n=int(batch.stdout.readline().split()[-1]);raw=batch.stdout.read(n);batch.stdout.read(1)
            blobs[p]=raw[:4096]
        batch.stdin.close()
    model=headers.profile(blobs,root_labels())
    d['headerProfile']=model[0];frame['headers']=headers.extract(blobs,model)
    write(facts,json.dumps(d,ensure_ascii=False));return d

def collect():
    goals,notes=docs()
    log=[line.split("\t",2) for line in txt("log","--first-parent","--format=%H%x09%cs%x09%s","HEAD").splitlines()]
    log.reverse()
    indices=sorted({round(i*(len(log)-1)/(opt.frames-1)) for i in range(opt.frames)})
    timeline=[log[i] for i in indices]
    recent=log[-min(opt.window,max(1,len(log)//2)):]
    changes={}
    for sha,day,title in recent:
        changes[sha]=[p for p in txt("diff-tree","--root","--no-commit-id","--no-renames","--diff-merges=first-parent","-r","--name-only","-z",sha).split("\0") if p and eligible(p)]
    # Match whole identifiers in titles or committed requirement paths.
    if goals:
        lookup={k.lower():k for k in goals if len(k)>1}
        token=re.compile(r"(?<![\w-])(?:"+"|".join(map(re.escape,sorted(lookup,key=len,reverse=True)))+r")(?![\w-])",re.I) if lookup else None
        for sha,day,title in recent:
            for key in set(token.findall(title) if token else []):
                g=goals[lookup[key.lower()]]
                g["commits"].append(sha);g["paths"].extend(changes[sha])
    if not goals:
        for sha,day,title in [x for x in timeline if x in recent]+[x for x in recent if re.search(r"^(?:feat|fix|add|implement|merge [a-z]+-\d+)",x[2],re.I)][-18:]+recent[-3:]:
            key=sha[:12]
            goals[key]=dict(id=key,title=title,kind="提交推断 · 需求未知",docs=[],commits=[sha],paths=changes[sha])
    for g in goals.values():g["paths"]=sorted(set(g["paths"]))
    # Non-interactive batch object reads. No checkout and no filters.
    batch=subprocess.Popen(["git","-C",str(root),"cat-file","--batch"],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
    frames=[];pool=set();cache={};entries=set()
    for sha,day,title in reversed(timeline):
        blobs={}
        for entry in git("ls-tree","-rlz",sha).split(b"\0"):
            if not entry:continue
            info,name=entry.split(b"\t",1)
            mode,typ,h,size=info.split()
            p=name.decode("utf8","replace")
            if mode.startswith(b"100") and eligible(p):blobs[p]=(h,int(size))
        sources=[p for p in blobs if code(p)] or list(blobs)
        sources.sort(key=lambda p:(bool(re.search(r"(^|/)(tests?|fixtures)/",p)),p))
        for p in sources:
            if len(pool)>=opt.files:break
            pool.add(p)
        rows={};links=[];rs={};heads={}
        included=pool.intersection(sources)
        for p in sorted(included):
            h,size=blobs[p]
            if size>1000000:rows[p]=None;continue
            if len(cache)>300:cache.clear()
            if h not in cache:
                batch.stdin.write(h+b"\n");batch.stdin.flush()
                n=int(batch.stdout.readline().split()[-1])
                raw=batch.stdout.read(n);batch.stdout.read(1)
                cache[h]=(None if b"\0" in raw else raw.count(b"\n")+int(bool(raw) and not raw.endswith(b"\n")),raw)
            lines,b=cache[h];rows[p]=lines
            if lines and code(p):heads[p]=b[:4096]
            if re.search(r"(^|/)(main|index|cli|app|__main__|server)\.\w+$",p):entries.add(p)
            links.extend([p,q,l] for q,l in edges(p,b,included))
            if p.endswith(".rs"):rs[p]=list(rust.scan(b))
        links.extend(rust.resolve(rs))
        if not frames:model=headers.profile(heads,root_labels())
        frames.append(dict(headers=headers.extract(heads,model),oids={p:blobs[p][0].decode() for p in included},sha=sha,date=day,title=title,rows=rows,total=len(sources),edges=links))
    batch.stdin.close();batch.wait()
    for g in goals.values():
        g["mentions"]=sorted(set(g.get("mentions",[])).intersection(pool))
        g["paths"]=sorted(set(g["paths"]+g["mentions"]))
    dsh.enrich(root,goals,log,changes,pool,txt,eligible)
    frames.reverse()
    before={}
    for i,t in enumerate(frames):
        t["index"]=indices[i]
        t["exits"]=transitions(frames[i-1],t) if i else {}
        after=t.pop("oids")
        t["delta"]=[("新增" if p not in before else "移出" if p not in after else "变化",p) for p in sorted(set(before)|set(after)) if before.get(p)!=after.get(p)]
        before=after
        freq=collections.Counter(p for sha,*_ in log[max(0,len(log)-len(recent)):indices[i]+1] for p in changes[sha] if p in t["rows"])
        # Reuse sampled first-parent changes. Do not issue extra Git commands.
        window=log[max(0,len(log)-len(recent),indices[i]-31):indices[i]+1]
        if window:
            work={}
            for age,(sha,*_) in enumerate(reversed(window)):
                for p in set(changes[sha]).intersection(t["rows"]):
                    work.setdefault(p,[0,age])[0]+=1
            t.update(work=work,workSpan=len(window))
        t["freq"]=dict(freq) if indices[i]>=len(log)-len(recent) else None
    history=[g for g in goals.values() if g["kind"].startswith("提交推断")]
    return dict(headerProfile=model[0],name=root.name,count=len(log),frames=frames,history=history,goals=[g for g in goals.values() if not g["kind"].startswith("提交推断")],entries=sorted(entries),notes=notes,
        recent=recent,shallow=txt("rev-parse","--is-shallow-repository").strip()=="true")

def skeleton(d):
    pool=sorted(set().union(*(f["rows"] for f in d["frames"])))
    count=collections.Counter(group(p) for p in pool)
    groups=[x for x,n in count.most_common(10)]
    if len(groups)<5 and len(pool)>1:
        groups=sorted(set(p.split("/")[0] if p.count("/")>1 else p for p in pool))[:10]
        labels={x:[p for p in pool if p==x or p.startswith(x+"/")] for x in groups}
    else:labels={x:[p for p in pool if group(p)==x] for x in groups}
    return {"blocks":[dict(id="b-"+slug(k)[:8],title=k,paths=paths,goals=[],basis="inferred",evidence=paths[:2],links=[]) for k,paths in labels.items()]}
if opt.headers_only:d=refresh_headers()
elif opt.render:d=cached
else:
    d=collect()
    if facts.exists() and cached["name"]!=d["name"]:raise SystemExit("Use a different output directory for this repository")
    ds=[g for g in d["goals"] if g["kind"].startswith("DSH")]
    if ds:
        print("DSH",len(ds),"title",sum(any(r["source"]=="Git" for r in g["proof"]) for g in ds),
              "metadata with sampled paths",sum("gap" not in g for g in ds),
              "any sampled path",sum(bool(set(g["paths"]).intersection(set().union(*(f["rows"] for f in d["frames"])))) for g in ds))
    write(facts,json.dumps(d,ensure_ascii=False))
    write(out/"candidates.yaml",yaml.safe_dump(skeleton(d),allow_unicode=True,sort_keys=False))
    write(out/"overview.txt","\n".join([d["name"],*d["notes"],*d["entries"][:25],*(g["id"]+" "+g["title"] for g in d["goals"][:30]),*(" ".join(i) for i in d["recent"][-10:])]))
if not opt.render and "headerProfile" in d:
    print("Header profile:",len(d["headerProfile"]["sample"]),"samples,",len(d["headerProfile"]["rules"]),"rules,",len(d["frames"][-1]["headers"]),"latest descriptions")
    write(out/"header-profile.json",json.dumps(d["headerProfile"],ensure_ascii=False,indent=2))
custom=out/"mainline.yaml"
layout=yamlfile(custom if custom.exists() else out/"candidates.yaml")
blocks=layout.get("blocks",[])
districts=layout.get("districts",[])
if not isinstance(districts,list) or not all(isinstance(v,str) and v.endswith("/") for v in districts):
    raise SystemExit("districts must be a list of directory prefixes ending in /")
d["districts"]=sorted(set(districts),key=lambda s:(-len(s),s))
city_plan=layout.get("city_plan",{})
if not isinstance(city_plan,dict) or len(city_plan)>11:
    raise SystemExit("city_plan must map up to 11 directory names to layout entries")
for district,entry in city_plan.items():
    if (not isinstance(district,str) or not district.strip() or not isinstance(entry,dict)
            or entry.get("role") not in ("core","support","peripheral")
            or entry.get("island","auto") not in ("center","west","east","auto")
            or not isinstance(entry.get("reason"),str) or not entry["reason"].strip()
            or not isinstance(entry.get("evidence"),list) or not entry["evidence"]
            or not all(isinstance(ref,str) and ref.strip() for ref in entry["evidence"])):
        raise SystemExit("Each city_plan entry needs a directory, role, reason and evidence list. Island is optional.")
d["cityPlan"]=city_plan
# A snapshot anchors when a record was available, independently of its defect status.
snapshots={f["sha"]:i for i,f in enumerate(d["frames"])}
def defect_rows(key,with_id):
    entries=layout.get(key,[])
    if not isinstance(entries,list):raise SystemExit(f"{key} must be a list")
    rows=[]
    seen=set()
    for entry in entries:
        fields=("path","snapshot","evidence",*(("id",) if with_id else ()))
        if not isinstance(entry,dict) or any(not isinstance(entry.get(k),str) or not entry[k].strip() for k in fields):
            raise SystemExit(f"{key} entries require "+", ".join(fields))
        p,sha=entry["path"],entry["snapshot"]
        if sha not in snapshots or p not in d["frames"][snapshots[sha]]["rows"]:
            raise SystemExit(f"{key}: path must exist in the specified sampled snapshot: {p}")
        identity=(p,entry.get("id",sha))
        if identity in seen:raise SystemExit(f"{key}: duplicate entry for {p}")
        seen.add(identity)
        rows.append({**{k:entry[k] for k in fields},"at":snapshots[sha]})
    return rows
d["defects"]=defect_rows("defects",True)
d["defectReviews"]=defect_rows("defect_reviews",False)
# Reclassify older caches in memory. No edits to source facts or user ledgers.
def structured(g):
    k=str(g.get("id",""))
    if not k or re.fullmatch(r"[a-fA-F0-9]{7,64}",k):return False
    return any((g["kind"].startswith("DSH") and p.startswith(".dsh-graph/")) or
               (g["kind"].startswith("OpenSpec") and p.startswith("openspec/")) for p in g.get("docs",[]))
d.setdefault("history",[]).extend(g for g in d["goals"] if not structured(g))
d["goals"]=[g for g in d["goals"] if structured(g)]
for req in layout.get("requirements",[]) or []:
    key=str(req.get("id",""))
    title=req.get("title");sources=req.get("evidence");ps=req.get("paths",[])
    if not (re.fullmatch(r"req-[a-z][a-z0-9-]*",key) and not re.fullmatch("req-[a-f0-9]{7,64}",key)
            and isinstance(title,str) and title.strip() and not re.fullmatch("[a-fA-F0-9]{7,64}",title.strip())
            and isinstance(sources,list) and sources and isinstance(ps,list)
            and all(isinstance(x,str) and x.strip() for x in sources+ps)):
        raise SystemExit("Inferred requirements need a semantic req- ID, title and evidence list")
    d["goals"].append(dict(id=key,title=title,kind="归纳需求 · 推断待核",docs=sources,paths=ps,commits=[],
                          proof=[dict(label="推断待核",source="mainline.yaml · "+key,paths=ps,rank=1,at=None)]))
allids=[str(x["id"]) for x in blocks+d["goals"]]
if len(set(allids))!=len(allids):raise SystemExit("Duplicate block or Goal ID")
if opt.ledger is not None:
    if opt.ledger not in allids:raise SystemExit("Unknown ID. Inspect overview.txt / facts.json / mainline.yaml")
    folder=out/"ledgers";folder.mkdir(exist_ok=True)
    dest=folder/(slug(opt.ledger)+".yaml")
    if dest.is_symlink():raise SystemExit("Linked ledger")
    if not dest.exists():
        with dest.open("x",encoding="utf8") as stream:
            stream.write("id: "+json.dumps(opt.ledger,ensure_ascii=False)+"\n"+(base/"references"/"ledger.yaml").read_text(encoding="utf8"))
    print(dest)
books={}
for p in sorted((out/"ledgers").glob("*.yaml")):
    if p.is_symlink():raise SystemExit("Linked ledger")
    item=yamlfile(p)
    if not item:continue
    key=str(item["id"])
    if key in books:raise SystemExit("Duplicate ledger "+key)
    if item.get("extras") is not None and (not isinstance(item["extras"],list) or not all(isinstance(x,dict) for x in item["extras"])):raise SystemExit("extras must be null or a list of mappings: "+p.name)
    if key in allids:books[key]=item
    else:print("Retained unmatched ledger:",key)
pool=sorted(set().union(*(f["rows"] for f in d["frames"])))
used=set()
for b in blocks:
    b["id"]=str(b["id"])
    if not isinstance(b.get("title"),str) or not isinstance(b.get("paths"),list) or not all(isinstance(q,str) for q in b["paths"]):raise SystemExit("paths must be a list")
    b["files"]=[p for p in pool if any(p==q or q.endswith("/") and p.startswith(q) for q in b["paths"])]
    used.update(b["files"])
    if not b["files"]:print("No sampled match:",b["id"])
    for g in d["goals"]:
        if g["id"] in map(str,b.get("goals",[])):g.setdefault("blocks",[]).append(b["id"])
d.update(blocks=blocks,books=books,custom=custom.exists(),missing=len(pool)-len(used))
# Render-only metadata. Never embed local roots, credentials, custom hosts or URL parameters.
def verified_origin(repo,sha):
    if not re.fullmatch(r'[0-9a-f]{40}|[0-9a-f]{64}',sha):return None
    try:
        if Path(txt('rev-parse','--show-toplevel').strip()).resolve()!=repo:return None
        if txt('rev-parse','--verify','HEAD').strip()!=sha:return None
        url=txt('config','--local','--get','remote.origin.url').strip()
    except (OSError,subprocess.CalledProcessError):return None
    match=re.fullmatch(r'(?:(?:https://|ssh://git@)(github\.com|gitlab\.com)/|git@(github\.com|gitlab\.com):)([A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)+)/?',url)
    if not match:return None
    host,path=match[1] or match[2],match[3]
    parts=path.removesuffix('.git').split('/')
    if host=='github.com' and len(parts)!=2 or any(p in ('','.','..') for p in parts):return None
    return 'https://'+host+'/'+'/'.join(parts)
d.pop('verifiedWeb',None)
if not opt.no_web and d['frames'] and (root/'.git').exists():
    web=verified_origin(root,d['frames'][-1]['sha'])
    if web:d['verifiedWeb']=web

assets=base/"assets"
html=(assets/"page.html").read_text(encoding="utf8").replace("/*STYLE*/",(assets/"style.css").read_text(encoding="utf8")).replace("/*JS*/",(assets/"map.js").read_text(encoding="utf8"))
write(out/"atlas.html",html.replace("/*DATA*/",json.dumps(d,ensure_ascii=True,default=str).replace("<",r"\u003c")))
print(out/"atlas.html",len(d["frames"]),"frames",len(pool),"paths",len(blocks),"blocks",len(d["goals"]),"goals",len(books),"ledgers")
