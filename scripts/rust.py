"""Conservative file module resolution per sampled tree. No cargo execution."""
import re
import posixpath as path

def scan(data):
    # Keep line numbers. Skip inline modules, macros and function bodies.
    s=data.decode('utf8','replace')
    def blank(m):return re.sub(r'[^\n]',' ',m[0])
    s=re.sub(r'//[^\n]*|/\*.*?\*/|r(#+)".*?"\1|"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])\'',blank,s,flags=re.S)
    depth=0
    for m in re.finditer(r'\bmod\s+(\w+)\s*;|\buse\s+([\w\s:,{}*]+);|[{}]',s):
        if m[0]=='{':depth+=1
        elif m[0]=='}':depth=max(0,depth-1)
        elif not depth:
            line=s.count('\n',0,m.start())+1
            if m[1]:
                if not re.search(r'#\[\s*path\s*=[^\]]*\]\s*(?:pub\s*)?$',s[:m.start()]):yield 'mod',(m[1],),line
                continue
            parts=[];stack=[]
            for x in re.findall(r'\w+|[{},]',re.sub(r'\bas\s+\w+','',m[2]))+[',']:
                if x=='{':stack.append(parts);parts=[]
                elif x in ',}':
                    if parts:yield 'use',tuple(sum(stack,[])+parts),line
                    parts=[]
                    if x=='}' and stack:stack.pop()
                else:parts.append(x)

def resolve(records):
    found={}
    for root in sorted(records):
        if path.basename(root) not in ('lib.rs','main.rs'):continue
        tree={():root};queue=[()]
        for addr in queue:
            p=tree[addr]
            for kind,n,l in records[p]:
                if kind!='mod':continue
                stem=path.join(path.dirname(root),*(addr+n))
                targets=[f for f in (stem+'.rs',stem+'/mod.rs') if f in records]
                if len(targets)!=1 or addr+n in tree:continue
                tree[addr+n]=targets[0];queue.append(addr+n)
                found.setdefault((p,targets[0]),l)
        for addr,p in tree.items():
            for kind,n,l in records[p]:
                if kind!='use' or not n or n[0] not in ('crate','self','super'):continue
                cur=() if n[0]=='crate' else addr
                if n[0]!='super':n=n[1:]
                while n and n[0]=='super' and cur:cur=cur[:-1];n=n[1:]
                if n and n[0]=='super':continue
                for part in n:
                    if cur+(part,) not in tree:break
                    cur+=(part,)
                q=tree[cur]
                if q!=p:found.setdefault((p,q),l)
    return [[p,q,l] for (p,q),l in found.items()]
