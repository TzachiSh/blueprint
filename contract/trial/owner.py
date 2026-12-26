"""Opens the core on the store of the app. For a check it also does what the owner does first: grant."""
import json,os
import core
from core import VER,seal,PARTS
NEEDS={k:v[0] for k,v in core.ASKS.items()}
class Sql(core.Sql):
    def __init__(s,f): super().__init__(str(f)); s.f=str(f)
class Core(core.Core):
    def __init__(s,store,*a,**k):
        super().__init__(store,*a,**k); f=store.f+".owner"; key=s.owner_key(); s.last={}
        if key: open(f,"w").write(key)
        s.owner={"key":open(f).read(),"session":"terminal"}; s.g=0
    def own(s,do,pj=None,**a): s.g+=1; return super().handle(s.owner,{"v":VER,"id":f"own-{os.getpid()}-{id(s)}-{s.g}","do":do,**({"project":pj} if pj else {}),"args":a})
    def handle(s,who,ask):
        n=who.get("name")
        if "can" in who and s.last.get(n)!=json.dumps(who["can"]):
            now=next((c["can"] for c in s.own("connections")["result"] if c["name"]==n),{})
            for pj in {*now,*who["can"]}:
                want=who["can"].get(pj,[])
                if sorted(now.get(pj,[]))==sorted(want): continue
                if now.get(pj): assert s.own("revoke",pj,**{"from":n})["ok"]
                if want:
                    r=s.own("grant",pj,to=n,can=list(want),key=seal("key of "+n))
                    if not r["ok"]: return {**r,"id":None}
            s.last[n]=json.dumps(who["can"])
        return super().handle({"key":who.get("key","key of "+str(n)),"session":who.get("session","")},ask)
