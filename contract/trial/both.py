"""The same random games on this trial and on another core, ask by ask. It stops at the first answer that differs.

python3 both.py 0 200 [--without report,things,search] <the command that starts the other core>

`--without`: the asks that the other core can't do yet. Nobody asks them. It has to refuse each of them with `do`, and
whatever else it refuses is a difference.

That command gets a new folder for its store as the last argument. It writes {"owner": <the owner's key>} first, and then
an answer for each line that it reads: {"key", "session", "ask"}. With no command, the trial plays against itself."""
import json,os,subprocess,sys,tempfile
import core,fuzz,games,ways
PLAY,LOG,COUNT,HAS=[],[],[0],set()          # the other core of this game, the last asks, how many there were, and the projects where PART has its rights
PART=[{"key":f"only {can}","session":"","may":can} for can in("answer","approve","read")]          # no game has a key with a part of the owner's rights
class Differs(Exception): pass
class Other:
    def __init__(s,owner):
        s.p=subprocess.Popen([*CMD,tempfile.mkdtemp()],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True); s.names={}; s.back={}; s.keys={owner:s.line()["owner"]}
    def line(s):
        if not (t:=s.p.stdout.readline()): raise Differs("the other core stopped")
        return json.loads(t)
    def ask(s,who,ask):          # a mark is each core's own, so it goes over as the one that the other gave for the same place
        ask=json.loads(json.dumps(ask)); a=ask.get("args",{}); at=(ask.get("project"),ask.get("plan"),a.get("on","view"))
        if "saw" in a: a["saw"]=s.names.get((at,a["saw"]),a["saw"])
        s.p.stdin.write(json.dumps({"key":s.keys.get(who["key"],who["key"]),"session":who.get("session",""),"ask":ask})+"\n"); s.p.stdin.flush(); return s.line()
    def same(s,x,y,at,path=()):
        where="/".join(map(str,path)) or "the answer"
        if type(x)!=type(y): raise Differs(f"{where}: here {x!r}, there {y!r}")
        if isinstance(x,dict):
            if x.keys()!=y.keys(): raise Differs(f"{where}: only here {sorted(x.keys()-y.keys())}, only there {sorted(y.keys()-x.keys())}")
            for k in x:
                if k in("at","since") and isinstance(x[k],int)and isinstance(y[k],int): continue      # the clock
                if path==() and k=="why": s.same(x[k]["field"],y[k]["field"],at,("why","field")); continue      # the words of a refusal are free
                s.same(x[k],y[k],at,(*path,k))
        elif isinstance(x,list):
            if len(x)!=len(y): raise Differs(f"{where}: here {x}, there {y}")
            for i,(p,q) in enumerate(zip(x,y)): s.same(p,q,at,(*path,i))
        elif place:=s.place(path):          # the same mark as long as nothing changed, and another one after a change
            if s.names.setdefault(((*at,place),x),y)!=y or s.back.setdefault(((*at,place),y),x)!=x: raise Differs(f"{where}: one core says that {place} changed, and the other doesn't")
        elif x!=y: raise Differs(f"{where}: here {x!r}, there {y!r}")
    def place(s,path):
        if path in(("mark",),("result","view")): return path[-1]
        if path[:2]==("result","marks"): return path[2]
        if len(path)==4 and path[1]=="lines" and path[3]=="change": return "a line"
        if len(path)==4 and path[1]=="wrote" and path[3]=="mark": return "contract/"+path[2]
        if len(path)==4 and path[1] in("seen","ready") and path[3]=="saw": return {"seen":"decisions/","ready":"setup/"}[path[1]]+path[2]
key_of,alone=core.Core.owner_key,core.Core.handle
def owner_key(self,*a):          # a new core here is a new one there
    key=key_of(self,*a)
    if PLAY: PLAY.pop().p.kill()
    HAS.clear()
    PLAY.append(Other(key)); return key
def both(self,who,ask):
    x=json.loads(json.dumps(alone(self,who,ask)))
    if ask.get("do") in fuzz.CANT: return x
    LOG.append(ask); COUNT[0]+=1; y=PLAY[0].ask(who,ask); PLAY[0].same(x,y,(ask.get("project"),ask.get("plan"))); lists(self,who,ask)
    if x["ok"] and core.ASKS[ask["do"]][0]!="read" and ask.get("project"): parts(self,ask)
    return x
def parts(self,ask):          # after every change, what waits for a key with a part of the rights
    pj=ask["project"]
    for who in PART:
        two=lambda by,do,**a: (q:={"v":core.VER,"id":f"part {COUNT[0]} {do} {who['may']}","do":do,"project":pj,"args":a},LOG.append(q),PLAY[0].same(json.loads(json.dumps(alone(self,by,q))),PLAY[0].ask(by,q),(pj,None)))
        if pj not in HAS: two(self.owner,"grant",to=f"only-{who['may']}",can=sorted({"read",who["may"]}),key=core.seal(who["key"]))
        two(who,"todo"); lists(self,who,ask)
    HAS.add(pj)
def pages(self,who,pj,a):          # the lines of this list, to the last page, and both cores give the same
    n,mine,theirs,all_=COUNT[0],None,None,[]
    while True:
        q=lambda token: {"v":core.VER,"id":f"list {n} {token and len(token)}"[:200],"do":"list",**({"project":pj} if pj else {}),"args":{**a,**({"page_token":token} if token else {})}}
        LOG.append(q(mine)); x=json.loads(json.dumps(alone(self,who,q(mine)))); y=PLAY[0].ask(who,q(theirs)); mine,theirs=x.pop("next_page_token",None),y.pop("next_page_token",None)
        PLAY[0].same({k:v for k,v in x.items() if k!="id"},{k:v for k,v in y.items() if k!="id"},(pj,None))
        if bool(mine)!=bool(theirs): raise Differs("only one core has another page")
        if not x["ok"]: return None,()
        all_+=x["result"]
        if not mine: return all_,x.get("can",())
def lists(self,who,ask):          # no game asks for the list, so after every ask both give it here, of all projects and of this one
    n,pj,p=COUNT[0],ask.get("project"),ask.get("plan")
    for of in(None,pj) if isinstance(pj,str) and pj else(None,):
        (open_,can),(done,_)=pages(self,who,of,{"page_size":1+n%3}),pages(self,who,of,{"done":True,"page_size":1+n%2})
    if not(of and open_ is not None and isinstance(p,str)): return
    see=lambda do,**k: json.loads(json.dumps(alone(self,who,{"v":core.VER,"id":f"{do} {n}","do":do,"project":pj,**k})))          # a line says what `read` and `todo` say
    line=next((x for x in open_+done if x["plan"]==p),None); r,t=see("read",plan=p),see("todo")
    if not r["ok"] or not t["ok"]: return
    if not line: raise Differs(f"`read` gives {p}, and no list has it")
    r=r["result"]; what=next((x["what"] for x in t["result"] if x["plan"]==p),[])
    for k,v in(("stage",r["stage"]),("has",r["has"]),("title",r["plan"].get("title"))):
        if line.get(k)!=v: raise Differs(f"the list says {k} {line.get(k)!r} of {p}, and `read` {v!r}")
    if "write" not in can and bool(line.get("waits"))!=bool(what): raise Differs(f"the list says {line.get('waits')} of {p}, and `todo` {what}")
LATER={"report":({"rev":1,"step":"s","state":"built","text":"x"},{"plan":"x"}),"things":({},{}),"search":({"words":"x"},{})}          # what can be left out
def without(names):          # whoever starts it says what is left out, and never the other core
    if no:=set(names)-set(LATER): sys.exit(f"--without takes only {', '.join(LATER)}, and not {', '.join(sorted(no))}")
    o=Other("owner"); ask=lambda key,do,args,**k: o.ask({"key":key,"session":"w1"},{"v":core.VER,"id":do,"do":do,"project":"p",**k,"args":args}); ask("owner","grant",{"to":"cli","can":["read","search","write"],"key":core.seal("k")})
    for do,(args,k) in LATER.items():
        if ((ask("k",do,args,**k).get("why") or {}).get("field")=="do")!=(do in names): sys.exit(f"the other core can do `{do}`: take it out of --without" if do in names else f"the other core refuses `{do}` to a connection that may do it")
    o.p.kill(); return names
def serve(folder):
    c=core.Core(core.Sql(folder+"/x.db")); print(json.dumps({"owner":c.owner_key()}),flush=True)
    for l in sys.stdin: q=json.loads(l); print(json.dumps(c.handle({"key":q["key"],"session":q["session"]},q["ask"])),flush=True)
if __name__=="__main__":
    if sys.argv[1]=="serve": serve(sys.argv[2]); sys.exit()
    CMD=sys.argv[3:]; OUT=[]
    if CMD[:1]==["--without"]: OUT,CMD=CMD[1].split(","),CMD[2:]
    CMD=CMD or [sys.executable,os.path.abspath(__file__),"serve"]; core.Core.owner_key,core.Core.handle=owner_key,both
    fuzz.CANT.update(without(OUT)); plays=[("fuzz",fuzz.play),("fuzz, often",lambda seed: fuzz.play(seed,often=True)),("fuzz, one line",fuzz.life),("fuzz, one decision",fuzz.took)]+[("games",games.game)]*(not fuzz.CANT&games.ASKS)+[("ways, order",ways.one)]+[(f"ways, {x}",lambda seed,x=x: ways.play(seed,x)) for x in ways.AGENTS]
    if OUT: print("left out:",", ".join(OUT)+(". So games.py isn't played" if fuzz.CANT&games.ASKS else ""))
    for seed in range(int(sys.argv[1]),int(sys.argv[2])):
        for name,play in plays:
            LOG.clear()
            try: play(seed)
            except Differs as e: sys.exit(f"{name} {seed}, after {len(LOG)} asks: {e}\n"+"\n".join(json.dumps(q) for q in LOG[-6:])+"\nLook it up in contract/messages.md. The text is right over both. Where it leaves a wording, an order or a count open, the two only have to agree.")
    print("the same answers:",sys.argv[1:3],COUNT[0],"asks")
