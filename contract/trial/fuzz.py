"""Random asks, only through `handle`. The test keeps its own record of who said and saw what, and compares."""
import os,random,sys,tempfile,copy
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from brain import Brain,Sql,VER
O={"name":"page","can":{"p":["read","search","answer","approve"]}}; A={x:{"name":"cli","can":{"p":["read","search","write"]},"session":x} for x in("w1","w2")}
bare=lambda d:{k:v for k,v in d.items() if k not in("pick","because")}
def play(seed,turns=60):
    R=random.Random(seed); b=Brain(Sql(tempfile.mkdtemp()+"/x.db")); i=[0]; log=[]; cnt={}
    said={}; chosen={}; wrote={}; small_seen=[None]; t_step={}; t_kept=[-1]; approved=[None]; clock=[0]; named=set(); mk=[None]
    def bad(w): raise AssertionError(f"seed {seed}: {w}\n"+"\n".join(map(str,log[-9:])))
    def raw(who,do,**a): i[0]+=1; return b.handle(who,{"v":VER,"id":str(i[0]),"do":do,"project":"p","plan":"x","args":a})
    def go(who,do,must=False,**a):
        before=raw(O,"read").get("result"); r=raw(who,do,**a); clock[0]+=1; log.append((who.get("session","owner"),do,a,r.get("why") or "ok"))
        if must and not r["ok"]: bad("todo told to do it, and it was refused")
        if not r["ok"]: return r
        cnt[do]=cnt.get(do,0)+1; now=raw(O,"read")["result"]
        m=raw(O,"todo")["mark"]
        if now!=before and m==mk[0]: bad("something changed, and a waiting side isn't woken")
        mk[0]=m
        for k in a.get("remove",[]):
            if k.split("/")[0] in("decisions","small","promises") and len(now["gone"])!=len(before["gone"])+1: bad("taken out, and not shown")
        if do=="write":
            for k,v in a.get("set",{}).items():
                if k.startswith("decisions/"): wrote[k[10:]]={**v,"key":k[10:]}
            for k in a.get("remove",[]):
                if k.startswith("decisions/"): wrote.pop(k[10:],None); chosen.pop(k[10:],None)
        if do=="send": named.update(h["n"] for h in a["handled"])
        if do=="say" and "words" in a: said[r["n"]]=(a["on"],a["words"])
        if do=="report":
            if before["place"] not in("approved","done") or approved[0] is None: bad("built while it wasn't approved")
            if "step" in a: t_step[a["step"]]=("built" if a["state"]=="otherwise" else a["state"],clock[0]); t_kept[0]=-1
            elif any(t_step.get(k,("",0))[0]!="built" for k in("s1","s2")): bad("compared before all is built")
            elif a["state"]=="kept": t_kept[0]=clock[0]
            else: t_kept[0]=-1; t_step.pop("s2",None)
        if do=="approve":
            ap=now["approved"]["plan"]
            if ap!=shown["plan"] or shown["lines"]!=before["lines"] or shown["gone"]!=before["gone"]: bad("approved what wasn't on the screen")
            if set(said)-named-set(): bad("approved, and words of the owner were never handled")
            for d in ap.get("decisions",[]):
                c=chosen.get(d["key"])
                if not c: bad("approved with a question that the owner didn't answer")
                if bare(c[1])!=bare(wrote[d["key"]]): bad("the answer was to another text")
                if c[0]!=wrote[d["key"]]["pick"]: bad("written for another answer")
            if small_seen[0]!=(ap.get("small",[]),ap.get("nothing_small")): bad("the small things weren't seen")
            approved[0]=now["rev"]; t_step.clear(); t_kept[0]=-1
        elif do in("write","say") and now["place"] in("writing","with the owner"): approved[0]=None
        if now["place"] in("approved","done") and now["plan"]!=now["approved"]["plan"]: bad("approved, and the plan is another")
        for n,(on,w) in said.items():
            l=now["lines"][n-1]
            if (l["on"],l["words"])!=(on,w): bad("a line of the owner changed")
            if l["closed"] and n not in named: bad("closed without being handled")
            if l.get("did")=="not" and not any(f"your line {n}:" in x["words"] and x["by"]=="agent" for x in now["lines"]): bad("a refusal isn't told")
        o=raw(O,"todo")["result"]; g=raw(A[now["has"]],"todo")["result"]; other=raw(A["w2" if now["has"]=="w1" else "w1"],"todo")["result"]; p=now["place"]
        if (p in("done","dropped"))!=(not o and not g): bad(f"{p}: owner {o}, agent {g}")
        if (p in("done","dropped"))==bool(other): bad("the other window isn't told")
        if p in("approved","with the owner"):
            for l in now["lines"]:
                if l["by"]=="agent" and not l["closed"] and not any(x.get("line")==l["n"] for x in o[0]["what"] if o) : bad("the owner doesn't hear a line")
        if p=="done":
            if any(t_step.get(k,("",0))[0]!="built" for k in("s1","s2")) or t_kept[0]<max(t_step[k][1] for k in("s1","s2")): bad("done without all built and then checked")
            if any(l["on"]=="promises/p1" and not l["closed"] or not l["closed"] for l in now["lines"]): bad("done with an open line")
        return r
    ans=lambda n:{"name":n,"happens":str(R.randint(0,1)),"pros":"","cons":"","affects":"","improves":""}
    dec=lambda:{"about":"d","today":"t","why":"w","question":"q"+str(R.randint(0,1)),"answers":[ans("a"),ans("b")],"pick":R.choice("ab"),"because":str(R.random())}
    step=lambda d:{"title":str(R.randint(0,2)),"gets":"g","gives":"v","fails":"f","depends_on":d,"checks":[{"does":"d","gives":"g"}]}
    shown=None
    go(A["w1"],"write",rev=0,set={"title":"t","about":"a","why":"w","today":"t","build":"b","contract/c":{"name":"c","gets":"g","gives":"v","fails":"f"},"steps/s1":step([]),"steps/s2":step(["s1"]),"promises/p1":{"about":"p","step":"s2"},"decisions/d1":dec(),"decisions/d2":dec(),"small/m":{"about":"m"}})
    look=lambda who=O: raw(who,"read")["result"]; shown=look()
    calm=R.random()<.5                                 # half of the games mostly follow todo, so that they reach the end
    def choose(k,c,**m):
        d=next((x for x in shown["plan"].get("decisions",[]) if x["key"]==k),None)
        if go(O,"say",on="decisions/"+k,choose=c,saw=shown["marks"].get("decisions/"+k) or "old",**m)["ok"]: chosen[k]=(c,d)
    def take_small(**m):
        if go(O,"say",on="small",taken=True,saw=shown["marks"]["small"],**m)["ok"]: small_seen[0]=(shown["plan"].get("small",[]),shown["plan"].get("nothing_small"))
    for t in range(turns):
        if R.random()<.7: shown=look()
        if R.random()<(.93 if calm else .6):
            if R.random()<.5:
                fresh=R.random()<.8
                if fresh: shown=look()
                w=raw(O,"todo")["result"]; m={"must":fresh}
                if not w: continue
                x=w[0]["what"][0]
                if "choose" in x: choose(x["choose"],R.choice("ab"),**m)
                elif "take" in x: take_small(**m)
                elif "line" in x:
                    if R.random()<.7: go(O,"say",on=f"line/{x['line']}",taken=True,**m)
                    else: go(O,"say",on=f"line/{x['line']}",words="on it",**m)
                else: go(O,"approve",saw=shown["view"],**m)
            else:
                r=look(); who=A[r["has"]]; w=raw(who,"todo")["result"]; w=w[0]["what"] if w else []
                sw={}
                for x in w:
                    if "write it for" in x: d=copy.deepcopy(next(d for d in r["plan"]["decisions"] if d["key"]==x["decision"])); d.pop("key"); d["pick"]=x["write it for"]; d["because"]=str(R.random()); sw["decisions/"+x["decision"]]=d
                bu=next((x for x in w if "build" in x),None); ch=next((x for x in w if "have a clean agent compare the code with" in x),None)
                if sw: go(who,"write",must=True,rev=r["rev"],set=sw)
                elif any("line" in x or "write and send" in x for x in w): go(who,"send",must=not any("small" in str(l) for l in [r["plan"].get("small") or r["plan"].get("nothing_small")] ) and bool(r["plan"].get("small") or r["plan"].get("nothing_small")),rev=r["rev"],handled=[{"n":x["line"],"did":"done" if R.random()<.7 else "not","how":"h"} for x in w if "line" in x]) if (r["plan"].get("small") or r["plan"].get("nothing_small")) else go(who,"write",must=True,rev=r["rev"],set={"nothing_small":"none"})
                elif bu and bu["build"]: go(who,"report",must=True,rev=r["rev"],step=R.choice(bu["build"]),state=R.choice(["built"]*6+["stuck","otherwise"]),text="x")
                elif ch and ch["have a clean agent compare the code with"]: go(who,"report",must=True,rev=r["rev"],promise="p1",state=R.choice(["kept","kept","not"]),text="x")
        else:
            act=R.choice(["write","write","words","words","take","old","choose","small","drop","send","again"]); r=look(); who=A[R.choice(["w1","w2"])]
            if act=="write":
                k,v=R.choice([("decisions/d1",dec()),("decisions/d1",None),("decisions/d2",dec()),("steps/s1",step([])),("small/m",{"about":str(R.random())}),("small/m",None),("why",str(R.random())),("nothing_small","none")]); go(who,"write",rev=r["rev"],**({"remove":[k]} if v is None else {"set":{k:v}}))
            elif act=="words": go(O,"say",must=r["place"]!="dropped",on=R.choice(["plan","steps/s1","steps/gone","small","decisions/d2","small/m"]),words="w%d"%t)
            elif act=="take": go(who,"take")
            elif act=="old": go(O,"approve",saw=shown["view"])
            elif act=="choose": choose(R.choice(["d1","d2"]),R.choice("ab"))
            elif act=="small": take_small()
            elif act=="send": go(who,"send",rev=r["rev"],handled=[])
            elif act=="again": go(A[r["has"]],"report",rev=r["rev"],step=R.choice(["s1","s2"]),state=R.choice(["built","otherwise"]),text="again")
            elif R.random()<.1: go(O,"drop")
    cnt["done"]=look()["place"]=="done"; return cnt
if __name__=="__main__":
    tot={}
    for s in range(int(sys.argv[1]),int(sys.argv[2])):
        for k,v in play(s).items(): tot[k]=tot.get(k,0)+v
    print("no rule broken:",tot)
