"""Random asks, only through `handle`. The test keeps its own record of who said and saw what, and compares.
Each seed is two games: one as the work goes, and one where the owner often changes their mind and somebody asks what has to be refused."""
import os,random,sys,tempfile,copy
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from owner import Core,Sql,VER
from core import OUTSIDE
from story import NAMED,GETS
O={"name":"page","can":{"p":["read","search","answer","approve"]}}; A={x:{"name":"cli","can":{"p":["read","search","write"]},"session":x} for x in("w1","w2")}
CANT=set()          # the asks that are left out, set by both.py. Nobody asks them
def around(R,l):          # what an agent writes around a sentence: a setting, a secret one, or that it ends
    x=R.choice(["ends","setting","setting","secret"]); return {**l,"ends":True} if x=="ends" else {**l,"setting":{"name":R.choice(["DAYS","HOURS"]),"type":"n",**({"secret":True} if x=="secret" else {"default":R.choice(["d-1","d-2","d-3"])})}}
def find(pl,on):          # the line as it stands in the plan, without its key and what `around` writes
    return next(({k:v for k,v in x.items() if k not in("key","setting","ends","already")} for x in pl["contract"] if "contract/"+x["key"]==on),None)
def root(lines,on):          # what words are about, through all the lines that they answer
    while on.startswith("line/"): on=lines[int(on[5:])-1]["on"]
    return on
def there_(pl,on):          # what stands at a place: a decision by what was decided
    h,_,k=on.partition("/"); x=next((x for x in pl.get(h,[]) if x["key"]==k),None) if h in("contract","decisions") else None
    return x and ({"says":x["decided"]} if h=="decisions" else {k:x[k] for k in("says","detail","setting","ends") if x.get(k)})
def play(seed,turns=60,often=False):
    R=random.Random(seed); b=Core(Sql(tempfile.mkdtemp()+"/x.db")); i=[0]; log=[]; cnt={}
    said={}; ways={}; saw={}; wrote={}; t_step={}; t_kept=[-1]; approved=[None]; was=[None]; since=[0]; said_at={}; clock=[0]; named=set(); own={}; there=[False]; came=set(); texts={"n/p1":["p"],"n/m":["m"]}; lines_of=[{}]; mk=[None]; ever=[False]; wish={}; out={}; took_={}; written={}          # `wish`: what they want back, by its place. `took_`: the way that they took last and that the agent did, by its decision. `out`: the text that was taken out there last. `written`: did anybody write anything since they began to choose there
    def bad(w): raise AssertionError(f"seed {seed}: {w}\n"+"\n".join(map(str,log[-9:])))
    def as_wanted(now,q):          # words that were taken out count by themselves, and what was approved as a whole. Left out, it may hold as before
        w=wish[q]["was"]; x=there_(now["plan"],q); h=now["holds"].get(q[9:]) if q.startswith("contract/") else None; u={k:v for k,v in w.items() if k!="whole"}
        if not x: return "stays" in w or bool(h) and not w.get("ends") and {k:h[k] for k in("says","detail","setting") if h.get(k)}==u
        return x==u if "whole" in w else x["says"]==w["says"] and not x.get("ends")
    def raw(who,do,**a): i[0]+=1; return b.handle(who,{"v":VER,"id":str(i[0]),"do":do,"project":"p",**({"plan":"x"} if "plan" in OUTSIDE[do] else {}),"args":a})
    def go(who,do,must=False,**a):
        nonlocal came
        if do in CANT: return {"ok":False}
        before=raw(O,"read").get("result"); r=raw(who,do,**a); clock[0]+=1; log.append((who.get("session","owner"),do,a,r.get("why") or "ok"))
        if do=="say" and "back" in a and before["stage"]!="dropped":          # there has to be something that they can want back
            q=root(before["lines"],a["on"]); w=there_((before["approved"] or {"plan":{}})["plan"],q); e=not w and q.startswith("contract/") and (there_(before["plan"],q) or {}).get("ends") and (before["today"][q[9:]] or there_(before["plan"],q))["says"]
            w={"says":took_[q]} if q in took_ else w and {**w,"whole":True} or e and {"says":e,"stays":True} or q in out and {"says":out[q]}          # a line that the plan ends and that they never approved: they want it to stay
            if bool(w)!=r["ok"] or not w and r["why"]["code"]!="nothing_to_want_back": bad("what they want back is refused, or taken with nothing behind it")
            if w:          # it takes the place of what they said there before
                for n in [n for n in said if said[n][0]==q and n not in named and(n in ways or n in own.values())]: said.pop(n)
                kept={**(wish.get(q) or {"own":{}})["own"],**{k:own.pop(k) for k in list(own) if "contract/"+k[0]==q}}; wish[q]={"n":r["n"],"was":w,"own":kept}
        if must and not r["ok"]: bad("todo told to do it, and it was refused")
        if not r["ok"]: return r
        cnt[do]=cnt.get(do,0)+1; now=raw(O,"read")["result"]
        m=raw(O,"todo")["mark"]
        if now!=before and m==mk[0]: bad("something changed, and a waiting side isn't woken")
        mk[0]=m
        for k in a.get("remove",[]):
            if k.split("/")[0] in("decisions","contract") and len(now["gone"])!=len(before["gone"])+1: bad("taken out, and not shown")
        if do=="write":
            for k in a.get("remove",[]):
                if (x:=there_(before["plan"],k)): out[k]=x["says"]
            for k in written: written[k]=True
            for k,v in a.get("set",{}).items():
                if k.startswith("decisions/"): wrote[k[10:]]={**v,"key":k[10:]}
            for k in a.get("remove",[]):
                if k.startswith("decisions/"): wrote.pop(k[10:],None)
        if do=="send":
            if (now["rev"],r.get("rev"))!=((before["rev"]+1,)*2 if any(h["n"] in ways and h["did"]=="done" for h in a["handled"]) else (before["rev"],None)): bad("the version, after a `done` to a way or without one")
            named.update(h["n"] for h in a["handled"]); took_.update({said[h["n"]][0]:said[h["n"]][1] for h in sorted(a["handled"],key=lambda h: h["n"]) if h["n"] in ways and h["did"]=="done"}); did_={h["n"]:h["did"] for h in a["handled"]}
            for q,w in list(wish.items()):          # a false `done` is always heard at once, whatever the reasons are, and a true one never
                if did_.get(w["n"])=="not": own.update(w["own"]); del wish[q]; continue
                differs=not as_wanted(now,q); told=[l for l in now["lines"] if l["by"]=="agent" and l["on"]==q and "change" in l and not l["closed"]]
                if w["n"] in did_: cnt["wanted back"]=cnt.get("wanted back",0)+1; cnt["and it isn't"]=cnt.get("and it isn't",0)+differs
                if differs and w["n"] in did_ and not told: bad("`done`, and what they want back isn't there. They don't hear it")
                if told and not differs: bad("what they want back is there, and they hear that it isn't")
            if any(h["n"] in ways and h["did"]=="done" and next((d["decided"] for d in now["plan"].get("decisions",[]) if "decisions/"+d["key"]==said[h["n"]][0]),None)!=said[h["n"]][1] for h in a["handled"]): bad("`done`, and `decided` isn't the way that the owner took")
            if any(h["n"] in ways and h["did"]=="done" and said[h["n"]][0][10:] in wrote and ways[h["n"]]==(p:=[x["says"] for x in now["plan"]["contract"] if x["key"]=="n/p1"]) and not any(("n/p1",x) in own for x in p) for h in a["handled"]): bad("the owner took another way, and the contract says the same")          # unless they wrote that line themselves: then the decision may be the change
        if do=="say" and "ready" in a: there[0]=a["ready"]
        if do=="say" and("says" in a or "choose" in a): wish.pop(a["on"],None)
        if do=="say" and "says" in a:
            for k in written: written[k]=True
            # their sentence stands at once, and takes the place of an earlier one that nobody handled
            for n in [n for n in own.values() if n in said and n not in named and said[n][0]==a["on"]]: said.pop(n)
            said[r["n"]]=(a["on"],a["says"]); said_at[r["n"]]=clock[0]; own[(a["on"][9:],a["says"])]=r["n"]
            texts[a["on"][9:]].append(a["says"])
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
            if "n" not in r: took_[a["on"]]=a["choose"]          # the agent's own way is theirs from now on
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
            for q,w in wish.items():
                x=there_(ap,q)
                if not as_wanted(now,q) and not any(l["n"]>w["n"] and l["on"]==q and "change" in l and l["closed"] and "did" not in l and ("taken out" if not x else "it ends" if "stays" in w["was"] and x.get("ends") else f'"{x["says"]}"' if x["says"]!=w["was"]["says"] else "") in l["words"] for l in now["lines"]): bad("approved, and they didn't hear that what they want back isn't there")
            wish.clear(); out.clear()
            for q in [q for q,w in took_.items() if (there_(ap,q) or {}).get("says")!=w]: took_.pop(q)          # they approved another one
            if ap!=shown["plan"] or shown["lines"]!=before["lines"] or shown["gone"]!=before["gone"]: bad("approved what wasn't on the screen")
            if set(said)-named-set(): bad("approved, and words of the owner were never handled")
            for d in ap.get("decisions",[]):
                if (d["key"] in now["approved"]["not_looked_at"])!=(saw.get(d["key"])!=wrote[d["key"]]): bad("it isn't told right what the owner looked at")
            b_=before["approved"]; at={x["key"]:x for x in ap["contract"]}; was_at={x["key"]:x for x in b_["plan"]["contract"]} if b_ else {}; stands=lambda x,t: x.get("says")==t and not x.get("ends"); newer={k:t for (k,t),n in own.items() if said_at[n]>since[0]}
            for (k,t),n in list(own.items()):
                y=at.get(k,{})
                if stands(y,t) or k not in newer and not stands(was_at.get(k,{}),t): continue          # it stands, or they approved another text there since
                if not y and now["holds"].get(k,{}).get("says")==t: continue          # left out of the plan, and it holds as before
                cnt["their sentence is another"]=cnt.get("their sentence is another",0)+1
                if not any(l["by"]=="agent" and l["on"]=="contract/"+k and l["n"]>n and l["rev"]>=(b_["rev"] if b_ else 0) and (f"your line {n}:" in l["words"] or ("taken out" if not y else "it ends" if y.get("ends") else f'"{y["says"]}"') in l["words"]) for l in now["lines"]): bad("the agent changed the owner's sentence, and didn't say so")
            if b_:          # what they approved is gone or different: they got a reason, or a line about it
                why=lambda pl: {(x["line"],x["why"]) for x in pl.get("short",{}).get("was",[])}; new={k for k,_ in why(ap)-why(b_["plan"])}
                for x in b_["plan"]["contract"]:
                    y=at.get(x["key"],{}); t=newer.get(x["key"])
                    if t:          # what they wrote since is looked at above, and here only what stands around it
                        if not y: continue
                        x={**x,"says":y["says"],"ends":y.get("ends")}
                    is_,was_=[[z.get(k) for k in("says","detail","setting")]+[bool(z.get("ends"))] for z in(y,x)]; secret=any(z.get("setting",{}).get("secret") for z in(y,x))
                    if is_!=was_ and x["key"] not in new and not (not y and not x.get("ends") and now["holds"].get(x["key"],{}).get("says")==x["says"]):
                        cnt["no reason"]=cnt.get("no reason",0)+1
                        new_=["taken out"] if not y else [str(v) for v in(y["says"]!=x["says"] and f'"{y["says"]}"',y.get("detail")!=x.get("detail") and y.get("detail"),bool(y.get("ends"))!=bool(x.get("ends")) and("it ends" if y.get("ends") else "it stays")) if v]+[f'"{v}"' for k,v in y.get("setting",{}).items() if v!=x.get("setting",{}).get(k) and isinstance(v,str) and not(secret and k=="default")]
                        its=[l for l in now["lines"] if l["by"]=="agent" and l["closed"] and "did" not in l and l["on"]=="contract/"+x["key"] and (t or x["says"] in l["words"]) and l["rev"]>=b_["rev"]]; cnt["no reason, "+("setting" if y and is_[2]!=was_[2] else "ends" if y and is_[3]!=was_[3] else "other")]=cnt.get("no reason, "+("setting" if y and is_[2]!=was_[2] else "ends" if y and is_[3]!=was_[3] else "other"),0)+1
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
    dec=lambda x=None:{"about":"d","decided":x or R.choice("ab"),"why":str(R.randint(0,1)),**NAMED,"instead":[{"says":w,"means":"-",**NAMED} for w in "abc"],"weight":R.choice(["large","small"]),"settles":["n/p1"]}
    step=lambda d:{"title":str(R.randint(0,2)),"depends_on":d}
    line=lambda t,k="s2":{"says":t,"step":k,"check":{"does":"d","gives":"g"}}
    shown=None
    go(A["w1"],"write",rev=0,set={"title":"t","about":"a","why":"w","today":"t","build":"b","short":GETS,"steps/s1":step([]),"steps/s2":step(["s1"]),"contract/n/p1":line("p"),"contract/n/s1":line("s","s1"),"decisions/d1":dec(),"decisions/d2":dec(),"contract/n/m":{**line("m"),**({"already":True} if seed%3==0 and "things" not in CANT else {})},**({"setup/s":{"name":"n","what":"w"}} if seed%2 else {}),"things/n":{"name":"n","label":"feature","about":"a","state":"new","uses":[]}})
    look=lambda who=O: raw(who,"read")["result"]; shown=look()
    calm=R.random()<.5                                 # half of the games mostly follow todo, so that they reach the end.
    ready=lambda v,**m: go(O,"say",on="setup/s",ready=v,saw=shown["marks"].get("setup/s") or "old",**m)
    def did(x,sets={}):          # `done` only while the owner's sentence stands
        if not x.get("rewritten"): return "done"
        c={l["key"]:None if l.get("ends") else l["says"] for l in look()["plan"]["contract"]}|{k[9:]:v["says"] for k,v in sets.items() if k.startswith("contract/")}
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
                    else: go(O,"say",on=f"line/{x['line']}",words="on it",**R.choice([m,{"back":True}]))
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
            act=R.choice(["write","write","words","words","take","old","choose","drop","send","again","rewrite","rewrite","stop","unready"]+(["choose"]*12+["rewrite"]*4+["write"]*4+["refused"]*4+["any answer"]*5+["back"]*3)*often); r=look(); who=A[R.choice(["w1","w2"])]
            if act=="write":
                k,v=R.choice([("decisions/d1",dec()),("decisions/d1",None),("decisions/d2",dec()),("steps/s1",step([])),("contract/n/m",line(str(R.random()))),("contract/n/m",None),("contract/n/m",{**line("m"),"detail":R.choice("xy")}),*[("contract/n/m",around(R,line(R.choice(["m","m2"]))))]*3,*[("contract/"+z,line(R.choice(texts[z]))) for z in("n/m","n/p1")],("short",{**GETS,"was":[{"line":R.choice(["n/m","n/p1"]),"why":str(R.randint(0,3))}]}),("why",str(R.random())),("why","z")]); v={x:y for x,y in v.items() if x!="ends" or r["today"].get(k[9:]) or r["holds"].get(k[9:])} if isinstance(v,dict) else v; go(who,"write",rev=r["rev"],**({"remove":[k]} if v is None else {"set":{k:v}}))
            elif act=="words": k=R.random()<.5; go(O,"say",must=r["stage"]!="dropped" and not k,on=R.choice(["plan","steps/s1","steps/gone","decisions/d2","decisions/d1","contract/n/m","contract/n/p1",*[f"line/{l['n']}" for l in r["lines"][-3:]]]),words="w%d"%t,**({"back":True} if k else {}))
            elif act=="back": go(O,"say",on=R.choice(["decisions/d1","decisions/d2"]),words="b%d"%t,back=True)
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
def life(seed,turns=120):
    """One line of the contract, from its first sentence on, in any order: the owner writes it, the agent changes it, takes it out and puts it back, gives a reason or not, and the owner takes, answers, stops and approves. The game keeps for itself what the owner said last there, and what they heard.
    At each approval, everything that isn't as they said last was heard, or has a reason. And they hear nothing that isn't so, never twice at once, and never a secret."""
    R=random.Random(f"life{seed}"); b=Core(Sql(tempfile.mkdtemp()+"/x.db")); i=[0]; log=[]; cnt=dict.fromkeys(("approved","stopped","otherwise","heard","with a reason","their own","an older text of theirs","a secret","ends","gone","wanted back","and it isn't","the plan ends it"),0); P="contract/n/p"; W=A["w1"]
    def bad(w): raise AssertionError(f"life {seed}: {w}\n"+"\n".join(map(str,log[-14:])))
    def go(who,do,**a):
        i[0]+=1; r=b.handle(who,{"v":VER,"id":str(i[0]),"do":do,"project":"p",**({"plan":"x"} if "plan" in OUTSIDE[do] else {}),"args":a}); log.append((who["name"],do,a,r.get("why") or "ok"))
        if not r["ok"]: bad("refused")
        return r
    see=lambda: b.handle(O,{"v":VER,"id":"see","do":"read","project":"p","plan":"x","args":{}})["result"]
    def flat(x):          # each thing that counts, by its name
        if not x: return {"gone":True}
        return {**{k:v for k,v in x.items() if k in("says","detail","later")},**{"setting/"+k:v for k,v in x.get("setting",{}).items()},**({"ends":True} if x.get("ends") else {})}
    here=lambda v: next((x for x in v["plan"]["contract"] if x["key"]=="n/p"),None); SENT=("says","ends","gone")
    def ending(x):          # they said nothing there, and the plan ends it: today's text counts
        if not x or not x.get("ends") or approved and "gone" not in approved: return None
        v=see(); return {"line":{"says":(v["today"].get("n/p") or v["holds"]["n/p"])["says"]},"own":False,"alone":True,"ending":True}          # it may be left out by now, and then it is under `holds`
    def otherwise(last,x):          # what isn't as they said last: name, was, is
        if "ending" in last: return {"ends":(None,True)}
        if not x and "stays" in last: return {}
        if "stays" in last and x.get("ends"): return {"ends":(None,True)}
        u,w=last["line"],flat(x)
        if "gone" in w:          # left out, it may hold as they said it
            h=see()["holds"].get("n/p"); return {} if h and not u.get("ends") and flat(h)=={k:v for k,v in u.items() if k!="later"} else {"gone":(None,True)}
        return {k:(u.get(k),w.get(k)) for k in {*u,*w} if (u.get(k),type(u.get(k)))!=(w.get(k),type(w.get(k))) and not(last["alone"] and k not in SENT)}
    def words(k,was,now,secret):          # how one of them has to be named
        if k in("gone","ends"): return "it is taken out" if k=="gone" else "it ends" if now else "it stays"
        if secret and k=="setting/default": return "the default of its setting is "
        return "is taken out" if now is None else f'"{now}"' if isinstance(now,str) else "true" if now else "false"
    last=None; base=[None]; wish=[None]; out=[None]; approved={}; why=[]; old=set(); heard={}; times=[0,0]; mine=None; sentences=[]; about={}          # `about`: the line of the contract, as it was when the agent said this. `heard`: the change, since when it counts, and by which lines. `times`: how often they approved and wrote
    since=lambda k,z=None: (times[0],times[1] if (z or last)["own"] and k in SENT else None)
    def back(on):          # they want it back, as they approved it or as it was taken out last. It counts once the agent said `done`
        w=approved if approved and "gone" not in approved else None; e=ending(here(see())); n=go(O,"say",on=on,words="Put it back",back=True)["n"]
        wish[0]=(n,{"line":w or (e["line"] if e else {"says":out[0]}),"own":False,"alone":w is None,"back":True,**({"stays":True} if e else {})})
    can=lambda on: root(see()["lines"],on)==P and bool(approved and "gone" not in approved or out[0] or ending(here(see())))
    def writes(x):          # the agent. Nothing takes the line out
        r=see()["rev"]; out[0]=out[0] if x or not (y:=here(see())) else y["says"]; v={"n/p":x} if x else {}; go(W,"write",rev=r,**({"set":{P:x}} if x else {"remove":[P]}))
    def any_line(says=None):
        if not says and last and not last["own"] and sentences and R.random()<.5: says=R.choice(sentences)          # they approved another text, and an older one of theirs comes back
        x={"says":says or R.choice(["p","q","r",*sentences[-3:]*2]),"step":"s2","check":{"does":"d","gives":R.choice("gh")}}; y=R.randrange(10)
        if y<3: x["detail"]=R.choice(["d-1","d-2"])
        elif y==3: x["later"]=R.choice(["l-1","l-2"])
        elif y<7: x["setting"]=R.choice([{"name":"DAYS","type":"n","default":R.choice(["v-1","v-2","v-3"])},{"name":R.choice(["A_KEY","B_KEY","C_KEY"]),"type":"n","secret":True},{"name":"A_KEY","type":"n","secret":False,"default":R.choice(["hush-1","hush-2"])}])
        elif there: x["ends"]=True
        return x
    def a_bit_more(x):          # one thing in the line that stands there is another one now
        x={k:v for k,v in x.items() if k!="key"}; q=x.get("setting"); y=R.random()
        if q and y<.7: x["setting"]={**q,"name":R.choice(["A_KEY","B_KEY","C_KEY"])} if q.get("secret") else {**q,"default":R.choice(["hush-1","hush-2"] if "secret" in q else ["v-1","v-2","v-3"])}
        elif y<.5: x["detail"]=R.choice(["d-1","d-2"])
        else: x["says"]=R.choice(["p","q","r"])
        return x
    there="things" not in CANT          # this core lets only a line end that is there already
    text=lambda t,**k: {"says":t,"step":"s1","check":{"does":"d","gives":"g"},**k}
    go(W,"write",rev=0,set={"title":"t","about":"a","why":"w","today":"t","build":"b","short":GETS,"steps/s1":{"title":"s","depends_on":[]},"steps/s2":{"title":"s","depends_on":[],"checks":[{"does":"d","gives":"g"}]},"contract/n/m":text("m"),P:{**text("p"),"step":"s2",**({"already":True} if there else {})},"decisions/d":{"about":"d","decided":"a","why":"w",**NAMED,"instead":[],"weight":"small","settles":["n/m"]},"things/n":{"name":"n","label":"feature","about":"a","state":"new","uses":[]}}); go(W,"send",rev=1,handled=[])
    if there: go(O,"approve",saw=see()["view"]); times[0]+=1; approved=flat(here(see())); last={"line":approved,"own":False,"alone":False}; base[0]=last
    hidden=lambda x: any(z.get("setting/secret") is True for z in(last["line"] if last else {},flat(x)))
    def hears(l):          # they took it, or answered
        x=about.get(l["n"])
        for z,k,was,now in [(z,k,*q) for z in(last or ending(x),base[0] or ending(x)) if z for k,q in otherwise(z,x).items()]:          # also for when they don't want it back any more, because the agent said `not`: then what they said before counts again
            own=z["own"] and k in SENT
            if l["words"].startswith("Not done"): is_=own and l.get("rewritten")
            else: is_=words(k,was,now,hidden(x)) in l["words"] and (not own or "You wrote" in l["words"] or " back, and now " in l["words"])
            if is_: heard.setdefault((k,str(was),str(now),since(k,z)),set()).add(l["n"])
    for t in range(turns):
        v=see(); x=here(v); agents=[l for l in v["lines"] if l["by"]=="agent" and not l["closed"]]; owners=[l for l in v["lines"] if l["by"]=="owner" and not l["closed"]]; act=R.random()
        if act<(.02 if sentences and not(last and last["own"]) else .09) and x and seed%4:          # seldom once they approved another text over theirs, so that its life goes on too. And one line in four they never write
            says=R.choice(["mine","ours",f"mine {t}"])
            if says==x["says"]: continue
            go(O,"say",on=P,says=says,saw=v["marks"][P]); times[1]+=1; mine=says; sentences.append(says); around=approved if approved and "gone" not in approved else None; last={"line":{**{k:w for k,w in (around or {}).items() if k!="ends"},"says":says},"own":True,"alone":around is None}; base[0]=last; wish[0]=None
        elif act<(.42 if last and last["own"] else .36): writes(any_line() if not x or (y:=R.random())<.45 else a_bit_more(x) if y<.8 else None if y<.9 else any_line(x["says"]))
        elif act<.42 and last and "gone" not in last["line"] and x:          # back to what they said last
            u=last["line"]; q={k[8:]:w for k,w in u.items() if k.startswith("setting/")}
            writes({**{k:w for k,w in u.items() if not k.startswith("setting/")},"step":"s2","check":{"does":"d","gives":"g"},**({"setting":q} if q else {})})
        elif act<.47:
            why=[] if R.random()<.5 else [R.choice(["r1","r2","r3"," r1 ","r2\n"])]; go(W,"write",rev=v["rev"],set={"short":{**GETS,"was":[{"line":"n/p","why":w} for w in why]}})
        elif agents and act<.75:
            l=R.choice(agents)
            if R.random()<.7: go(O,"say",on=f"line/{l['n']}",taken=True)
            else:
                on=R.choice([f"line/{l['n']}",f"line/{l['n']}",P])
                if can(on) and R.random()<.5: back(on)
                else: go(O,"say",on=on,words="Put it back")
            if see()["lines"][l["n"]-1]["closed"] and l["on"]==P: hears(l)
        elif .75<=act<.79:
            if can(P) and R.random()<.7: back(P)
            else: go(O,"say",on=P,words="Put it back")
        elif v["stage"]=="approved":
            if act<.6: go(O,"say",on="plan",stop=True); cnt["stopped"]+=1
            else: writes(any_line())
        elif v["stage"]=="writing" or owners:
            stands=x and not x.get("ends") and x["says"]==mine; h=[{"n":l["n"],"did":("done" if stands else "not") if l.get("rewritten") else R.choice(["done","done","not"]),"how":"h"} for l in owners]
            if wish[0] and (d:=next((q["did"] for q in h if q["n"]==wish[0][0]),None)): last=wish[0][1] if d=="done" else base[0]; wish[0]=None; cnt["wanted back"]+=d=="done"; now_wanted=d=="done"
            else: now_wanted=False
            go(W,"send",rev=v["rev"],handled=h); w=see(); about.update({l["n"]:x for l in w["lines"] if l["by"]=="agent" and not l["closed"] and (l["n"]>len(v["lines"]) or not l["words"].startswith("Not done"))})
            for one,l in zip(h,owners):          # `done`, and it is still so: what they had heard on that line doesn't count any more
                if one["did"]=="done" and not l.get("rewritten"):
                    for ns in heard.values(): ns-={n for n in ns if root(w["lines"],l["on"])==P and n<l["n"]}
            told=[l for l in w["lines"] if l["by"]=="agent" and not l["closed"] and l["on"]==P and not l["words"].startswith("Not done")]; z=last or ending(x); ds=otherwise(z,x) if z else {}; cnt["the plan ends it"]+=bool(z and "ending" in z)
            if now_wanted and ds: cnt["and it isn't"]+=1; told or bad("`done`, and what they want back isn't there. They don't hear it")
            if len(told)>1: bad("two lines about one change")
            if told and not ds: bad("a line, and all is as they said last")
            if told and f'"{z["line"]["says"]}"' not in told[0]["words"] and f'"{approved.get("says")}"' not in told[0]["words"]: bad("the line hasn't the text that they said last")
            if told and any(k in SENT for k in ds) and z["own"] and "You wrote" not in told[0]["words"] and any(words(k,*ds[k],False) in told[0]["words"].split(", and now ",1)[1] for k in ds if k in SENT): bad("the line says that they approved what they wrote")
            if told and hidden(x) and "hush" in told[0]["words"]: bad("the value beside a secret is in the words")
        elif not agents and x and last and otherwise(last,x) and R.random()<.5: writes(a_bit_more(x))          # they heard it, and then it is a bit otherwise
        elif not agents:
            go(O,"approve",saw=v["view"]); cnt["approved"]+=1; z=last or ending(x); ds=otherwise(z,x) if z else {}; new=bool({" ".join(w.split()) for w in why}-old); cnt["otherwise"]+=bool(ds)
            for k,(was,now) in ds.items():
                own=z["own"] and k in SENT; cnt["their own"]+=own; cnt["ends"]+=k=="ends"; cnt["gone"]+=k=="gone"; cnt["a secret"]+=k.startswith("setting/") and any(q.get("setting/secret") is True for q in(z["line"],flat(x))); cnt["an older text of theirs"]+=k=="says" and now in sentences and not own
                if new and not own and "back" not in z: cnt["with a reason"]+=1
                elif heard.get((k,str(was),str(now),since(k,z))): cnt["heard"]+=1
                else: bad(f"approved in silence: {k} was {was!r} and is {now!r}")
            times[0]+=1; heard.clear(); old={" ".join(w.split()) for w in why}; approved=flat(x); last={"line":approved,"own":bool(x) and not x.get("ends") and x["says"]==mine,"alone":False} if x else None; base[0]=last; wish[0]=out[0]=None
    return cnt
def took(seed,turns=90):
    """One decision, in any order: the owner takes a way, the agent does it or says `not`, turns to another one, takes the decision out, gives a reason or not, and the owner takes the line, wants it back, stops and approves. The game keeps for itself which way is theirs.
    At each approval another way than theirs was heard, or has a reason. And they hear nothing when it is as they took it, or when they took none."""
    R=random.Random(f"took{seed}"); b=Core(Sql(tempfile.mkdtemp()+"/x.db")); i=[0]; log=[]; cnt=dict.fromkeys(("approved","took","turned back","heard","with a reason","not","the agent's own","wanted back","and it isn't","an old reason","taken again"),0); D="decisions/d"; W=A["w1"]
    def bad(w): raise AssertionError(f"took {seed}: {w}\n"+"\n".join(map(str,log[-14:])))
    def go(who,do,**a):
        i[0]+=1; r=b.handle(who,{"v":VER,"id":str(i[0]),"do":do,"project":"p","plan":"x","args":a}); log.append((who["name"],do,a,r.get("why") or "ok"))
        if not r["ok"]: bad("refused")
        return r
    see=lambda: b.handle(O,{"v":VER,"id":"see","do":"read","project":"p","plan":"x","args":{}})["result"]
    way=lambda x: {"about":"d","decided":x,"why":R.choice("wv"),**NAMED,"instead":[{"says":y,"means":"m",**NAMED,"why_not":"n"} for y in "abc" if y!=x],"weight":"small","settles":["n/m"]}
    here=lambda v: next((x["decided"] for x in v["plan"]["decisions"]),None); text=lambda t: {"says":t,"step":"s1","check":{"does":"d","gives":"g"}}
    def writes(x,**more):
        cnt["n"]=cnt.get("n",0)+1; go(W,"write",rev=see()["rev"],**({"set":{D:way(x),"contract/n/m":text(f"for {x} {cnt['n']}"),**more}} if x else {"remove":[D],"set":more}))
    go(W,"write",rev=0,set={"title":"t","about":"a","why":"w","today":"t","build":"b","short":GETS,"steps/s1":{"title":"s","depends_on":[]},"contract/n/m":text("m"),D:way("a"),"things/n":{"name":"n","label":"feature","about":"a","state":"new","uses":[]}}); go(W,"send",rev=1)
    ways=[]; approved=None; why=None; old=None; heard={}; want=None          # `want`: which line of theirs wants what back, and whether the agent said `done`. `ways`: those that the agent did, with whether it was after the last approval, and the reason that stood there then. `heard`: what stood there when they heard it
    def theirs(): return ways[-1][0] if ways and (ways[-1][1] or approved==ways[-1][0]) else None
    must=lambda: want[1] if want and want[2] else theirs()
    def fresh(): return bool(why) and why.strip()!=old and not(ways and why.strip()==ways[-1][2])          # a reason that came after what it speaks of
    for t in range(turns):
        v=see(); x=here(v); mine=[l for l in v["lines"] if l["by"]=="owner" and not l["closed"]]; agents=[l for l in v["lines"] if l["by"]=="agent" and not l["closed"]]; act=R.random(); choice=next((l for l in mine if l.get("chosen")),None)
        if x and theirs() and x!=theirs() and not mine and not agents and R.random()<.5:          # the agent goes back to their way, they take it once more, and it turns to the same as before
            y=theirs(); writes(y); go(O,"say",on=D,choose=y,saw=see()["marks"][D]).get("n") and bad("there is nothing to do for it"); want=None; heard.clear(); ways.append([y,True,why and why.strip()]); writes(x); cnt["taken again"]+=1
        elif act<.1 and x:
            y=R.choice("abc"); n=go(O,"say",on=D,choose=y,saw=v["marks"][D]).get("n"); cnt["took"]+=1; want=None
            if not n: cnt["the agent's own"]+=1; ways.append([y,True,why and why.strip()]); heard.clear()          # it is theirs from now on, like any other
        elif act<.28 and not choice: writes(R.choice(["a","b","c",None]) if x else R.choice("abc"))
        elif act<.4 and not choice: why=R.choice([None,"r1","r2"," r1 ","r3"]); go(W,"write",rev=v["rev"],set={"short":{**GETS,"was":[{"decision":"d","why":why}] if why else []}})
        elif act<.43 and (theirs() or approved):
            y=theirs() or approved; want=[go(O,"say",on=R.choice([D,*(f"line/{l['n']}" for l in agents if l["on"]==D)]),words="Put it back",back=True)["n"],y,False]; cnt["wanted back"]+=1
        elif agents and act<.75: go(O,"say",on=f"line/{R.choice(agents)['n']}",taken=True)
        elif v["stage"]=="approved":
            if act<.8: go(O,"say",on="plan",stop=True)
            else: writes(R.choice("abc"))
        elif v["stage"]=="writing" or mine:
            h=[]
            for l in mine:
                did=R.choice(["done","done","not"]); h.append({"n":l["n"],"did":did,"how":"h"})
                if l.get("chosen"):
                    if did=="done": writes(l["words"]); ways.append([l["words"],True,why and why.strip()]); heard.clear()
                    else: cnt["not"]+=1
                elif did=="done":
                    heard.clear()
                    if want and want[0]==l["n"]:
                        want[2]=True
                        if R.random()<.5: writes(want[1])
                elif want and want[0]==l["n"]: want=None
            go(W,"send",rev=see()["rev"],handled=h); w=see(); x=here(w); told=[l for l in w["lines"] if l["by"]=="agent" and not l["closed"] and l["on"]==D and "change" in l]; m=must(); wanted=bool(want and want[2])
            if len(told)>1: bad("two lines about one decision")
            if told and (not m or m==x): bad("a line, and it is as they took it")
            if told and fresh() and not wanted: bad("a line, and there is a new reason")
            if wanted and m!=x: cnt["and it isn't"]+=1; told or x in heard or bad("`done`, and what they want back isn't there")
            if told and told[0]["words"].split('"')[0] not in(("You took ","You approved ") if wanted else ("You took ",)): bad("the line says something else than what they did")
            if told and f'"{m}"{" and want it back" if wanted else ""}, and now {"it says "+chr(34)+x+chr(34) if x else "it is taken out"}' not in told[0]["words"]: bad("the line hasn't both ways")
            if told and told[0]["n"]>len(v["lines"]) and x in heard and v["lines"][heard[x]-1].get("did")!="taken back": bad("they heard that already")
            if told: heard[x]=told[0]["n"]
        elif not agents:
            go(O,"approve",saw=v["view"]); cnt["approved"]+=1; m=must(); new=fresh() and not(want and want[2]); cnt["an old reason"]+=bool(m and m!=x and why and not new)
            if m and m!=x:
                cnt["turned back"]+=1
                if new: cnt["with a reason"]+=1
                elif x in heard: cnt["heard"]+=1
                else: bad(f"approved in silence: they want {m!r}, and it is {x!r}")
            approved=x; old=why and why.strip(); heard.clear(); want=None
            for w in ways: w[1]=False
    cnt.pop("n",None); return cnt
if __name__=="__main__":
    tot={}
    for s in range(int(sys.argv[1]),int(sys.argv[2])):
        for often in(False,True):
            for k,v in play(s,often=often).items(): tot[k]=tot.get(k,0)+v
    print("no rule broken:",tot)
    tot={}
    for s in range(int(sys.argv[1]),int(sys.argv[2])):
        for _ in range(2):
            for k,v in life(2*s+_).items(): tot[k]=tot.get(k,0)+v
    print("no line changed in silence:",tot)
    tot={}
    for s in range(3*int(sys.argv[1]),3*int(sys.argv[2])):
        for k,v in took(s).items(): tot[k]=tot.get(k,0)+v
    print("no way turned back in silence:",tot)
