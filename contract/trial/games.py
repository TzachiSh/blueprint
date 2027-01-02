"""Games with three plans that add, change, end and take out the same thing and sentence. The test has its own record: the last thing that was finished or found says how it is."""
import os,random,sys,tempfile
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from owner import Core,Sql,VER
from story import GETS,World,O,A,L,thing
ASKS={"report","things"}          # without one of these it can't be played
def game(seed,turns=40):
    R=random.Random(seed); w=World(); log=[]; real={"m":None,"s":None}; counted={}; st={}; mine={}; saw={}; dirty={}      # what is in the project. What of each plan's thing counted. Its stage. What it says. What the owner saw when they approved
    def bad(*x): raise AssertionError(f"seed {seed}: {x}\n"+"\n".join(map(str,log[-9:])))
    waits=lambda q: st.get(q)=="approved" and mine[q].get("m") and mine[q]["m"]["state"]!="there" and counted[q].get("m")!=mine[q]["m"]
    own=lambda x: None if x.get("ends") else x["says"]
    stale=lambda q: st.get(q)=="approved" and ("s" in mine[q] and real["s"]!=saw[q] and real["s"]!=own(mine[q]["s"]))
    for t in range(turns):
        pl=R.choice("abc"); act=R.choice(["plan","plan","done","done","found","drop"]); x=st.get(pl); old=mine.get(pl,{})
        if x=="dropped": continue
        gone=lambda q: "gone" in str(w.of(q).get("outdated"))
        if act=="plan":
            new={}
            if R.random()<.8: new["m"]=old["m"] if old.get("m") and R.random()<.3 else thing(R.choice(["there","changes","new","goes"]),name=f"{pl}{t}")
            if R.random()<.7: new["s"]=old["s"] if old.get("s") and R.random()<.3 else L(f"{pl}{t}","s1",**({"ends":True} if real["s"] and R.random()<.3 else {"already":True} if R.random()<.2 else {}))
            now={**({"things/m":new["m"]} if "m" in new else {}),**({"contract/project/s":new["s"]} if "s" in new else {})}; out=[q for q,k in(("things/m","m"),("contract/project/s","s")) if k in old and k not in new]
            w.sure(A,"write",pl,rev=w.of(pl)["rev"] if x else 0,set={**w.text(),**now,"short":{**GETS,"was":[{"line":"project/s","why":f"{pl}{t}"}]}},**({"remove":out} if out else {})); r=w.ask(A,"send",pl,rev=w.of(pl)["rev"])
            if not r["ok"]:
                if real["s"] or not new["s"].get("ends"): bad("send",r)
                w.sure(A,"write",pl,rev=w.of(pl)["rev"],remove=["contract/project/s"]); del new["s"]; r=w.sure(A,"send",pl,rev=w.of(pl)["rev"])
            if "s" in new:
                want=None if real["s"]==own(new["s"]) else "ends" if new["s"].get("ends") else "changes" if real["s"] else "new"
                if [k for k in("new","changes","ends") if "project/s" in r.get(k,[])]!=([want] if want else []): bad("send told something else",r,want)
                if (w.of(pl)["today"]["project/s"] or {}).get("says")!=real["s"]: bad("the owner sees something else than today")
            elif real["s"] and "project/s" not in w.of(pl)["holds"]: bad("what holds isn't shown")
            st[pl]="open"; free=not any(waits(q) and mine[q]["m"]["state"]=="new" for q in "abc" if q!=pl); w.approves(pl); mine[pl]=new; st[pl]="approved"; saw[pl]=real["s"]; c=counted.setdefault(pl,{}); log.append((pl,"approved",{k:(v.get("state") or v.get("already") or v.get("ends"),v.get("name") or v["says"]) for k,v in new.items()}))
            if "s" in new and new["s"].get("already"): real["s"]=saw[pl]=new["s"]["says"]
            if "m" in new and new["m"]["state"]=="there" and c.get("m")!=new["m"]:
                if real["m"] is None:
                    k=w.know().get("m")
                    if free and not(k and k["state"]=="there"): bad("told, and not known")
                    real["m"]=new["m"]["name"] if k and k["state"]=="there" else None
                c["m"]=new["m"]
        elif act=="done" and x=="approved":
            if w.of(pl)["stage"]=="writing":
                if not stale(pl) and not gone(pl): bad("stopped for nothing",w.of(pl)["outdated"])
                if w.ask(A,"report",pl,rev=w.of(pl)["rev"],step="s1",state="built",text="x")["ok"]: bad("built on what the owner didn't see")
                continue
            if stale(pl): bad("another plan changed it, and it isn't stopped",saw[pl],real)
            w.build(pl); st[pl]="done"; log.append((pl,"done")); c=counted[pl]
            if "m" in old and old["m"]["state"]!="there" and c.get("m")!=old["m"]: real["m"]=None if old["m"]["state"]=="goes" else old["m"]["name"]; c["m"]=old["m"]
            if "s" in old: real["s"]=own(old["s"])
        elif act=="found" and x in("approved","done"):
            go=R.random()<.4; r=w.ask(A,"report",pl,found={"m":thing("goes" if go else "there",name=f"found{t}")})
            if not r["ok"]:
                if not go: bad("found",r)
                continue
            real["m"]=None if go else f"found{t}"; log.append((pl,"found",real["m"]))
            if "m" in old and w.of(pl)["reports"].get("steps/s1")=="accepted": counted[pl]["m"]=old["m"]
        elif act=="drop" and x and R.random()<.3: w.sure(O,"drop",pl); st[pl]="dropped"; log.append((pl,"drop"))
        else: continue
        m=w.know().get("m"); s=w.line("project/s")
        if (m["name"] if m and m["state"]=="there" else None)!=real["m"]: bad("thing",m,real)
        if (s["says"] if s and s["state"]=="there" else None)!=real["s"]: bad("line",s,real)
        for e in(m,s):
            if e and (any(st[q]!="approved" for q in e["open"]) or e["state"]!="there" and not e["open"]): bad("open",e,st)
if __name__=="__main__":
    for i in range(int(sys.argv[1]),int(sys.argv[2])): game(i)
    print("the blueprint holds:",sys.argv[1:])
