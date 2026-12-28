"""Random orders of choices on one decision. The contract tells here for which way it is written: "for b", or "for b, 3" in other words. Blueprint doesn't know that, so this looks at the result, and not at how the core decides.
The agent never lies: `done` only when it is done, and another way in the contract only for a choice or together with the decision. But it leaves decisions behind, writes in parts and stops halfway."""
import random,sys
from story import T,O,A,L,dec,P1
D="decisions/d"
of=lambda says: says.removeprefix("for ").split(",")[0]          # `a` and `a, 3` are one way
def play(seed,turns=30):
    R=random.Random(seed); t=T(); t.start(); log=[]; cnt={"own, a line":0,"own, none":0,"approved":0}
    def bad(w): raise AssertionError(f"seed {seed}: {w}: "+"; ".join(log))
    def write(d=None,p=None): log.append(f"write d={d} p={p}"); t.ok(A,"write",rev=t.see()["rev"],set={**({D:dec(d,*[x for x in "abc" if x!=of(d)])} if d else {}),**({P1:L("for "+p)} if p else {})})
    def send(did,**k): log.append("send "+did); return (t if k else t.ok)(A,"send",rev=t.see()["rev"],handled=[{"n":l["line"],"did":did,"how":"-"} for l in t.what(A) if "line" in l])
    now=lambda: (lambda pl: (next(x["decided"] for x in pl["decisions"]),next(x["says"] for x in pl["contract"] if x["key"]==P1[9:]).removeprefix("for ")))(t.see()["plan"])
    write("a","a"); send("done"); last=(None,True); begun=False; before="a"          # the contract at the last choice or `send`: what is written since then is new
    said={"a":("a","a")}          # each way as the agent said it: the decision's words, the contract's words. More Blueprint can't know, and then a line too many is no harm
    for i in range(turns):
        d,p=now(); dw,pw=of(d),of(p); open_=next((l["words"] for l in t.what(A) if "line" in l),None); x=R.randrange(10); sure=said.get(pw)==(d,p); knows=said.get(pw,(0,0))[1]==p
        if x<4:
            c=R.choice([d,R.choice([w for w in "abc" if w!=dw])]); log.append("press "+c); told=t.choose(c) is not None; own=c==d
            if not own and not told: bad("another way, and no line")
            if own and told and sure: bad("a line, and there is nothing to do")
            if own: cnt["own, a line" if told else "own, none"]+=1
            before=p; begun|=not own; last=(of(c),told or last==(of(c),True))
        elif x<7:
            y=R.randrange(6); new=f"new{i}"
            if open_:
                nd,np=[(open_,None),(open_,open_),(new,new),(None,said[dw][1] if dw in said else open_),(None,open_),(None,open_)][y]; write(nd,np)
                if np and np not in(p,before) and (nd or open_==d and of(np)==dw): said[of(np)]=(nd or d,np); before=np          # both, or the lines for the choice that the decision says
            elif y==0:
                np=f"{pw}, {i}"; write(None,np)
                if knows: said[pw]=(said[pw][0],np)
            elif y==1:
                nd=f"{dw}, {i}"; write(nd)
                if sure: said[dw]=(nd,p)
            elif y==2: write(new,new); said[new]=(new,new)
            elif y==3 and sure:
                for a in R.sample([(new,None),(None,new)],2): write(*a)
                said[new]=(new,new)
            elif y==4 and dw!=pw: write(said[pw][0] if pw in said else pw)
            elif y==5 and dw!=pw and dw in said: write(None,said[dw][1])
        elif open_ or t.see()["stage"]=="writing":
            before=p
            if open_ and of(open_)==pw and send("done",may=1)["ok"]: said[pw]=(open_,p)
            else: send("not" if open_ else "done")
        elif t.see()["stage"]=="with the owner":
            for l in t.what(O):
                if "line" in l: t.ok(O,"say",on=f"line/{l['line']}",taken=True)
            t.approve(); log.append("approve"); cnt["approved"]+=1
            if last[0]==dw!=pw and not last[1]: bad("approved, and the contract is for another way")
        if not begun: said={w:v for w,v in said.items() if w==of(now()[0])}          # before the first other way Blueprint keeps nothing
    return cnt
if __name__=="__main__":
    tot={}
    for s in range(int(sys.argv[1]),int(sys.argv[2])):
        for k,v in play(s).items(): tot[k]=tot.get(k,0)+v
    print("no rule broken:",tot)
