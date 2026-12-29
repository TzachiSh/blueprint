"""Random asks, only through `handle`. The test keeps its own record of who said and saw what, and compares.
Each seed is two games: one as the work goes, and one where the owner often changes their mind and somebody asks what has to be refused."""
import os,random,sys,tempfile,copy
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from owner import Core,Sql,VER
from core import OUTSIDE
O={"name":"page","can":{"p":["read","search","answer","approve"]}}; A={x:{"name":"cli","can":{"p":["read","search","write"]},"session":x} for x in("w1","w2")}
CANT=set()          # the asks that are left out, set by both.py. Nobody asks them
def around(R,l):          # what an agent writes around a sentence: a setting, a secret one, or that it ends
    x=R.choice(["ends","setting","setting","secret"]); return {**l,"ends":True} if x=="ends" else {**l,"setting":{"name":R.choice(["DAYS","HOURS"]),"type":"n",**({"secret":True} if x=="secret" else {"default":R.choice(["d-1","d-2","d-3"])})}}
def find(pl,on):          # the line as it stands in the plan, without its key and what `around` writes
    return next(({k:v for k,v in x.items() if k not in("key","setting","ends")} for x in pl["contract"] if "contract/"+x["key"]==on),None)
def play(seed,turns=60,often=False):
    R=random.Random(seed); b=Core(Sql(tempfile.mkdtemp()+"/x.db")); i=[0]; log=[]; cnt={}
    said={}; ways={}; saw={}; wrote={}; t_step={}; t_kept=[-1]; approved=[None]; was=[None]; since=[0]; said_at={}; clock=[0]; named=set(); own={}; there=[False]; came=set(); lines_of=[{}]; mk=[None]; ever=[False]; written={}          # did anybody write anything since they began to choose there
    def bad(w): raise AssertionError(f"seed {seed}: {w}\n"+"\n".join(map(str,log[-9:])))
    def raw(who,do,**a): i[0]+=1; return b.handle(who,{"v":VER,"id":str(i[0]),"do":do,"project":"p",**({"plan":"x"} if "plan" in OUTSIDE[do] else {}),"args":a})
    def go(who,do,must=False,**a):
        nonlocal came
        if do in CANT: return {"ok":False}
        before=raw(O,"read").get("result"); r=raw(who,do,**a); clock[0]+=1; log.append((who.get("session","owner"),do,a,r.get("why") or "ok"))
        if must and not r["ok"]: bad("todo told to do it, and it was refused")
        if not r["ok"]: return r
        cnt[do]=cnt.get(do,0)+1; now=raw(O,"read")["result"]
        m=raw(O,"todo")["mark"]
        if now!=before and m==mk[0]: bad("something changed, and a waiting side isn't woken")
        mk[0]=m
        for k in a.get("remove",[]):
            if k.split("/")[0] in("decisions","contract") and len(now["gone"])!=len(before["gone"])+1: bad("taken out, and not shown")
        if do=="write":
            for k in written: written[k]=True
            for k,v in a.get("set",{}).items():
                if k.startswith("decisions/"): wrote[k[10:]]={**v,"key":k[10:]}
            for k in a.get("remove",[]):
                if k.startswith("decisions/"): wrote.pop(k[10:],None)
        if do=="send":
            if (now["rev"],r.get("rev"))!=((before["rev"]+1,)*2 if any(h["n"] in ways and h["did"]=="done" for h in a["handled"]) else (before["rev"],None)): bad("the version, after a `done` to a way or without one")
            named.update(h["n"] for h in a["handled"])
            if any(h["n"] in ways and h["did"]=="done" and next((d["decided"] for d in now["plan"].get("decisions",[]) if "decisions/"+d["key"]==said[h["n"]][0]),None)!=said[h["n"]][1] for h in a["handled"]): bad("`done`, and `decided` isn't the way that the owner took")
            if any(h["n"] in ways and h["did"]=="done" and said[h["n"]][0][10:] in wrote and ways[h["n"]]==(p:=[x["says"] for x in now["plan"]["contract"] if x["key"]=="n/p1"]) and not any(("n/p1",x) in own for x in p) for h in a["handled"]): bad("the owner took another way, and the contract says the same")          # unless they wrote that line themselves: then the decision may be the change
        if do=="say" and "ready" in a: there[0]=a["ready"]
        if do=="say" and "says" in a:
            for k in written: written[k]=True
            # their sentence stands at once, and takes the place of an earlier one that nobody handled
            for n in [n for n in own.values() if n in said and n not in named and said[n][0]==a["on"]]: said.pop(n)
            said[r["n"]]=(a["on"],a["says"]); said_at[r["n"]]=clock[0]; own[(a["on"][9:],a["says"])]=r["n"]
            if a["says"]!=next((x["says"] for x in now["plan"]["contract"] if x["key"]==a["on"][9:]),None): bad("the owner wrote a line, and it isn't there")
            for q in [q for q in own if q[0]==a["on"][9:] and q[1]!=a["says"]]: del own[q]
        if do=="say" and a.get("stop") and (now["stage"]!="with the owner" or not now["stopped"]): bad("stopped, and it goes on")
        if do=="say" and "saw" in a and a["on"].startswith("decisions/"):
            saw[a["on"][10:]]=wrote[a["on"][10:]]      # what they looked at
        if do=="say" and "choose" in a:
            for n in [n for n,(on,w) in said.items() if on==a["on"] and n in ways]: said.pop(n)      # a new choice replaces the one before
            own_=a["choose"]==wrote[a["on"][10:]]["decided"]; o=next((l for l in before["lines"] if l["on"]==a["on"] and l.get("chosen") and not l["closed"]),None)
            same=o is not None and o["words"]==a["choose"]; w_=o is not None and written.get(a["on"],False); told="n" in r
            if told!=(same or not own_ or w_): bad("a line for the agent's own way with nothing written for another one, or none where one has to be")
            if same and r["n"]!=o["n"]: bad("the way that is open already got another line")
            if now["rev"]!=before["rev"]+(o is not None and not told): bad("the version")
            if o is None or not told: written[a["on"]]=False
            cnt["back, a line" if told else "back, none"]=cnt.get("back, a line" if told else "back, none",0)+(own_ and o is not None and not same)
            if "n" not in r and (len(now["lines"])!=len(before["lines"]) or now["stage"]!=before["stage"]): bad("the agent's own way gave it something to do")
        if do=="say" and "n" in r and ("words" in a or "choose" in a): said[r["n"]]=(a["on"],a.get("words") or a["choose"]); said_at[r["n"]]=clock[0]
        if do=="say" and "choose" in a and "n" in r and not same: ways[r["n"]]=[None] if own_ else [x["says"] for x in now["plan"]["contract"] if x["key"]=="n/p1"]
        if do=="report":
            if before["stage"] not in("approved","done") or approved[0] is None: bad("built while it wasn't approved")
            if "step" in a:
                k,st=a["step"],a["state"]; old=t_step.get(k,("",0))[0]
                if st=="built" and k=="s2" and "s1" in now["plan"]["steps"][1].get("depends_on",[]) and t_step.get("s1",("",0))[0]!="accepted": bad("built on what isn't accepted")
                if st=="built" and now["plan"].get("setup") and not there[0]: bad("built, and the owner hasn't set it up")
                if st=="built" and k in came and "cause" not in a: bad("it came back, and nobody says why")
                came=came-{k} if st=="built" else came|{k} if st=="back" else came
                if st=="accepted" and old!="built": bad("accepted, and nobody built it")
                t_step[k]=(st,clock[0]); t_kept[0]=-1
            elif any(t_step.get(k,("",0))[0]!="accepted" for k in("s1","s2")): bad("compared before all is accepted")
            elif "noticed" in a: pass
            else:
                if t_kept[0]==-1: t_kept[0]={}
                t_kept[0].update({k:v["state"] for k,v in a["tried"].items()}); by={"contract/"+x["key"]:x for x in now["plan"]["contract"]}
                for k,v in a["tried"].items():
                    if v["state"]=="not": came.add(by["contract/"+k]["step"]); t_step.pop(by["contract/"+k]["step"],None)
        if do=="approve":
            ap=now["approved"]["plan"]
            if ap!=shown["plan"] or shown["lines"]!=before["lines"] or shown["gone"]!=before["gone"]: bad("approved what wasn't on the screen")
            if set(said)-named-set(): bad("approved, and words of the owner were never handled")
            for d in ap.get("decisions",[]):
                if (d["key"] in now["approved"]["not_looked_at"])!=(saw.get(d["key"])!=wrote[d["key"]]): bad("it isn't told right what the owner looked at")
            for (k,t),n in list(own.items()):
                if next((l["says"] for l in ap["contract"] if l["key"]==k),None)!=t:
                    is_=next((l["says"] for l in ap["contract"] if l["key"]==k),None)
                    if not is_ and now["holds"].get(k,{}).get("says")==t: continue          # left out of the plan, and it holds as before
                    if not any(l["by"]=="agent" and l["on"]=="contract/"+k and l["n"]>n and (f"your line {n}:" in l["words"] or (f'"{is_}"' if is_ else "taken out") in l["words"]) for l in now["lines"]): bad("the agent changed the owner's sentence, and didn't say so")
            if b_:=before["approved"]:          # what they approved is gone or different: they got a reason, or a line about it
                why=lambda pl: {(x["line"],x["why"]) for x in pl.get("short",{}).get("was",[])}; new={k for k,_ in why(ap)-why(b_["plan"])}; at={x["key"]:x for x in ap["contract"]}
                for x in b_["plan"]["contract"]:
                    y=at.get(x["key"],{}); is_,was_=[[z.get(k) for k in("says","detail","setting")]+[bool(z.get("ends"))] for z in(y,x)]; secret=any(z.get("setting",{}).get("secret") for z in(y,x))
                    if is_!=was_ and x["key"] not in new and x["key"] not in now["wrote"] and not (not y and not x.get("ends") and now["holds"].get(x["key"],{}).get("says")==x["says"]):
                        cnt["no reason"]=cnt.get("no reason",0)+1
                        new_=["taken out"] if not y else [str(v) for v in(y["says"]!=x["says"] and f'"{y["says"]}"',y.get("detail")!=x.get("detail") and y.get("detail"),bool(y.get("ends"))!=bool(x.get("ends")) and("it ends" if y.get("ends") else "it stays")) if v]+[f'"{v}"' for k,v in y.get("setting",{}).items() if v!=x.get("setting",{}).get(k) and isinstance(v,str) and not(secret and k=="default")]
                        its=[l for l in now["lines"] if l["by"]=="agent" and l["closed"] and "did" not in l and l["on"]=="contract/"+x["key"] and x["says"] in l["words"] and l["rev"]>=b_["rev"]]; cnt["no reason, "+("setting" if y and is_[2]!=was_[2] else "ends" if y and is_[3]!=was_[3] else "other")]=cnt.get("no reason, "+("setting" if y and is_[2]!=was_[2] else "ends" if y and is_[3]!=was_[3] else "other"),0)+1
                        if not any(all(v in l["words"] for v in new_) for l in its): bad(f"something that they approved changed without a reason, and they didn't hear all of it: {new_}")
                        if secret and any(str(z.get("setting",{}).get("default")) in l["words"] for l in its for z in(y,x) if z.get("setting",{}).get("default")): bad("the value of a secret is in the words")
            approved[0]=now["rev"]; t_kept[0]=-1; text={x["key"]:(x,[l for l in ap["contract"] if l["step"]==x["key"]]) for x in ap["steps"]}
            for k in list(t_step):
                if t_step[k][0] not in("built","accepted") or text.get(k)!=was[0].get(k): del t_step[k]
            for n,(on,w) in said.items():
                k=next((l["step"] for l in ap["contract"] if on=="contract/"+l["key"]),on[6:] if on.startswith("steps/") else "")
                if k in t_step and said_at[n]>=since[0]: t_step[k]=("built",t_step[k][1])
            came={k for k in came if k in text and lines_of[0].get(k)==text[k][1]}; lines_of[0]={k:v[1] for k,v in text.items()}; was[0]=text; since[0]=clock[0]
            if any((now["reports"].get("steps/"+k) in("built","accepted"))!=(k in t_step) or k in t_step and now["reports"]["steps/"+k]!=t_step[k][0] for k in text): bad("what was accepted didn't stay, or what was changed did")
        elif do in("write","say") and now["stage"] in("writing","with the owner"): approved[0]=None
        if now["stage"] in("approved","done") and now["plan"]!=now["approved"]["plan"]: bad("approved, and the plan is another")
        for n,(on,w) in said.items():
            l=now["lines"][n-1]
            if (l["on"],l["words"])!=(on,w): bad("a line of the owner changed")
            if l["closed"] and n not in named: bad("closed without being handled")
            if l.get("did")=="not" and not any(f"your line {n}:" in x["words"] and x["by"]=="agent" for x in now["lines"]): bad("a refusal isn't told")
        o=raw(O,"todo")["result"]; g=raw(A[now["has"]],"todo")["result"]; b_=next((x["build"] for y in g for x in y["what"] if "build" in x),[])
        if now["next"]!=b_: bad("the screen and the agent have another next step")
        other=raw(A["w2" if now["has"]=="w1" else "w1"],"todo")["result"]; p=now["stage"]
        if (p in("done","dropped"))!=(not o and not g): bad(f"{p}: owner {o}, agent {g}")
        if (p in("done","dropped"))==bool(other): bad("the other window isn't told")
        if p in("approved","with the owner"):
            for l in now["lines"]:
                if l["by"]=="agent" and not l["closed"] and not any(x.get("line")==l["n"] for x in o[0]["what"] if o) : bad("the owner doesn't hear a line")
        ever[0]|=p=="done"; n=raw(O,"things")["result"].get("n"); want="there" if ever[0] else "planned" if now["approved"] and p!="dropped" else None
        if (n and n["state"])!=want: bad(f"the blueprint says {n}, and it is {want}")
        if p=="done" and now["plan"].get("setup") and do=="report" and not there[0]: bad("done, and something isn't set up")
        if p=="done":
            k=raw(O,"things",thing="n")["result"]["contract"]
            if any((x["key"][2:] in k) if x.get("ends") else k.get(x["key"][2:],{}).get("says")!=x["says"] for x in now["approved"]["plan"]["contract"]): bad("done, and the contract says something else")
            if any(t_step.get(k,("",0))[0]!="accepted" for k in("s1","s2")) or t_kept[0]!={x["key"]:"kept" for x in now["plan"]["contract"]}: bad("done without all accepted and then compared")
            if any(l["on"]=="contract/n/p1" and not l["closed"] or not l["closed"] for l in now["lines"]): bad("done with an open line")
        return r
    dec=lambda x=None:{"about":"d","decided":x or R.choice("ab"),"why":str(R.randint(0,1)),"instead":[{"says":w,"means":"-"} for w in "abc"],"weight":R.choice(["large","small"]),"settles":["n/p1"]}
    step=lambda d:{"title":str(R.randint(0,2)),"depends_on":d}
    line=lambda t,k="s2":{"says":t,"step":k,"check":{"does":"d","gives":"g"}}
    shown=None
    go(A["w1"],"write",rev=0,set={"title":"t","about":"a","why":"w","today":"t","build":"b","steps/s1":step([]),"steps/s2":step(["s1"]),"contract/n/p1":line("p"),"contract/n/s1":line("s","s1"),"decisions/d1":dec(),"decisions/d2":dec(),"contract/n/m":line("m"),**({"setup/s":{"what":"w"}} if seed%2 else {}),"things/n":{"name":"n","label":"feature","about":"a","state":"new","uses":[]}})
    look=lambda who=O: raw(who,"read")["result"]; shown=look()
    calm=R.random()<.5                                 # half of the games mostly follow todo, so that they reach the end.
    ready=lambda v,**m: go(O,"say",on="setup/s",ready=v,saw=shown["marks"].get("setup/s") or "old",**m)
    def did(x,sets={}):          # `done` only while the owner's sentence stands
        if not x.get("rewritten"): return "done"
        c={l["key"]:l["says"] for l in look()["plan"]["contract"]}|{k[9:]:v["says"] for k,v in sets.items() if k.startswith("contract/")}
        return "done" if c.get(x["on"][9:])==x["words"] else "not"
    def how(x):
        d=did(x); return d if x.get("rewritten") or d=="not" or R.random()<.7 else "not"
    def choose(k,c,**m): return go(O,"say",on="decisions/"+k,**({"choose":c} if c else {"seen":True}),saw=shown["marks"].get("decisions/"+k) or "old",**m)
    def refused(r):          # each of these has to be, whatever the plan says by now
        me=A[r["has"]]; rev=r["rev"]; what=R.choice(["old","id","who","way","circle","part","secret"])
        if what=="old": x=go(me,"write",rev=rev-1,set={"why":"old"})
        elif what=="id":
            if not go(O,"say",on="plan",words="once")["ok"]: return
            ask={"v":VER,"id":"same%d"%i[0],"do":"take","project":"p","plan":"x","args":{}}
            if not b.handle(me,ask)["ok"]: bad("whoever has it can't take it")
            x=b.handle(me,{**ask,"do":"write","args":{"rev":rev,"set":{"why":"same id"}}})
        elif what=="who": x=R.choice([lambda: go(O,"write",rev=rev,set={"why":"o"}),lambda: go(me,"approve",saw=r["view"]),lambda: go(me,"say",on="plan",words="a"),lambda: go(O,"take")])()
        elif what=="way": x=go(O,"say",on="decisions/d2",choose="nobody wrote it",saw=r["marks"].get("decisions/d2") or "old")
        elif what=="circle": x=go(me,"write",rev=rev,set={"steps/s1":step(["s2"])})
        elif what=="part":
            if not go(me,"write",rev=rev,remove=["why"])["ok"]: return
            x=go(me,"send",rev=rev+1,handled=[]); go(me,"write",rev=rev+1,set={"why":"z"})
        else: x=go(me,"write",rev=rev,set={"contract/n/m":{**line("m"),"setting":{"name":"api_key","type":"text","default":"x"}}})
        if x["ok"]: bad("taken, and it had to be refused: "+what)
    for t in range(turns):
        if R.random()<.7: shown=look()
        if R.random()<(.93 if calm else .35 if often else .6):
            if R.random()<.5:
                fresh=R.random()<.8
                if fresh: shown=look()
                w=raw(O,"todo")["result"]; m={"must":fresh}
                if not w: continue
                x=w[0]["what"][0]
                if x.get("not looked at") and R.random()<.5: choose(x["not looked at"][0],R.choice(["a","b","c",None,None,None]),**m)
                elif "set up" in x:
                    if R.random()<.5: r=look(); go(A[r["has"]],"report",rev=r["rev"],step="s1",state="built",text="early")      # an agent that doesn't wait
                    ready(True,**m)
                elif "line" in x:
                    if R.random()<.7: go(O,"say",on=f"line/{x['line']}",taken=True,**m)
                    else: go(O,"say",on=f"line/{x['line']}",words="on it",**m)
                else: go(O,"approve",saw=shown["view"],**m)
            else:
                r=look(); who=A[r["has"]]; w=raw(who,"todo")["result"]; w=w[0]["what"] if w else []
                if R.random()<.15:          # an agent that doesn't go by the guide
                    if R.random()<.5: go(who,"report",rev=r["rev"],step="s2",state=R.choice(["built","accepted"]),text="early")
                    else: go(who,"write",rev=r["rev"],set={"contract/n/p1":line("other %d"%t)} if R.random()<.4 else {k:{x:y for x,y in around(R,(find(r["plan"],k) or line("m"))).items() if x!="ends" or r["today"].get(k[9:]) or r["holds"].get(k[9:])} for k in[R.choice(["contract/n/p1","contract/n/m"])]}); go(who,"send",rev=look()["rev"],handled=[{"n":x["line"],"did":"done","how":"h"} for x in w if "line" in x])
                    continue
                sw={}
                for x in w:
                    if x.get("chosen"): sw["contract/n/p1"]=line("for "+x["words"]+str(R.random())); k=x["on"][10:]; sw["decisions/"+k]=dec(x["words"])
                bu=next((x for x in w if "build" in x or "have another agent review" in x),None); ch=next((x for x in w if "have another agent try" in x or "and look for what nobody agreed on" in x),None)
                if sw: go(who,"write",must=True,rev=r["rev"],set=sw); r=look(); go(who,"send",must=True,rev=r["rev"],handled=[{"n":x["line"],"did":did(x),"how":"h"} for x in w if "line" in x])
                elif any("line" in x or "write and send" in x for x in w): go(who,"send",must=True,rev=r["rev"],handled=[{"n":x["line"],"did":how(x),"how":"h"} for x in w if "line" in x])
                elif bu and bu.get("have another agent review"): go(who,"report",must=True,rev=r["rev"],step=R.choice(bu["have another agent review"]),state=R.choice(["accepted"]*4+["back"]),text="x")
                elif bu and "build" in bu: go(who,"report",must=True,rev=r["rev"],step=(k:=R.choice(bu["build"])),state=R.choice(["built"]*7+["stuck"]),text="x",**({"cause":"c"} if k in came else {}))
                elif ch and "and look for what nobody agreed on" in ch: go(who,"report",must=True,rev=r["rev"],noticed=R.choice([{},{},{"n/more":{"says":"n","no_check":"-"}}]))
                elif ch: go(who,"report",must=True,rev=r["rev"],tried={k:{"state":R.choice(["kept"]*5+["not"]),"text":"x"} for k in ch["have another agent try"]})
        else:
            act=R.choice(["write","write","words","words","take","old","choose","drop","send","again","rewrite","rewrite","stop","unready"]+(["choose"]*12+["rewrite"]*4+["write"]*4+["refused"]*4+["any answer"]*5)*often); r=look(); who=A[R.choice(["w1","w2"])]
            if act=="write":
                k,v=R.choice([("decisions/d1",dec()),("decisions/d1",None),("decisions/d2",dec()),("steps/s1",step([])),("contract/n/m",line(str(R.random()))),("contract/n/m",None),("contract/n/m",{**line("m"),"detail":R.choice("xy")}),*[("contract/n/m",around(R,line(R.choice(["m","m2"]))))]*3,("short",{"was":[{"line":R.choice(["n/m","n/p1"]),"why":str(R.randint(0,3))}]}),("why",str(R.random())),("why","z")]); v={x:y for x,y in v.items() if x!="ends" or r["today"].get(k[9:]) or r["holds"].get(k[9:])} if isinstance(v,dict) else v; go(who,"write",rev=r["rev"],**({"remove":[k]} if v is None else {"set":{k:v}}))
            elif act=="words": go(O,"say",must=r["stage"]!="dropped",on=R.choice(["plan","steps/s1","steps/gone","decisions/d2","contract/n/m"]),words="w%d"%t)
            elif act=="rewrite": k=R.choice(["n/p1","n/m"]); go(O,"say",on="contract/"+k,says="mine %d"%t,saw=shown["marks"].get("contract/"+k) or "old")
            elif act=="stop": go(O,"say",on="plan",stop=True)
            elif act=="unready": shown=look(); ready(R.random()<.5)
            elif act=="take": go(who,"take")
            elif act=="old": go(O,"approve",saw=shown["view"])
            elif act=="choose": choose(R.choice(["d1","d2"]),R.choice(["a","b","c",None]))
            elif act=="refused": refused(r)
            elif act=="any answer": go(A[r["has"]],"send",rev=r["rev"],handled=[{"n":l["n"],"did":"done" if R.random()<.8 else "not","how":"h"} for l in r["lines"] if l["by"]=="owner" and not l["closed"] and R.random()<.95])
            elif act=="send": go(who,"send",rev=r["rev"],handled=[])
            elif act=="again": go(A[r["has"]],"report",rev=r["rev"],step=R.choice(["s1","s2"]),state=R.choice(["built","accepted","back"]),text="again",**R.choice([{},{"cause":"c"}]))
            elif R.random()<.1: go(O,"drop")
    cnt["done"]=look()["stage"]=="done"; return cnt
if __name__=="__main__":
    tot={}
    for s in range(int(sys.argv[1]),int(sys.argv[2])):
        for often in(False,True):
            for k,v in play(s,often=often).items(): tot[k]=tot.get(k,0)+v
    print("no rule broken:",tot)
