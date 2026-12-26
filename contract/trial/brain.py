"""Throwaway, contract 0.7. Not product code."""
import copy, hashlib, json, os, sqlite3, time
from jsonschema import Draft202012Validator as V
HERE=os.path.dirname(os.path.abspath(__file__)); S=json.load(open(HERE+"/../plan.schema.json")); LOOSE=V({**S,"required":["v","id"]}); VER=S["properties"]["v"]["const"]
mark=lambda x: hashlib.sha256(json.dumps(x,sort_keys=True).encode()).hexdigest()[:10]
class First(Exception): pass
class Known(Exception): pass
class No(Exception): pass
def no(f,s,i="read it again"): raise No({"field":f,"says":s,"instead":i})
T={"type":"string","minLength":1}; N={"type":"integer","minimum":0}; YES={"const":True}
def shape(req,**p): return {"type":"object","additionalProperties":False,"required":req,"properties":p}
LINE={"type":"string","pattern":"^line/[0-9]+$"}
ARGS={"list":shape([]),"read":shape([]),"take":shape([]),"approve":shape(["saw"],saw=T),"todo":shape([],wait={"type":"number","minimum":0,"maximum":3600},mark=T),
 "write":shape(["rev"],rev=N,set={"type":"object"},remove={"type":"array","items":T}),
 "send":shape(["rev"],rev=N,handled={"type":"array","items":shape(["n","did","how"],n=N,did={"enum":["done","not"]},how=T)}),
 "say":{"oneOf":[shape(["on","choose","saw"],on=T,choose=T,saw=T),shape(["on","words"],on=T,words=T),shape(["on","taken","saw"],on={"const":"small"},taken=YES,saw=T),shape(["on","taken"],on=LINE,taken=YES)]},"drop":shape([]),"search":shape(["words"],words={"type":"string","pattern":"\\S"}),
 "report":{"oneOf":[shape(["rev","step","state","text"],rev=N,step=T,state={"enum":["built","stuck","otherwise"]},text=T),shape(["rev","promise","state","text"],rev=N,promise=T,state={"enum":["kept","not"]},text=T)]}}
NEEDS={"list":"read","read":"read","todo":"read","search":"search","write":"write","send":"write","take":"write","report":"write","say":"answer","approve":"approve","drop":"approve"}   # the one table of who may what
CAN=set(NEEDS.values())
ASK=shape(["v","id","do"],v={"const":VER},id=T,do={"enum":list(NEEDS)},project=T,plan=S["properties"]["id"],args={"type":"object"})
class Sql:
    def __init__(s,f): s.c=sqlite3.connect(f,isolation_level=None,timeout=20); s.c.execute("create table if not exists r(project,plan,n int,rec,who,ask,what,answer,at,unique(project,plan,n),unique(who,ask))")
    def find(s,who,ask): return s.c.execute("select what,answer from r where who=? and ask=?",(who,ask)).fetchone()
    def add(s,who,ask,what,answer,pj,p,rec,base):
        s.c.execute("begin immediate")
        try:
            if k:=s.find(who,ask): raise Known(k)
            if s.c.execute("select coalesce(max(n),0) from r where project=? and plan=?",(pj,p)).fetchone()[0]!=base: raise First
            s.c.execute("insert into r values(?,?,?,?,?,?,?,?,?)",(pj,p,base+1,json.dumps(rec),who,ask,what,json.dumps(answer),time.time())); s.c.execute("commit")
        except BaseException: s.c.execute("rollback"); raise
    def get(s,pj,p):
        r=s.c.execute("select n,rec from r where project=? and plan=? order by n desc limit 1",(pj,p)).fetchone(); return (r[0],json.loads(r[1])) if r else (0,None)
    def list(s,pj): return [s.get(pj,p) for (p,) in s.c.execute("select distinct plan from r where project=? order by plan",(pj,)).fetchall()]
KEYED=("steps","decisions","small","contract","promises"); NEED=("title","about","why","today","contract","steps","promises","build")
def find(pl,h,k): return next((x for x in pl.get(h,[]) if x["key"]==k),None)
def small_mark(r): return mark([r["plan"].get("small",[]),r["plan"].get("nothing_small"),r["gone"]])
def dec_mark(d): return mark({k:v for k,v in d.items() if k not in("pick","because","unless")})
def marks(r): return {"small":small_mark(r),**{"decisions/"+d["key"]:dec_mark(d) for d in r["plan"].get("decisions",[])}}
def view(r): return mark([r[k] for k in("rev","state","plan","lines","gone","chosen","small_taken")])
def choice(r,d):
    c=r["chosen"].get(d["key"]); return c["choose"] if c and c["saw"]==dec_mark(d) else None
def other(r): return [d for d in r["plan"].get("decisions",[]) if (c:=choice(r,d)) and c!=d["pick"]]
def lines(r,by): return [l for l in r["lines"] if l["by"]==by and not l["closed"]]
def missing(pl):
    m=[f for f in NEED if not pl.get(f)]; ks=[x["key"] for x in pl.get("steps",[])]
    if not pl.get("small") and not pl.get("nothing_small"): m.append("small, or nothing_small in words")
    m+=[f"{x['key']} depends on {d}, which isn't there" for x in pl.get("steps",[]) for d in x.get("depends_on",[]) if d not in ks]
    return m+[f"promise {x['key']} is kept by {x['step']}, which isn't there" for x in pl.get("promises",[]) if x["step"] not in ks]
def hold(r): return [{"choose":d["key"]} for d in r["plan"].get("decisions",[]) if not choice(r,d)]+([{"take":"small"}] if r["small_taken"]!=small_mark(r) else [])+[{"line":l["n"],"on":l["on"],"words":l["words"]} for l in lines(r,"agent")]
def left(r): return [x["key"] for x in r["plan"]["steps"] if r["reports"].get("steps/"+x["key"])!="built"]
def unkept(r): return [x["key"] for x in r["plan"]["promises"] if r["reports"].get("promises/"+x["key"])!="kept"]
def place(r): return "done" if r["state"]=="approved" and not left(r) and not unkept(r) and not lines(r,"agent") else r["state"]
def for_agent(r): return [{"line":l["n"],"on":l["on"],"words":l["words"]} for l in lines(r,"owner")]+[{"write it for":choice(r,d),"decision":d["key"],"now":d["pick"]} for d in other(r)]
def todo(r,who):
    p=place(r)
    if p in("dropped","done"): return []
    can=who["can"]
    if "write" not in can:
        if p=="with the owner" and (h:=hold(r)): return h if "answer" in can else []
        if p=="with the owner": return [] if for_agent(r) or "approve" not in can else [{"approve":r["rev"],"answers":[l["n"] for l in r["lines"] if l.get("at",-1)>=((r["approved"] or {}).get("rev",0))]}]
        return [x for x in hold(r) if "line" in x] if "answer" in can else []
    if r["has"]!=who["session"]: return [{"with another window":r["has"]}]
    o=for_agent(r); w=[l["on"] for l in lines(r,"agent")]
    if p=="writing": o.append({"write and send":r["rev"]})
    if p=="approved":
        if left(r): o.append({"rev":r["rev"],"build":[k for k in left(r) if "steps/"+k not in w],"waits for the owner":[k for k in left(r) if "steps/"+k in w]})
        elif unkept(r): o.append({"rev":r["rev"],"have a clean agent compare the code with":unkept(r)})
    return o
def changed(r):
    if not r["approved"]: return []
    f=lambda pl: {(k+"/"+x["key"] if k in KEYED else k):x for k,v in pl.items() for x in (v if k in KEYED else [v])}; o,q=f(r["approved"]["plan"]),f(r["plan"]); return sorted(k for k in {*o,*q} if o.get(k)!=q.get(k))
def line(r,by,on,words): r["lines"].append({"n":len(r["lines"])+1,"by":by,"on":on,"closed":False,"words":words,"rev":r["rev"]}); return len(r["lines"])
def search(rs,words):
    ws=words.lower().split(); out=[]
    for r in rs:
        ts=[(k+"/"+x["key"] if k in KEYED else k,x) for k,v in r["plan"].items() if k not in("v","id") for x in (v if k in KEYED else [v])]+[(f"line/{l['n']}",[l["words"],l.get("how","")]) for l in r["lines"]]
        for at,x in ts:
            t=" ".join(leaves(x))
            if all(w in t.lower() for w in ws): out.append({"plan":r["plan"]["id"],"title":r["plan"].get("title"),"place":place(r),"at":at,"text":t[:200]})
    return out
def leaves(x): return [x] if isinstance(x,str) else [y for v in (x.values() if isinstance(x,dict) else x if isinstance(x,list) else []) for y in leaves(v)]
class Brain:
    def __init__(s,store,bell=lambda *a:None): s.s,s.bell=store,bell
    def handle(s,who,ask):
        i=ask.get("id") if isinstance(ask,dict) else None; w=who["name"]+"/"+who.get("session","")
        try:
            try: json.dumps(ask,ensure_ascii=False,allow_nan=False).encode()
            except (ValueError,TypeError): i=None; no("ask","not valid text","send valid UTF-8 JSON")
            if len(json.dumps(ask))>1_000_000: no("ask","too large","a smaller plan")
            for e in V(ASK).iter_errors(ask): no("/".join(map(str,e.path)) or "ask",e.message[:120],"see the contract")
            a=ask.get("args",{}); do=ask["do"]; all_=who["can"]          # the one table: connection, project, capabilities
            if do=="list" and "project" not in ask: return {"id":i,"ok":True,"projects":{p:sorted(c) for p,c in all_.items() if c}}
            if "project" not in ask: no("project","which project","list, without a project")
            if not all_.get(ask["project"]): no("project","there is no such project here","the owner adds it, or list without a project")
            who={**who,"can":all_[ask["project"]],"table":all_}
            if set(who["can"])-CAN or "write" in who["can"] and {"answer","approve"}&set(who["can"]): no("connection","whoever writes doesn't also decide","two connections")
            if NEEDS[do] not in who["can"]: no("do",f"this connection may not {NEEDS[do]}","the owner can add it")
            if (NEEDS[do]=="write" or do=="todo" and "write" in who["can"]) and not who.get("session"): no("connection","no window name","name the window")
            for e in V(ARGS[do]).iter_errors(a): no("args/"+"/".join(map(str,e.path)),e.message[:120],"see the contract")
            if do not in("list","todo","search") and not ask.get("plan"): no("plan","which plan","list")
            sig=mark([do,ask["project"],ask.get("plan"),a]); same=lambda k: json.loads(k[1]) if k[0]==sig else no("id","this id was another ask","a new id")
            if k:=s.s.find(w,i): return same(k)
            for _ in range(200):
                try: return s._do(who,w,ask,a,sig)
                except First: time.sleep(.005)
                except Known as e: return same(e.args[0])
            no("ask","too many at once","the same ask again")
        except RecursionError: return {"id":i if isinstance(i,str) and len(i)<200 else None,"ok":False,"why":{"field":"ask","says":"too deep","instead":"a smaller plan"}}
        except sqlite3.OperationalError: return {"id":i,"ok":False,"why":{"field":"store","says":"it is busy","instead":"the same ask again"}}
        except No as e: return {"id":i,"ok":False,"why":e.args[0]}
    def _do(s,who,w,ask,a,sig):
        do,pj,p=ask["do"],ask["project"],ask.get("plan"); ok=lambda **k:{"id":ask["id"],"ok":True,**k}; me=who.get("session")
        if do=="list": return ok(result=[{"plan":r["plan"]["id"],"title":r["plan"].get("title"),"place":place(r),"has":r["has"]} for _,r in s.s.list(pj)],can=sorted(who["can"]))
        if do=="search": f=search([r for _,r in s.s.list(pj)],a["words"]); return ok(result=f[:50],more=len(f)>50)
        if do=="todo":
            end=time.time()+a.get("wait",0)
            while True:
                if "read" not in who["table"].get(pj,[]): no("project","there is no such project here","the owner adds it, or list without a project")
                ns=s.s.list(pj); rs=[r for _,r in ns]; res=[{"plan":r["plan"]["id"],"what":x} for r in rs if (x:=todo(r,who))]; pls={r["plan"]["id"]:place(r) for r in rs}; m=mark([[n,r["plan"]["id"]] for n,r in ns])
                if "wait" not in a or m!=a.get("mark") or time.time()>=end: return ok(result=res,places=pls,mark=m)
                time.sleep(.05)
        n,r=s.s.get(pj,p)
        if not r:
            if do!="write": no("plan","there is no such plan","list")
            r={"plan":{"v":VER,"id":p},"rev":0,"state":"writing","has":me,"lines":[],"gone":[],"chosen":{},"small_taken":None,"approved":None,"reports":{},"told":[]}
        if do=="read": return ok(result={**r,"view":view(r),"marks":marks(r),"place":place(r),"changed":changed(r)})
        if r["state"]=="dropped": no("plan","the owner dropped it","write a new plan")
        r=copy.deepcopy(r); pl=r["plan"]; new={}
        if do in("write","send","report") and r["has"]!=me: no("plan","another window has it: "+r["has"],"take, if the user wants that, or another id for another plan")
        if do in("write","send") and a["rev"]!=r["rev"]: no("rev",f"the newest is {r['rev']}")
        if do=="take": r["has"]=me
        if do=="write":
            if not a.get("set") and not a.get("remove"): no("args","nothing to write","set or remove")
            for k,v in a.get("set",{}).items():
                h,_,key=k.partition("/")
                if h in KEYED:
                    if not key or not isinstance(v,dict): no(k,"written one by one",h+"/<key>")
                    l=pl.setdefault(h,[]); i=next((i for i,x in enumerate(l) if x["key"]==key),None); v={**v,"key":key}
                    if i is None: l.append(v)
                    else: l[i]=v
                elif key or h in("","id","v"): no(k,"not yours to set","see the schema")
                else: pl[h]=v
            for k in a.get("remove",[]):
                h,_,key=k.partition("/"); old=find(pl,h,key) if h in KEYED else None
                if old:
                    if h=="decisions": c=r["chosen"].pop(key,None); r["gone"].append({"was":c["question"] if c else old["question"],"you said":c and c["choose"]})
                    if h in("small","promises"): r["gone"].append({"was":old["about"]})
                    pl[h]=[x for x in pl[h] if x["key"]!=key]
                elif not key and h in pl and h not in(*KEYED,"id","v","title","about"): pl.pop(h)
                else: no(k,"can't be removed")
            for e in sorted(LOOSE.iter_errors(pl),key=str): no("/".join(map(str,e.path)),e.message[:140],"see the schema")
            for d in pl.get("decisions",[]):
                names=[x["name"] for x in d["answers"]]
                if len(set(names))!=len(names) or d["pick"] not in names: no("decisions/"+d["key"],"each answer has its own name, and pick is one of them")
            ks={x["key"]:x.get("depends_on",[]) for x in pl.get("steps",[])}
            seen=set()
            def walk(k,b):
                if k in seen and k not in b: return
                seen.add(k)
                if k in b: no("steps","a circle: "+" > ".join(b+[k]),"take one out")
                for d in ks.get(k,[]): walk(d,b+[k])
            for k in ks: walk(k,[])
            r["rev"]+=1; r["state"]="writing"; new["rev"]=r["rev"]
        if do=="send":
            if m:=missing(pl): no("plan","missing: "+", ".join(m),"write them")
            if o:=other(r): no("plan","; ".join(f"{d['key']}: the owner chose {choice(r,d)}, and it is written for {d['pick']}" for d in o),"write it for that and set pick, or ask anew")
            by={l["n"]:l for l in lines(r,"owner")}
            for h in a.get("handled",[]):
                if h["n"] not in by: no("handled",f"line {h['n']} isn't open","todo")
                l=by.pop(h["n"]); l["closed"]=True; l["did"],l["how"],l["at"]=h["did"],h["how"],r["rev"]
                if h["did"]=="not": line(r,"agent",l["on"],f"Not done, your line {l['n']}: {h['how']}")
            if by: no("handled","not handled yet: "+", ".join(map(str,by)),"say how, for each")
            if r["state"]=="approved": no("plan","it is approved","build, or write a change")
            r["state"]="with the owner"
        if do=="say":
            on=a.get("on","plan"); its=next((l for l in lines(r,"agent") if on==f"line/{l['n']}"),None); opens=False
            if "saw" in a and a["saw"]!=marks(r).get(on): no("saw","it was written anew meanwhile")
            if "choose" in a:
                d=find(pl,"decisions",on[10:])
                if not d or a["choose"] not in [x["name"] for x in d["answers"]]: no("choose","no such answer","a name, or words")
                if choice(r,d)!=a["choose"]: r["chosen"][d["key"]]={"choose":a["choose"],"saw":a["saw"],"question":d["question"],"by":who["name"],"rev":r["rev"]}; opens=True
            elif "words" in a:
                if its: its["closed"]=True
                new["n"]=line(r,"owner",on,a["words"]); opens=True
            elif on=="small": r["gone"]=[]; r["small_taken"]=small_mark(r)
            elif its: its["closed"]=True
            else: no("on","no open line of the agent has that number")
            if opens and r["state"]=="approved": r["state"]="with the owner"
        if do=="drop": r["state"]="dropped"
        if do=="approve":
            if a["saw"]!=view(r): no("saw","something is new since you looked")
            if r["state"]!="with the owner": no("plan","it is "+place(r),"-")
            if h:=hold(r)+for_agent(r): no("plan","still open: "+json.dumps(h,ensure_ascii=False),"-")
            r["reports"]={}; r["state"]="approved"; r["rev"]+=1; new["rev"]=r["rev"]
            r["approved"]={"rev":r["rev"],"by":who["name"],"plan":copy.deepcopy(pl),"answers":{d["key"]:choice(r,d) for d in pl.get("decisions",[])}}
        if do=="report":
            if r["state"]!="approved" or r["approved"]["rev"]!=a["rev"]: no("rev","that isn't approved now: it is "+place(r),"todo")
            h="steps" if "step" in a else "promises"; k=a.get("step") or a["promise"]; x=find(pl,h,k); st=a["state"]
            if not x: no(h,"not in the approved plan")
            if h=="promises" and left(r): no("promise","not all is built: "+", ".join(left(r)),"build")
            if h=="steps": r["reports"]={q:v for q,v in r["reports"].items() if q.startswith("steps/")}
            if st=="not": r["reports"].pop("steps/"+x["step"],None)
            r["reports"][h+"/"+k]="built" if st=="otherwise" else st
            if st in("stuck","otherwise","not"): line(r,"agent",h+"/"+k,st+": "+a["text"])
            r["told"].append({**a,"by":w})
        ans=ok(**new); s.s.add(w,ask["id"],sig,ans,pj,p,r,n); s.bell(pj,p); return ans
