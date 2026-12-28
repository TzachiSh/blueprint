"""The way that the owner chose last is what they approve. The orders of what both sides do, by what became of the last press, and random games with three agents.
The contract tells here for which way the agent wrote it: "for b", or "for b, 3" in other words. Blueprint doesn't know that, so this looks at the result, and not at how the core decides.
The steps: `e:b` is the way b of a second decision, `begins` is a write that `arrives` later, and `older` leaves the plan as an older Blueprint did."""
import json,random,sys
from story import T,O,A,L,dec,P1,M1
D="decisions/d"; E="decisions/e"
of=lambda says: says.removeprefix("for ").split(",")[0]          # `a` and `a, 3` are one way
ways=lambda d: dec(d,*[x for x in "abc" if x!=of(d)])
# line: the agent got one. none: it got none, and none is open there. same: that way was open already, and nothing changed.
COUNTS={ "line":{
  "0 back":"press b; contract b; no-done; both b; send done; press a",
  "1 twice":"press b; both b; send done; press b; press a",
  "2 approved":"press b; both b; send done; approve; press b; is approved; press a",
  "approved-back":"press b; both b; send done; approve; press a",
  "3 third":"press b; both b; send done; press b; press c; press a",
  "8 writing":"press b; contract b; press a",
  "9 open":"press b; contract b; press c; press a",
  "not-in-between":"press b; both b; send done; press a; send not; press b; press a",
  "in-other-words":"press b; both b; send done; contract b, 2; send; press a",
  "two-writes":"press b; both a2; contract b; no-done; press a2",
  "17":"press b; decision a2; press a2",
  "19":"press b; both b; send done; both a; send; approve; press b",
  "26":"press b; both b; send done; contract a; send; approve; press a",
  "back-and-in-other-words":"press b; both b; send done; contract a; contract a, 2; press a",
  "28":"press b; both b; send done; sentence for a, mine; send done; approve; press a",
  "42":"press b; press c; press b",
  "15 answered-not":"press b; both b; send done; press a; send not; approve; press a",
  "14 put-back":"press b; contract b; press c; contract a; press a",
  "44 out":"press b; takes-out; contract b; no-done; send not",
  "R2":"press b; both b; send done; press a; sentence for a; no-done; decision a; send done",
  "46":"press b; both b; send done; forgets a; send; no-way a; press c",
  "40":"press b; begins both b; press c; arrives; press a",
  "40 only-the-contract":"press b; begins contract b; press c; arrives; press a",
  "43":"press b; contract b; begins both b; press a; arrives; press b",
  "one-of-two-is-written":"both e:a; send; press b; press e:b; both e:b; press a",
  "their-sentence":"press b; sentence for b; press a",
  "their-sentence, the decision fitted to it":"press b; sentence for b; press a; decision b; no-done",
  "their-sentence for-its-own":"press b; both b; send done; approve; press a; sentence for a; press b",
  "their-sentence for-the-agents":"press b; sentence for a, mine; press a",
  "their-sentence, writing":"both a2; press b; sentence for a2, mine; press a2",
  "their-sentence stands, the-agent-decides-another":"sentence for a, mine; send done; press c; decision b; no-done; decision c; send done",
  "their-sentence for-it, the-agent-decides-another":"press c; sentence for c, mine; decision b; no-done; decision c; send done",
  "late-after-done, theirs":"press b; sentence for a, mine; begins contract b; press a; send done; arrives-late; approve",
  "late-after-done, written":"press b; both b; press a; begins both a; press b; send done; arrives-late; approve",
  "late-after-done, another-way":"press b; both b; begins both a; send done; arrives-late; approve",
  "late-after-done, for-another":"both e:a; send; press e:b; both e:b; press b; sentence for a, mine; begins contract b; press a; send done; arrives-late; approve",
  "for-it-already":"press b; contract b; contract a; press a; send done; approve",
  "in-parts, back":"press b; decision b; press a; decision a; no-done; send not",
  "in-parts, around":"press b; contract b; press c; press b; decision b; no-done; send not"},
 "none":{
  "11 nothing-written":"press b; press a",
  "11 around":"press b; press c; press a; press b; press a",
  "11 writing":"both a2; press b; press c; press a2",
  "never":"press a; approve; press a; is approved",
  "12 both-anew":"press b; both b; send done; both a2; send; approve; press a2; is approved",
  "in-parts":"press b; both b; send done; decision a2; contract a2; send; approve; press a2",
  "13 refused":"press b; send not; both a2; send; approve; press a2; is approved",
  "16 the-decision-follows":"press b; both b; send done; approve; press b; is approved",
  "another-one-instead":"press b; both a2; send not; approve; press a2; is approved",
  "21":"press b; both b; send done; decision b, 2; send; press b, 2",
  "23":"press b; send not; approve; press a; is approved",
  "24":"press b; both b; send done; both a; send; approve; press a; is approved",
  "27 the-line":"press b; send not; contract a, 2; send; approve; press a",
  "27 the-decision":"press b; send not; decision a, 2; send; approve; press a, 2",
  "30":"press b; both b; send done; both a2; send; both a; send; approve; press a",
  "sentence":"press b; send not; sentence for a, mine; send done; approve; press a",
  "4":"press b; begins both b; press a; arrives-late; press a; approve",
  "5":"press b; begins both b; press a; arrives-late; approve",
  "40 the-second":"press b; press c; begins both c; press a; arrives-late; approve",
  "late-on-approved":"approve; press b; begins both b; press a; arrives-late; is with the owner; approve",
  "late-for-another":"both e:a; send; press b; press e:b; begins both b; press e:a; arrives-late",
  "two-decisions":"both e:a; send; press b; press e:b; press e:a; press a",
  "two-decisions-writing":"both e:a; press b; press e:b; press e:a; press a",
  "opened":"approve; press b; press a; is with the owner; approve; is approved; press a"},
 "same":{
  "10 decision-only":"press b; decision b; press b; no-done",
  "written-already":"press b; both b; press b; send done; approve",
  "written-for-its-own":"press b; both b; send done; press a; contract a, 2; press a; no-done",
  "there-and-back":"press b; both b; send done; both a; send; press b; decision b; press b; no-done",
  "R1a":"press b; decision b; other for b; press b; no-done",
  "R1b":"press b; both b; send done; approve; press a; other for a; press a; no-done",
  "R1c":"shares a; send; press b; press e:b; both b; press b; no-done",
  "R1d":"press b; both b; send done; press a; contract b, 2; press a; no-done",
  "20":"press b; contract b; decision a, 9; no-done; press b",
  "25":"press b; both b, with a cache; no-done; both b; press b; send done",
  "4 half-written":"press b; contract b; begins both b; press a; arrives; press a; no-done"}}
UNSEEN={ "none":{
  "18":"press b; both b; send done; contract a; send; approve; press b",
  "22 decision-only-later":"press b; send not; decision b; send; press b",
  "31":"decision b; send; press b",
  "32":"press b; both b; send done; press a; both a; send done; contract b; send; press a",
  "33 reworded-in-two-writes":"press b; both b; send done; contract b, 2; decision a, 2; press a, 2",
  "the-decision-in-other-words":"press b; both b; send done; decision a, 2; send; press a, 2",
  "37":"press b; contract b; send not; approve; press a; is approved",
  "38":"press b; decision b; send not; approve; press b",
  "39":"press b; contract b; press a; send not; press a",
  "R3":"press b; both b; send done; press a; send not; approve; both c; decision a; send; press a",
  "34":"press b; both b; send done; takes-out; shares a; send; press e:a",
  "their-sentence, nothing-open":"sentence for b; press a; send done; approve",
  "their-sentence, nothing-open, and a third":"sentence for b; press c; press a; send done; approve",
  "late, nothing-open":"begins both b; press a; arrives; send; approve"},
 "line":{
  "17 a-false-done":"press b; decision a2; press a2; contract b; send done; approve",
  "41":"press b; begins both b; press c; arrives; decision c; send done; approve",
  "late-after-not":"press b; sentence for a, mine; begins contract b; press a; send not; arrives; send; approve",
  "their-sentence, a-false-done":"press b; sentence for b; press a; send done; approve"}}
OLDER={ "none":{
  "open":"press b; contract b; press c; older; press a",
  "6":"press b; both b; send done; older a; press c; press a",
  "7":"press b; both b; send done; older a; press a",
  "7 approved":"press b; both b; send done; older a; approve; press a",
  "36":"press b; both b; send not; older a; press a",
  "35":"press b; both b; send done; older a; decision a, 2; send; press a, 2",
  "both-anew":"press b; both b; send done; both a2; send; approve; older; press a2",
  "nothing-written":"press b; older; press a",
  "29":"press b; press a; older; approve; press a; is approved",
  "never":"older; approve; press a; is approved"},
 "line":{
  "since":"press b; older; contract b; press a"},
 "same":{
  "45":"press b; both b; send done; older a; press b; decision b; no-done; press b; send not"}}
def theirs():          # the owner's own sentence, for every way: before they choose, in between, after it, and where the contract follows the decision again. Gives name, steps, what the last press gets, and whether the two are parted for good
    for start in("","approve; ","shares a; send; ","shares a; send; approve; "):
        for w in "abc":
            s=f"sentence for {w}, mine"; n=f"theirs {start}{w}: "
            yield n+"before",f"{start}{s}; press b; press a","none",w!="a"          # nothing was written since
            yield n+"between",f"{start}press b; {s}; press a","line",False
            yield n+"between, and a third",f"{start}press b; {s}; press c; press a","line",False
            yield n+"after",f"{start}press b; press a; {s}","none",False          # the sentence is what they said last, and the agent has it
            yield n+"on what is written",f"{start}press b; both b; send done; press a; {s}; press b","line",False
            if "shares" in start: yield n+"for two decisions",f"{start}press b; press e:b; {s}; press a; press e:a","line",False
# In UNSEEN the agent changes only the decision or only the contract while no choice is open, or the owner writes a sentence then, or as it answers `not`, or its `done` isn't true. Left out on purpose. So are the plans in OLDER in which the two had parted already.
class G(T):
    def __init__(s): super().__init__(); s.begun=None; s.start(); s.write({D:ways("a"),P1:L("for a")}); s.send("done")
    def write(s,x): s.ok(A,"write",rev=s.see()["rev"],set=x)
    def handled(s,did):          # of the owner's sentence it is always said what is true
        v,_,p=s.now(); its=lambda l: did if not l.get("rewritten") else "done" if l["words"]==p else "not"; return {"rev":v["rev"],"handled":[{"n":l["n"],"did":its(l),"how":"-"} for l in v["lines"] if l["by"]=="owner" and not l["closed"]]}
    def send(s,did): return s(A,"send",**s.handled(did))["ok"]
    def now(s): v=s.see(); f=lambda h,k,x: next((y[x] for y in v["plan"][h] if y["key"]==k),""); return v,f("decisions","d","decided"),f("contract",P1[9:],"says")
    def yes(s):
        for l in s.see()["lines"]:
            if l["by"]=="agent" and not l["closed"]: s.ok(O,"say",on=f"line/{l['n']}",taken=True)
        s.approve()
    def press(s,w):
        on,w=(E,w[2:]) if w.startswith("e:") else (D,w); a=s.see(); n=s.ok(O,"say",on=on,choose=w,saw=a["marks"][on]).get("n"); b=s.see(); new=len(b["lines"])-len(a["lines"]); open_=[(l["n"],l["words"]) for l in b["lines"] if l["on"]==on and l.get("chosen") and not l["closed"]]
        assert open_==([(n,w)] if n else []) and new<=bool(n),(w,open_)
        if new: assert b["stage"]!="approved"
        else: assert b["stage"]==a["stage"]
        if n and not new: assert (b["rev"],b["lines"])==(a["rev"],a["lines"])
        return "line" if new else "same" if n else "none"
    def turns(s):          # the stage, the approval, the next step and what both sides have to do say the same
        v,a,o=s.see(),s.what(A),s.what(O); ap=v["stage"]=="approved"; assert any("build" in x for x in a)==ap and v["next"]==["s1"]*ap
        if ap: assert v["approved"]["rev"]==v["rev"] and v["approved"]["plan"]==v["plan"] and (len(a),o)==(1,[]); return
        yes=v["stage"]=="with the owner" and all(l["closed"] for l in v["lines"]); assert (a or o) and any("approve" in x for x in o)==yes
        if yes: assert o[0]["approve"]==v["rev"] and not a
    def step(s,x):
        what,_,w=x.partition(" "); d,p,k,to=(E,M1,w[2:],"s1") if w.startswith("e:") else (D,P1,w,"s2"); dc=lambda: {**ways(k),"settles":[p[9:]]}; ct=lambda: L("for "+k,to); r=None
        if what=="press": r=s.press(w)
        elif what=="decision": s.write({d:dc()})
        elif what=="contract": s.write({p:ct()})
        elif what=="both": s.write({d:dc(),p:ct()})
        elif what=="other": s.write({M1:L(w,"s1")})
        elif what=="shares": s.write({E:ways(w)})
        elif what=="forgets": n=s.now()[1]; s.write({D:dec(n,*[y for y in "abc" if y not in(w,n)])})
        elif what=="takes-out": s.ok(A,"write",rev=s.see()["rev"],remove=[D])
        elif what=="sentence": s.ok(O,"say",on=P1,says=w,saw=s.see()["marks"][P1])
        elif what=="begins": h,_,y=w.partition(" "); s.begun={"rev":s.see()["rev"],"set":{**({D:ways(y)} if h=="both" else {}),P1:L("for "+y)}}
        elif what=="arrives": s.ok(A,"write",**s.begun)
        elif what=="arrives-late": assert s.no(A,"write",**s.begun)["field"]=="rev"
        elif what=="send": assert s.send(w or "done"),"send is refused"
        elif what=="no-done": assert not s.send("done"),"an untrue `done`"
        elif what=="no-way": assert s.no(O,"say",on=D,choose=w,saw=s.see()["marks"][D])["field"]=="choose"
        elif what=="approve": s.yes()
        elif what=="older": s.older(w)
        elif what=="is": assert s.see()["stage"]==w
        else: raise KeyError(what)
        s.turns(); return r
    def older(s,w):          # `done` was true with the decision still at `w`, and a choice had the `rev` of its press
        c=s.b.s.c; n,r=c.execute("select n,rec from r where kind='plan' order by n desc limit 1").fetchone(); r=json.loads(r)
        if w: r["plan"]["decisions"][0]={**ways(w),"key":"d"}
        for l in r["lines"]:
            if "lines" in l and not l["closed"]: l["rev"]=r["rev"]
        c.execute("update r set rec=? where kind='plan' and n=?",(json.dumps(r),n))
def order(name,steps,want):
    g=G(); last=None
    for x in steps.split("; "):
        a=g.now()
        if r:=g.step(x): last,before=r,a
    v,d,p=g.now(); open_=next((l["words"] for l in v["lines"] if l["on"]==D and l.get("chosen") and not l["closed"]),None); assert last==want,(name,steps,last)
    if want=="line" and open_:          # nobody approves before the agent answered, and `done` is only for the way that they chose
        g.cant()
        for x in(["no-done"] if d!=open_ else [])+["both "+open_,f"contract {open_}, anew","send done","approve"]: g.step(x)
        _,d,p=g.now(); assert (d,of(p))==(open_,of(open_)),name
    if want=="none" and steps.split("; ")[-1].startswith("press") and "e:" not in steps: assert v["rev"]==before[0]["rev"]+any(l.get("chosen") and not l["closed"] for l in before[0]["lines"]),name
    return of(d)!=of(p)          # the decision and the contract are for two ways
ALL=[(n,o,w,h is UNSEEN) for h in(COUNTS,UNSEEN) for w,t in h.items() for n,o in t.items()]+list(theirs())
def one(i): n,o,w,parted=ALL[i%len(ALL)]; is_=order(n,o,w); assert is_ or not parted or n in("34","late, nothing-open"),n          # for both.py, which can't make an older plan there
def orders():
    for i in range(len(ALL)): one(i)
    for w,t in OLDER.items():
        for n,o in t.items(): order(n,o,w)
AGENTS=("careful","careless","slow")
def play(seed,agent,turns=40):
    """The careful agent writes the decision and the contract for one way and says what is true. The careless one leaves one of them behind, and says `done` whenever Blueprint takes it. What the slow one writes and sends arrives late.
    The owner also writes the line themselves, for any way. The careful one and the slow one go by what the owner said last, their choice or their sentence, and leave the sentence alone unless a later choice is for another way.
    The game keeps for itself for which way each was written and what the agent heard. A press does what the rule says. At an approval the contract is for the way in the decision, or the agent parted the two while nothing was open, or as it answered."""
    R=random.Random(f"{seed}{agent}"); g=G(); log=[]; cnt=dict.fromkeys(("back, a line","back, none","same","late","refused","approved","parted","a line only for their sentence","a line with nothing to do","both"),0); wrote=agents=False; excuse=last=late=then=None; stale=False; careless=agent=="careless"
    def bad(w): raise AssertionError(f"seed {seed}, {agent}: {w}: "+"; ".join(log))
    opened=lambda v: next((l["words"] for l in v["lines"] if l["on"]==D and l.get("chosen") and not l["closed"]),None)
    for i in range(turns):
        v,d,p=g.now(); op=opened(v); x=R.randrange(11); pressed=False; newest=lambda k: max([l["n"] for l in v["lines"] if l.get(k)],default=0); stands=v["wrote"].get(P1[9:],{}).get("says")==p; follows=not careless and stands and(not op or newest("chosen")<newest("rewritten"))
        if x<4:
            c=d if R.random()<(.75 if wrote and op else .5) else R.choice("abc")
            if c!=d and c==of(d): continue
            pressed=True; log.append("press "+c); is_=g.press(c); want="same" if op==c else "none" if c==d and not(op and wrote) else "line"; back=is_=="none" and op is not None
            if is_!=want: bad(f"it is {is_}, and not {want}")
            if g.see()["rev"]!=v["rev"]+back: bad("the version")
            cnt["back, a line"]+=c==d and is_=="line"; cnt["back, none"]+=back; cnt["same"]+=is_=="same"
            if c==d and is_=="line": cnt["a line only for their sentence"]+=not agents; cnt["a line with nothing to do"]+=of(d)==of(p); cnt["both"]+=not agents and of(d)==of(p)
            if op is None or back: wrote=agents=False
            if is_=="line": then=None if c==d else p          # what the contract said as they took another way
            last=c
        elif x<7:
            if follows and d==(op if op and of(op)==of(p) else of(p)): continue
            w=f"new{i}" if R.random()<(.4 if careless else .3) else op or f"{of(d)}, {i}"; s=R.choice([w,f"{of(w)}, {i}"]); only=R.randrange(3) if careless else 2
            a={"rev":v["rev"],"set":{**({D:ways(w)} if only!=1 else {}),**({P1:L("for "+s)} if only else {})}}
            if follows: w=op if op and of(op)==of(p) else of(p); only=0; a["set"]={D:ways(w)}
            if agent=="slow":
                if not late: late=("write",a); stale=False; log.append("begins "+w)
                continue
            log.append(f"write {only} {w} {s}"); g.ok(A,"write",**a); wrote=agents=True
        elif x==7 and late:
            (do,a),late=late,None; r=g(A,do,**a)["ok"]; log.append(f"{do} arrives {r}"); cnt["late" if r else "refused"]+=1
            if r and do=="write" and stale: bad("begun before a `done` to a way, and it is taken")
            wrote|=r and do=="write"; agents|=r and do=="write"
        elif x==10: w=f"for {R.choice('abc')}, mine {i}"; log.append("sentence "+w); g.step("sentence "+w); wrote=True; last=None
        elif v["stage"]=="writing" or any(l["by"]=="owner" and not l["closed"] for l in v["lines"]):
            if not careless and of(d)!=of(p): continue
            did="done" if op is None or op==d and of(op)==of(p) or careless and R.random()<.7 else "not"; a=g.handled(did)
            if agent=="slow" and not late and R.random()<.5: late=("send",a); log.append("begins send "+did); continue
            r=g(A,"send",**a)["ok"]; log.append(f"send {did} {r}")
            if not r and R.random()<.5: log.append(f"send not {g.send('not')}")
        elif v["stage"]=="with the owner":
            log.append("approve"); g.yes(); cnt["approved"]+=1; parted=of(d)!=of(p); cnt["parted"]+=parted
            if parted and not(careless and excuse): bad("approved, and the contract is for another way")
            if last and of(last)!=of(d): bad("approved, and it isn't what they chose last")
        w_,d_,p_=g.now(); op_=opened(w_); handled=op and not op_ and not pressed
        if handled:
            if next(l for l in reversed(w_["lines"]) if l["on"]==D and l.get("chosen"))["did"]=="not": last=None
            elif d_!=op: bad("`done`, and `decided` isn't that way")
            elif p_==then and w_["wrote"].get(P1[9:],{}).get("says")!=p_: bad("`done` to another way, and the contract says the same")
            else: stale=True          # what was begun before this never gets into the plan
        if not op and not op_ and d_!=d: last=None          # by itself. The owner sees it
        if of(d_)==of(p_): excuse=None
        elif handled or not op and of(d)==of(p): excuse=True
        g.turns()
    if g.see()["stage"]!="approved": log.append("the end"); g.step("send not"); g.yes()          # nobody is ever stuck
    return cnt
if __name__=="__main__":
    orders(); print("the orders:",len(ALL)+sum(map(len,OLDER.values())))
    for agent in AGENTS:
        tot={}
        for s in range(int(sys.argv[1]),int(sys.argv[2])):
            for k,v in play(s,agent).items(): tot[k]=tot.get(k,0)+v
        print("no rule broken,",agent+":",tot)
