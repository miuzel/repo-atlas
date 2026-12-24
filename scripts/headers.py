"""Learn bounded module-header conventions from actual Git blobs. Never evaluate source."""
from collections import Counter, defaultdict
from pathlib import PurePosixPath
import re

KNOWN={'purpose','description','summary','brief','fileoverview','overview','responsibility','用途','说明','文件说明','职责','功能','模块说明','功能描述','作用','描述','文件职责'}
REJECT=re.compile(r'copyright|licen[cs]e|spdx|all rights reserved|permission is hereby|redistribution|warranty|generated|do not edit|auto[- ]?gen|版权所有|许可协议|自动生成|禁止编辑|https?://|\b(password|secret|token|api[_-]?key)\b|@author|^todo\b',re.I)
FIELD=re.compile(r'^\s*(?:@|\\)?([\w.\-\u4e00-\u9fff]{1,28})\s*([:：=|]|->|—)\s*(.*)$')
TAG=re.compile(r'^[@\\](\w+)\s+(.+)')
def prefix(p,b):
    if b'\0' in b[:4096]:return None
    s=b[:4096].decode('utf-8-sig','replace').replace('\r','').lstrip()
    for _ in range(2):
        if re.match(r'#!|#.*?coding[=:]',s):s=s.partition('\n')[2].lstrip()
    if p.endswith('.py'):s=re.sub(r'^[ru](?="""|\x27\x27\x27)','',s,flags=re.I)
    for start,end in [('<!--','-->'),('/**','*/'),('/*','*/'),('"""','"""'),("'"*3,"'"*3)]:
        if s.startswith(start):
            body,sep,_=s[len(start):].partition(end)
            if not sep:return None
            return start,[l.strip().lstrip('*').strip() for l in body.splitlines()[:24]]
    for mark in ('//!','///','//','#','--',';','%'):
        if not s.startswith(mark):continue
        lines=[]
        for l in s.splitlines()[:24]:
            if not l.strip().startswith(mark):break
            lines.append(l.strip()[len(mark):].strip())
        return mark,lines

def candidates(p,b,labels):
    parsed=prefix(p,b)
    if not parsed:return []
    mark,lines=parsed
    lang=PurePosixPath(p).suffix.lower()
    out=[]
    for l in lines:
        m=FIELD.match(l) or TAG.match(l)
        if m and m[1].lower() in labels:
            val=m[m.lastindex].strip()
            if val and not REJECT.search(val):out.append(((lang,mark,m[1].lower(),m[2] if m.lastindex==3 else ' '),val))
    if out:return out
    if mark not in ('//!','/**','<!--','"""',"'"*3) or REJECT.search(' '.join(lines)):return []
    if mark in ('"""',"'"*3) and lang!='.py':return []
    if mark=='<!--' and lang not in ('.html','.vue','.svelte'):return []
    if mark=='/**' and not re.search(r'\.[cm]?[jt]sx?$',p):return []
    text=[]
    for l in lines:
        if not l and text or l.startswith(('@','#','```')):break
        if l:text.append(l)
    val=' '.join(text)
    if val and not FIELD.match(val) and not re.match(r'^(?:eslint|prettier|webpack|#|@|!)',val,re.I):
        return [((lang,mark,'',''),val)]
    return []

def profile(blobs,extra):
    # Interleave different language/directory buckets. No repository-supplied regex.
    labels=KNOWN|{v.strip().lower() for v in extra if isinstance(v,str) and len(v)<=28}
    groups=defaultdict(list)
    for p in sorted(blobs):groups[(PurePosixPath(p).suffix,str(PurePosixPath(p).parent))].append(p)
    order=sorted(groups,key=lambda k:(len(groups[k]),k),reverse=True)
    selected=[]
    for round_no in range(6):
        seen=set()
        for k in order:
            if len(selected)>=72:break
            if round_no==0 and k[0] in seen:continue
            seen.add(k[0])
            if round_no<len(groups[k]):selected.append(groups[k][round_no])
    # Include first representatives of remaining directories.
    selected=list(dict.fromkeys(selected+[groups[k][0] for k in order]))[:72]
    count=Counter();examples={}
    for p in selected:
        for key,value in candidates(p,blobs[p],labels):
            if good(value):count[key]+=1;examples.setdefault(key,p)
    rules=[dict(ext=k[0],boundary=k[1],field=k[2],separator=k[3],hits=n,example=examples[k]) for k,n in count.most_common()]
    return dict(sample=selected,rules=rules),labels,count

def good(value):
    return len(value)>=4 and value.count('�')==0 and not REJECT.search(value) and not re.search(r'[\x00-\x08\x0b-\x1f]',value)

def extract(blobs,model):
    _,labels,count=model
    result={}
    for p,raw in blobs.items():
        options=[(count[k],v) for k,v in candidates(p,raw,labels) if good(v) and (count[k] or not k[2] or k[2] in KNOWN)]
        if options:
            v=max(options,key=lambda x:x[0])[1]
            result[p]=v[:180]+('…' if len(v)>180 else '')
    return result
