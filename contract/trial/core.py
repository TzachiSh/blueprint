"""Throwaway, contract 0.9. Not product code. The parts, one after another: the contract, the plan, the table, what each ask does, a store, the way in."""
import copy,hashlib,itertools,json,os,re,secrets,sqlite3,time
from jsonschema import Draft202012Validator as V

# What contract/ gives in code: shapes, limits and the refusal. In Rust: generated types.
S=json.load(open(os.path.dirname(os.path.abspath(__file__))+"/../plan.schema.json")); LOOSE=V({**S,"required":["v","id"]}); VER=S["properties"]["v"]["const"]
class No(Exception): pass
ERRORS=json.load(open(os.path.dirname(os.path.abspath(__file__))+"/../errors.json"))
def shown(x,of=None):      # a fact in a sentence. `{open.line}` is the `line` of each one in `open`
    if of: x=[y[of] for y in x]
    if not isinstance(x,list): return str(x)
    return ", ".join(map(str,x)) if all(isinstance(y,int) for y in x) else " or ".join(", ".join(map(json.dumps,x)).rsplit(", ",1))
def error(code,f,**facts):      # as a program reads it. What the owner reads instead, only the real core knows
    e=ERRORS[code]; s,i=[re.sub(r"\{(\w+)(?:\.(\w+))?\}",lambda m: shown(facts[m[1]],m[2]),e[x]) for x in("says","instead")]; d={k:v for k,v in facts.items() if k in e.get("details",{})}
    return {"code":code,"field":f,"says":s,"instead":i,**({"details":d} if d else {})}
def no(code,f,**facts): raise No(error(code,f,**facts))
def later(f,s,i="read it again"): raise No({"code":"later","field":f,"says":s,"instead":i})      # what the real core can't do yet: its codes come into the list with it
# What somebody wrote comes back only when it has the form of a version, a field's name or a key. Anything else may be a password.
is_name=lambda x: bool(re.fullmatch("[a-z_]{1,40}",x)); is_key=lambda x: bool(re.fullmatch("[a-z0-9-]{1,64}(/[a-z0-9-]{1,64})?",x))
theirs=lambda v: "none" if v is None else str(v) if re.fullmatch(r"\d{1,3}(\.\d{1,3}){0,2}",str(v)) else "something else"
def place(k): f,_,key=k.partition("/"); return k if is_name(f) and is_key(key) else f if is_name(f) else "args/set"
def named(q): return list(itertools.takewhile(lambda x: is_name(str(x)) or is_key(str(x)),q))
def misfit(es,at=lambda p: p):      # what doesn't fit a schema: an error for each fault
    out=[]
    for e in es:
        k,v,q=e.validator,e.validator_value,named(at(list(e.path))); one=lambda code,f=q,**facts: out.append(error(code,"/".join(map(str,f)) or "ask",**facts))
        if "propertyNames" in e.schema_path: one("wrong_key")
        elif k=="required": [one("field_missing",[*q,x]) for x in v if x not in e.instance and e.message.startswith(repr(x))]
        elif k=="additionalProperties": [one("field_unknown",[*q,x] if is_name(x) else q) for x in sorted(set(e.instance)-set(e.schema.get("properties",{})))]
        elif k in("enum","const"): one("not_one_of",allowed=v if k=="enum" else [v])
        elif k=="type": one("wrong_type",type=v if isinstance(v,list) else [v])
        elif k in("minLength","minItems","minProperties") or k=="pattern" and v=="\\S": one("empty")
        elif k=="pattern": one("wrong_pattern",pattern=v)
        elif k=="maxLength": one("too_long",most=v)
        elif k=="minimum": one("too_small",least=v)
        elif k=="maximum": one("too_big",most=v)
        else: one("misfit")
    return out
def together(es):      # all as one, like the real core: `code`, `field` and `details` of the first
    if not es: return
    f=len({x["field"] for x in es})>1; raise No({**es[0],"says":"; ".join(f"{x['field']}: {x['says']}" if f else x["says"] for x in es[:20]),"instead":". ".join(dict.fromkeys(x["instead"] for x in es[:20]))})
T={"type":"string","minLength":1}; N={"type":"integer","minimum":0}; YES={"const":True}
def shape(req,**p): return {"type":"object","additionalProperties":False,"required":req,"properties":p}
LINE={"type":"string","pattern":"^line/[0-9]+$"}
mark=lambda x: hashlib.sha256(json.dumps(x,sort_keys=True).encode()).hexdigest()[:10]
GUIDE=lambda: open(os.path.dirname(os.path.abspath(__file__))+"/../guide.md").read()
def form():          # the plan, as `write` takes it, made from the schema
    def need(p): return any(x==p or x.startswith(p+"/") and not x.startswith(p+"/*") for x in S["x-to-send"])          # it, or something in it. The entries of a list aren't needed themselves
    def show(v,p):
        if "properties" in v: return "{"+", ".join(f'"{k}"{"" if k in v["required"] or need(p+"/"+k) else "?"}: {show(x,p+"/"+k)}' for k,x in v["properties"].items() if k!="key")+"}"
        if v.get("type")=="array": lo,hi=v.get("minItems",0),v.get("maxItems"); return "["+(f"{lo} to {hi} of " if hi else "")+show(v["items"],p+"/*")+"]"
        if "enum" in v: return json.dumps(" or ".join(v["enum"]))
        return "true or false" if v.get("type")=="boolean" else '"..."'
    return "{\n"+",\n".join(f' "{k}{"/<thing>/<line>" if k=="contract" else "/<key>" if "key" in v.get("items",{}).get("required",[]) else ""}"{"" if need(k) else "?"}: {show(v["items"],k+"/*") if "key" in v.get("items",{}).get("required",[]) else show(v,k)}' for k,v in S["properties"].items() if v.get("x-form",True))+"\n}"
PARTS={"review":True,"noticed":True,"setup":True,"stop":True,"rewrite":True,"cause":True,"small_decisions":False}      # how the parts to try are set. The trial does what `setup`, `stop`, `rewrite` and `cause` say, and has no settings
CAN=["read","search","write","answer","approve"]
def fits(x,left=32):          # what every store can hold and give back exactly
    if left<0: no("ask_too_deep","ask",most=32)
    if isinstance(x,int) and abs(x)>2**53: no("number_too_big","ask")
    for y in x.values() if isinstance(x,dict) else x if isinstance(x,list) else (): fits(y,left-1)
class First(Exception): pass   # the store: somebody saved before you
class Known(Exception): pass   # the store: this id was done, here is its answer
class Busy(Exception): pass

# The one place that knows what a plan is, what is open on it, and where it stands. No ask, no store.
def new_plan(p,me): return {"plan":{"v":VER,"id":p},"rev":0,"state":"writing","has":me,"lines":[],"gone":[],"seen":{},"ready":{},"wrote":{},"last":{},"wants":{},"took":{},"stopped":None,"approved":None,"reports":{},"came_back":[],"told":[],"dropped":None,"done":False,"counted":{}}
KEYED=[k for k,v in S["properties"].items() if "key" in v.get("items",{}).get("required",[])]
def flat(pl): return {(k+"/"+x["key"] if k in KEYED else k):x for k,v in pl.items() if k!="extensions" for x in (v if k in KEYED else [v])}|{"extensions/"+k:x for k,x in pl.get("extensions",{}).items()}
def find(pl,h,k): return next((x for x in pl.get(h,[]) if x["key"]==k),None)
def place_of(r,on):          # what words are about: an answer is about the same place as the line that it answers, however many there are between. None when there is no such line
    n=len(r["lines"])+1
    while on.startswith("line/"):
        k=int(on[5:]) if re.fullmatch("[0-9]+",on[5:]) else 0
        if not 0<k<n: return None
        on,n=r["lines"][k-1]["on"],k
    return on
def marks(r): return {h+"/"+x["key"]:mark(x) for h in("decisions","contract","setup") for x in r["plan"].get(h,[])}
def unready(r): return [x["key"] for x in r["plan"].get("setup",[]) if r["ready"].get(x["key"],{}).get("saw")!=mark(x)] if PARTS["setup"] else []      # what only the owner can do, and they didn't say that it is there
def gone(r):      # what was taken out and isn't in the plan now. Once each, as it was last
    at=lambda g: ("decisions",g["decision"]) if "decision" in g else ("contract",g["line"])
    last={at(g):i for i,g in enumerate(r["gone"])}; return [g for i,g in enumerate(r["gone"]) if last[at(g)]==i and not find(r["plan"],*at(g))]
def view(r,around): return mark([r[k] for k in("rev","state","plan")]+[r["lines"]]+[gone(r)]+[around])
def unseen(r): return [d["key"] for d in r["plan"].get("decisions",[]) if r["seen"].get(d["key"],{}).get("saw")!=mark(d)]      # what the owner didn't look at, as it is now. It stops nothing
def settled(r): return {x["key"]:mark([x.get(k) for k in("says","detail","setting")]+[bool(x.get("ends"))]) for x in r["plan"].get("contract",[])}      # what each line says, without its example and its step
def open_choice(r,on=None): return [l for l in lines(r,"owner") if "lines" in l and on in(None,l["on"])]
def lines(r,by): return [l for l in r["lines"] if l["by"]==by and not l["closed"]]
def gaps(x,place,at=""):      # what `send` needs and isn't there, by its place, and whether it is there and empty. In the short texts a list may be empty
    first,_,rest=place.partition("/")
    if first=="*": return [g for i,y in enumerate(x or []) for g in gaps(y,rest,f"{at}{y.get('key',i)}/")]
    if rest: return gaps((x or {}).get(first),rest,f"{at}{first}/")
    if first not in (x or {}): return [(at+first,False)]
    return [(at+first,True)] if x[first]=="" or x[first]==[] and not at else []
def missing(pl):      # (code, details) of each fault
    ks=[x["key"] for x in pl.get("steps",[])]; ls=pl.get("contract",[]); ts=[x["key"] for x in pl.get("things",[])]; thing=lambda x: x["key"].split("/")[0]
    m=[("part_empty" if empty else "part_missing",{"part":g}) for f in S["x-to-send"] for g,empty in gaps(pl,f)]
    m+=[("depends_on_nothing",{"step":x["key"],"on":d}) for x in pl.get("steps",[]) for d in x.get("depends_on",[]) if d not in ks]
    m+=[("step_keeps_nothing",{"step":k}) for k in ks if not any(x["step"]==k for x in ls) and not find(pl,"steps",k).get("checks")]
    m+=[("kept_by_nothing",{"requirement":x["key"],"step":x["step"]}) for x in ls if x["step"] not in ks]
    m+=[("line_without_check",{"requirement":x["key"]}) for x in ls if not x.get("check") and not x.get("no_check") and not x.get("ends")]
    m+=[("about_nothing",{"requirement":x["key"],"thing":thing(x)}) for x in ls if thing(x) not in [*ts,"project"]]
    m+=[("about_what_goes",{"requirement":x["key"]}) for x in ls if not x.get("ends") and (t:=find(pl,"things",thing(x))) and t["state"]=="goes"]
    m+=[("already_and_ends",{"requirement":x["key"]}) for x in ls if x.get("already") and x.get("ends")]
    m+=[("key_of_the_whole",{}) for t in ts if t=="project"]
    return m+[("settles_nothing",{"decision":d["key"],"requirement":l}) for d in pl.get("decisions",[]) for l in d["settles"] if not find(pl,"contract",l)]
def words(pl):      # told to the agent, never a reason to refuse
    n=lambda x: len(x.split()) if isinstance(x,str) else sum(n(y) for k,y in x.items() if k not in("key","line","state","step","depends_on","files","settles","uses","label","weight")) if isinstance(x,dict) else sum(map(n,x)) if isinstance(x,list) else 0
    return sum(n(v) for k,v in pl.items() if k not in("v","id","extensions"))
def short(t): t=" ".join(t.split()); return t if len(t)<=100 else t[:100].rstrip()+"..."
def for_owner(r): return [{"line":l["n"],"on":l["on"],"words":l["words"]} for l in lines(r,"agent")]
def steps(r,*st): return [x["key"] for x in r["plan"].get("steps",[]) if r["reports"].get("steps/"+x["key"]) in st]
def left(r): return [x["key"] for x in r["plan"]["steps"] if x["key"] not in steps(r,"accepted")]
def nexts(r): return [k for k in steps(r,None,"stuck") if not before(r,k) and "steps/"+k not in [l["on"] for l in lines(r,"agent")]] if stage(r)=="approved" and not unready(r) else []      # what can be built now
def before(r,k): return [d for d in find(r["plan"],"steps",k).get("depends_on",[]) if d in left(r)]      # what has to be accepted first
def unkept(r): return [x["key"] for x in r["plan"]["contract"] if r["reports"].get("contract/"+x["key"])!="kept"]
def asked(pl,k): return sorted(map(mark,(find(pl,"steps",k) or {}).get("checks") or [])),sorted((x["key"],mark(without(x,"already"))) for x in work(pl,k)[1])      # what has to be so once the step is built
def work(pl,k): return find(pl,"steps",k),[x for x in pl.get("contract",[]) if x.get("step")==k]
def complete(r): return r["state"]=="approved" and not left(r) and not unkept(r) and "noticed" in r["reports"] and not lines(r,"agent")
def stage(r): return "done" if r["done"] and complete(r) else "writing" if r["state"] in("with the owner","approved") and r.get("outdated") else r["state"]
def for_agent(r): return [{"line":l["n"],"on":l["on"],**({"about":q} if (q:=place_of(r,l["on"])) and q!=l["on"] else {}),"words":l["words"],**({"chosen":True} if "lines" in l else {}),**({"rewritten":True} if "rewritten" in l else {}),**({"back":True} if "back" in l else {})} for l in lines(r,"owner")]
def changed(r):
    if not r["approved"]: return []
    o,q=flat(r["approved"]["plan"]),flat(r["plan"]); return sorted(k for k in {*o,*q} if o.get(k)!=q.get(k))
def line(r,by,on,words,who,**k): r["lines"].append({"n":len(r["lines"])+1,"by":by,"name":who["name"],"at":who["at"],"on":on,"closed":False,"words":words,"rev":r["rev"],**({"id":who["id"]} if by=="owner" else {}),**k}); return len(r["lines"])
def mine(r,who):
    if r["has"]!=who["session"]: no("other_window","plan",window=r["has"])
def living(r):
    if r["state"]=="dropped": no("plan_dropped","plan")
    return r
def readable(r):
    """The record, or None when it isn't one of this form."""
    try:
        r=copy.deepcopy(r)
        if any(list(LOOSE.iter_errors(pl)) for pl in [r["plan"]]+([r["approved"]["plan"]] if r["approved"] else [])): return None
        if set(new_plan("x",""))-set(r) or not isinstance(r["has"],str): return None
        if not all({"n","by","on","words","closed","at"}<=set(l) for l in r["lines"]) or not all(isinstance(x,dict) for x in r["told"]) or not isinstance(r["counted"],dict) or not all({"saw"}<=set(x) for x in r["seen"].values()): return None
        view(r,None),stage(r),marks(r),changed(r),for_owner(r),for_agent(r); return r
    except Exception: return None

# What is known about a project: the things in it, and the contract of each. One record for each project, saved together with the plan that changes it.
def new_project(): return {"v":1,"things":{},"contract":{}}
def known(p): return isinstance(p,dict) and all(isinstance(p.get(h),dict) and all(isinstance(e,dict) and need<=set(e) and isinstance(e["open"],list) for e in p[h].values()) for h,need in(("things",{"name","label","about","uses","state","plans","open"}),("contract",{"says","state","plan","open"})))
def thing_of(k): return k.split("/")[0]
def text(x): return {k:x[k] for k in("says","detail","setting","check","no_check") if k in x}
def now(p,k): e=p["contract"].get(k); return text(e) if e and e["state"]=="there" else None
def today(p,r): return {x["key"]:now(p,x["key"]) for x in r["plan"].get("contract",[])}      # what each line of the plan says today. The owner sees both
def differs(p,r):      # told to the agent when it sends
    t=today(p,r); ls=r["plan"]["contract"]; return {n:ks for n,ks in {"new":[x["key"] for x in ls if not t[x["key"]] and not x.get("ends")],"changes":[x["key"] for x in ls if t[x["key"]] and not x.get("ends") and t[x["key"]]!=text(x)],"ends":[x["key"] for x in ls if t[x["key"]] and x.get("ends")]}.items() if ks}
def holds(p,r):      # what else is agreed on what this plan touches
    ts=[x["key"] for x in r["plan"].get("things",[])]+["project"]; own=[x["key"] for x in r["plan"].get("contract",[])]
    return {k:text(e) for k,e in p["contract"].items() if e["state"]=="there" and thing_of(k) in ts and k not in own}
def outdated(p,r):      # why this plan can't stand on the contract as it is now
    pl=r["plan"]; ls=pl.get("contract",[]); ap=r["approved"]; live=r["state"]=="approved" or r["stopped"]; before=ap["today"] if ap else {}; out=[]
    if r["state"]=="writing" or r["done"] and complete(r): return out
    for x in ls:
        if not live and x.get("ends") and not now(p,x["key"]) and not (ap and (find(ap["plan"],"contract",x["key"]) or {}).get("ends")): out.append(f"{x['key']} isn't in the contract, so it can't end")
    for t in pl.get("things",[]):
        if t["state"]=="goes": out+=[f"{t['key']} goes, and {k} is in its contract: end it here too" for k in p["contract"] if thing_of(k)==t["key"] and now(p,k) and not (find(pl,"contract",k) or {}).get("ends")]
    if not live: return out
    for x in ls:      # another plan changed it since the owner approved this one
        n=now(p,x["key"])
        if n!=before.get(x["key"]) and n!=(None if x.get("ends") else text(x)): out.append(x["key"]+(" says now: "+n["says"] if n else " isn't in the contract any more"))
    return out+[f"{t} is gone" for t in ap["known"] if t not in p["things"]]
def entry(h,x,state,plan,was=None):
    e={k:x[k] for k in("name","label","about","uses")}|{"plans":[*(was or {"plans":[]})["plans"]]} if h=="things" else {k:x[k] for k in("says","detail","check","no_check","setting") if k in x}|{"plan":plan}
    return {**e,"state":state,"open":(was or {"open":[]})["open"]}
def leave(p,pl):          # this plan does nothing any more. What only it planned goes with it. What others only change isn't planned any more, so the next one may tell that it is there
    for ps in p.setdefault("makes",{}).values():
        if pl in ps: ps.remove(pl)
    for h in("things","contract"):
        for k,e in list(p[h].items()):
            if pl in e["open"]:
                e["open"].remove(pl)
                if e["state"]!="there" and not e["open"]: del p[h][k]
                elif h=="things" and e["state"]=="planned" and not p["makes"].get(k): e["state"]="changing"
def on_approval(p,r):
    pl=r["plan"]["id"]; r["done"]=False; leave(p,pl); r["approved"]["today"]=today(p,r); r["approved"]["known"]=[x["key"] for x in r["plan"]["things"] if x["key"] in p["things"] and x["state"]!="goes"]
    for x in r["plan"]["things"]:
        k=x["key"]; e=p["things"].get(k)
        if r["counted"].get(k)==x: continue      # it counted before, and says nothing new
        if x["state"]=="there":      # it only tells of what nobody told before
            if not e or e["state"]=="changing": p["things"][k]=entry("things",x,"there",pl,e)
            r["counted"][k]=x; continue
        if not e:
            if x["state"]=="goes": continue
            e=p["things"][k]=entry("things",x,"changing" if x["state"]=="changes" else "planned",pl)
        e["open"].append(pl)
        if x["state"]=="new":
            p["makes"].setdefault(k,[]).append(pl)
            if e["state"]=="changing": e["state"]="planned"
    for x in r["plan"]["contract"]:
        k=x["key"]; e=p["contract"].get(k)
        if x.get("already"):
            r["approved"]["today"][k]=text(x)
            if now(p,k)!=text(x): p["contract"][k]=entry("contract",x,"there",pl,e)
        elif not x.get("ends") and not e: p["contract"][k]=entry("contract",x,"planned",pl); p["contract"][k]["open"].append(pl)
        elif e and now(p,k)!=(None if x.get("ends") else text(x)): e["open"].append(pl)
def on_done(p,r):          # once for each approval
    if r["state"]!="approved" or r["done"] or r["outdated"] or unready(r) or not complete(r): return
    pl=r["plan"]["id"]; r["done"]=True
    for x in r["plan"]["things"]:
        k=x["key"]
        if x["state"]!="there" and r["counted"].get(k)!=x:
            r["counted"][k]=x
            if x["state"]=="goes": p["things"].pop(k,None); continue
            p["things"][k]=entry("things",x,"there",pl,p["things"].get(k)); by(p,k,pl)
    for x in r["plan"]["contract"]:
        k=x["key"]
        if x.get("ends"): p["contract"].pop(k,None)
        elif now(p,k)!=text(x): p["contract"][k]=entry("contract",x,"there",pl,p["contract"].get(k))
        r["approved"]["today"][k]=now(p,k); by(p,thing_of(k),pl)
    leave(p,pl)
def by(p,k,pl):
    if k in p["things"] and pl not in p["things"][k]["plans"]: p["things"][k]["plans"].append(pl)
def on_found(p,r,k,x):          # an agent saw it in the code. What the plan still does to it comes after. It never changes a contract
    pl=r["plan"]["id"]; e=p["things"].get(k)
    if x["state"]=="goes":
        if any(thing_of(q)==k for q in p["contract"]) or e and e["open"]: later("found/"+k,"it has a contract or a plan, so it isn't gone by itself","a plan that ends it, or the bug")
        p["things"].pop(k,None)
    else: p["things"][k]=entry("things",x,"there",pl,e); by(p,k,pl)
    a=find(r["approved"]["plan"],"things",k)
    if a and not left(r): r["counted"][k]=a
def offer(p,r,k,x):          # what nobody agreed on, as a line that the owner can take. False: it is agreed already
    if find(r["plan"],"contract",k): later("noticed/"+k,"the plan has that line","`tried`, or another key")
    if n:=now(p,k):
        if n["says"]==x["says"]: return False
        later("noticed/"+k,"it is in the contract with other words: "+n["says"],"report the line as `tried`, or another key")
    if thing_of(k)!="project" and thing_of(k) not in p["things"]: later("noticed/"+k,f"nobody told of {thing_of(k)}","report it as `found` first")
    return True
def on_taken(p,r,l):          # and with that it is agreed
    k=l["on"][9:]
    if now(p,k):
        if now(p,k)["says"]==l["offers"]["says"]: return
        later("on","it is in the contract with other words by now: "+now(p,k)["says"],"your own words")
    if thing_of(k)!="project" and thing_of(k) not in p["things"]: later("on",thing_of(k)+" is gone","your own words")
    p["contract"][k]=entry("contract",l["offers"],"there",r["plan"]["id"],p["contract"].get(k)); by(p,thing_of(k),r["plan"]["id"])
def show(p,k):
    e=p["things"].get(k) or {"name":"The project"}; out={**e,"contract":{q.split("/")[1]:l for q,l in p["contract"].items() if thing_of(q)==k}}
    return {**out,"used_by":used_by(p,k)} if k in p["things"] else out
def used_by(p,k): return sorted(o for o,x in p["things"].items() if k in x["uses"])

# Who is connected, and what each may do in which project. One record, kept like a plan. Never a key, only its mark.
OWNER="owner"                       # may only grant, in every project. It has no line and can't lose it
def seal(key): return "sha256:"+hashlib.sha256(str(key).encode()).hexdigest()
def whole(t): return isinstance(t,dict) and isinstance(t.get("owner"),str) and isinstance(t.get("connections"),dict) and all(isinstance(c,dict) and {"key","can","changed"}<=set(c) for c in t["connections"].values())
def new_table(key): return {"v":1,"owner":key,"connections":{}}
def who_is(t,key):
    k=seal(key)
    if t and k==t["owner"]: return OWNER
    return next((n for n,c in (t or {"connections":{}})["connections"].items() if c["key"]==k),None) or no("key_unknown","connection")
def lines_of(t,name): return {p:["grant"] for c in t["connections"].values() for p in c["can"]} if name==OWNER else {p:c for p,c in t["connections"][name]["can"].items() if c}
def there(t,name,pj):
    c=["grant"] if name==OWNER else t["connections"].get(name,{"can":{}})["can"].get(pj)
    return c or no("project_unknown","project")
def may(t,name,pj,capability):
    c=there(t,name,pj)
    if capability not in c: no("may_not" if capability!="grant" else "only_the_owner","do",need=capability)
    return c
def give(t,pj,to,can,key,when):
    c=t["connections"].get(to)
    if to==OWNER: no("name_of_the_owner","to")
    if not c and not key: no("hash_missing","key")
    if key and key in [t["owner"]]+[x["key"] for n,x in t["connections"].items() if n!=to]: no("key_taken","key")
    c=t["connections"].setdefault(to,{"key":key,"can":{}}); c["key"]=key or c["key"]
    now=[x for x in CAN if x in {*c["can"].get(pj,[]),*can}]
    if "write" in now and {"answer","approve"}&set(now): no("writes_and_decides","can")
    c["can"][pj]=now; c["changed"]=when; return now
def take_back(t,pj,frm,can,when):
    c=t["connections"].get(frm)
    if not c or not c["can"].get(pj): no("nothing_to_take","from")
    now=[x for x in c["can"][pj] if can and x not in can]; c["changed"]=when
    if now: c["can"][pj]=now
    else: del c["can"][pj]
    return now
ASKS={}
# what an ask loads; `!`: it changes this one
def add(needs,on,asks,g):
    for do,form in asks.items(): ASKS[do]=(None if on[do]=="nothing" else needs,form,on[do],g[{"list":"list_","todo":"todos"}.get(do,do)])

# read: list, read, todo, guide
NEEDS_='read'
LOADS={'guide': 'nothing', 'list': 'plans, project', 'read': 'plan, project', 'todo': 'plans, project, waits'}
IN={"guide":shape([]),"list":shape([],done={"const":True},page_size={"type":"integer","minimum":1,"maximum":500},page_token=T),"read":shape([]),"todo":shape([],wait={"type":"integer","minimum":0,"maximum":3600},mark=T)}
def guide(a,who): return {"text":GUIDE().split("<!--")[0].rstrip()+"\n\n## The form\n`write` takes `rev`, 0 for a new plan and else the newest, and `set`: one object with any of these places. A place that you name is written whole, and the others stay. `remove` is a list of places. The id of a new plan and every key are yours to choose, of a-z, 0-9 and `-`. With `?` only when it is needed. `step` and `depends_on` name the key of a step, and `uses` the keys of other things. `settles` names the lines of the contract that say what you decided.\n\n```\n"+form()+"\n```\n"}
def list_(rs,a,who): return {"result":[{"plan":r["plan"]["id"],**listed(r,who["agent"](r["has"]))} for r in rs],"can":sorted(who["can"]),"parts":PARTS}
def listed(r,agent): return {"title":r["plan"].get("title"),"stage":stage(r),"has":r["has"],"agent":agent,"steps":len(r["plan"].get("steps",[])),"accepted":len(steps(r,"accepted")),"bugs":len(bugs(r))}
def waits_for(r,who):          # what `todo` gives the owner, in one line
    x=[] if "write" in who["can"] else todo(r,who); l=[y for y in x if "line" in y]
    if l: return {"for":"answer","count":len(l),"words":(w:=l[0]["words"])[:200]+("…" if len(w)>200 else "")}
    if x and "set up" in x[0]: return {"for":"setup","count":len(x[0]["set up"])}
    if x: return {"for":"approve","count":1,**({"handled":len(x[0]["handled"])} if x[0]["handled"] else {})}
def without(x,*ks): return {k:v for k,v in x.items() if k not in ks}
def read(r,p,a,who): return {"agent":who["agent"](r["has"]),"result":{**without(r,"state","came_back","counted","done","outdated","last","wants","took"),"gone":gone(r),"lines":[{**without(l,"lines","settles","was"),**({"chosen":True} if "lines" in l else {})} for l in r["lines"]],"not_looked_at":unseen(r),"not_ready":unready(r),"next":nexts(r),"wrote":{k:without(x,"told") for k,x in r["wrote"].items()},"approved":r["approved"] and without(r["approved"],"today","known"),"view":view(r,[today(p,r),holds(p,r)]),"marks":marks(r),"stage":stage(r),"changed":changed(r),"bugs":bugs(r),"today":today(p,r),"holds":holds(p,r),**({"outdated":r["outdated"]} if stage(r)=="writing" and r["outdated"] else {})}}
def bugs(r): t=[x for x in r["told"] if "bug" in x]; return [x["bug"] for i,x in enumerate(t) if "harm" in x["bug"] and not any(y["bug"].get("issue")==x["bug"]["issue"] and "fix" in y["bug"] for y in t[i:])]      # open ones
def todos(rs,a,who): return {"result":[{"plan":r["plan"]["id"],"what":x} for r in rs if (x:=todo(r,who))],"stages":{r["plan"]["id"]:stage(r) for r in rs}}
def todo(r,who):
    p=stage(r)
    if p in("dropped","done"): return []
    can=who["can"]
    if "write" not in can:
        if p=="with the owner" and (h:=for_owner(r)): return h if "answer" in can else []
        if p=="with the owner": return [] if for_agent(r) or "approve" not in can else [{"approve":r["rev"],"handled":[l["n"] for l in r["lines"] if l.get("handled_rev",-1)>=((r["approved"] or {}).get("rev",0))],**({"not looked at":unseen(r)} if unseen(r) else {})}]
        return for_owner(r)+([{"set up":unready(r)}] if p=="approved" and unready(r) else []) if "answer" in can else []
    if r["has"]!=who["session"]: return [{"with another window":r["has"]}]
    o=for_agent(r); w=[l["on"] for l in lines(r,"agent")]
    if p=="writing": o.append({"write and send":r["rev"],**({"because":r["outdated"]} if r["outdated"] else {})})
    if p=="approved":
        if left(r): now=[k for k in steps(r,None,"stuck") if not before(r,k)]; o.append({"rev":r["rev"],**{n:ks for n,ks in {"have another agent review":steps(r,"built"),"build":nexts(r),"waits for the setup":unready(r),"waits for the owner":[k for k in now if "steps/"+k in w],"accepted":steps(r,"accepted")}.items() if ks}})
        elif unkept(r) or "noticed" not in r["reports"]: o.append({"rev":r["rev"],**({"have another agent try":unkept(r)} if unkept(r) else {}),**({"and look for what nobody agreed on":True} if "noticed" not in r["reports"] else {})})
    return o
add(NEEDS_,LOADS,IN,globals())

# things: things
NEEDS_='read'
LOADS={'things': 'project'}
IN={"things":shape([],thing=T)}
def things(p,a,who):          # all of them in short with what holds for the whole project, or one with its contract
    if "thing" in a: return {"result":show(p,a["thing"]) if a["thing"]=="project" or a["thing"] in p["things"] else later("thing","nobody told of it","things, without it")}
    return {"result":{k:{**e,"used_by":used_by(p,k)} for k,e in p["things"].items()},"project":show(p,"project")["contract"]}
add(NEEDS_,LOADS,IN,globals())

# search: search
NEEDS_='search'
LOADS={'search': 'plans, project'}
IN={"search":shape(["words"],words={"type":"string","pattern":"\\S"})}
def search(rs,a,who): f=find_(rs,a["words"]); return {"result":f[:50],"more":len(f)>50}
def find_(rs,words):
    ws=words.lower().split(); out=[]
    for r in rs:
        ts=[(k,x) for k,x in flat(r["plan"]).items() if k not in("v","id")]+[(f"line/{l['n']}",[l["words"],l.get("how","")]) for l in r["lines"]]+[(f"told/{i}",x["bug"]) for i,x in enumerate(r["told"]) if "bug" in x]
        for at,x in ts:
            t=" ".join(leaves(x))
            if all(w in t.lower() for w in ws): out.append({"plan":r["plan"]["id"],"title":r["plan"].get("title"),"stage":stage(r),"at":at,"text":t[:200]})
    return out
def leaves(x): return [x] if isinstance(x,str) else [y for v in (x.values() if isinstance(x,dict) else x if isinstance(x,list) else []) for y in leaves(v)]
add(NEEDS_,LOADS,IN,globals())

# write: write, send, take
SECRET=re.compile(S["properties"]["contract"]["items"]["properties"]["setting"]["x-sounds-like-a-secret"])
NEEDS_='write'
LOADS={'write': 'plan!, begins', 'send': 'plan!, project', 'take': 'plan!'}
IN={'write': {'type': 'object', 'additionalProperties': False, 'required': ['rev'], 'properties': {'rev': {'type': 'integer', 'minimum': 0}, 'set': {'type': 'object'}, 'remove': {'type': 'array', 'items': {'type': 'string', 'minLength': 1}}}}, 'send': {'type': 'object', 'additionalProperties': False, 'required': ['rev'], 'properties': {'rev': {'type': 'integer', 'minimum': 0}, 'handled': {'type': 'array', 'items': {'type': 'object', 'additionalProperties': False, 'required': ['n', 'did', 'how'], 'properties': {'n': {'type': 'integer', 'minimum': 0}, 'did': {'enum': ['done', 'not']}, 'how': {'type': 'string', 'minLength': 1}}}}}}, 'take': {'type': 'object', 'additionalProperties': False, 'required': [], 'properties': {}}}
def newest(r,a):
    if a["rev"]!=r["rev"]: no("old_rev" if r["rev"] else "plan_is_new","rev",newest=r["rev"])
def write(r,a,who):
    pl,new=r['plan'],{}
    mine(r,who)
    newest(r,a)
    if not a.get("set") and not a.get("remove"): no("nothing_to_write","args")
    for k,v in a.get("set",{}).items():
        h,_,key=k.partition("/")
        if h in KEYED:
            if not key or not isinstance(v,dict): no("one_by_one",place(k),where=h+"/<key>")
            l=pl.setdefault(h,[]); i=next((i for i,x in enumerate(l) if x["key"]==key),None); v={**v,"key":key}
            if i is None: l.append(v)
            else: l[i]=v
        elif h=="extensions":
            if not key or not isinstance(v,dict): no("one_by_one",place(k),where="extensions/<client>")
            if len(json.dumps(v,ensure_ascii=False))>4000: no("extension_too_long",place(k),most=4000)
            pl.setdefault(h,{})[key]=v
        elif key or h in("","id","v"): no("not_yours",place(k) if is_name(key) else place(h))
        else: pl[h]=v
    for k in a.get("remove",[]):
        h,_,key=k.partition("/"); old=find(pl,h,key) if h in KEYED else None
        if old:
            if h=="decisions": r["gone"].append({"decision":key,"was":old["decided"]})
            if h=="contract": r["gone"].append({"line":key,"was":old["says"]})
            pl[h]=[x for x in pl[h] if x["key"]!=key]
        elif h=="extensions" and key in pl.get(h,{}):
            del pl[h][key]
            if not pl[h]: del pl[h]
        elif not key and h in pl and h not in(*KEYED,"extensions","id","v","title","about"): pl.pop(h)
        else: no("cant_remove",place(k))
    by_key=lambda q: [q[0],*([k] if is_key(str(k:=pl[q[0]][q[1]].get("key",q[1]))) else []),*q[2:]] if len(q)>1 and q[0] in KEYED and isinstance(q[1],int) and isinstance(pl[q[0]][q[1]],dict) else q
    together(sorted(misfit(LOOSE.iter_errors(pl),by_key),key=lambda x: (x["field"],x["code"])))      # all at once, by the places of `write`
    for x in pl.get("contract",[]):
        if (z:=x.get("setting")) is None: continue
        at="contract/"+x["key"]; says=lambda *ks: [t for k,v in z.items() if k not in("type","secret",*ks) for t in((v,) if k in("name","default") else (k,json.dumps(v)))]
        if "secret" not in z and any(SECRET.search(t) for t in says()): no("maybe_secret",at)
        if z.get("secret") and (more:=set(z)-{"name","type","secret"}): no("secret_has_more",at,more=" and ".join(sorted({x if x=="default" else "anything else" for x in more},reverse=True)))
    ks={x["key"]:x.get("depends_on",[]) for x in pl.get("steps",[]) if is_key(x["key"])}
    seen=set()
    def walk(k,b):
        if k in seen and k not in b: return
        seen.add(k)
        if k in b: no("circle","steps",way=" > ".join(b+[k]))
        for d in ks.get(k,[]): walk(d,b+[k])
    for k in ks: walk(k,[])
    r["rev"]+=1; r["state"]="writing"; new["rev"]=r["rev"]; new["words"]=words(pl)
    return new
def send(r,p,a,who):
    pl,new=r['plan'],{}
    mine(r,who)
    newest(r,a)
    together([error(c,"plan",**facts) for c,facts in missing(pl)])
    if m:=outdated(p,{**r,"state":"with the owner","stopped":None}): later("plan","; ".join(m),"things")
    by={l["n"]:l for l in lines(r,"owner")}
    if any(h["did"]=="done" and "lines" in by.get(h["n"],{}) for h in a.get("handled",[])): r["rev"]+=1; new["rev"]=r["rev"]          # a `write` that was begun before a `done` to a way is refused
    for h in a.get("handled",[]):
        if h["n"] not in by: no("line_not_open","handled",line=h["n"])
        l=by.pop(h["n"])
        if h["did"]=="done" and "lines" in l:
            d=find(pl,"decisions",l["on"][10:]); own=l["was"]==l["words"]; ks=sorted({*l["settles"],*(d["settles"] if d else [])}); now_=settled(r); owners=[k for k in ks if says_theirs(p,r,k)]
            if not own and all(now_.get(k)==l["lines"].get(k) for k in ks if k not in owners):          # a sentence that the owner wrote is no change of the agent. Then the decision may be it
                if not owners or d and d["decided"]==l["was"]: no("way_not_written","handled",line=l["n"],same="the decision" if owners else ", ".join(ks),words=l["words"])
            if not d or d["decided"]!=l["words"]: no("way_not_decided","handled",line=l["n"],words=l["words"])
        if "rewritten" in l:
            k=l["on"][9:]; z=sentence(differs_from_last(p,r,k))
            if z and h["did"]=="done": no("sentence_changed","handled",line=l["n"])
            if not z and h["did"]=="not": no("sentence_stands","handled",line=l["n"])
        l["closed"]=True; l["did"],l["how"],l["handled_rev"]=h["did"],h["how"],r["rev"]
        if "lines" in l and h["did"]=="done": takes(r,l["on"],l["words"])
        if h["did"]=="not":
            r["wants"]={k:z for k,z in r["wants"].items() if z["n"]!=l["n"]}
            n=line(r,"agent",l["on"],f"Not done, your line {l['n']}: {h['how']}",who,answers=l["n"],**({"rewritten":True} if "rewritten" in l else {}))
            if "rewritten" in l: r["last"][k]["not"]={"n":n,"was":content(z)}          # why their sentence doesn't stand, for exactly what stands there now
    if by: no("not_handled","handled",lines=list(by))
    for k in sorted(r["wrote"]):
        if says_theirs(p,r,k) and (find(pl,"contract",k) or {}).get("already"): no("not_already","contract/"+k)
    if stage(r)in("approved","done"): no("no_change_to_send","plan")
    tell(p,r,who)
    r["state"]="with the owner"; r["stopped"]=None; r["outdated"]=[]; new["stage"]=stage(r); new.update(differs(p,r))
    return new
# r["last"] has what the owner said last at each line, from the moment they said it, and a stop takes nothing back: an approval writes it for the whole contract, and a sentence of their own for its line. Everything that stands there now is held against that
def last_approved(r,pl): r["last"]={x["key"]:{"line":copy.deepcopy(x),"rev":r["rev"],"own":not x.get("ends") and r["wrote"].get(x["key"],{}).get("says")==x["says"]} for x in pl["contract"]}
def last_written(r,x):          # the rest of the line is as they approved it, or nobody approved it yet
    was=find((r["approved"] or {"plan":{}})["plan"],"contract",x["key"]); r["last"][x["key"]]={"line":{**without(was or {},"ends"),"key":x["key"],"says":x["says"]},"rev":r["rev"],"own":True,"alone":was is None}
# r["wants"] has what they want back, by its place, and that is newer than both. It is over with whatever they say after it there, an approval, or a `not` of the agent. A decision counts by its `decided`, and nothing else of it
def stands(pl,on): h,_,k=on.partition("/"); x=find(pl,h,k) if h in("contract","decisions") else None; return x and ({"key":k,"says":x["decided"]} if h=="decisions" else x)
def ending(p,r,on):          # what holds today and this plan ends, when they approved nothing there. A line that isn't in the contract can't end, so `send` refuses it. Until then its own words count
    x=stands(r["plan"],on) if on.startswith("contract/") and not stands((r["approved"] or {"plan":{}})["plan"],on) else None; return x["says"] if (x or {}).get("ends") and not now(p,on[9:]) else now(p,on[9:])["says"] if (x or {}).get("ends") else None
def was_there(p,r,on):          # what they can want back: at a decision the way that they took last, then what they approved there, a line that the plan ends, and else the text that was taken out last
    a=stands((r["approved"] or {"plan":{}})["plan"],on); l=their_way(r,on)
    if l and (a or {}).get("says")!=l: return {"key":on.partition("/")[2],"says":l,"way":True}
    if e:=ending(p,r,on): return {"key":on.partition("/")[2],"says":e,"alone":True,"stays":True}
    return a or next(({"key":on.partition("/")[2],"says":g["was"],"alone":True} for g in reversed(r["gone"]) if on==("decisions/"+g["decision"] if "decision" in g else "contract/"+g["line"])),None)
def sentence(ds): return [d for d in ds if d[0] in("says","ends","gone")]
def content(ds): return mark([d[:3] for d in ds])
def differs_from_last(p,r,k):
    z=r["last"][k]; ds=otherwise(z["line"],find(r["plan"],"contract",k),now(p,k)); return sentence(ds) if z.get("alone") else ds
def their_way(r,on):          # the way that they took last, once it stands in the plan: the agent did it, or had it already. Once they approved another one there, that one counts
    t=r["took"].get(on); a=r["approved"]
    return t["way"] if t and (not a or t["rev"]>=a["rev"] or (stands(a["plan"],on) or {}).get("says")==t["way"]) else None
def takes(r,on,way):          # from now on this way is theirs, and what was there before it counts for nothing: the reasons, and what they heard.
    t={"way":way,"rev":r["rev"],"heard":max([l["n"] for l in r["lines"] if l["by"]=="agent" and l["on"]==on and "change" in l],default=0),"reasons":sorted(w for k,w in whys(r["plan"]) if k==on)}; r["took"][on]=t
def whys(pl): return {("contract/"+x["line"] if "line" in x else "decisions/"+x["decision"]," ".join(x["why"].split())) for x in pl.get("short",{}).get("was",[]) if "step" not in x}
def overruled(r,on): return r["took"].get(on,{"heard":0,"reasons":[]})
def tell(p,r,who):          # what isn't as they said last. One line of the agent for each place, once for each other content. The line has the mark of that content as `change`, because the words don't repeat a password
    old=(r["approved"] or {"plan":{}})["plan"]; approved=(r["approved"] or {"rev":0})["rev"]; given={k for k,w in whys(r["plan"])-whys(old) if w not in overruled(r,k)["reasons"]}; news={}
    def counts(l): return not l["closed"] or "did" not in l and not any(a["by"]=="owner" and a.get("did")=="done" and a["n"]>l["n"] and "rewritten" not in a and place_of(r,a["on"])==l["on"] for a in r["lines"])          # open, or taken, or answered. Not when the agent said `done` to that answer, because it is still so
    for on,z in r["wants"].items():
        if "stays" in z["line"] and not stands(r["plan"],on): continue          # left out, it holds as before
        k=on.partition("/")[2]; x=z["line"]; ds=otherwise(without(x,"alone","way","stays"),stands(r["plan"],on),now(p,k) if on.startswith("contract/") else None); ds=sentence(ds) if "alone" in x else ds; ds="stays" in x and [d for d in ds if d[0]=="ends"] or ds; q=f"\"{x['says']}\""
        if ds: news[on]=(content(ds),(f"You wanted {q} to stay" if "stays" in x else f"You wanted {q} back" if "alone" in x else f"You took {q} and want it back" if "way" in x else "You approved "+(f"that {q} ends" if x.get("ends") else q)+" and want it back")+", and now "+", and ".join(d[3] for d in ds),approved,False)          # a reason is not enough then
    for k,z in sorted(r["last"].items()):
        if "contract/"+k in r["wants"]: continue
        ds=differs_from_last(p,r,k); s=sentence(ds); n=z.get("not")
        if s and n and n["was"]==content(s) and counts(r["lines"][n["n"]-1]): ds=[d for d in ds if d not in s]; s=[]
        own=bool(z["own"] and s)          # a reason doesn't spare them a change of their own sentence
        spared=not own and "contract/"+k in given
        if not ds or spared: continue
        x=z["line"] if own else find(old,"contract",k); q=f"\"{x['says']}\""; head=f"You wrote {q}" if own else f"You approved that {q} ends" if x.get("ends") else f"You approved {q}"
        news["contract/"+k]=(content(ds),head+", and now "+", and ".join(d[3] for d in ds)+("" if own else ". The agent gave no reason"),z["rev"] if own else approved,own)
    for on in {*r["took"]}-{*r["wants"],*given}:
        if (w:=their_way(r,on)) and (ds:=otherwise({"says":w},stands(r["plan"],on),None)): news[on]=(content(ds),f"You took \"{w}\", and now {ds[0][3]}. The agent gave no reason",approved,False)
    for x in r["plan"]["contract"]:          # they said nothing there, and the plan ends it
        k=x["key"]; on="contract/"+k
        if k in r["last"] or on in r["wants"] or on in given or not(e:=ending(p,r,on)): continue
        news[on]=(content([("ends",False,True,""),("says",e,None,"")]),(f'"{e}" holds today, and now it ends' if now(p,k) else f'The plan ends "{e}"')+". The agent gave no reason",approved,False)
    for l in lines(r,"agent"):
        if "change" in l and news.get(l["on"],("",))[0]!=l["change"]: l["closed"]=True; l["did"]="taken back"
    for on,(m,w,since,own) in sorted(news.items()):
        if not any(l["by"]=="agent" and l["on"]==on and l.get("change")==m and (not l["closed"] or l["n"]>overruled(r,on)["heard"] and l["rev"]>=since and counts(l)) for l in r["lines"]): line(r,"agent",on,w,who,change=m,**({"rewritten":True} if own else {}))
FREE=("key","step","check","no_check","already")          # no part of what was approved. Every other field is
def otherwise(was,x,holds_):          # each thing that differs: which, what it was, what it is, and the words for it
    q=lambda v: f'"{v}"' if isinstance(v,str) else json.dumps(v,ensure_ascii=False,separators=(",",":")); out=[]
    if not x: return [] if holds_ and not was.get("ends") and all(holds_.get(k)==was.get(k) for k in("says","detail","setting")) else [("gone",True,None,"it is taken out")]          # left out, it may hold anyway
    if (e:=bool(x.get("ends")))!=bool(was.get("ends")): out.append(("ends",not e,e,"it ends" if e else "it stays"))
    a,b=({**{k:v for k,v in y.items() if k not in(*FREE,"ends","setting")},**{"setting/"+k:v for k,v in y.get("setting",{}).items()}} for y in(was,x)); secret=any(y.get("setting",{}).get("secret") is True for y in(was,x))
    for k in sorted({*a,*b},key=lambda k:(k.startswith("setting/"),k)):
        u,v=a.get(k),b.get(k); n=f"the {k[8:]} of its setting" if k.startswith("setting/") else "its "+k; hide=secret and k.startswith("setting/") and k[8:] not in("name","type","secret")
        if u==v and type(u)==type(v): continue
        if k=="says": w="it says "+q(v)
        elif hide: w=n+(" is there, which wasn't" if u is None else " is taken out" if v is None else " is another one")
        else: w=f"{n} is {q(v)}, which wasn't there" if u is None else f"{n} {q(u)} is taken out" if v is None else f"{n} is {q(v)} and was {q(u)}"
        out.append((k,u,v,w))
    return out
def says_theirs(p,r,k):          # the sentence that the owner wrote stands there, whoever put it there last. Left out, it may hold anyway
    if k not in r["wrote"]: return False
    x=find(r["plan"],"contract",k); return (x["says"] if x and not x.get("ends") else None if x else (now(p,k) or {}).get("says"))==r["wrote"][k]["says"]
def take(r,a,who):
    pl,new=r['plan'],{}
    r["has"]=who["session"]
    return new
add(NEEDS_,LOADS,IN,globals())

# answer: say
NEEDS_='answer'
LOADS={'say': 'plan!, project!'}
IN={'say':{'oneOf':[{'type': 'object', 'additionalProperties': False, 'required': ['on', 'seen', 'saw'], 'properties': {'on': {'type': 'string', 'pattern': '^decisions/'}, 'seen': {'const': True}, 'saw': {'type': 'string', 'minLength': 1}}}, {'type': 'object', 'additionalProperties': False, 'required': ['on', 'choose', 'saw'], 'properties': {'on': {'type': 'string', 'pattern': '^decisions/'}, 'choose': {'type': 'string', 'minLength': 1}, 'saw': {'type': 'string', 'minLength': 1}}}, {'type': 'object', 'additionalProperties': False, 'required': ['on', 'words'], 'properties': {'on': {'type': 'string', 'minLength': 1}, 'words': {'type': 'string', 'minLength': 1}}}, shape(["on","words","back"],on=T,words=T,back=YES),{'type': 'object', 'additionalProperties': False, 'required': ['on', 'taken'], 'properties': {'on': {'type': 'string', 'pattern': '^line/[0-9]+$'}, 'taken': {'const': True}}},shape(["on","says","saw"],on={"type":"string","pattern":"^contract/"},says={"type":"string","pattern":"\\S"},saw=T),shape(["on","ready","saw"],on={"type":"string","pattern":"^setup/"},ready={"type":"boolean"},saw=T),shape(["on","stop"],on={"const":"plan"},stop=YES)]}}
def say_anew(r,on):          # they say what has to stand there: a sentence, a way, or that they want something back. It takes the place of what they said so before and the agent didn't handle, and it answers what the agent said of that and is still open: that something else stands there, or why not. What the agent said of other words there stays open
    r["wants"].pop(on,None); wish=lambda l: "lines" in l or "back" in l
    for l in [l for l in r["lines"] if not l["closed"] and place_of(r,l["on"])==on and ("lines" in l or "rewritten" in l or "change" in l or "answers" in l and wish(r["lines"][l["answers"]-1]))]: l["closed"]=True; l["did"]="taken back"
def say(r,p,a,who):
    pl,new=r['plan'],{}
    on=a.get("on","plan"); its=next((l for l in lines(r,"agent") if on==f"line/{l['n']}"),None); opens=False
    if "saw" in a and on not in marks(r): no("not_in_plan","on")
    if "saw" in a and a["saw"]!=marks(r).get(on): no("text_changed","saw")
    for part,k in(("rewrite","says"),("setup","ready"),("stop","stop")):
        if k in a and not PARTS[part]: no("turned_off",k)
    if "saw" in a and on.startswith("decisions/"):          # they looked at it. It says nothing about what they chose there
        r["seen"][on[10:]]={"saw":a["saw"],"by":who["name"],"at":who["at"]}
    if "choose" in a:          # the newest choice counts. The agent writes another way into the contract. For its own there is nothing to do, unless somebody wrote something since they took one that is still open
        d=find(pl,"decisions",on[10:]); own=a["choose"]==d["decided"]
        if not own and a["choose"] not in [x["says"] for x in d.get("instead",[])]: no("way_unknown","choose")
        o=next(iter(open_choice(r,on)),None)
        if o and o["words"]==a["choose"]: return {"n":o["n"]}
        say_anew(r,on)
        if not own or o and o["rev"]!=r["rev"]:
            new["n"]=line(r,"owner",on,a["choose"],who,lines=settled(r),settles=d["settles"],was=d["decided"]); opens=True
            if o: r["lines"][-1]["rev"]=o["rev"]
        elif o:          # a `write` that was begun for the other way is refused. Nobody wrote anything with this version, so it doesn't count as that for the choices that are open elsewhere
            for l in open_choice(r):
                if l["rev"]==r["rev"]: l["rev"]+=1
            r["rev"]+=1
        if "n" not in new: takes(r,on,a["choose"])          # nothing to do for the agent's own way, and it is theirs now
    elif "words" in a:
        if "back" in a:
            q=place_of(r,on); x=q and was_there(p,r,q)
            if not x: no("nothing_to_want_back","back")
            if its: its["closed"]=True
            say_anew(r,q)
            r["wants"][q]={"n":len(r["lines"])+1,"line":copy.deepcopy(x)}
        if its: its["closed"]=True
        new["n"]=line(r,"owner",on,a["words"],who,**({"back":True} if "back" in a else {})); opens=True
    elif "says" in a:          # their own sentence stands at once, and the agent looks whether the rest still fits
        x=find(pl,"contract",on[9:])
        if a["says"]==x["says"]: no("says_that_already","says")
        say_anew(r,on)
        x["says"]=a["says"]; x.pop("already",None); x.pop("ends",None); r["rev"]+=1
        r["wrote"][x["key"]]={"says":a["says"],"by":who["name"],"at":who["at"],"mark":mark(x)}; last_written(r,x)
        new["n"]=line(r,"owner",on,a["says"],who,rewritten=True); new["rev"]=r["rev"]; opens=True
    elif "ready" in a:
        if a["ready"]: r["ready"][on[6:]]={"saw":a["saw"],"by":who["name"],"at":who["at"]}
        else: r["ready"].pop(on[6:],None)
    elif "stop" in a:
        if stage(r)!="approved": no("nobody_builds","plan",stage=stage(r))
        r["state"]="with the owner"; r["stopped"]={"by":who["name"],"at":who["at"]}
    elif its and "taken" in a:
        if "offers" in its: on_taken(p,r,its)
        its["closed"]=True
    elif "taken" in a: no("no_such_line","on")
    if not opens: on_done(p,r)
    if opens and r["state"]=="approved": r["state"]="with the owner"
    return new
add(NEEDS_,LOADS,IN,globals())

# approve: approve, drop
NEEDS_='approve'
LOADS={'approve': 'plan!, project!', 'drop': 'plan!, project!'}
IN={'approve': {'type': 'object', 'additionalProperties': False, 'required': ['saw'], 'properties': {'saw': {'type': 'string', 'minLength': 1}}}, 'drop': {'type': 'object', 'additionalProperties': False, 'required': [], 'properties': {}}}
def approve(r,p,a,who):
    pl,new=r['plan'],{}
    if a["saw"]!=view(r,[today(p,r),holds(p,r)]): no("new_since","saw")
    if stage(r)!="with the owner": no({"writing":"not_sent_yet","approved":"approved_already"}.get(stage(r),"plan_over"),"plan")
    if h:=for_owner(r)+for_agent(r): no("still_open","plan",open=[{"line":x["line"],"about":short(x["words"])} for x in sorted(h,key=lambda x: x["line"])])
    old=(r["approved"] or {"plan":{}})["plan"]      # what was said of a step holds on while the step and its lines are the same. The contract is tried again
    r["reports"]={"steps/"+k:r["reports"]["steps/"+k] for k in steps(r,"built","accepted") if work(old,k)==work(pl,k)}
    r["came_back"]=[k for k in r["came_back"] if find(pl,"steps",k) and asked(old,k)==asked(pl,k)]      # asked for something else, it is another step
    for l in r["lines"]:      # the owner wrote on it since: it is reviewed again
        on="steps/"+x["step"] if (x:=find(pl,"contract",l["on"][9:]) if l["on"].startswith("contract/") else None) else l["on"]
        if l["by"]=="owner" and on in r["reports"] and l["rev"]>=r["approved"]["rev"]: r["reports"][on]="built"
    r["state"]="approved"; r["stopped"]=None; r["rev"]+=1; new["rev"]=r["rev"]
    r["approved"]={"rev":r["rev"],"by":who["name"],"at":who["at"],"plan":copy.deepcopy(pl),"not_looked_at":unseen(r)}; r["gone"]=[]; r["wants"]={}; last_approved(r,pl)
    on_approval(p,r)
    return new
def drop(r,p,a,who):
    pl,new=r['plan'],{}
    leave(p,pl["id"]); r["state"]="dropped"; r["dropped"]={"by":who["name"],"at":who["at"]}
    return new
add(NEEDS_,LOADS,IN,globals())

# report: report
NEEDS_='write'
LOADS={'report': 'plan!, project!'}
FOUND={**S["properties"]["things"]["items"],"required":["name","label","about","state","uses"],"properties":{k:v for k,v in S["properties"]["things"]["items"]["properties"].items() if k!="key"}|{"state":{"enum":["there","goes"]}}}
LINE={**shape(["says"],says=T,check=shape(["does","gives"],does=T,gives=T),no_check=T),"oneOf":[{"required":["check"]},{"required":["no_check"]}]}
IN={'report':{'oneOf':[shape(["rev","step","state","text"],rev=N,step=T,state={"enum":["built","stuck","accepted","back"]},text=T,cause={"type":"string","pattern":"\\S"},change=T),shape(["rev","tried"],rev=N,tried={"type":"object","minProperties":1,"additionalProperties":shape(["state","text"],state={"enum":["kept","not"]},text=T)}),shape(["bug"],bug={"oneOf":[shape(["seen","cause","fix"],seen=T,cause=T,fix=T,issue=T),shape(["seen","harm","issue"],seen=T,harm=T,issue=T)]},change=T),shape(["rev","noticed"],rev=N,noticed={"type":"object","propertyNames":{"pattern":"^[a-z0-9-]{1,64}/[a-z0-9-]{1,64}$"},"additionalProperties":LINE}),shape(["found"],found={"type":"object","minProperties":1,"propertyNames":{"pattern":"^[a-z0-9-]{1,64}$"},"additionalProperties":FOUND})]}}
def report(r,p,a,who):
    if "bug" in a or "found" in a:          # from any window. It changes nothing on the plan
        if not r["approved"]: later("plan","it was never approved","keep it where the project keeps such things")
    else:
        mine(r,who)
        if r["state"]!="approved" or r["approved"]["rev"]!=a["rev"]: later("rev","that isn't approved now: it is "+stage(r)+(", and the owner stopped it" if r["stopped"] else ""),"todo")
        if stage(r)=="writing": later("plan","; ".join(r["outdated"]),"write and send it again: the owner approved it on what was there before")
        if "noticed" in a: noticed(r,p,a["noticed"],who)
        elif "tried" in a: tried(r,a["tried"])
        else: step(r,a["state"],a,who)
    r["told"].append({**a,"by":who["name"]+"/"+who["session"],"at":who["at"]})
    if "project" in a.get("found",{}): later("found/project","that key stands for the whole project","another key")
    for k,x in a.get("found",{}).items(): on_found(p,r,k,x)
    on_done(p,r)
    return {}
def step(r,st,a,who):
    k=a["step"]; q="steps/"+k
    if not find(r["plan"],"steps",k): later("step","not in the approved plan")
    if st=="built" and before(r,k): later("step","first these have to be accepted: "+", ".join(before(r,k)),"todo")
    if st=="built" and unready(r): later("step","the owner hasn't set this up yet: "+", ".join(unready(r)),"wait")
    if st=="built" and k in r["came_back"] and PARTS["cause"] and "cause" not in a: no("cause_missing","cause")
    if st=="accepted" and k not in steps(r,"built"): later("step","it isn't reported as built","build")
    if st=="back" and k not in steps(r,"built","accepted"): later("step","it isn't reported as built","build")
    if st in("built","accepted") and any(l["on"]==q for l in lines(r,"agent")): later("step","the owner hasn't answered on it yet","wait")
    r["reports"]={x:v for x,v in r["reports"].items() if x.startswith("steps/") and x!=q}      # whatever changes on a step, all is tried again
    if st!="back": r["reports"][q]=st
    r["came_back"]=[x for x in r["came_back"] if x!=k or st!="built"]+[k]*(st=="back" and k not in r["came_back"])
    if st=="stuck": line(r,"agent",q,"stuck: "+a["text"],who)
def noticed(r,p,ts,who):      # each one is a line that the owner takes or answers
    if left(r): later("noticed","not all is accepted: "+", ".join(left(r)),"todo")
    r["reports"]["noticed"]="looked"
    for k,x in ts.items():
        if offer(p,r,k,x) and not any(l["on"]=="contract/"+k and not l["closed"] for l in lines(r,"agent")): line(r,"agent","contract/"+k,"Nobody agreed on this: "+x["says"],who,offers=x)
def tried(r,ts):
    if left(r): later("tried","not all is accepted: "+", ".join(left(r)),"todo")
    for k in ts:
        if not find(r["plan"],"contract",k): later("tried/"+k,"not in the approved plan")
    for k,t in ts.items(): r["reports"]["contract/"+k]=t["state"]
    for k,t in ts.items():
        if t["state"]=="not":
            s=find(r["plan"],"contract",k)["step"]; r["reports"].pop("steps/"+s,None)
            if s not in r["came_back"]: r["came_back"].append(s)
add(NEEDS_,LOADS,IN,globals())

# grant: grant, revoke, connections
NEEDS_="grant"
LOADS={'grant': 'table!', 'revoke': 'table!', 'connections': 'table'}
NAME={"type":"string","pattern":"^[a-z0-9][a-z0-9-]{0,40}$"}; SOME={"type":"array","minItems":1,"items":{"enum":CAN}}
IN={"grant":shape(["to","can"],to=NAME,can=SOME,key={"type":"string","pattern":"^sha256:[0-9a-f]{64}$"}),"revoke":shape(["from"],**{"from":NAME,"can":SOME}),"connections":shape([])}
def grant(t,a,who): return {"can":give(t,who["project"],a["to"],a["can"],a.get("key"),{"by":who["name"],"at":who["at"]})}
def revoke(t,a,who): return {"can":take_back(t,who["project"],a["from"],a.get("can"),{"by":who["name"],"at":who["at"]})}
def connections(t,a,who): return {"result":[{"name":n,"can":{p:x for p,x in c["can"].items()},"changed":c["changed"]} for n,c in sorted(t["connections"].items())]}
add(NEEDS_,LOADS,IN,globals())

# In place of Dolt here.
def load(x):
    try: return json.loads(x)
    except ValueError: return None
class Sql:
    def __init__(s,f): s.c=sqlite3.connect(f,isolation_level=None,timeout=20); s.c.execute("create table if not exists r(kind,project,plan,n int,rec,at,unique(kind,project,plan,n))"); s.c.execute("create table if not exists a(who,ask,what,answer,unique(who,ask))")
    def find(s,who,ask): return s.c.execute("select what,answer from a where who=? and ask=?",(who,ask)).fetchone()
    def add(s,who,ask,what,answer,records):
        try: s.c.execute("begin immediate")
        except sqlite3.OperationalError: raise Busy
        try:
            if k:=s.find(who,ask): raise Known(k)
            for k_,pj,p,rec,base in records:
                if s.c.execute("select coalesce(max(n),0) from r where kind=? and project=? and plan=?",(k_,pj,p)).fetchone()[0]!=base: raise First
                s.c.execute("insert into r values(?,?,?,?,?,?)",(k_,pj,p,base+1,json.dumps(rec),time.time()))
            s.c.execute("insert into a values(?,?,?,?)",(who,ask,what,json.dumps(answer))); s.c.execute("commit")
        except BaseException: s.c.execute("rollback"); raise
    def get(s,k_,pj,p,at=None):
        r=s.c.execute("select n,rec from r where kind=? and project=? and plan=? and n<=? order by n desc limit 1",(k_,pj,p,at or 2**60)).fetchone(); return (r[0],load(r[1])) if r else (0,None)
    def list(s,k_,pj): return [(p,*s.get(k_,pj,p)) for (p,) in s.c.execute("select distinct plan from r where kind=? and project=? order by plan",(k_,pj)).fetchall()]

# The one way in: who asks, may they, is it well formed. Then load, hand to the feature, save, tell. Knows no rule of a plan.
WHERE={*S["properties"],"ask","v","id","do","project","connection","args","rev","saw","on","choose","says","ready","stop","handled","step","tried","to","from","can","key"}
KINDS=("plan","table","project")
OUTSIDE={x["properties"]["do"]["const"]:set(x["properties"]) for x in json.load(open(os.path.dirname(os.path.abspath(__file__))+"/../asks.schema.json"))["$defs"].values() if "do" in x.get("properties",{})}      # what stands beside `args` in each ask
def quiet(f):          # the bell and the trace never fail an ask
    def g(*a,**k):
        try: f(*a,**k)
        except Exception: pass
    return g
class Core:
    def __init__(s,store,bell=lambda *a:None,trace=lambda *a,**k:None): s.s,s.bell,s.trace=store,quiet(bell),quiet(trace); s.heard={}; s.began=int(time.time()*1000)
    def owner_key(s,anew=False):      # for whoever runs the core, at its start. Not an ask. The key is given once
        while True:
            n,t=s.table()
            if n and not t: raise RuntimeError("the table of connections can't be read: bring the backup back")
            if t and not anew: return None
            key=secrets.token_hex(16); t={**t,"owner":seal(key)} if t else new_table(seal(key)); i=secrets.token_hex(8)
            try: s.s.add("core/",i,i,{},[("access","","",t,n)]); return key
            except First: pass
    def handle(s,who,ask):
        i=ask.get("id") if isinstance(ask,dict) else None
        of_ask=isinstance(i,str) and 1<=len(i)<=200; i=i if of_ask else secrets.token_hex(8)      # a random one belongs to the answer only
        def refuse(why): return {"id":i,"ok":False,"why":why}
        def fail(code,f): return refuse(error(code,f,most=32))
        try:
            try: json.dumps(ask,ensure_ascii=False,allow_nan=False).encode()
            except (ValueError,TypeError): i=secrets.token_hex(8); of_ask=False; no("not_json","ask")
            if len(json.dumps(ask))>1_000_000: no("ask_too_large","ask",most=1)
            fits(ask)
            if isinstance(ask,dict) and ask.get("v")!=VER: no("other_version","v",ours=VER,theirs=theirs(ask.get("v")))
            for e in V(shape(["v","id","do"],v={"const":VER},id={**T,"maxLength":200},do={"enum":list(ASKS)},project={**T,"maxLength":100},plan=S["properties"]["id"],args={"type":"object"})).iter_errors(ask): together(misfit([e]))
            if x:=set(ask)-OUTSIDE[ask["do"]]: x=sorted(x)[0]; no("field_unknown",x if is_name(x) else "ask")
            t=s.table()[1]; name=who_is(t,who["key"]); me=who.get("session",""); w=name+"/"+me
            a,do,pj,p=ask.get("args",{}),ask["do"],ask.get("project"),ask.get("plan"); capability,form,on,f=ASKS[do]; on=on.split(", "); s.trace(i,"in",who=w,do=do)
            if len(me)>200: no("window_name","connection",most=200)
            def done(x): s.trace(i,"out",ok=True); return {"id":i,"ok":True,**x}
            if on==["nothing"]:
                together(misfit(V(form).iter_errors(a),lambda p: ["args",*p]))
                return done(f(a,who))
            if not pj and do=="list":
                together(misfit(V(form).iter_errors(a),lambda p: ["args",*p])); return done(s.lists(a,name,t,me))
            if not pj and on[0].strip("!")!="table": no("field_missing","project")
            can=may(t,name,pj,capability); can=[c for c in can if c in {x[0] for x in ASKS.values()}]; who={"name":name,"key":who["key"],"session":me,"can":can,"project":pj,"at":s.now(),"id":ask["id"],"agent":lambda w: s.agent(pj,w)}
            if "write" in can and me: s.hears(pj,me)
            if (capability=="write" or "waits" in on and "write" in can) and not me: no("window_missing","connection")
            together(misfit(V(form).iter_errors(a),lambda p: ["args",*p]))
            if do=="list" and a: no("field_unknown","args/"+min(a))
            if on[0] in("plan","plan!") and not p: no("field_missing","plan")
            if not any("!" in x for x in on): return done(s.look(on,f,pj,p,a,who))
            sig=mark([do,pj,p,a]); same=lambda k: json.loads(k[1]) if k[0]==sig else no("id_used","id")
            if k:=s.s.find(w,i): return same(k)
            for _ in range(200):
                try: return s.change(on,f,pj,p,a,who,w,i,sig,done)
                except First: time.sleep(.005)
                except Known as e: return same(e.args[0])
            no("too_many","ask")
        except No as e: f=str(e.args[0]["field"]).split("/")[0]; s.trace(i,"out",ok=False,code=e.args[0]["code"],field=f if f in WHERE else "?"); return refuse(e.args[0])
        except RecursionError: return fail("ask_too_deep","ask")
        except Busy: return fail("store_busy","store")
        except Exception as e: s.trace(i,"broke",error=type(e).__name__); return fail("maybe_saved" if of_ask else "broke","blueprint")
    # which agents are there: only in memory. `waits` is how many of its asks wait now. No time here is before one that was given
    def hears(s,pj,w,waits=0): h=s.heard.setdefault((pj,w),{"at":0,"waits":0}); h["at"]=max(getattr(s,"last_at",0),int(time.time()*1000)); h["waits"]+=waits
    def agent(s,pj,w): h=s.heard.get((pj,w)); return {"is":"listening" if h["waits"] else "seen","at":h["at"]} if h else {"is":"not heard","since":s.began}
    def now(s): s.last_at=max(getattr(s,"last_at",0)+1,int(time.time()*1000)); return s.last_at      # in order, also within one moment
    def table(s): n,t=s.s.get("access","",""); return n,t if whole(t) else None
    def load(s,kind,pj,p,who=None):          # one record: the plan, the table, and later the project's own
        if kind=="table": return ("access","",""),*s.table()
        if kind=="project":
            n,r=s.s.get("project",pj,"")
            if n and not known(r): later("project","what is known about it can't be read","bring the backup back")
            return ("project",pj,""),n,r or new_project()
        n,r=s.s.get("plan",pj,p); r=r and readable(r)
        if not r: r=new_plan(p,who["session"]) if who and not n else no("plan_unreadable" if n else "plan_unknown","plan")
        return ("plan",pj,p),n,r
    def known(s,pj):
        n,r=s.s.get("project",pj,""); return r if n and known(r) else new_project()
    def see(s,at):          # a plan is looked at together with the contract as it is now. That is never saved
        pr=next((r for k,_,r in at if k[0]=="project"),None)
        for k,_,r in at:
            if k[0]=="plan": r["outdated"]=outdated(pr,r) if pr else []
    def lists(s,a,name,t,me):          # of all projects. It has no summaries: every plan is read whole here
        can=lambda q: lines_of(t,name).get(q,[]); rows=[]
        for q in [q for q in lines_of(t,name) if "read" in can(q)]:
            pr=s.known(q)
            for p,n,r in s.s.list("plan",q):
                r=r and readable(r)
                if r: r["outdated"]=outdated(pr,r)
                w=waits_for(r,{"can":can(q),"session":me}) if r else None; rows.append(((not w,q,p),r,w,bool(r) and stage(r) in("done","dropped") and not w))
        waiting=sum(bool(w) for _,_,w,_ in rows); of=mark("done" in a); after=None; first=waits=mark(sorted([q,p] for (_,q,p),_,w,_ in rows if w))
        if "page_token" in a:
            try: its,first,after=json.loads(bytes.fromhex(a["page_token"])); after=tuple(after); assert its==of
            except Exception: no("page_token_unknown","args/page_token")
        rows=sorted((x for x in rows if x[3]==("done" in a)),key=lambda x: x[0]); rows=[x for x in rows if after is None or x[0]>after]; size=int(a.get("page_size",100)); page=rows[:size]
        one=lambda at,r,w: {"project":at[1],"plan":at[2],**({"unreadable":True} if not r else {**listed(r,s.agent(at[1],r["has"])),**({"waits":w} if w else {})})}
        return {"result":[one(at,r,w) for at,r,w,_ in page],"parts":PARTS,"waiting":waiting,**({"start_again":True} if first!=waits and "done" not in a else {}),**({"projects":lines_of(t,name)} if after is None else {}),**({"next_page_token":json.dumps([of,first,page[-1][0]]).encode().hex()} if len(rows)>size else {})}
    def look(s,on,f,pj,p,a,who):
        waits=[]
        try: return s.looks(on,f,pj,p,a,who,waits)
        finally:
            for w in waits: s.hears(pj,w,-1)
    def looks(s,on,f,pj,p,a,who,waits):
        if "plans" not in on: at=[s.load(k,pj,p) for x in on if (k:=x.strip("!")) in KINDS]; s.see(at); return f(*[r for _,_,r in at],a,who)
        end=time.time()+a.get("wait",0); before=None
        while True:
            all_=[(p,n,r and readable(r)) for p,n,r in s.s.list("plan",pj)]; rs=[r for _,_,r in all_ if r]; pr=s.known(pj)
            for r in rs: r["outdated"]=outdated(pr,r)
            un={"unreadable":u} if (u:=[p for p,_,r in all_ if not r]) else {}; m=mark([[p,n] for p,n,_ in all_])
            news=[(r["plan"]["id"],stage(r) in("done","dropped"),w) for r in rs if r["has"]==who["session"] for w in[[x for x in todo(r,who) if "build" in x or "have another agent review" in x or not {"accepted","waits for the setup","waits for the owner"}&set(x)]]] if "write" in who["can"] else m      # what ends the wait: for an agent only its work, or the end of its plan
            same=m==a.get("mark") if before is None else news==before; before=news
            if "wait" not in a or not same or time.time()>=end: return {**f(rs,a,who),**({"mark":m} if "waits" in on else {}),**un}
            if not waits and "write" in who["can"]: s.hears(pj,who["session"],1); waits.append(who["session"])
            time.sleep(.05); t=s.table()[1]; who["can"]=may(t,who_is(t,who["key"]),pj,"read")
    def change(s,on,f,pj,p,a,who,w,i,sig,done):
        at=[s.load(k,pj,p,who if "begins" in on else None) for x in on if (k:=x.strip("!")) in KINDS]
        for (k,_,_),_,r in at:
            if k=="plan": living(r)
        s.see(at); new=[copy.deepcopy(r) for _,_,r in at]; ans={"id":i,"ok":True,**f(*new,a,who)}
        s.s.add(w,i,sig,ans,[(*k,{q:v for q,v in r.items() if q!="outdated"},n) for (k,n,old),r in zip(at,new) if k[0].replace("access","table")+"!" in on and (k[0]!="project" or r!=old)]); s.trace(i,"saved"); s.bell(pj,p); return done({k:v for k,v in ans.items() if k not in("id","ok")})
