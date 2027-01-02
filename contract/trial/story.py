"""The stories. They speak only the contract, through `handle`."""
import json,multiprocessing as mp,os,signal,sqlite3,sys,tempfile,threading,time,traceback
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import core
from owner import Core,Sql,VER,NEEDS,PARTS,seal
P=lambda *c:{"p":list(c)}
O={"name":"page","can":P("read","search","answer","approve")}; A={"name":"cli","can":P("read","search","write"),"session":"w1"}; B={**A,"session":"w2"}
NAMED={"name":"n","good":"g","bad":"b"}; GETS={"gets":"g","lost":[]}          # the short texts that `send` needs, of a way and of the plan
def dec(decided="a",*ways): return {"about":"d","decided":decided,"why":"w","today":"t",**NAMED,"instead":[{"says":w,"means":"-",**NAMED} for w in ways or ("b",)],"weight":"large","settles":["new-one/p"]}
def step(d=[],t="s"): return {"title":t,"depends_on":d}
def L(says="p",step="s2",**k): return {"says":says,"step":step,"check":{"does":"d","gives":"g"},**k}
def thing(state,uses=(),name="n"): return {"name":name,"label":"feature","about":"a","state":state,"uses":list(uses)}
def why(line,because="you said so"): return {"short":{**GETS,"was":[{"line":line,"why":because}]}}      # the reason for a line that isn't as the owner approved it
C="contract/new-one/"; P1=C+"p"; M1=C+"m"
FULL={"title":"t","about":"a","why":"w","today":"t","build":"b","short":GETS,"things/new-one":thing("new"),P1:L(),M1:L("m",step="s1"),"steps/s1":step(),"steps/s2":step(["s1"]),"decisions/d":dec()}
def first(f): b=Core(Sql(f)); assert b.handle(A,{"v":VER,"id":"1","do":"write","project":"p","plan":"x","args":{"rev":0,"set":FULL}})["ok"]; return b
class T:
    def __init__(s): s.f=tempfile.mkdtemp()+"/x.db"; s.b=Core(Sql(s.f)); s.i=0
    def __call__(s,who,do,**a): s.i+=1; return s.b.handle(who,{"v":VER,"id":str(s.i),"do":do,"project":"p",**({"plan":"x"} if "plan" in core.OUTSIDE[do] else {}),"args":a})
    def ok(s,*a,**k): r=s(*a,**k); assert r["ok"],r; return r
    def no(s,*a,**k): r=s(*a,**k); assert not r["ok"],("should be refused",a,k); return r["why"]
    def see(s): return s.ok(O,"read")["result"]
    def what(s,who): r=s(who,"todo")["result"]; return r[0]["what"] if r else []
    def start(s): s.ok(A,"write",rev=0,set=FULL); s.ok(A,"send",rev=1); return s
    def seen(s): s.ok(O,"say",on="decisions/d",seen=True,saw=s.see()["marks"]["decisions/d"])
    def choose(s,c="b"): return s.ok(O,"say",on="decisions/d",choose=c,saw=s.see()["marks"]["decisions/d"]).get("n")
    def approve(s): s.ok(O,"approve",saw=s.see()["view"])
    def cant(s): s.no(O,"approve",saw=s.see()["view"])
    def approved(s): s.start(); s.seen(); s.approve(); return s
    def built(s):
        for k in("s1","s2"): s.step(k); s.step(k,"accepted")
    def step(s,k,st="built",f="ok",**a): return getattr(s,f)(A,"report",rev=s.see()["rev"],step=k,state=st,text="x",**a)
    def kept(s): s.ok(A,"report",rev=s.see()["rev"],tried={"new-one/p":{"state":"kept","text":"x"},"new-one/m":{"state":"kept","text":"x"}}); s.ok(A,"report",rev=s.see()["rev"],noticed={})
def story():
    t=T(); assert "missing" in (t.ok(A,"write",rev=0,set={"title":"t","about":"a"}) and t.no(A,"send",rev=1))["says"]
    t=T().start(); assert t.what(O)==[{"approve":1,"handled":[],"not looked at":["d"]}] and t.what(A)==[]      # whole from the start. What wasn't looked at stops nothing, and is told
    n=t.choose("b"); m=t.ok(O,"say",on="steps/s1",words="smaller")["n"]; assert t.what(A)==[{"line":n,"on":"decisions/d","words":"b","chosen":True},{"line":m,"on":"steps/s1","words":"smaller"}] and t.what(O)==[]; t.cant(); h=lambda: [{"n":n,"did":"done","how":"for b"},{"n":m,"did":"done","how":"cut"}]
    t.no(A,"send",rev=1,handled=h()[1:]); t.ok(A,"write",rev=1,set={"steps/s1":step(t="small"),"decisions/d":dec("b","a")}); assert "says the same as before" in t.no(A,"send",rev=2,handled=h())["says"]; t.ok(A,"write",rev=2,set={P1:L("for b")})
    t.ok(A,"send",rev=3,handled=h()); assert t.what(O)==[{"approve":4,"handled":[n,m],"not looked at":["d"]}] and t.see()["lines"][1]["how"]=="cut"; t.seen(); t.approve(); assert t.see()["approved"]["not_looked_at"]==[]
    assert t.what(A)==[{"rev":5,"build":["s1"]}]; t.built(); assert "have another agent try" in t.what(A)[0]; t.kept(); assert t.see()["stage"]=="done" and t.what(A)==t.what(O)==[]
def one_press_approves_the_whole(): t=T().start(); t.approve(); assert t.see()["approved"]["not_looked_at"]==["d"] and "build" in t.what(A)[0]
def another_way_and_back():
    t=T().start(); t.ok(A,"write",rev=1,set={"decisions/d":dec("a","b","c")}); t.ok(A,"send",rev=2); t.choose("b"); n=t.choose("c"); assert [x["line"] for x in t.what(A)]==[n]; t.seen(); assert [x["line"] for x in t.what(A)]==[n]; t.choose("a"); assert t.what(A)==[]; t.approve()      # the last choice counts, and the agent's own way is one too. Looking changes none
    t=T().start(); t.no(O,"say",on="decisions/d",choose="z",saw=t.see()["marks"]["decisions/d"]); n=t.choose(); t.ok(A,"send",rev=1,handled=[{"n":n,"did":"not","how":"it breaks the orders"}]); assert "Not done, your line 1" in t.what(O)[0]["words"]; t.cant()
def a_decision_whose_text_changed_wasnt_looked_at():
    t=T().start(); t.seen(); assert t.what(O)==[{"approve":1,"handled":[]}]; t.ok(A,"write",rev=1,set={"decisions/d":dec("delete all")}); t.ok(A,"send",rev=2); assert t.what(O)[0]["not looked at"]==["d"]
    t.ok(A,"write",rev=2,remove=["decisions/d"]); assert t.see()["gone"]==[{"decision":"d","was":"delete all"}]
    d=dec(); d["settles"]=[]; t.no(A,"write",rev=3,set={"decisions/d":d}); d=dec(); d["weight"]="huge"; t.no(A,"write",rev=3,set={"decisions/d":d})
def old_screen_choice(): t=T().start(); s=t.see()["marks"]["decisions/d"]; t.ok(A,"write",rev=1,set={"decisions/d":dec("other")}); t.no(O,"say",on="decisions/d",choose="b",saw=s); t.no(O,"say",on="decisions/d",seen=True,saw=s)
def words_on_what_was_taken_out(): t=T().start(); t.ok(A,"write",rev=1,set={P1:L(step="s1")},remove=["steps/s2"]); t.ok(O,"say",on="steps/s2",words="never delete the log"); assert t.what(A)[0]["words"]=="never delete the log"
def accepted_stays_and_a_changed_step_is_built_again():
    t=T().approved(); t.built(); t.kept(); assert t.see()["stage"]=="done"; t.ok(A,"write",rev=2,set={"steps/s2":step(["s1"],"other")}); t.no(A,"report",rev=2,step="s1",state="back",text="x"); t.ok(A,"send",rev=3); t.approve(); assert t.what(A)==[{"rev":4,"build":["s2"],"accepted":["s1"]}]; t.step("s2"); t.step("s2","accepted"); assert "have another agent try" in t.what(A)[0]
    t=T().approved(); t.built(); t.kept(); t.ok(A,"write",rev=2,set={"why":"z"}); t.ok(A,"send",rev=3); t.approve(); assert "have another agent try" in t.what(A)[0]
def step_is_reviewed_before_the_next():
    t=T().approved(); t.step("s2",f="no"); t.step("s1","accepted","no"); t.step("s1","back","no"); t.step("s1",change="https://example.com/1"); assert t.what(A)==[{"rev":2,"have another agent review":["s1"]}] and t.see()["told"][-1]["change"]=="https://example.com/1"; t.step("s2",f="no")
    t.step("s1","back"); assert t.what(A)==[{"rev":2,"build":["s1"]}] and t.what(O)==[] and t.see()["told"][-1]["state"]=="back"; t.step("s1","accepted","no"); t.step("s1",cause="y"); t.step("s1","accepted"); assert t.what(A)==[{"rev":2,"build":["s2"],"accepted":["s1"]}]
def owner_writes_on_an_accepted_step():
    t=T().approved(); t.step("s1"); t.step("s1","accepted"); t.ok(O,"say",on="steps/s1",words="wrong, do it again"); t.ok(A,"send",rev=2,handled=[{"n":1,"did":"done","how":"will do"}]); t.approve(); assert t.what(A)==[{"rev":3,"have another agent review":["s1"]}]; t.step("s1","accepted")
    t.ok(A,"write",rev=3,set={"why":"z"}); t.ok(A,"send",rev=4); t.approve(); assert t.what(A)==[{"rev":5,"build":["s2"],"accepted":["s1"]}]
def a_step_that_came_back_says_why():
    t=T().approved(); t.step("s1"); t.step("s1","back"); r=t.step("s1",f="no"); assert r["field"]=="cause" and "came back" in r["says"] and t.what(A)==[{"rev":2,"build":["s1"]}]; t.step("s1",cause=" ",f="no"); t.step("s1",cause="Two places say when a loan ends"); x=t.see()["told"][-1]; assert x["cause"]=="Two places say when a loan ends" and x["state"]=="built"      # the owner sees it
    t.step("s1","back"); t.step("s1",f="no"); t.step("s1",cause="The one place wasn't asked"); t.step("s1","accepted"); t.step("s2"); t.step("s2","accepted")      # each time anew, and nobody else has to say one
    t.ok(A,"report",rev=2,tried={"new-one/p":{"state":"not","text":"missing"}}); assert t.step("s2",f="no")["field"]=="cause"      # a line that isn't kept sends its step back too
    t.ok(O,"say",on="plan",stop=True); t.approve(); t.step("s2",f="no"); t.ok(A,"write",rev=3,set={"steps/s2":{**step(["s1"]),"inside":"otherwise"}}); t.ok(A,"send",rev=4); t.approve(); assert t.step("s2",f="no")["field"]=="cause"      # neither a stop nor another guess about the inside is an answer
    t.step("s2","stuck"); n=t.what(O)[0]["line"]; t.ok(O,"say",on=f"line/{n}",words="go on"); t.ok(A,"send",rev=5,handled=[{"n":n+1,"did":"done","how":"-"}]); t.approve(); assert t.step("s2",f="no")["field"]=="cause"
    t.ok(A,"write",rev=6,set={P1:L("p, but otherwise"),**why("new-one/p")}); t.ok(A,"send",rev=7); t.approve(); t.step("s2")      # another contract, so it is another step
    t=T(); c=lambda x:{**step(),"checks":[{"does":x,"gives":"g"}]}; t.ok(A,"write",rev=0,set={**FULL,"steps/s3":c("d")}); t.ok(A,"send",rev=1); t.approve(); t.step("s3"); t.step("s3","back"); t.ok(A,"write",rev=2,set={"steps/s3":c("other")}); t.ok(A,"send",rev=3); t.approve(); t.step("s3")
    t.step("s2",f="no"); t.step("s1"); t.step("s1","back"); t.ok(A,"write",rev=4,remove=[M1]); t.ok(A,"write",rev=5,set={M1:FULL[M1]}); t.ok(A,"send",rev=6); t.approve(); assert t.step("s1",f="no")["field"]=="cause"      # taken out and put back is no other one
def accepted_and_then_found_wrong(): t=T().approved(); t.built(); t.kept(); t.step("s1","back"); assert t.see()["stage"]=="approved" and t.what(A)==[{"rev":2,"build":["s1"],"accepted":["s2"]}]; t.step("s1",cause="y"); t.step("s1","accepted"); assert "have another agent try" in t.what(A)[0]
def another_window_goes_on(): t=T().approved(); t.step("s1"); t.step("s1","accepted"); t.ok(B,"take"); assert t.what(B)==[{"rev":2,"build":["s2"],"accepted":["s1"]}]; t.no(A,"report",rev=2,step="s2",state="built",text="x"); t.ok(B,"report",rev=2,step="s2",state="built",text="x")
def bug_is_kept():
    g={"seen":"Two users with one email","cause":"Capital letters","fix":"Compared in small letters"}; t=T().start(); t.no(A,"report",bug=g); t=T().approved(); t.built(); t.kept(); t.no(O,"report",bug=g); t.no(A,"report",bug={"seen":"x"}); t.ok(B,"report",bug=g,change="abc123"); r=t.see(); assert r["stage"]=="done" and r["told"][-1]["bug"]==g and r["told"][-1]["by"].endswith("w2") and t.what(O)==[]
def another_bug_is_found_on_the_way():      # an open one, with its issue. It stops nothing, and is gone when it is fixed
    t=T().approved(); g={"seen":"Two mails go out","harm":"Every buyer gets two","issue":"issue 7"}; t.ok(B,"report",bug=g); r=t.see(); assert r["bugs"]==[g] and r["stage"]=="approved" and t.what(O)==[] and "build" in t.what(A)[0]; t.no(B,"report",bug={"seen":"x","harm":"y"}); t.ok(B,"report",bug={"seen":"Two mails go out","cause":"Sent twice","fix":"Once","issue":"issue 7"}); assert t.see()["bugs"]==[]
def bug_is_found():
    t=T().approved(); t.built(); t.kept(); t.ok(B,"report",bug={"seen":"Two users with one email","cause":"Capital letters","fix":"Compared in small letters"}); x=t.ok(A,"search",words="capital letters")["result"]; assert [y["at"] for y in x]==["told/6"],x
def new_window_hears_and_takes(): t=T().approved(); assert t.what(B)==[{"with another window":"w1"}]; t.no(B,"report",rev=2,step="s1",state="built",text="x"); t.ok(B,"take"); assert t.what(A)==[{"with another window":"w2"}] and "build" in t.what(B)[0]
def too_much_or_no_text():
    assert not T()(O,"todo",wait=10**400)["ok"] and not T()(A,"write",rev=0,set={"title":"t"*2_000_000,"about":"a"})["ok"]
    for n in(1,"",None,{}): assert not T()(A,"write",rev=0,set={"title":"t","about":"a","decisions/d":dec(n)})["ok"] and not T()(A,"write",rev=0,set={"title":"t","about":"a","decisions/d":dec("a",n)})["ok"]
def stuck_and_an_answer(): t=T().approved(); t.ok(A,"report",rev=2,step="s1",state="stuck",text="which key?"); assert t.what(O)[0]["words"]=="stuck: which key?" and t.what(A)==[{"rev":2,"waits for the owner":["s1"]}]; t.step("s1",f="no"); t.ok(O,"say",on="line/1",words="the old one"); assert t.what(A)[0]["words"]=="the old one" and t.what(A)[0]["about"]=="steps/s1"; t.ok(A,"send",rev=2,handled=[{"n":2,"did":"done","how":"used"}]); t.approve(); assert "s1" in t.what(A)[0]["build"]
def refusal_after_approval_is_told(): t=T().approved(); t.ok(O,"say",on="plan",words="also X"); t.no(A,"report",rev=2,step="s1",state="built",text="x"); t.ok(A,"send",rev=2,handled=[{"n":1,"did":"not","how":"no time"}]); assert "Not done, your line 1" in t.what(O)[0]["words"]; t.cant()
def old_check_falls(): t=T().approved(); t.built(); t.kept(); t.step("s1"); assert t.see()["stage"]=="approved" and t.what(A)==[{"rev":2,"have another agent review":["s1"],"accepted":["s2"]}]; t.step("s1","accepted"); assert "have another agent try" in t.what(A)[0]
def line_not_kept(): t=T().approved(); t.built(); t.ok(A,"report",rev=2,tried={"new-one/p":{"state":"not","text":"missing"}}); assert t.what(A)==[{"rev":2,"build":["s2"],"accepted":["s1"]}] and t.what(O)==[]
def looking_doesnt_open_it_again(): t=T().approved(); t.seen(); assert t.see()["stage"]=="approved"
def drop_is_final(): t=T().approved(); m=t(A,"todo")["mark"]; t.ok(O,"drop"); r=t(A,"todo",wait=2,mark=m); assert r["stages"]=={"x":"dropped"} and r["result"]==[]; assert "dropped" in t.no(A,"report",rev=2,step="s1",state="built",text="x")["says"]
def capabilities():
    t=T().start(); R={"name":"look","can":P("read")}; S={"name":"new","can":P("read","search")}; W={"name":"team","can":P("read","answer")}; K={"name":"boss","can":P("read","approve")}
    assert t.what(R)==[] and t.ok(R,"read") and t.ok(R,"list")["can"]==["read"]
    for who,do,a in((R,"search",{"words":"x"}),(S,"write",{"rev":1,"set":{"why":"x"}}),(S,"say",{"on":"plan","words":"x"}),(W,"approve",{"saw":"x"}),(W,"drop",{}),(A,"say",{"on":"plan","words":"x"}),(A,"approve",{"saw":"x"}),(A,"drop",{}),(O,"write",{"rev":1,"set":{"why":"x"}}),(O,"take",{}),(K,"say",{"on":"plan","words":"x"})): assert "may not" in t.no(who,do,**a)["says"]
    for can in(["read","write","approve"],["read","write","answer"],["read","all"]): assert t.no({"name":"z","can":{"p":can},"session":"w"},"read")["field"] in("can","args/can/1")
    for do in("take","todo"): assert t.no({"name":"z","can":P("read","write")},do)["field"]=="connection"
    assert t.what(W)==[] and t.what(K)==[{"approve":1,"handled":[],"not looked at":["d"]}]; t.ok(W,"say",on="decisions/d",seen=True,saw=t.see()["marks"]["decisions/d"])
    assert t.what(W)==[] and t.what(K)==[{"approve":1,"handled":[]}]; assert t.see()["seen"]["d"]["by"]=="team"; t.ok(K,"approve",saw=t.see()["view"]); a=t.see()["approved"]; assert a["by"]=="boss" and a["at"]>1.7e9 and t.see()["seen"]["d"]["at"]>1.7e9 and "build" in t.what(A)[0]
class World(T):      # several plans in one project
    def ask(s,who,do,pl=None,**a): s.i+=1; return s.b.handle(who,{"v":VER,"id":str(s.i),"do":do,"project":"p",**({"plan":pl} if pl else {}),"args":a})
    def sure(s,*x,**k): r=s.ask(*x,**k); assert r["ok"],(x,k,r["why"]); return r
    def of(s,pl): return s.sure(O,"read",pl)["result"]
    def approves(s,pl):
        s.sure(O,"approve",pl,saw=s.of(pl)["view"]); return s.of(pl)["rev"]
    def text(s,**x): ends=[k[9:].replace("_","/").replace("~","-") for k,v in x.items() if k.startswith("contract_") and v.get("ends")]; return {"short":{**GETS,**({"was":[{"line":k,"why":"nobody needs it"} for k in ends]} if ends else {})},"title":"t","about":"a","why":"w","today":"t","build":"b","steps/s1":{**step(),"checks":[{"does":"d","gives":"g"}]},"things/base":thing("there"),"contract/base/b":L("b","s1",already=True),**{k.replace("_","/").replace("~","-"):v for k,v in x.items()}}
    def plan(s,pl,**x): s.sure(A,"write",pl,rev=0,set=s.text(**x)); s.sure(A,"send",pl,rev=1); return s.approves(pl)
    def build(s,pl):
        v=s.of(pl)
        if v["reports"].get("steps/s1")!="accepted": [s.sure(A,"report",pl,rev=v["rev"],step="s1",state=st,text="x") for st in("built","accepted")]
        s.sure(A,"report",pl,rev=v["rev"],tried={x["key"]:{"state":"kept","text":"x"} for x in v["plan"]["contract"]}); s.sure(A,"report",pl,rev=v["rev"],noticed={}); assert s.of(pl)["stage"]=="done"
    def again(s,pl): n=s.sure(O,"say",pl,on="plan",words="thanks")["n"]; s.sure(A,"send",pl,rev=s.of(pl)["rev"],handled=[{"n":n,"did":"done","how":"ok"}]); return s.approves(pl)
    def know(s): return s.sure(A,"things")["result"]
    def line(s,k): t,l=k.split("/"); return s.sure(A,"things",thing=t)["result"]["contract"].get(l) if t=="project" or t in s.know() else None
def it_was_planned_and_is_there():      # one plans it, another changes it, and then the first says that it is there already
    w=World()
    for pl,state in(("c","new"),("a","changes"),("c","there")):
        old=pl=="c" and state=="there"; w.sure(A,"write",pl,rev=w.of(pl)["rev"] if old else 0,set={**w.text(),"things/m":thing(state,name=pl+state)}); w.sure(A,"send",pl,rev=w.of(pl)["rev"]); w.approves(pl)
        assert w.know()["m"]["state"]==("there" if old else "planned"),(pl,state,w.know())
    assert w.know()["m"]["name"]=="cthere" and w.know()["m"]["open"]==["a"]
    w=World(); w.plan("c",things_m=thing("new")); w.plan("a",things_m=thing("changes")); w.sure(O,"say","c",on="plan",stop=True); w.approves("c"); assert w.know()["m"]["state"]=="planned" and sorted(w.know()["m"]["open"])==["a","c"]      # stopped and approved again, it still plans it
def things():
    w=World(); assert w.know()=={} and w.sure(A,"things")["project"]=={}; w.sure(A,"write","x",rev=0,set=w.text(things_user=thing("there"),things_mail=thing("changes",["user"]),things_order=thing("new",["user","mail"]),contract_order_a=L("one at a time",step="s1"))); w.sure(A,"send","x",rev=1); assert w.know()=={}      # nothing before the approval
    w.approves("x"); k=w.know(); assert {x:y["state"] for x,y in k.items()}=={"base":"there","user":"there","mail":"changing","order":"planned"} and k["user"]["used_by"]==["mail","order"] and k["order"]["open"]==["x"] and k["user"]["open"]==[]; assert w.line("order/a")["state"]=="planned" and w.line("base/b")["state"]=="there"
    w.build("x"); k=w.know(); assert k["order"]["state"]==k["mail"]["state"]=="there" and k["order"]["plans"]==["x"] and k["order"]["open"]==[]; assert w.line("order/a")=={"says":"one at a time","check":{"does":"d","gives":"g"},"plan":"x","state":"there","open":[]}
    w.sure(O,"say","x",on="plan",words="more"); assert w.know()["order"]["state"]=="there"      # opened again, and what was built is still there
    w.plan("y",things_mail=thing("goes"),things_user=thing("changes",name="person"),contract_user_u=L("u",step="s1")); w.build("y"); k=w.know(); assert "mail" not in k and k["user"]["name"]=="person" and k["user"]["plans"]==["y"] and k["user"]["used_by"]==["order"]
    w.plan("z",things_late=thing("new"),contract_project_all=L("all",step="s1")); assert w.know()["late"]["state"]=="planned" and w.sure(A,"things")["project"]["all"]["open"]==["z"]; w.sure(O,"drop","z"); assert "late" not in w.know() and w.sure(A,"things")["project"]=={}; w.sure(O,"drop","y"); assert "mail" not in w.know() and w.line("user/u")["state"]=="there"      # dropped: what was only planned is gone, what is built stays
    assert not w.ask(A,"things",thing="nope")["ok"] and w.ask({"name":"look","can":P("read")},"things")["ok"]
def the_answer_goes_into_the_contract():
    w=World(); D={**dec("Seven days","Until they come"),"settles":["reserve/kept"]}; K=lambda t,**k: L(t,"s1",**k); Q="contract/reserve/kept"
    q=lambda pl: w.sure(O,"approve",pl,saw=w.of(pl)["view"])
    w.sure(A,"write","r",rev=0,set=w.text(things_reserve=thing("new"),contract_reserve_kept=K("A book is kept for seven days"),decisions_d=D)); assert w.sure(A,"send","r",rev=1)["new"]==["base/b","reserve/kept"]; m=w.of("r")["marks"]["decisions/d"]; n=w.sure(O,"say","r",on="decisions/d",choose="Until they come",saw=m)["n"]; h=[{"n":n,"did":"done","how":"so it is"}]; assert not w.ask(O,"approve","r",saw=w.of("r")["view"])["ok"]
    w.sure(A,"write","r",rev=1,set={"decisions/d":{**D,"decided":"Until they come"}}); x=w.ask(A,"send","r",rev=2,handled=h); assert "reserve/kept says the same as before" in x["why"]["says"] and w.sure(A,"todo")["result"][0]["what"][0]=={"line":n,"on":"decisions/d","words":"Until they come","chosen":True}      # the answer has to be in the contract
    w.sure(A,"write","r",rev=2,set={Q:K("A book is kept until they come")}); w.sure(A,"send","r",rev=3,handled=h); q("r"); w.build("r"); assert w.line("reserve/kept")["says"]=="A book is kept until they come"
def nothing_changes_quietly():
    w=World(); K=lambda t,**k: L(t,"s1",**k); Q="contract/reserve/kept"; w.plan("r",things_reserve=thing("new"),contract_reserve_kept=K("until they come"),contract_project_all=K("nobody sees a phone number")); w.build("r")
    c=w.text(things_reserve=thing("there"),contract_reserve_kept=K("a month",already=True)); w.sure(A,"write","s",rev=0,set=c); r=w.sure(A,"send","s",rev=1); assert r["changes"]==["reserve/kept"] and w.of("s")["today"]["reserve/kept"]["says"]=="until they come" and w.of("s")["holds"]["project/all"]["says"]=="nobody sees a phone number"; v=w.of("s")["view"]      # whatever the agent says, the owner sees both
    w.plan("q",things_reserve=thing("changes"),contract_reserve_kept=K("a day")); w.build("q"); assert w.of("s")["today"]["reserve/kept"]["says"]=="a day" and not w.ask(O,"approve","s",saw=v)["ok"]; w.sure(O,"drop","s"); assert w.line("reserve/kept")["says"]=="a day"
    S=lambda d: K("How long",setting={"name":"DAYS","type":"n","default":d}); w.plan("t",contract_reserve_days=S("7"),things_reserve=thing("there")); w.build("t"); assert w.know()["reserve"]["plans"]==["r","q","t"]; w.sure(A,"write","u",rev=0,set=w.text(contract_reserve_days=S("0"),things_reserve=thing("there"))); assert w.sure(A,"send","u",rev=1)["changes"]==["reserve/days"] and w.of("u")["today"]["reserve/days"]["setting"]["default"]=="7"      # a setting too
    w.sure(O,"drop","u"); w.sure(A,"write","v",rev=0,set=w.text(contract_reserve_kep=K("-",ends=True),things_reserve=thing("there"))); assert "isn't in the contract" in w.ask(A,"send","v",rev=1)["why"]["says"]
    w.sure(A,"write","v",rev=1,set={"things/reserve":thing("goes")},remove=["contract/reserve/kep"]); x=w.ask(A,"send","v",rev=2)["why"]["says"]; assert "reserve/kept is in its contract" in x and "reserve/days" in x; w.sure(A,"write","v",rev=2,set={Q:K("-",ends=True),"contract/reserve/days":K("-",ends=True),"short":{**GETS,"was":[{"line":k,"why":"it goes"} for k in("reserve/kept","reserve/days")]}}); assert w.sure(A,"send","v",rev=3)["ends"]==["reserve/kept","reserve/days"]; w.approves("v"); w.build("v"); assert "reserve" not in w.know() and not w.b.s.get("project","p","")[1]["contract"].get("reserve/kept")
    r=w.of("r")["rev"]; w.sure(A,"write","r",rev=r,remove=["contract/project/all"]); assert w.of("r")["gone"]==[{"line":"project/all","was":"nobody sees a phone number"}] and w.of("r")["holds"]["project/all"]["says"]=="nobody sees a phone number"; w.sure(A,"send","r",rev=r+1); w.sure(O,"drop","r"); assert w.line("project/all")      # left out, and still agreed
def two_plans_on_one_line():
    w=World(); X=lambda t: dict(things_k=thing("new"),contract_k_l=L(t,"s1"))
    w.plan("a",**X("one")); w.plan("b",**X("two")); assert w.line("k/l")["open"]==["a","b"]; w.sure(A,"write","c",rev=0,set=w.text(**X("three"))); w.sure(A,"send","c",rev=1); v=w.of("c"); w.build("a"); assert not w.ask(O,"approve","c",saw=v["view"])["ok"] and w.of("c")["today"]["k/l"]["says"]=="one"; w.approves("c")      # they see it now
    r=w.of("b")["rev"]; assert w.of("b")["outdated"]==["k/l says now: one"] and w.ask(A,"report","b",rev=r,step="s1",state="built",text="x")["why"]["says"]=="k/l says now: one"; w.sure(A,"send","b",rev=r); w.approves("b"); w.build("b"); assert w.line("k/l")["says"]=="two" and w.of("c")["stage"]=="writing"
    z=World(); z.plan("a",**X("one")); z.plan("b",**X("two")); r=z.of("b")["rev"]; [z.sure(A,"report","b",rev=r,step="s1",state=q,text="x") for q in("built","accepted")]; z.sure(A,"report","b",rev=r,tried={"base/b":{"state":"kept","text":"x"},"k/l":{"state":"kept","text":"x"}}); z.build("a"); assert not z.ask(A,"report","b",rev=r,noticed={})["ok"] and z.line("k/l")["says"]=="one"      # also not with the last report
    y=World(); y.plan("a",things_mail=thing("new")); y.build("a"); y.plan("b",things_mail=thing("there"),contract_mail_x=L("x","s1")); y.plan("c",things_mail=thing("goes")); y.build("c"); assert y.of("b")["outdated"]==["mail is gone"]
    y.plan("d",things_base=thing("there"),contract_base_b=L("b2","s1")); y.build("d"); y.plan("e",contract_base_b=L("b2","s1",already=True)); y.plan("f",contract_base_b=L("b3","s1")); y.build("f"); assert y.of("e")["outdated"]==["base/b says now: b3"]      # also a line that only has to keep holding
def a_changed_line_is_built_again():
    t=T().approved(); t.built(); t.ok(O,"say",on=P1,words="is it so?"); t.ok(A,"send",rev=2,handled=[{"n":1,"did":"done","how":"yes"}]); t.approve(); r=t.see()["reports"]; assert r["steps/s1"]=="accepted" and r["steps/s2"]=="built"      # the owner wrote on its line
    t=T().approved(); t.step("s1"); t.step("s1","accepted"); t.step("s2"); t.ok(A,"write",rev=2,set={P1:L("p more"),**why("new-one/p")}); t.ok(A,"send",rev=3); t.approve(); r=t.see()["reports"]; assert r.get("steps/s1")=="accepted" and "steps/s2" not in r,r
def an_old_plan_doesnt_win():
    w=World(); w.plan("a",things_mail=thing("new"),contract_mail_x=L("old","s1")); w.build("a"); w.plan("b",things_mail=thing("changes",name="post"),contract_mail_x=L("newer","s1")); w.build("b"); assert w.of("a")["stage"]=="done"; rev=w.of("a")["rev"]
    w.sure(A,"report","a",rev=rev,step="s1",state="back",text="x"); assert w.of("a")["stage"]=="writing" and w.sure(A,"todo")["result"][0]["what"]==[{"write and send":rev,"because":["mail/x says now: newer"]}] and not w.ask(A,"report","a",rev=rev,step="s1",state="built",text="x")["ok"]      # it isn't built on a contract that isn't there any more
    assert w.sure(A,"send","a",rev=rev)["changes"]==["mail/x"]; w.sure(A,"write","a",rev=rev,set={"contract/mail/x":L("newer","s1"),**why("mail/x")}); assert "changes" not in w.sure(A,"send","a",rev=rev+1); w.approves("a"); w.build("a"); assert w.line("mail/x")["says"]=="newer" and w.know()["mail"]["name"]=="post"
    w.plan("c",things_mail=thing("goes"),contract_mail_x=L("-","s1",ends=True)); assert w.line("mail/x")["says"]=="newer" and w.line("mail/x")["open"]==["c"]; w.build("c"); assert "mail" not in w.know() and w.of("b")["stage"]=="done"; w.again("c"); w.build("c"); w.sure(O,"drop","c"); assert "mail" not in w.know()
    w.plan("d",things_k=thing("new")); w.plan("e",things_k=thing("changes")); k=w.know()["k"]; assert k["state"]=="planned" and k["open"]==["d","e"]
def what_was_ended_stays_ended():
    w=World(); w.plan("old",things_base=thing("there")); w.build("old"); w.plan("e",contract_base_b=L("b","s1",already=True)); w.plan("f",contract_base_b=L("-","s1",ends=True)); w.build("f"); assert w.of("e")["outdated"]==["base/b isn't in the contract any more"] and w.of("e")["stage"]=="writing"
    w.plan("a",things_m=thing("new"),contract_base_b=L("x","s1")); w.build("a"); w.plan("g",contract_base_b=L("-","s1",ends=True)); w.build("g"); w.sure(A,"report","a",rev=w.of("a")["rev"],step="s1",state="back",text="x"); assert w.of("a")["stage"]=="writing"
    w.plan("h",contract_base_c=L("c","s1")); w.build("h"); c={**L("c","s1"),"check":{"does":"other","gives":"g"}}; w.sure(A,"write","i",rev=0,set=w.text(contract_base_c=c,contract_base_b=L("b","s1"))); assert w.sure(A,"send","i",rev=1)["changes"]==["base/c"]      # another example is a change too
    w.sure(A,"write","j",rev=0,set=w.text(contract_base_b=L("b","s1"))); w.sure(A,"send","j",rev=1); v=w.of("j")["view"]; w.approves("i"); w.build("i"); assert not w.ask(O,"approve","j",saw=v)["ok"]      # what else holds is on the screen too
    for q in({"things/project":thing("new")},{"contract/base/z":L("z","s1",already=True,ends=True)}): w.sure(A,"write","k"+str(len(q)) ,rev=w.of("k1")["rev"] if w.ask(O,"read","k1")["ok"] else 0,set=w.text(**{}) | q); assert not w.ask(A,"send","k1",rev=w.of("k1")["rev"])["ok"]; w.sure(A,"write","k1",rev=w.of("k1")["rev"],remove=list(q))
def found_in_the_code():
    w=World(); w.sure(A,"write","x",rev=0,set=w.text(things_order=thing("new"),contract_order_a=L("a",step="s1"))); w.sure(A,"send","x",rev=1); f=lambda st="there",**k: {"found":{"mail":{**thing(st,["user"]),**k}}}; assert not w.ask(A,"report","x",**f())["ok"]; w.approves("x")
    for who,q in((O,f()),(A,f("new")),(A,{"found":{}})): assert not w.ask(who,"report","x",**q)["ok"]
    w.sure(B,"report","x",**f()); assert w.know()["mail"]["uses"]==["user"] and w.of("x")["stage"]=="approved"; w.sure(A,"report","x",**f("goes")); assert "mail" not in w.know()
    w.sure(A,"report","x",found={"order":thing("there",["mail"])}); w.build("x"); assert w.know()["order"]["uses"]==[]; w.sure(A,"report","x",found={"order":thing("there",["mail"])}); assert w.know()["order"]["uses"]==["mail"]      # what was seen on the way doesn't stop what the plan does
    assert "contract" in w.ask(A,"report","x",found={"order":thing("goes")})["why"]["says"] and w.line("order/a")
    w.b.s.c.execute("insert into r values('project','p','',999,'{\"things\":3}',0)"); assert w.ask(A,"things")["why"]["field"]=="project" and w.ask(A,"list")["ok"]
X=lambda t: {"says":t,"check":{"does":"d","gives":"g"}}
def what_nobody_agreed_on():
    t=T().approved(); t.no(A,"report",rev=2,noticed={}); t.built(); assert t.what(A)==[{"rev":2,"have another agent try":["new-one/p","new-one/m"],"and look for what nobody agreed on":True}]; t.ok(A,"report",rev=2,noticed={"new-one/order":X("The list is sorted by name now"),"new-one/date":X("It asks for a date")}); t.ok(A,"report",rev=2,tried={"new-one/p":{"state":"kept","text":"x"},"new-one/m":{"state":"kept","text":"x"}})
    assert t.see()["stage"]=="approved" and [x["words"] for x in t.what(O)]==["Nobody agreed on this: The list is sorted by name now","Nobody agreed on this: It asks for a date"]; assert t.ok(A,"things")["result"]["new-one"]["state"]=="planned"
    t.ok(O,"say",on="line/1",taken=True); t.ok(O,"say",on="line/2",taken=True); assert t.see()["stage"]=="done" and t.ok(A,"things")["result"]["new-one"]["state"]=="there"; k=t.ok(A,"things",thing="new-one")["result"]["contract"]; assert k["order"]["says"]=="The list is sorted by name now" and set(k)=={"p","m","order","date"}      # both kept, and now they are agreed
    t.ok(A,"report",rev=2,step="s1",state="back",text="x"); t.step("s1",cause="y"); t.step("s1","accepted"); t.ok(A,"report",rev=2,noticed={"new-one/order":X("The list is sorted by name now")}); assert t.what(O)==[]; assert "other words" in t.no(A,"report",rev=2,noticed={"new-one/order":X("By date")})["says"]; t.no(A,"report",rev=2,noticed={"mail/x":X("x")})      # not asked twice
    t=T().approved(); t.built(); t.ok(A,"report",rev=2,noticed={"new-one/date":X("It asks for a date")}); t.ok(A,"report",rev=2,tried={"new-one/p":{"state":"kept","text":"x"},"new-one/m":{"state":"kept","text":"x"}}); t.ok(O,"say",on="line/1",words="take that out"); assert t.ok(A,"things")["result"]["new-one"]["state"]=="planned"; assert t.see()["stage"]=="with the owner" and t.what(A)[0]["about"]=="contract/new-one/date"
def a_line_has_an_example():
    t=T(); x=L(); del x["check"]; t.ok(A,"write",rev=0,set={**FULL,P1:x}); assert "check" in t.no(A,"send",rev=1)["says"]; t.ok(A,"write",rev=1,set={P1:{**x,"no_check":"only a person can see it"}}); t.no(A,"write",rev=2,set={P1:{**x,"no_check":" "}}); t.ok(A,"send",rev=2)
def the_plan_hangs_together():
    t=T(); t.ok(A,"write",rev=0,set=FULL); r=1
    for q,w in(({"steps/s3":step()},"step s3 keeps no line"),({P1:L(step="s9")},"kept by s9"),({"contract/mail/x":L()},"is about mail"),({"decisions/d":{**dec(),"settles":["new-one/zz"]}},"settles new-one/zz")):
        t.ok(A,"write",rev=r,set=q); assert w in t.no(A,"send",rev=r+1)["says"],w; t.ok(A,"write",rev=r+1,set={P1:L(),"decisions/d":dec()},remove=[k for k in q if k not in FULL] or ["assumes"] if not all(k in FULL for k in q) else ["build"]) if 0 else None
        back={k:FULL[k] for k in q if k in FULL}; gone=[k for k in q if k not in FULL]; t.ok(A,"write",rev=r+1,**({"set":back} if back else {}),**({"remove":gone} if gone else {})); r+=2
    t.ok(A,"write",rev=r,set={"steps/s3":{**step(),"checks":[{"does":"d","gives":"g"}]}}); t.ok(A,"send",rev=r+1)

def the_build_waits_for_the_setup():
    t=T(); s={"name":"n","what":"An account at the mail service","how":"Put its key into .env"}; t.ok(A,"write",rev=0,set={**FULL,"setup/mail":s}); t.ok(A,"send",rev=1); assert "set up" not in t.what(O)[0]; t.approve(); assert t.what(O)==[{"set up":["mail"]}] and t.what(A)==[{"rev":2,"waits for the setup":["mail"]}]; assert "mail" in t.no(A,"report",rev=2,step="s1",state="built",text="x")["says"]
    k=t.see()["marks"]["setup/mail"]; t.no(A,"say",on="setup/mail",ready=True,saw=k); t.no(O,"say",on="setup/mail",ready=True,saw="old"); t.no(O,"say",on="setup/none",ready=True,saw=k); t.ok(O,"say",on="setup/mail",ready=True,saw=k); assert t.see()["ready"]["mail"]["by"]=="page" and t.see()["stage"]=="approved" and t.what(O)==[] and t.what(A)==[{"rev":2,"build":["s1"]}]
    t.ok(O,"say",on="setup/mail",ready=False,saw=k); assert "waits for the setup" in t.what(A)[0]; t.ok(O,"say",on="setup/mail",ready=True,saw=k); t.step("s1"); t.step("s1","accepted")      # a slip is taken back
    t.ok(A,"write",rev=2,set={"setup/mail":{**s,"what":"An account that may send to everybody"}}); t.ok(A,"send",rev=3); t.approve(); assert t.what(O)==[{"set up":["mail"]}] and t.what(A)==[{"rev":4,"waits for the setup":["mail"],"accepted":["s1"]}]      # what they said was of another text
    t.ok(O,"say",on="setup/mail",ready=True,saw=t.see()["marks"]["setup/mail"]); t.step("s2"); t.step("s2","accepted"); t.ok(A,"write",rev=4,set={"setup/last":{"name":"n","what":"Tell the team"}}); t.ok(A,"send",rev=5); t.approve(); t.kept(); assert t.see()["stage"]=="approved" and t.what(A)==[] and t.what(O)==[{"set up":["last"]}]; t.ok(O,"say",on="setup/last",ready=True,saw=t.see()["marks"]["setup/last"]); assert t.see()["stage"]=="done"; t.ok(O,"say",on="setup/last",ready=False,saw=t.see()["marks"]["setup/last"]); assert t.see()["stage"]=="done"      # nothing to build, and still not done without it
def stop_without_words():
    t=T().start(); assert "with the owner" in t.no(O,"say",on="plan",stop=True)["says"]; t.approve(); t.step("s1"); t.step("s1","accepted"); t.step("s2"); t.no(A,"say",on="plan",stop=True); t.no(O,"say",on="steps/s1",stop=True); m=t(A,"todo")["mark"]; t.ok(O,"say",on="plan",stop=True); r=t.see(); assert r["stage"]=="with the owner" and r["stopped"]["by"]=="page" and r["changed"]==[] and t.what(A)==[] and t(A,"todo",wait=2,mark=m)["mark"]!=m and [*t.what(O)[0]]==["approve","handled","not looked at"]; assert "the owner stopped it" in t.no(A,"report",rev=2,step="s2",state="accepted",text="x")["says"]
    t.approve(); assert t.see()["stopped"] is None and t.what(A)==[{"rev":3,"have another agent review":["s2"],"accepted":["s1"]}]; t.step("s2","accepted"); t.kept(); t.no(O,"say",on="plan",stop=True)      # it goes on where it was
def the_owner_rewrites_a_line():
    t=T().start(); w=lambda text,k="new-one/p",f="ok": getattr(t,f)(O,"say",on="contract/"+k,says=text,saw=t.see()["marks"].get("contract/"+k,"x")); old=t.see()["marks"]["contract/new-one/p"]; w("p",f="no"); w(" ",f="no"); w("x","new-one/none","no"); t.no(A,"say",on=P1,says="z",saw=old); r=w("Kept for ever"); n=r["n"]; assert r["rev"]==2 and find(t,"new-one/p")["says"]=="Kept for ever" and t.what(A)==[{"line":n,"on":P1,"words":"Kept for ever","rewritten":True}]; t.cant(); t.no(O,"say",on=P1,says="z",saw=old); t.no(A,"write",rev=1,set={"why":"z"})      # it stands at once, and nobody writes over it
    t.no(A,"send",rev=2); t.ok(A,"write",rev=2,set={P1:L("Kept for ever",check={"does":"wait","gives":"it is there"}),M1:L("m fits",step="s1")}); t.ok(A,"send",rev=3,handled=[{"n":n,"did":"done","how":"m says the same now"}]); t.approve(); assert find(t,"new-one/p")["says"]=="Kept for ever" and "build" in t.what(A)[0]
    r=t.see()["rev"]; t.ok(A,"write",rev=r,set={P1:L("Kept for a year")}); t.ok(A,"send",rev=r+1); q=t.what(O)[0]; assert "You wrote \"Kept for ever\"" in q["words"] and "Kept for a year" in q["words"] and q["on"]==P1; t.cant(); t.ok(O,"say",on=f"line/{q['line']}",taken=True); t.ok(A,"send",rev=r+1); assert "approve" in t.what(O)[0]; t.approve()      # changed later, and told once
    n=w("Kept for two years")["n"]; r=t.see()["rev"]; assert t.see()["stage"]=="with the owner"; t.ok(A,"write",rev=r,remove=[P1],set={"decisions/d":{**dec(),"settles":["new-one/m"]},"contract/new-one/q":L("q")}); h={"n":n,"did":"done","how":"x"}; assert "taken out" in t.no(A,"send",rev=r+1,handled=[h])["says"]; t.ok(A,"send",rev=r+1,handled=[{**h,"did":"not"}]); q=t.what(O); assert len(q)==1 and "Not done" in q[0]["words"]; t.cant()
    t=T().start(); a=w("one")["n"]; b=w("two")["n"]; assert [x["line"] for x in t.what(A)]==[b]; h={"n":b,"did":"not","how":"m says otherwise"}; assert "still stands" in t.no(A,"send",rev=3,handled=[h])["says"]; t.ok(A,"write",rev=3,set={P1:L("one or two")}); t.ok(A,"send",rev=4,handled=[h]); assert len(t.what(O))==1; w("three"); assert t.what(O)==[] and t.what(A)[0]["words"]=="three"      # the last sentence counts, and answers the agent
    t=T().start(); a=w("X")["n"]; t.ok(A,"write",rev=2,set={P1:L("Y")}); t.ok(A,"send",rev=3,handled=[{"n":a,"did":"not","how":"-"}]); q=t.what(O)[0]["line"]; b=t.ok(O,"say",on=f"line/{q}",words="No, X")["n"]; t.ok(A,"write",rev=3,set={P1:L("X")}); t.ok(A,"send",rev=4,handled=[{"n":b,"did":"done","how":"X again"}]); assert "approve" in t.what(O)[0]; t.ok(A,"write",rev=4,set={P1:L("Z")}); t.ok(A,"send",rev=5); assert "says \"Z\"" in t.what(O)[0]["words"]; t.cant()      # put back, and changed once more
    t.ok(A,"write",rev=5,set={P1:L("X",already=True)}); assert "already" in t.no(A,"send",rev=6)["says"]
    t=T().start(); a=t.ok(O,"say",on=P1,words="longer")["n"]; t.ok(A,"send",rev=1,handled=[{"n":a,"did":"not","how":"too dear"}]); w("X"); assert "too dear" in t.what(O)[0]["words"] if t.what(O) else any("too dear" in l["words"] and not l["closed"] for l in t.see()["lines"])      # what the agent said of other things isn't closed with it
    for f in(0,1):          # another way, and a sentence of their own on the line that settles it
        t=T().start(); n=[w("for b")["n"],t.choose()] if f else [t.choose(),w("for b")["n"]]; h=[{"n":x,"did":"done","how":"-"} for x in n]; assert "the decision says the same" in t.no(A,"send",rev=2,handled=h)["says"]; t.ok(A,"write",rev=2,set={"decisions/d":dec("b","a")}); t.ok(A,"send",rev=3,handled=h); assert find(t,"new-one/p")["says"]=="for b"; t.approve()
def a_stopped_plan_hears_of_another_one():
    v=World(); v.plan("a",things_k=thing("new")); v.build("a"); v.plan("b",things_k=thing("there"),contract_k_l=L("one","s1")); v.sure(O,"say","b",on="plan",stop=True); v.plan("c",things_k=thing("goes")); v.build("c"); x=v.of("b"); assert x["stage"]=="writing" and x["outdated"]==["k is gone"] and not v.ask(O,"approve","b",saw=x["view"])["ok"]; v.sure(A,"send","b",rev=x["rev"]); v.approves("b")
def a_sentence_of_the_owner_holds_when_it_is_left_out():
    v=World(); v.sure(A,"write","a",rev=0,set=v.text(things_k=thing("new"),contract_k_l=L("one","s1"))); v.sure(A,"send","a",rev=1); n=v.sure(O,"say","a",on="contract/k/l",says="two",saw=v.of("a")["marks"]["contract/k/l"])["n"]; v.sure(A,"send","a",rev=2,handled=[{"n":n,"did":"done","how":"-"}]); v.approves("a"); v.build("a"); r=v.of("a")["rev"]
    v.sure(A,"write","a",rev=r,remove=["contract/k/l"]); v.sure(A,"send","a",rev=r+1); assert v.of("a")["holds"]["k/l"]["says"]=="two" and not [l for l in v.of("a")["lines"] if not l["closed"]]
def a_line_that_was_to_go_stays():
    w=World(); w.plan("a",things_k=thing("new"),contract_k_l=L("one","s1")); w.build("a"); w.sure(A,"write","b",rev=0,set=w.text(things_k=thing("changes"),contract_k_l=L("-","s1",ends=True))); w.sure(A,"send","b",rev=1); w.sure(O,"say","b",on="contract/k/l",says="two",saw=w.of("b")["marks"]["contract/k/l"]); x=[l for l in w.of("b")["plan"]["contract"] if l["key"]=="k/l"][0]; assert x["says"]=="two" and "ends" not in x      # a line that was to go stays, with their sentence
def find(t,k): return next((x for x in t.see()["plan"]["contract"] if x["key"]==k),None)
def parts_turned_off():
    for k in("setup","stop","rewrite","cause"): PARTS[k]=False
    try:
        t=T(); t.ok(A,"write",rev=0,set={**FULL,"setup/mail":{"name":"n","what":"An account"}}); t.ok(A,"send",rev=1); t.approve(); m=t.see()["marks"]; assert t.what(O)==[] and "build" in t.what(A)[0]; t.step("s1"); t.step("s1","back"); t.step("s1")
        for a in({"on":"setup/mail","ready":True,"saw":m["setup/mail"]},{"on":"plan","stop":True},{"on":P1,"says":"z","saw":m[P1]}): assert "turned off" in t.no(O,"say",**a)["says"]
    finally:
        for k in("setup","stop","rewrite","cause"): PARTS[k]=True
def finds():
    t=T().start(); t.ok(O,"say",on="steps/s1",words="Keep the Photos"); q=lambda w:[x["at"] for x in t.ok(O,"search",words=w)["result"]]; assert q("photos keep")==["line/1"] and q("nothing-like-it")==[] and "title" in q("t") and not t(O,"search",words=" ")["ok"]
    for k in range(60): t.ok(O,"say",on="plan",words=f"many {k}")
    r=t.ok(O,"search",words="many"); assert len(r["result"])==50 and r["more"]
def projects_apart():
    f=tempfile.mkdtemp()+"/x.db"; b=Core(Sql(f)); n=[0]
    def go(who,do,pj=None,plan=None,**a): n[0]+=1; return b.handle(who,{"v":VER,"id":str(n[0]),"do":do,**({"project":pj} if pj else {}),**({"plan":plan} if plan else {}),"args":a})
    both={"name":"cli","session":"w1","can":{"shop":["read","search","write"],"bank":["read","search","write"]}}; shop={"name":"new","can":{"shop":["read","search"],"bank":[]}}; mixed={"name":"cli2","session":"w2","can":{"shop":["read","search","write"],"bank":["read"]}}
    for pj in("shop","bank"): assert go(both,"write",pj,"x",rev=0,set={**FULL,"why":"money of the "+pj})["ok"]
    assert go(shop,"list")["projects"]=={"shop":["read","search"]}
    unseen=[go(shop,do,pj,"x" if do=="read" else None,**({"words":"money"} if do=="search" else {}))["why"] for pj in("bank","nope") for do in("list","read","todo","search")]; assert all(w==unseen[0] for w in unseen)
    assert [x["text"] for x in go(both,"search","shop",words="money")["result"]]==["money of the shop"]
    c={"shop":["read"]}; late={"name":"late","can":c}; m=go(late,"todo","shop")["mark"]; threading.Timer(.2,lambda:(lambda b2:(b2.own("revoke","shop",**{"from":"late"}),b2.handle(both,{"v":VER,"id":"t","do":"write","project":"shop","plan":"takeover","args":{"rev":0,"set":{"title":"t","about":"a"}}})))(Core(Sql(f)))).start(); r=go(late,"todo","shop",wait=3,mark=m); assert not r["ok"] and "takeover" not in json.dumps(r)
    assert go(mixed,"take","shop","x")["ok"] and "may not write" in go(mixed,"take","bank","x")["why"]["says"] and go(mixed,"read","bank","x")["ok"]
def ids():
    t=T().start(); a={"v":VER,"id":"same","do":"take","project":"p","plan":"x"}; h=t.b.handle; assert h(A,a)["ok"] and h(B,a)["ok"] and h(A,a)["ok"] and t.see()["has"]=="w2"; assert not h(A,{**a,"do":"send","args":{"rev":1}})["ok"]
def wait():
    t=T().start(); m=t(O,"todo")["mark"]; s=time.time(); t(O,"todo",wait=1,mark=m); assert .9<time.time()-s<2; m=t(A,"todo")["mark"]
    threading.Timer(.2,lambda:Core(Sql(t.f)).handle(O,{"v":VER,"id":"z","do":"say","project":"p","plan":"x","args":{"on":"plan","words":"hi"}})).start(); s=time.time(); assert t(A,"todo",wait=5,mark=m)["result"] and time.time()-s<1
    t=T().approved(); t.built(); m=t(O,"todo")["mark"]; t.kept(); assert t(O,"todo",wait=2,mark=m)["stages"]=={"x":"done"}
def taken_out_line_shows():
    t=T().approved(); t.ok(A,"write",rev=2,set={C+"q":L("easy",step="s2"),"steps/s2":step(t="delete all"),"decisions/d":{**dec(),"settles":["new-one/q"]},**why("new-one/p")},remove=[P1]); t.ok(A,"send",rev=3); r=t.see(); assert r["gone"]==[{"line":"new-one/p","was":"p"}] and r["changed"]==["contract/new-one/p","contract/new-one/q","decisions/d","short","steps/s2"]; t.approve(); assert t.see()["gone"]==[]
def what_was_approved_doesnt_go_without_a_reason():
    t=T().start(); open_=lambda: [l["words"] for l in t.see()["lines"] if l["by"]=="agent" and not l["closed"]]; rev=lambda: t.see()["rev"]; w=lambda s={},**k: t.ok(A,"write",rev=rev(),set=s,**k); s=lambda *h: t.ok(A,"send",rev=rev(),handled=list(h)); q=lambda *z: {**L("m",step="s1"),**({"setting":dict(zip(("name","type","default","secret"),z))} if z else {})}
    w({M1:L("before any approval",step="s1")}); s(); assert open_()==[]; w({M1:L("m",step="s1")}); s(); t.approve()      # they approved nothing before
    no="You approved \"p\", and now it says \"P\". The agent gave no reason"; w({P1:L("P")}); s(); assert open_()==[no] and t.what(O)==[{"line":1,"on":P1,"words":no}]; t.no(O,"approve",saw=t.see()["view"]); s(); assert open_()==[no]      # once
    w({**why("new-one/p")}); s(); assert open_()==[] and t.see()["lines"][0]["did"]=="taken back"; w({"short":GETS}); s(); assert open_()==[no]; t.ok(O,"say",on="line/2",taken=True); s(); assert open_()==[]      # the reason came after all. Then they said that it is all right
    w({P1:L("PP")}); s(); assert "\"PP\"" in open_()[0]; n=t.ok(O,"say",on="line/3",words="put it back")["n"]; s({"n":n,"did":"done","how":"it is back"}); assert "\"PP\"" in open_()[0]; n=t.ok(O,"say",on="line/5",words="back!")["n"]; s({"n":n,"did":"not","how":"it can't be"}); assert [x[:8] for x in open_()]==["Not done"]      # `done`, and it wasn't
    t.ok(O,"say",on="line/7",taken=True); w({P1:L("p"),**why("new-one/p","for later")}); s(); t.approve(); w({P1:L("other")}); s(); assert len(open_())==1; w({**why("new-one/p","a new one")}); s(); assert open_()==[]; t.approve()      # an old reason isn't one for something new
    has=lambda x,*ks: (w({M1:x}),s()) and len(open_())==1 and all(k in open_()[0] for k in ks)
    assert has({**q(),"detail":"204"},"its detail is \"204\", which wasn't there") and has(q("DAYS","n","7"),"the default of its setting is \"7\", which wasn't there","\"DAYS\""); w({M1:{**q("DAYS","n","7"),"detail":"a"}}); s(); t.ok(O,"say",on=f"line/{t.what(O)[0]['line']}",taken=True); t.approve()
    assert has({**q("DAYS","n","9"),"detail":"b"},"its detail is \"b\" and was \"a\", and the default of its setting is \"9\" and was \"7\"") and has(q("DAYS","n","7"),"its detail \"a\" is taken out") and has({**L("m",step="s1"),"detail":"a","setting":{"name":"DAYS","type":"n","secret":True}},"the default of its setting is taken out") and "7" not in open_()[0]
    w({M1:{**q("DAYS","n","7"),"detail":"a","step":"s2","check":{"does":"other","gives":"g"}},"steps/s1":{**step(),"checks":[{"does":"d","gives":"g"}]}}); s(); assert open_()==[]; w(remove=[M1]); s(); assert open_()==["You approved \"m\", and now it is taken out. The agent gave no reason"]      # its example and its step are no change
    t=T().approved(); n=t.ok(O,"say",on=P1,says="mine",saw=t.see()["marks"][P1])["n"]; r=t.see()["rev"]; t.ok(A,"send",rev=r,handled=[{"n":n,"did":"done","how":"-"}]); t.approve(); t.ok(A,"write",rev=r+1,set={P1:{**L("mine"),"detail":"x"}}); t.ok(A,"send",rev=r+2); assert [l["words"] for l in t.see()["lines"] if l["by"]=="agent"]==["You approved \"mine\", and now its detail is \"x\", which wasn't there. The agent gave no reason"]      # their sentence is theirs, and not what the agent writes around it
def a_second_change_is_heard_too():          # it goes by all that changed, and not by the words of the line
    def g(was,*nows,first=None):          # each of them is told, also when the owner took the one before
        t=T().start(); rev=lambda: t.see()["rev"]; w=lambda x: (t.ok(A,"write",rev=rev(),set={M1:{**L("m",step="s1"),**x}}),t.ok(A,"send",rev=rev())); w(was); t.approve(); out=[]
        for x in nows:
            w(x); o=t.what(O); assert "line" in o[0],(was,x); out.append(o[0]["words"]); t.ok(O,"say",on=f"line/{o[0]['line']}",taken=True); t.ok(A,"send",rev=rev()); assert "approve" in t.what(O)[0]
        return out
    s=lambda n="DAYS",**k: {"setting":{"name":n,"type":"n",**k}}
    a,b=g({},s(default="7"),s(default="9000")); assert "\"7\"" in a and "\"9000\"" in b
    a,b=g(s("A_KEY",secret=True),s("B_KEY",secret=True),s("C_KEY",secret=True)); assert "B_KEY" in a and "C_KEY" in b
    a,b=g(s("A_KEY",secret=True),s("A_KEY",secret=False,default="hush"),s("A_KEY",secret=False,default="hush2")); assert "hush" not in a+b and "the default of its setting is there" in a
    a,=g(s(default="hush"),s(secret=True)); assert "hush" not in a and "the default of its setting is taken out" in a
    for x in({"says":"m2"},{"detail":"d"},{"later":"a field that nobody knows yet"}): y={k:v+"!" for k,v in x.items()}; a,b=g({},x,y); assert [*x.values()][0] in a and [*y.values()][0] in b
    t=T().start(); rev=lambda: t.see()["rev"]; w=lambda x,why_=None,h=(): (t.ok(A,"write",rev=rev(),set={M1:{**L("m",step="s1"),**x},"short":why(C[9:]+"m",why_)["short"] if why_ else GETS}),t.ok(A,"send",rev=rev(),handled=list(h))); take=lambda: t.ok(O,"say",on=f"line/{t.what(O)[0]['line']}",taken=True); asks=lambda: "line" in t.what(O)[0]
    t.approve(); w({"says":"q"}); assert asks(); take(); t.approve(); w({},"back"); assert not asks(); t.approve(); w({"says":"q"}); assert asks()      # what they heard before the last approval was about another one
    w({"says":"q"}," back "); assert asks(); w({"says":"q"},"back\n"); assert asks(); w({"says":"q"},"for good"); assert not asks()      # the old reason with a space is the old reason
    w({"says":"q"}); take(); n=t.ok(O,"say",on=M1,words="Put it back")["n"]; t.ok(A,"send",rev=rev(),handled=[{"n":n,"did":"done","how":"it is back"}]); assert asks() and "\"q\"" in t.what(O)[0]["words"]; take(); assert not asks()      # they took it first, and then wanted it back
def what_was_to_end_and_stays_is_heard():
    w=World(); w.plan("a",things_k=thing("new"),contract_k_x=L("old","s1"),contract_k_y=L("y","s1")); w.build("a"); said=lambda: [l["words"] for l in w.of("b")["lines"] if l["by"]=="agent" and not l["closed"]]; rev=lambda: w.of("b")["rev"]
    def now(**k): w.sure(A,"write","b",rev=rev(),set={"contract/k/x":L(**{"says":"old","step":"s1",**k})}); w.sure(A,"send","b",rev=rev()); return said()
    def take():
        for l in w.of("b")["lines"]:
            if l["by"]=="agent" and not l["closed"]: w.sure(O,"say","b",on=f"line/{l['n']}",taken=True)
    w.plan("b",things_k=thing("changes"),contract_k_x=L("old","s1",ends=True)); a,=now(); assert "it stays" in a; take(); assert now()==[]; b,=now(says="everybody may delete everything",detail="all"); assert "it stays" in b and "\"everybody may delete everything\"" in b and "\"all\"" in b; take(); assert now(ends=True)==[]      # as they approved it
    w.sure(A,"write","b",rev=rev(),remove=["contract/k/x"]); w.sure(A,"send","b",rev=rev()); a,=said(); assert "it is taken out" in a      # left out, it stays as well
def an_approved_text_takes_the_place_of_their_sentence():          # what they said last there counts, and not a sentence from before
    w=World(); w.plan("a",things_k=thing("new"),contract_k_x=L("old","s1")); w.build("a"); X="contract/k/x"; n=[0]
    def start(**k):          # they wrote "mine", and approved the agent's "q" in its place
        n[0]+=1; pl=f"b{n[0]}"
        def now(why=None,**k): w.sure(A,"write",pl,rev=w.of(pl)["rev"],set={X:L(**{"step":"s1",**k}),"short":{**GETS,"was":[{"line":"k/x","why":why}] if why else []}}); w.sure(A,"send",pl,rev=w.of(pl)["rev"]); return asks()
        lines=lambda: [l for l in w.of(pl)["lines"] if l["by"]=="agent" and not l["closed"]]; asks=lambda: [l["words"] for l in lines()]; take=lambda: [w.sure(O,"say",pl,on=f"line/{l['n']}",taken=True) for l in lines()]
        w.plan(pl,things_k=thing("changes"),contract_k_x=L("old","s1")); m=w.sure(O,"say",pl,on=X,says="mine",saw=w.of(pl)["marks"][X])["n"]; w.sure(A,"write",pl,rev=w.of(pl)["rev"],set={X:L("q","s1",**k)}); w.sure(A,"send",pl,rev=w.of(pl)["rev"],handled=[{"n":m,"did":"not","how":"the law"}]); assert len(asks())==1 and "Not done" in asks()[0]; take(); w.approves(pl); return pl,now,take
    pl,now,take=start(); a,=now(says="mine"); assert a.startswith("You approved \"q\", and now it says \"mine\""); take(); w.approves(pl); a,=now(says="r",why="shorter"); assert a=="You wrote \"mine\", and now it says \"r\""      # approved again, so it is theirs again, and a reason doesn't spare them that
    pl,now,take=start(); a,=now(says="r"); assert a.startswith("You approved \"q\", and now it says \"r\""); take(); assert now(says="q")==[] and now(says="s",why="shorter")==[]
    pl,now,take=start(ends=True); a,=now(says="q"); assert a.startswith("You approved that \"q\" ends, and now it stays")
def an_approval_that_they_stopped_still_counts():
    def g():
        t=T().approved(); rev=lambda: t.see()["rev"]; now=lambda x,y=None,*h: (t.ok(A,"write",rev=rev(),set={P1:L(x),**(why("new-one/p",y) if y else {})}),t.ok(A,"send",rev=rev(),handled=list(h)),[x["words"] for x in t.what(O) if "line" in x])[2]; return t,now,lambda: t.ok(O,"say",on=f"line/{t.what(O)[0]['line']}",taken=True)
    t,now,take=g(); assert len(now("q"))==1; take(); assert now("p","it was better")==[]; t.approve(); t.ok(O,"say",on="plan",stop=True); a,=now("q"); assert a.startswith("You approved \"p\", and now it says \"q\"")      # what they heard and the reason are from before that approval
    t,now,take=g(); n=t.ok(O,"say",on=P1,says="mine",saw=t.see()["marks"][P1])["n"]; now("q",None,{"n":n,"did":"not","how":"the law"}); take(); t.approve(); t.ok(O,"say",on="plan",stop=True); a,=now("mine"); assert a.startswith("You approved \"q\", and now it says \"mine\"")      # nor does their old sentence count again
def wanted_back_and_it_isnt():          # a reason is not enough once they want back what they approved
    def g(back):
        t=T().approved(); rev=lambda: t.see()["rev"]; w=lambda x,y,*h: (t.ok(A,"write",rev=rev(),set={P1:L(x),**why("new-one/p",y)}),t.ok(A,"send",rev=rev(),handled=list(h))); asks=lambda: [x["words"] for x in t.what(O) if "line" in x]; w("q","shorter"); assert asks()==[]
        n=t.ok(O,"say",on=P1,words="Put it back",**back)["n"]; return t,w,asks,{"n":n,"did":"done","how":"it is back"}
    t,w,asks,h=g({}); w("q","shorter",h); assert asks()==[] and "back" not in t.see()["lines"][0]      # other words are no such wish
    t,w,asks,h=g({"back":True}); w("q","shorter",h); no="You approved \"p\" and want it back, and now it says \"q\""; assert asks()==[no] and t.see()["lines"][0]["back"] and t.see()["lines"][1]["change"]; t.no(O,"approve",saw=t.see()["view"]); w("q","another reason"); assert asks()==[no]; w("p","-"); assert asks()==[]
    t,w,asks,h=g({"back":True}); w("p","-",h); assert asks()==[]; t,w,asks,h=g({"back":True}); w("q","shorter",{**h,"did":"not"}); assert len(asks())==1 and "Not done" in asks()[0]
    t,w,asks,h=g({"back":True}); w("r","shorter",h); assert asks()==[no.replace("\"q\"","\"r\"")]; t.ok(O,"say",on="line/2",taken=True); t.ok(A,"send",rev=t.see()["rev"]); assert asks()==[]; t.approve(); w("s","shorter still"); assert asks()==[]      # they took it, and an approval ends the wish
class Back:          # the owner and the agent about what they want back
    def __init__(s,approved=True):
        s.t=T(); s.t.ok(A,"write",rev=0,set={**FULL,"steps/s1":{**step(),"checks":[{"does":"d","gives":"g"}]},"steps/s2":{**step(["s1"]),"checks":[{"does":"d","gives":"g"}]},"decisions/d":{**dec("a","b","c"),"settles":["new-one/s"]},C+"s":L("s",step="s1")}); s.t.ok(A,"send",rev=1)
        if approved: s.t.approve()
    rev=lambda s: s.t.see()["rev"]
    def w(s,x=None,**k): s.t.ok(A,"write",rev=s.rev(),**({"set":{P1:L(x)}} if x else {}),**k)
    def send(s,*h): s.t.ok(A,"send",rev=s.rev(),handled=[{"n":n,"did":did,"how":"h"} for n,did in h]); return s.asks()
    def asks(s): return [x["words"] for x in s.t.what(O) if "line" in x]
    def say(s,on,**k): return s.t.ok(O,"say",on=on,words="Put it back",**k)["n"]
    back=lambda s,on=P1: s.say(on,back=True)
    take=lambda s: s.t.ok(O,"say",on=f"line/{s.t.what(O)[0]['line']}",taken=True)
    own=lambda s,x: s.t.ok(O,"say",on=P1,says=x,saw=s.t.see()["marks"][P1])["n"]
    def reason(s,line="new-one/p",y="shorter"): s.w(set=why(line,y))
    def takes(s,own,x,on="decisions/d",**set_):          # they take a way: the agent does it, or it says so already and there is nothing to do
        press=lambda: s.t.ok(O,"say",on=on,choose=x,saw=s.t.see()["marks"][on]).get("n"); n=None if own else press(); s.w(set=set_); assert s.send(*[(n,"done")]*(not own))==[]; assert not own or press() is None
WANT="You approved \"p\" and want it back, and now it says \"q\""
def a_false_done_is_heard_on_any_line():          # an answer to an answer is about the same place
    for with_reason in(False,True):
        b=Back(); b.w("q"); assert len(b.send())==1; b.back("line/1"); b.reason() if with_reason else None; assert "Not done" in b.send((2,"not"))[0]; b.back("line/3"); assert b.send((4,"done"))==[WANT]; b.t.cant()
    b=Back(); b.w("q"); b.reason(); assert b.send()==[]; b.back(); assert b.send((1,"done"))==[WANT]; b.back("line/2"); assert "Not done" in b.send((3,"not"))[0]; b.back("line/4"); assert b.send((5,"done"))==[WANT]; b.t.cant()
    b=Back(); b.w("q"); b.send(); b.say(P1); b.send((2,"not")); b.take(); b.back("line/3"); assert b.send((4,"done"))==[WANT]; b.t.cant()
    b=Back(); b.w("q"); b.send(); b.say("line/1"); b.send((2,"not")); b.say("line/3"); assert b.t.what(A)[0]["about"]==P1; assert b.send((4,"done"))==["You approved \"p\", and now it says \"q\". The agent gave no reason"]; b.t.cant()
def back_takes_the_place_of_their_sentence():          # what they said last is what they want
    def theirs(): b=Back(); b.send((b.own("mine"),"done")); return b
    b=theirs(); b.back(); assert b.send((2,"done"))==[WANT.replace("\"q\"","\"mine\"")]; b.t.cant()
    b=theirs(); b.back(); b.w("p"); assert b.send((2,"done"))==[]; b.t.approve()
    b=theirs(); b.back(); assert "Not done" in b.send((2,"not"))[0]; b.take(); b.w("q"); assert b.send()==["You wrote \"mine\", and now it says \"q\""]          # with `not` their sentence counts as before
    b=theirs(); b.w(remove=[P1]); assert b.send()==["You wrote \"mine\", and now it is taken out"]; b.back(); assert b.send((3,"done"))==["You approved \"p\" and want it back, and now it is taken out"]          # the open line was about their sentence
    b=theirs(); b.back(); b.w("p"); b.send((2,"done")); b.send((b.own("ours"),"done")); b.w("p"); assert b.send()==["You wrote \"ours\", and now it says \"p\""]
    b=Back(); b.own("mine"); n=b.back(); assert b.t.what(A)==[{"line":n,"on":P1,"words":"Put it back","back":True}] and b.t.see()["lines"][0]["did"]=="taken back"; b.w("p"); assert b.send((n,"done"))==[]; b.t.approve()          # the agent didn't handle the sentence yet
def a_decision_that_they_want_back():
    D="decisions/d"; d=lambda x: {**dec(x,*{"a","b","c"}-{x}),"settles":["new-one/s"]}; no=lambda x: f"You approved \"a\" and want it back, and now {x}"
    b=Back(); b.w(set={D:d("b")}); assert b.send()==[]; b.back(D); assert b.send((1,"done"))==[no("it says \"b\"")]; b.t.cant(); b.w(set={D:{**d("a"),"why":"other"}}); assert b.send()==[]; b.t.approve(); b.w(set={D:d("b")}); assert b.send()==[]
    b=Back(); b.w(remove=[D]); b.send(); b.back(D); assert b.send((1,"done"))==[no("it is taken out")]; b.back("line/2"); assert b.send((3,"done"))==[no("it is taken out")]; b.t.cant()
    b=Back(); b.w(set={D:d("b")}); b.send(); b.back(D); n=b.t.choose("c"); b.w(set={D:d("c"),C+"s":L("other",step="s1"),**why("new-one/s")}); assert b.send((1,"done"),(n,"done"))==[]          # they chose another way after it
    b=Back(); b.t.choose("b"); n=b.back(D); assert [x["line"] for x in b.t.what(A)]==[n]; assert b.send((n,"done"))==[]          # and here before it
    b=Back(False); b.w(remove=[D]); b.send(); b.back(D); assert b.send((1,"done"))==["You wanted \"a\" back, and now it is taken out"]; b.w(set={D:d("b")}); assert b.send()==["You wanted \"a\" back, and now it says \"b\""]; b.t.cant(); b.w(set={D:d("a")}); assert b.send()==[]
def a_way_that_they_took_and_the_agent_turns_back():
    for own in(False,True):          # another way than the agent's, and its own
        D="decisions/d"; d=lambda x,**k: {**dec(x,*{"a","b","c"}-{x}),"settles":["new-one/s"],"weight":"small",**k}; no=lambda x,w="b": [f"You took \"{w}\", and now {x}. The agent gave no reason"]; q=lambda x: f"it says \"{x}\""; because=lambda y="r",**k: {"short":{**GETS,"was":[{**(k or {"decision":"d"}),"why":y}]}}
        def took(x="b",approve=True):
            b=Back(False); b.takes(own,x,**{D:d(x),C+"s":L("for "+x,step="s1")})
            if approve: b.t.approve()
            return b
        for approve in(True,False):          # approved or not
            b=took(approve=approve); b.w(set={D:d("a")}); assert b.send()==no(q("a")); l=b.t.see()["lines"][-1]; assert l["on"]==D and l["change"]; b.t.cant(); b.w(set={D:d("b",why="other")}); assert b.send()==[]; b.t.approve()          # another `why` is nothing
            b.w(set={D:d("a")}); b.send(); b.take(); assert b.send()==[]; b.t.approve(); b.w(set={D:d("c")}); assert b.send()==[]          # they approved the agent's way over theirs, so it isn't theirs any more
        b=took(); b.w(remove=[D]); assert b.send()==no("it is taken out"); b.w(set=because()); assert b.send()==[]; b.t.approve()
        b=took(); b.w(set={D:d("a"),**because(line="new-one/s")}); assert b.send()==no(q("a")); b.w(set=because(line="d")); assert b.send()==no(q("a")); b.w(set=because()); assert b.send()==[]          # each has a reason of its own
        b=took(); b.w(set={D:d("a"),C+"s":L("s",step="s1")}); assert len(b.send())==2; b.w(set=because()); assert b.send()==["You approved \"for b\", and now it says \"s\". The agent gave no reason"]
        b=took(); b.w(set={D:d("a"),**because()}); b.send(); b.t.approve(); b.takes(own,"b",**{D:d("b"),C+"s":L("b again",step="s1"),"short":{**GETS,"was":[{"line":"new-one/s","why":"b"},{"decision":"d","why":"r"}]}}); b.t.approve(); b.w(set={D:d("a")}); assert b.send()==no(q("a"))          # the old reason was for another change
        b=took(); b.w(set={D:d("a")}); b.send(); assert b.t.choose("a") is None; b.w(set={D:d("c")}); assert b.send()==no(q("c"),"a")          # they took the agent's own way after it, and that one is theirs now
        b=took(); n=b.t.choose("c"); b.send((n,"not")); b.take(); b.w(set={D:d("a")}); assert b.send()==no(q("a"))          # with `not` the way before still counts
        b=took(); b.w(set={D:d("a")}); n=b.t.choose("b"); assert b.send((n,"not"))==[f"Not done, your line {n}: h",*no(q("a"))]          # they ask for it again before they heard that the agent turned
        b=took(); b.w(set={D:d("a")}); b.send(); n=b.back(f"line/{b.t.what(O)[0]['line']}"); assert b.send((n,"done"))==["You approved \"b\" and want it back, and now it says \"a\""]
        b=Back(); b.w(set={D:d("b")}); assert b.send()==[]          # the agent's own
        b=took(); b.t.no(A,"write",rev=b.rev(),set={"short":{**GETS,"was":[{"why":"x"}]}}); b.t.no(A,"write",rev=b.rev(),set={"short":{**GETS,"was":[{"why":"x","line":"p","decision":"d"}]}})
def what_holds_doesnt_end_without_a_word():
    k="contract/base/b"; E=lambda x="b": L(x,"s1",ends=True); told=['"b" holds today, and now it ends. The agent gave no reason']; stay=lambda x: [f'You wanted "b" to stay, and now {x}']
    def world(ends=True,**x):
        w=World(); w.plan("old"); w.build("old"); w.sure(A,"write","e",rev=0,set={**w.text(),"things/n":thing("new"),"contract/n/m":L("m","s1"),k:E("-") if ends else L("b","s1"),**x}); w.sure(A,"send","e",rev=1); return w
    asks=lambda w: [l["words"] for l in w.of("e")["lines"] if l["by"]=="agent" and not l["closed"]]
    def go(w,*h,remove=(),**x):
        if x or remove: w.sure(A,"write","e",rev=w.of("e")["rev"],set={a.replace("_","/"):v for a,v in x.items()},**({"remove":list(remove)} if remove else {}))
        w.sure(A,"send","e",rev=w.of("e")["rev"],handled=[{"n":n,"did":d,"how":"h"} for n,d in h]); return asks(w)
    def back(w,on=k): return w.sure(O,"say","e",on=on,words="Put it back",back=True)["n"]
    was={**GETS,"was":[{"line":"base/b","why":"r"}]}; take=lambda w: [w.sure(O,"say","e",on=f"line/{l['n']}",taken=True) for l in w.of("e")["lines"] if l["by"]=="agent" and not l["closed"]]
    w=world(); assert asks(w)==told; l=w.of("e")["lines"][0]; assert l["on"]==k and l["change"] and not w.ask(O,"approve","e",saw=w.of("e")["view"])["ok"]; assert go(w,short=was)==[]; w.approves("e")          # today's text, and not the agent's
    w=world(); take(w); assert go(w)==[]; w.approves("e"); assert go(w,title="t2")==[]; w.approves("e"); w.sure(O,"say","e",on="plan",stop=True); assert go(w,title="t3")==[]          # once, and never again after the approval
    assert asks(world(short=was))==[]
    w=world(); take(w); assert go(w,remove=[k])==[]; w.approves("e"); assert go(w,contract_base_b=E("-"))==told          # what they heard before the approval was for that plan
    for on in(k,"line/1"):
        w=world(); n=back(w,on); assert go(w,(n,"done"))==stay("it ends"); assert go(w,short=was)==stay("it ends"); assert go(w,remove=[k])==[]; w.approves("e")          # left out, it holds
        w=world(); n=back(w,on); assert go(w,(n,"done"),contract_base_b=L("c","s1"))==stay('it says "c"'); assert go(w,contract_base_b=L("b","s1"))==[]; w.approves("e")
    w=world(short=was); n=back(w); assert go(w,(n,"done"))==stay("it ends")          # a reason doesn't take it from them
    w=world(); n=back(w,"line/1"); assert go(w,(n,"not"))==["Not done, your line 2: h"]
    w=World(); w.plan("old",contract_base_b=L("b","s1",detail="d")); w.build("old"); w.sure(A,"write","e",rev=0,set={**w.text(),"things/n":thing("new"),"contract/n/m":L("m","s1"),k:E()}); w.sure(A,"send","e",rev=1); n=back(w); assert go(w,(n,"done"),remove=[k])==[]; w.approves("e")          # left out, all of it holds
    w=world(ends=False); n=w.sure(O,"say","e",on=k,says="mine",saw=w.of("e")["marks"][k])["n"]; assert go(w,(n,"done"))==[]; assert go(w,contract_base_b=E("mine"))==go(w,short=was)==['You wrote "mine", and now it ends']          # their own sentence, before any approval
    w=world(ends=False); assert asks(w)==[] and go(w,contract_base_b=L("c","s1"))==[]          # another text of today isn't asked for
    w.approves("e"); assert go(w,contract_base_b=E("c"))==['You approved "c", and now it ends. The agent gave no reason']
    w=world(); w.plan("x",contract_base_b=L("-","s1",ends=True)); w.build("x"); assert not w.ask(A,"send","e",rev=w.of("e")["rev"])["ok"]; assert go(w,remove=[k])==[]; w.approves("e")          # another plan ended it meanwhile
    w=world(); w.plan("x",contract_base_b=L("new","s1")); w.build("x"); assert go(w)==['"new" holds today, and now it ends. The agent gave no reason']; take(w); w.approves("e")          # or changed it
    w=World(); w.plan("old",contract_base_c=L("c","s1")); w.build("old"); w.sure(A,"write","e",rev=0,set={**w.text(),"things/base":thing("goes"),"things/n":thing("new"),"contract/n/m":L("m","s1"),k:E(),"contract/base/c":E(),"short":was}); w.sure(A,"send","e",rev=1); assert asks(w)==['"c" holds today, and now it ends. The agent gave no reason']          # a thing that goes: a reason for each
def the_way_that_counts_is_their_last():
    for own in(False,True):          # another way than the agent's, and its own
        D="decisions/d"; E="decisions/e"; d=lambda x: {**dec(x,*{"a","b","c"}-{x}),"settles":["new-one/s"],"weight":"small"}; no=lambda w="b",x="a": [f'You took "{w}", and now it says "{x}". The agent gave no reason']; i=[0]
        def has(b,x,on=D): i[0]+=1; b.takes(own,x,on,**{on:d(x),C+"s":L(f"for {x} {i[0]}",step="s1")})
        def took(): b=Back(False); has(b,"b"); return b
        def turns(b,x,on=D): b.w(set={on:d(x)}); return b.send()
        b=took(); assert turns(b,"a")==no(); b.take(); assert b.t.choose("a") is None; assert turns(b,"c")==no("a","c")          # the agent's own, after theirs, as often as they press it
        b=took(); b.t.choose("b"); b.t.choose("b"); assert turns(b,"a")==no(); b.t.choose("a"); assert b.t.choose("a") is None; assert turns(b,"c")==no("a","c"); b.take(); assert b.send()==[]
        b=took(); b.t.choose("c"); assert b.t.choose("b") is None and b.t.what(A)==[] and b.t.see()["stage"]=="with the owner"; assert turns(b,"a")==no()          # they go back at once
        b=took(); n=b.t.choose("c"); assert len(b.send((n,"not")))==1; b.take(); assert turns(b,"a")==no()          # one that wasn't done doesn't count
        b=took(); b.w(set={"short":{**GETS,"was":[{"decision":"d","why":"c is theirs"}]}}); has(b,"c"); assert turns(b,"a")==no("c")
        b=took(); assert turns(b,"a")==no(); b.take(); assert turns(b,"b")==[]; b.t.approve(); assert turns(b,"a")==no()          # heard before the approval
        b=took(); b.w(remove=[D]); assert b.send()==['You took "b", and now it is taken out. The agent gave no reason']; b.take(); b.w(set={D:d("b")}); assert b.send()==[]; b.t.approve(); b.w(remove=[D]); b.send(); b.take(); b.t.approve(); b.w(set={D:d("a")}); assert b.send()==[]          # they approved that it is gone
        b=took(); b.w(set={E:d("a")}); b.send(); has(b,"b",E); assert turns(b,"a",E)==no(); b.take(); assert "n" not in b.t.ok(O,"say",on=E,choose="a",saw=b.t.see()["marks"][E]); assert turns(b,"a")==no() and b.t.see()["lines"][-1]["on"]==D          # each decision by itself
        b=took(); n=b.back(D); b.w(set={D:d("a"),"short":{**GETS,"was":[{"decision":"d","why":"r"}]}}); assert b.send((n,"done"))==['You took "b" and want it back, and now it says "a"']          # a later `back` counts before the way, and no reason is enough
def what_they_want_there_answers_the_open_line():          # by a way, a sentence or `back`, all the same
    D="decisions/d"; d=lambda x: {**dec(x,*{"a","b","c"}-{x}),"settles":["new-one/s"],"weight":"small"}; is_a='You took "b", and now it says "a". The agent gave no reason'
    for own in(False,True):
        def turned(): b=Back(False); b.takes(own,"b",**{D:d("b"),C+"s":L("for b",step="s1")}); b.w(set={D:d("a")}); assert b.send()==[is_a]; return b
        b=turned(); assert b.t.choose("a") is None and b.asks()==[]; b.t.approve()          # they agree
        b=turned(); b.take(); assert b.t.choose("a") is None; b.t.approve()          # first the line, and then the way
        b=turned(); n=b.t.choose("c"); assert b.asks()==[]; assert b.send((n,"not"))==[f"Not done, your line {n}: h",is_a]; assert b.t.choose("a") is None and b.asks()==[]; b.t.approve()          # two at once
        b=turned(); n=b.t.choose("c"); b.w(set={D:d("c"),C+"s":L("for c",step="s1")}); assert b.send((n,"done"))==[]; b.t.approve()
        b=turned(); n=b.say(D); assert b.send((n,"not"))==[is_a,f"Not done, your line {n}: h"]; assert b.t.choose("a") is None and b.asks()==[f"Not done, your line {n}: h"]; b.t.cant()          # they said something else there, and why not is still to be read
        b=turned(); b.take(); b.w(remove=[D]); gone=b.send(); assert gone==['You took "b", and now it is taken out. The agent gave no reason']; b.w(set={D:d("a")}); assert b.t.choose("a") is None; b.w(remove=[D]); assert b.send()==['You took "a", and now it is taken out. The agent gave no reason']
    b=Back(); b.w("q"); assert len(b.send())==1; n=b.own("mine"); assert b.asks()==[]; assert b.send((n,"done"))==[]; b.t.approve()
    b=Back(); b.w("q"); b.send(); n=b.back("line/1"); assert b.send((n,"not"))==[f"Not done, your line {n}: h"]; n=b.own("mine"); assert b.asks()==[]; assert b.send((n,"done"))==[]; b.t.approve()          # why not, on an answer
def back_to_the_way_that_they_took():
    for own in(False,True):          # another way than the agent's, and its own
        D="decisions/d"; d=lambda x: {**dec(x,*{"a","b","c"}-{x}),"settles":["new-one/s"],"weight":"small"}; because=lambda *y: {"short":{**GETS,"was":[{"line":"new-one/s","why":"it goes with d"},*({"decision":"d","why":z} for z in y)]}}; k=[0]
        def took(b,x="b",**k_): k[0]+=1; b.takes(own,x,**{D:d(x),C+"s":L(f"for {x} {k[0]}",step="s1"),**({} if "was" in b.t.see()["plan"]["short"] else because()),**k_})
        want=lambda x: [f"You took \"b\" and want it back, and now {x}"]; line_=lambda b: f"line/{b.t.what(O)[0]['line']}"
        for approved in(True,False):
            b=Back(approved); took(b); b.w(set={D:d("a")}); b.send(); n=b.back(line_(b)); assert b.send((n,"done"))==want("it says \"a\""); b.t.cant(); b.w(set={D:d("b")}); assert b.send()==[]; b.t.approve()
            b=Back(approved); took(b); b.w(set={D:d("c")}); b.send(); n=b.back(line_(b)); b.w(set={D:d("b"),**because("r")}); assert b.send((n,"done"))==[]
            b=Back(approved); took(b); b.w(set={D:d("a")}); b.send(); b.take(); b.w(remove=[D]); b.send(); n=b.back(D); assert b.send((n,"done"))==want("it is taken out")
            b=Back(approved); took(b); b.w(set={D:d("a")}); b.send(); n=b.back(line_(b)); assert b.send((n,"not"))==[f"Not done, your line {n}: h"]
        b=Back(); took(b); b.w(set={D:d("a")}); b.send(); b.take(); b.t.approve(); b.w(set={D:d("c")}); b.send(); n=b.back(D); assert b.send((n,"done"))==["You approved \"a\" and want it back, and now it says \"c\""]          # they approved "a" over it
def a_reason_from_before_the_way():
    for own in(False,True):          # another way than the agent's, and its own
        D="decisions/d"; d=lambda x: {**dec(x,*{"a","b","c"}-{x}),"settles":["new-one/s"],"weight":"small"}; because=lambda *y: {"short":{**GETS,"was":[{"line":"new-one/s","why":"it goes with d"},*({"decision":"d","why":z} for z in y)]}}; k=[0]
        def took(b,x="b",**k_): k[0]+=1; b.takes(own,x,**{D:d(x),C+"s":L(f"for {x} {k[0]}",step="s1"),**({} if "was" in b.t.see()["plan"]["short"] else because()),**k_})
        turned=["You took \"b\", and now it says \"a\". The agent gave no reason"]
        b=Back(); took(b); b.w(set={D:d("a"),**because("r")}); assert b.send()==[]; took(b); b.w(set={D:d("a")}); assert b.send()==turned; b.w(set=because(" r ")); assert b.send()==turned; b.w(set=because("r2")); assert b.send()==[]          # they overruled "r"
        b=Back(); took(b); b.w(set=because("r")); assert b.send()==[]; b.t.approve(); b.w(set={D:d("a")}); assert b.send()==turned; b.w(set=because("r2")); assert b.send()==[]          # they approved "r" with "b", so it is no reason against it
        b=Back(); took(b,**because("you took b")); b.w(set={D:d("a")}); assert b.send()==turned
        b=Back(); took(b); b.w(set={D:d("a"),**because("r")}); b.send(); b.w(set={D:d("b")}); b.send(); assert b.t.choose("b") is None; b.w(set={D:d("a")}); assert b.send()==turned          # also when the agent had nothing to do for it
        b=Back(); took(b); b.w(set={D:d("a")}); assert b.send()==turned; b.take()
        for _ in range(2):          # and what they had heard. Once for each time that they take it, and no more
            b.w(set={D:d("b")}); assert b.send()==[]; b.w(set={D:d("a")}); assert b.send()==[]; b.w(set={D:d("b")}); b.send(); assert b.t.choose("b") is None; assert b.send()==[]; b.w(set={D:d("a")}); assert b.send()==turned; b.take(); assert b.send()==[]
        b.w(set={D:d("b")}); assert b.t.choose("b") is None; b.w(set={D:d("a")}); assert b.send()==turned; b.t.cant(); b.w(set={D:d("b")}); assert b.t.choose("b") is None; b.w(set={D:d("a")}); assert b.send()==turned          # one that is open stays the only one
def a_step_goes_without_a_reason():
    for was in([],[{"step":"s2","why":"s1 does it too"}]):
        b=Back(); b.w(set={P1:{**L("p"),"step":"s1"},"short":{**GETS,"was":was}},remove=["steps/s2"]); assert b.send()==[]; v=b.t.see(); assert v["plan"]["short"]["was"]==was and "steps/s2" in v["changed"]; b.t.approve(); assert b.t.see()["plan"]["short"]["was"]==was
        assert b.t.no(O,"say",on="steps/s2",words="w",back=True)["code"]=="nothing_to_want_back"
    b=Back(); b.w(set={"short":{**GETS,"was":[{"step":"nobody-knows","why":"w"}]}}); assert b.send()==[]
    b.t.no(A,"write",rev=b.rev(),set={"short":{**GETS,"was":[{"why":"x","line":"p","step":"s2"}]}})
def taken_out_before_an_approval_and_wanted_back():
    no=lambda x,y: f"You wanted \"{x}\" back, and now {y}"; q=lambda x: f"it says \"{x}\""
    def out(): b=Back(False); b.w(remove=[P1]); b.send(); return b
    b=out(); b.back(); assert b.send((1,"done"))==[no("p","it is taken out")]; b.t.cant(); b.w("p"); assert b.send()==[]; b.t.approve()
    b=out(); b.back(); b.w("q"); assert b.send((1,"done"))==[no("p",q("q"))]; b.w(remove=[P1]); assert b.send()==[no("p","it is taken out")]; b.w("q"); assert b.send()==[no("p",q("q"))]; b.t.cant()          # "q" was taken out last, and they wanted "p"
    b.back(); assert b.t.what(A)[0]["back"]; assert b.send((b.t.see()["lines"][-1]["n"],"done"))==[]; b.w("p"); assert b.send()==[no("q",q("p"))]          # a later one counts: "q" was there last
    b=out(); b.back(); b.w("q"); b.send((1,"done")); b.take(); b.t.approve(); b.w("r"); assert b.send()==["You approved \"q\", and now it says \"r\". The agent gave no reason"]; b.take(); b.back(); assert b.send((b.t.see()["lines"][-1]["n"],"done"))==[f"You approved \"q\" and want it back, and now {q('r')}"]          # they approved another one meanwhile
def what_they_want_back_is_one_place():
    b=Back(); b.w("q"); b.reason(); b.send(); b.back(); a=b.send((1,"not")); assert len(a)==1 and "Not done" in a[0]; b.take(); b.t.approve()          # `not` isn't `done`
    b=Back(); b.back(); b.w("q"); b.reason(); assert b.send((1,"done"))==[WANT]          # right after the approval
    b=Back(); b.w("q",); b.w(set={M1:L("mm",step="s1"),"short":{**GETS,"was":[{"line":x,"why":"y"} for x in("new-one/p","new-one/m")]}}); assert b.send()==[]; b.back(); b.w("p"); assert b.send((1,"done"))==[]          # the other line has its reason
    b=Back(); b.w("q"); b.reason(); b.w(set={M1:L("mm",step="s1")}); assert len(b.send())==1; b.back("line/1"); b.w(set={M1:L("m",step="s1")}); assert b.send((2,"done"))==[]
    b=Back(); n=b.own("mine"); b.w("q"); b.send((n,"not")); b.say("line/2"); no=["You wrote \"mine\", and now it says \"q\""]; assert b.send((3,"done"))==no; assert b.send()==no; b.t.cant()          # that line is about the change, and says no why
def what_was_said_before_counts_only_for_that():
    b=Back(); n=b.own("mine"); b.w("q"); b.send((n,"not")); b.take(); b.w("mine"); assert b.send()==[]; b.t.approve(); b.w("q"); assert b.send()==["You wrote \"mine\", and now it says \"q\""]          # a `not` from before the approval
    b=Back(); b.w(set={P1:L("p",detail="d")}); assert len(b.send())==1; b.take(); n=b.own("mine"); assert b.send((n,"done"))==[]          # a sentence of theirs is no answer about the detail
    b=Back(); b.w("q"); b.send(); b.take(); n=b.say("steps/s1"); assert b.send((n,"done"))==[]          # and neither are words on another place
    b=Back(); marks=[]
    for x in("q","r","q"):
        b.w(x); b.send(); marks.append(b.t.see()["lines"][-1]["change"]); b.take(); b.t.approve()
    assert len(set(marks))==3          # the same text in place of another one is another change
def nothing_to_want_back():
    b=Back(False); b.w(set={"steps/s2":{**step(["s1"]),"checks":[{"does":"d","gives":"g"}]}},remove=[P1]); b.send()          # something else was taken out
    for on in("decisions/d",C+"s","decisions/new-one/p","decisions/p","steps/new-one/p"): assert b.t.no(O,"say",on=on,words="w",back=True)["code"]=="nothing_to_want_back"
    b.w("p"); b.w(remove=["decisions/d"]); b.send(); assert b.t.no(O,"say",on="contract/d",words="w",back=True)["code"]=="nothing_to_want_back"
    b=Back(False); n=b.say("steps/s1"); b.send((n,"not"))
    for on in("plan","steps/s1","setup/x","contract/new-one/zz",P1,"decisions/d","line/99","line/2","line/1"):
        was=b.t.see(); r=b.t.no(O,"say",on=on,words="secret words",back=True); assert (r["code"],r["field"])==("nothing_to_want_back","back") and "secret" not in str(r) and b.t.see()==was; b.say(on) if on=="plan" else None
def wanted_back_on_a_plan_that_was_done():
    t=T().approved(); t.built(); t.kept(); assert t.see()["stage"]=="done"; n=t.ok(O,"say",on=P1,words="Put it back",back=True)["n"]; assert t.see()["stage"]=="with the owner"; t.ok(A,"write",rev=2,set={P1:L("q"),**why("new-one/p")}); t.ok(A,"send",rev=3,handled=[{"n":n,"did":"done","how":"h"}]); assert [x["words"] for x in t.what(O)]==[WANT]; t.cant()
    t.ok(A,"write",rev=3,set={P1:L("p")}); t.ok(A,"send",rev=4); t.approve(); assert t.what(A)==[{"rev":5,"have another agent review":["s2"],"accepted":["s1"]}]; t.step("s2","accepted"); t.kept(); assert t.see()["stage"]=="done"          # they wrote on its line, so that step is reviewed again
def the_same_sentence_again_is_a_new_one():
    t=T().approved(); rev=lambda: t.see()["rev"]; s=lambda *h: t.ok(A,"send",rev=rev(),handled=list(h)); w=lambda x: (t.ok(A,"write",rev=rev(),set={P1:L(x)}),s()); own=lambda x: t.ok(O,"say",on=P1,says=x,saw=t.see()["marks"][P1])["n"]; asks=lambda: [x["words"] for x in t.what(O) if "line" in x]; take=lambda: t.ok(O,"say",on=f"line/{t.what(O)[0]['line']}",taken=True)
    for _ in range(2): n=own("mine"); s({"n":n,"did":"done","how":"-"}); assert asks()==[]; w("q"); assert asks()==["You wrote \"mine\", and now it says \"q\""]; take(); s(); assert asks()==[]
    n=t.ok(O,"say",on=P1,words="Put it back")["n"]; s({"n":n,"did":"done","how":"it is back"}); assert asks()==["You wrote \"mine\", and now it says \"q\""]      # `done`, and it wasn't
    w("r"); assert len(asks())==1; w("mine"); assert asks()==[]      # put back before they answered
    n=own("ours"); t.ok(A,"write",rev=rev(),set={P1:L("q")}); s({"n":n,"did":"not","how":"-"}); assert len(asks())==1 and "Not done" in asks()[0]; take(); w("r"); assert asks()==["You wrote \"ours\", and now it says \"r\""]
def what_was_taken_out_shows_until_the_approval():
    t=T().start(); t.ok(A,"write",rev=1,remove=["decisions/d",M1],set={"steps/s1":{**step(),"checks":[{"does":"d","gives":"g"}]}}); t.ok(A,"send",rev=2); assert t.see()["gone"]==[{"decision":"d","was":"a"},{"line":"new-one/m","was":"m"}]; t.approve(); assert t.see()["gone"]==[]
def what_was_put_back_isnt_taken_out():
    t=T().start(); w=lambda v,**a: t.ok(A,"write",rev=v,**a); d={"decision":"d","was":"a"}; m=lambda x: {"line":"new-one/m","was":x}; t.ok(O,"say",on=M1,words="keep that"); w(1,remove=["decisions/d",M1]); assert t.see()["gone"]==[d,m("m")]
    w(2,set={M1:L("m again",step="s1")}); assert t.see()["gone"]==[d] and t.see()["lines"][0]["words"]=="keep that"; w(3,remove=[M1]); assert t.see()["gone"]==[d,m("m again")]; w(4,set={"decisions/d":dec(),M1:L("m",step="s1")}); assert t.see()["gone"]==[]      # it is in the plan, so nobody took it out. Taken out once more, it stands there once
def answer_of_the_agent_is_announced():
    t=T().start(); t.seen(); t.ok(O,"say",on="plan",words="does it delete files?"); t.ok(A,"send",rev=1,handled=[{"n":1,"did":"done","how":"yes, all"}]); assert t.what(O)==[{"approve":1,"handled":[1]}]; t.approve(); t.ok(O,"say",on="plan",words="ok"); t.ok(A,"send",rev=2,handled=[{"n":2,"did":"done","how":"-"}]); assert t.what(O)==[{"approve":2,"handled":[2]}]
def answer_that_came_after_the_screen():
    t=T().start(); t.seen(); t.ok(O,"say",on="plan",words="deletes files?"); v=t.see()["view"]; t.ok(A,"send",rev=1,handled=[{"n":1,"did":"done","how":"yes, all"}]); t.no(O,"approve",saw=v); t.approve()
def whether_the_agent_is_there():
    t=T(); agent=lambda t=t: (r:=t.ok(O,"read")["agent"],t.ok(O,"list")["result"][0]["agent"]) and r["is"]
    t.start(); assert agent()=="seen"          # the window that has the plan asked something
    t.b.s.c=sqlite3.connect(t.f,isolation_level=None,timeout=20,check_same_thread=False); m=t.ok(A,"todo")["mark"]; w=threading.Thread(target=lambda: t.b.handle(A,{"v":VER,"id":"w","do":"todo","project":"p","args":{"wait":1,"mark":m}})); w.start(); time.sleep(.3); assert agent()=="listening"; assert t.b.handle(B,{"v":VER,"id":"b","do":"write","project":"p","plan":"y","args":{"rev":0,"set":{"title":"t"}}})["ok"]; time.sleep(.2); assert agent()=="listening"; w.join(); assert agent()=="seen"          # a plan of another window is no news for it
    t.b=Core(Sql(t.f)); assert agent()=="not heard"; t.ok(O,"todo"); t.ok(B,"todo"); assert agent()=="not heard"          # after a new start. Neither the owner nor another window is this agent
    t.b.handle({**A,"can":{"p":A["can"]["p"],"q":A["can"]["p"]}},{"v":VER,"id":"q","do":"list","project":"q","args":{}}); assert agent()=="not heard"; t.ok(A,"list"); assert agent()=="seen"          # nor is it there in another project
    t=T().start(); t.b.s.c=sqlite3.connect(t.f,isolation_level=None,timeout=20,check_same_thread=False); at=lambda: (r:=t.ok(O,"read"))["agent"]["at"]>=r["result"]["approved"]["at"]
    time.sleep(.01); t.approve(); assert agent()=="seen" and not at(); t.ok(A,"todo"); assert at()          # it asked before the approval, and then after it
def wait_hears_a_quick_change():
    t=T().start(); m=t(O,"todo")["mark"]; t.ok(A,"write",rev=1,set={"decisions/d":dec("new")}); t.ok(A,"send",rev=2); s=time.time(); t(O,"todo",wait=3,mark=m); assert time.time()-s<1

def late_report_is_refused():
    t=T().approved(); t.ok(O,"say",on="plan",words="new key"); t.ok(A,"send",rev=2,handled=[{"n":1,"did":"done","how":"ok"}]); t.approve(); t.no(A,"report",rev=2,step="s1",state="built",text="old key"); assert t.see()["approved"]["rev"]==3
def extensions():
    t=T().start(); v=t.see()["view"]; e={"when_offline":"continue","deep":{"n":[1]}}; t.ok(A,"write",rev=1,set={"extensions/claude-plugin":e,"extensions/other":{"x":1}}); t.ok(A,"send",rev=2); assert t.see()["plan"]["extensions"]["claude-plugin"]==e; t.seen(); t.ok(A,"write",rev=2,set={"extensions/other":{"x":1,"y":0}}); t.ok(A,"send",rev=3); assert t.what(O)==[{"approve":3,"handled":[]}]; t.ok(A,"write",rev=3,set={"extensions/other":{"x":1}}); t.ok(A,"send",rev=4)
    t.no(O,"approve",saw=v); t.approve(); assert t.see()["approved"]["plan"]["extensions"]["other"]=={"x":1}
    t.ok(A,"write",rev=5,set={"extensions/other":{"x":2}}); r=t.see(); assert r["stage"]=="writing" and r["changed"]==["extensions/other"] and r["approved"]["plan"]["extensions"]["other"]=={"x":1}
    t.ok(A,"write",rev=6,remove=["extensions/other"]); assert list(t.see()["plan"]["extensions"])==["claude-plugin"]; t.ok(A,"write",rev=7,remove=["extensions/claude-plugin"]); assert "extensions" not in t.see()["plan"]
    for k,v in(("extensions",{"a":{"x":1}}),("extensions/Not OK",{"x":1}),("extensions/a",{}),("extensions/a",3),("extensions/a",{"x":"y"*5000}),("extensions/a/b",{"x":1})): t.no(A,"write",rev=8,set={k:v})
    t.no(O,"write",rev=8,set={"extensions/page":{"x":1}}); t.ok(A,"write",rev=8,set={"extensions/a":{"approve":True,"place":"approved"}}); assert t.see()["stage"]=="writing"
def late_reports_come_in_order():
    t=T().approved(); q=[{"v":VER,"id":"q%d"%i,"do":"report","project":"p","plan":"x","args":{"rev":2,**a}} for i,a in enumerate(({"step":"s1","state":"built","text":"x"},{"step":"s1","state":"accepted","text":"x"},{"step":"s2","state":"stuck","text":"why"}))]
    for _ in range(3): assert all(t.b.handle(A,x)["ok"] for x in q)
    assert len(t.see()["told"])==3 and len(t.see()["lines"])==1
def grants():
    t=T().start(); c=t.b; own=c.own; k=lambda key,do,pj="p",**a: core.Core.handle(c,{"key":key,"session":"w1"},{"v":VER,"id":os.urandom(6).hex(),"do":do,**({"project":pj} if pj else {}),**({"plan":"x"} if do in("read","approve","write") else {}),"args":a}); t.see(); page,cli="key of page","key of cli"; owner=c.owner["key"]
    for key in(page,cli):
        for do,a in(("grant",{"to":"cli","can":["read"]}),("revoke",{"from":"page"}),("connections",{})): assert not k(key,do,**a)["ok"]
    assert k("nobody","list",None)["why"]["field"]=="connection" and not k(None,"list",None)["ok"] and not k(owner,"read")["ok"] and not k(owner,"approve",saw="x")["ok"]
    r=own("connections")["result"]; assert {x["name"]:x["can"] for x in r}=={"cli":{"p":["read","search","write"]},"page":{"p":["read","search","answer","approve"]}} and r[0]["changed"]["by"]=="owner" and "key" not in r[0]
    for a in({"to":"cli","can":["approve"]},{"to":"page","can":["write"]},{"to":"new","can":["read"]},{"to":"owner","can":["read"],"key":"sha256:"+"0"*64},{"to":"new","can":["read"],"key":"0"*64},{"to":"new","can":["read"],"key":seal(cli)},{"to":"new","can":["read"],"key":seal(owner)},{"to":"new","can":["grant"],"key":seal("z")},{"to":"new","can":[],"key":seal("z")}): assert not own("grant","p",**a)["ok"],a
    assert own("grant","shop",to="cli",can=["read"])["can"]==["read"] and k(cli,"list",None)["projects"]=={"p":["read","search","write"],"shop":["read"]} and k(cli,"write","shop",rev=0,set={"title":"t"})["why"]["field"]=="do"
    q={"v":VER,"id":"same","do":"grant","project":"p","args":{"to":"mcp","can":["read"],"key":seal("m")}}; g=lambda: core.Core.handle(c,c.owner,q); assert g()==g() and k("m","list")["ok"] and own("revoke","p",**{"from":"mcp"})["can"]==[] and g()["ok"] and not k("m","list")["ok"]     # the same grant again doesn't give it back
    assert own("grant","p",to="cli",can=["read"],key=seal("new"))["ok"] and not k(cli,"list")["ok"] and k("new","list")["ok"]
    assert own("revoke","p",**{"from":"cli","can":["write"]})["can"]==["read","search"] and k("new","todo")["ok"] and not own("revoke","nope",**{"from":"cli"})["ok"]
    assert t.see()["has"]=="w1" and own("grant","p",to="cli2",can=["read","write"],key=seal("c2"))["ok"]; assert core.Core.handle(c,{"key":"c2","session":"w9"},{"v":VER,"id":"t","do":"take","project":"p","plan":"x"})["ok"]
    new=c.owner_key(anew=True); assert not k(owner,"connections",None)["ok"] and k(new,"connections",None)["ok"] and c.owner_key() is None and k(page,"read")["ok"]
    raw=b"".join(open(t.f+x,"rb").read() for x in("","-wal") if os.path.exists(t.f+x)); assert new.encode() not in raw and owner.encode() not in raw
def one_plan_that_cant_be_read():
    t=T().start(); t.b.s.c.execute("insert into r select kind,project,'bad',1,'{broken',at from r where plan='x' and n=1"); r=t.ok(O,"list"); assert r["unreadable"]==["bad"] and r["result"][0]["plan"]=="x" and t.what(O) and t.b.handle(O,{"v":VER,"id":"b","do":"read","project":"p","plan":"bad"})["why"]["code"]=="plan_unreadable"
def the_list_in_pages():
    t=T().start(); a={**A,"can":{"p":A["can"]["p"],"q":A["can"]["p"]}}; o={**O,"can":{"p":O["can"]["p"],"q":O["can"]["p"]}}; n=[0]
    def ask(who,do,pj,plan=None,**x): n[0]+=1; return t.b.handle(who,{"v":VER,"id":"l%d"%n[0],"do":do,**({"project":pj} if pj else {}),**({"plan":plan} if plan else {}),"args":x})
    for pj,p in(("p","a"),("q","b"),("q","c")): assert ask(a,"write",pj,p,rev=0,set={"title":p})["ok"]
    assert ask(o,"drop","q","c")["ok"]
    for size in(1,2,3,4):
        got,x=[],{}
        while True:
            r=ask(o,"list",None,page_size=size,**x); assert r["waiting"]==1 and ("projects" in r)==(not x); got+=[(y["project"],y["plan"]) for y in r["result"]]
            if "next_page_token" not in r: break
            x={"page_token":r["next_page_token"]}
        assert got==[("p","x"),("p","a"),("q","b")]
    assert ask(o,"list",None)["result"][0]["waits"]=={"for":"approve","count":1} and "waits" not in ask(o,"list","p")["result"][0] and [y["stage"] for y in ask(o,"list","q")["result"]]==["writing","dropped"] and [y["plan"] for y in ask(o,"list",None,done=True)["result"]]==["c"]
    k=ask(o,"list",None,page_size=1)["next_page_token"]; assert all(ask(o,"list",None,page_token=z,**x)["why"]["code"]=="page_token_unknown" for z,x in((k,{"done":True}),("x",{}),(k[:-2],{}))) and ask(o,"list","p",page_token=k)["why"]["field"]=="args/page_token"
def one_of_a_wrong_shape():
    t=T().start()
    for i,x in enumerate(('{}','[]','{"plan":{"v":"0.9","id":"b"}}','{"plan":{"v":"0.9","id":"b"},"rev":0,"state":"writing","lines":[],"gone":[],"seen":{},"approved":null,"reports":{},"told":[]}','{"plan":{"v":"9.9","id":"b"},"seen":{},"approved":null}','"x"')): t.b.s.c.execute("insert into r select kind,project,?,1,?,at from r where plan='x' and n=1",("bad%d"%i,x))
    assert len(t.ok(O,"list")["unreadable"])==6 and t.what(O) and t.ok(O,"search",words="t")["result"]
def table_that_cant_be_read():
    f=tempfile.mkdtemp()+"/x.db"; first(f).s.c.execute("update r set rec='{' where kind='access'")
    try: core.Core(Sql(f)).owner_key(); assert 0
    except RuntimeError: pass
def key_replaced_in_a_wait():
    t=T().start(); m=t(A,"todo")["mark"]; f=t.f; threading.Timer(.2,lambda:(lambda c:(c.own("grant","p",to="cli",can=["read"],key=seal("new one")),c.handle(O,{"v":VER,"id":"s","do":"say","project":"p","plan":"x","args":{"on":"plan","words":"secret"}})))(Core(Sql(f)))).start(); r=t.b.handle({"key":"key of cli","session":"w1"},{"v":VER,"id":"wt","do":"todo","project":"p","args":{"wait":3,"mark":m}}); assert r.get("why",{}).get("field")=="connection",r
def two_first_starts():
    for _ in range(6):
        f=tempfile.mkdtemp()+"/x.db"; Sql(f); got=[]; ts=[threading.Thread(target=lambda: got.append(core.Core(Sql(f)).owner_key())) for _ in range(4)]; [x.start() for x in ts]; [x.join() for x in ts]; assert len(got)==4 and sum(k is not None for k in got)==1
def saved_and_then_it_broke():
    t=T().start(); a=t.b.s.add
    def bad(*x): a(*x); raise OSError
    t.b.s.add=bad; q={"v":VER,"id":"once","do":"say","project":"p","plan":"x","args":{"on":"plan","words":"hi"}}; r=t.b.handle(O,q); assert not r["ok"] and "same id" in r["why"]["instead"]; t.b.s.add=a; assert t.b.handle(O,q)["ok"] and len(t.see()["lines"])==1
def no_text_in_the_trace():
    L=[]; c=Core(Sql(tempfile.mkdtemp()+"/x.db"),trace=lambda *a,**k:L.append(str((a,k)))); c.handle(A,{"v":VER,"id":"1","do":"write","project":"p","plan":"x","args":{"rev":0,"set":{"title":"t","about":"a","Secret words/x":1}}}); assert L and "Secret" not in str(L)
def settings():
    S=lambda z,**k: L("How long somebody stays signed in",setting=z,**k); K=C+"hours"; t=T().start(); s={"name":"SESSION_HOURS","type":"a number of hours","default":"24"}; t.seen(); t.ok(A,"write",rev=1,set={K:S(s)}); t.ok(A,"send",rev=2); t.approve(); assert t.see()["approved"]["plan"]["contract"][-1]["setting"]["default"]=="24"
    t.ok(A,"write",rev=3,remove=[K]); assert t.see()["gone"]==[{"line":"new-one/hours","was":S(s)["says"]}]; t.ok(A,"write",rev=4,set={C+"db":S({"name":"DB_PASSWORD","type":"text","secret":True})})
    for x in({"name":"DB_PASSWORD","default":"hunter2"},{"name":"PAY","secret":True,"default":"hunter2"},{"name":"stripe_api_key","default":"hunter2"},{"name":"STRIPE_KEY","value":"hunter2"},{"name":"SMTP_PASS","default":"hunter2"},{"name":"X","secret":True,"value":"hunter2"},{"name":"DB_PASSWORD","default":"1234"},{"name":"STORE","default":"mysql://root:hunter2@host/db"},{"name":"MAILBOX","password":"hunter2"},{"name":"STORE","value":"mysql://root:hunter2@h/db"},{"name":"SMTP_PW","default":"hunter2"},{"name":"DOOR_PIN","default":"1234"},{"name":"AI","default":"sk-proj-hunter2"},{"name":"X","default":["hunter2"]},{"name":"X","type":["hunter2"]}): r=t.no(A,"write",rev=5,set={C+"x":S({"type":"text",**x})}); assert "hunter2" not in str(r) and r["field"].startswith(C+"x"),r
    t.ok(A,"write",rev=5,set={C+"limit":S({"name":"MAX_TOKENS","type":"a number","default":"unlimited","secret":False}),C+"show":S({"name":"SHOW_PASSWORD","type":"yes or no","default":"no","secret":False})})
def order_of_fields_doesnt_matter():
    t=T().start(); t.seen(); m=t.see()["marks"]; t.ok(A,"write",rev=1,set={"decisions/d":dict(reversed(dec().items())),M1:dict(reversed(L("m",step="s1").items()))}); assert t.see()["marks"]==m; t.ok(A,"send",rev=2); assert t.what(O)==[{"approve":2,"handled":[]}],t.what(O)
def guide():
    t=T(); g=t.b.handle({**A,"session":""},{"v":VER,"id":"1","do":"guide"}); assert g["ok"] and all(f'"{k}' in g["text"] for k in("title","decisions/<key>","contract/<thing>/<line>","build")) and '"extensions' not in g["text"]
    assert t.b.handle(t.b.owner,{"v":VER,"id":"1","do":"guide"})["ok"] and not Core.handle(t.b,{"key":"nobody"},{"v":VER,"id":"1","do":"guide"})["ok"]
    r=t.no(A,"write",rev=0,set={"title":5,"about":"a","steps/s1":{"depends_on":[]},"decisions/d":{**dec(),"weight":"x"}}); assert all(any(q.startswith(x) for q in r["says"].split("; ")) for x in("title:","steps/s1/title:","decisions/d/weight:")),r
    w=t.ok(A,"write",rev=0,set=FULL)["words"]; assert w==28,w; assert t.ok(A,"send",rev=1)["stage"]=="with the owner"
def depth_and_numbers():
    d=x={}
    for _ in range(40): x["a"]={}; x=x["a"]
    for v in(d,2**60): assert not T()(A,"write",rev=0,set={"title":"t","about":"a","new":v})["ok"]
def another_version(): r=T().b.handle(O,{"v":"0.1","id":"1","do":"list"}); assert r["why"]["field"]=="v" and VER in r["why"]["says"] and "0.1" in r["why"]["says"]
def bell_and_trace_that_break():
    def boom(*a,**k): raise OSError
    c=Core(Sql(tempfile.mkdtemp()+"/x.db"),boom,boom); assert c.handle(A,{"v":VER,"id":"1","do":"write","project":"p","plan":"x","args":{"rev":0,"set":{"title":"t","about":"a"}}})["ok"]
def read_gives_what_it_knows():
    t=T(); x=lambda: [t.see()[k] for k in("not_looked_at","not_ready","next")]; t.ok(A,"write",rev=0,set={**FULL,"setup/mail":{"name":"n","what":"An account"}}); t.ok(A,"send",rev=1); assert x()==[["d"],["mail"],[]]; t.seen(); t.approve(); assert x()==[[],["mail"],[]]
    t.ok(O,"say",on="setup/mail",ready=True,saw=t.see()["marks"]["setup/mail"]); assert x()==[[],[],["s1"]]; t.step("s1"); assert x()[2]==[]; t.step("s1","accepted"); assert x()[2]==["s2"]; t.step("s2","stuck"); assert x()[2]==[]; t.ok(O,"say",on=f"line/{t.what(O)[0]['line']}",taken=True); assert x()[2]==["s2"]      # stuck, and the owner answered
    t=T().start(); t.ok(O,"say",on="decisions/d",words="b"); t.choose("b"); assert ["chosen" in l for l in t.see()["lines"]]==[False,True]      # the same words are no choice
    w=lambda: t.see()["wrote"]["new-one/p"]["mark"]==t.see()["marks"][P1]; t.ok(O,"say",on=P1,says="z",saw=t.see()["marks"][P1]); assert w(); t.ok(A,"write",rev=2,set={P1:L("z",detail="more")}); assert not w()
def misclick():
    t=T().approved(); t.choose("a"); assert t.see()["stage"]=="approved" and t.see()["lines"]==[]; t.choose(); t.choose("a"); assert t.what(A)==[] and "approve" in t.what(O)[0]; t.approve()
def the_way_they_chose_last():          # all the orders of ways.py. And a plan that is done: going back in time leaves it with the owner, with all that was accepted
    import ways; ways.orders()
    t=T().approved(); t.built(); t.kept(); assert t.see()["stage"]=="done"; t.choose("a"); assert t.see()["stage"]=="done"; t.choose(); t.choose("a"); r=t.see(); assert r["stage"]=="with the owner" and r["plan"]==r["approved"]["plan"] and r["changed"]==[] and t.what(A)==[] and "approve" in t.what(O)[0]
    t.no(A,"report",rev=2,step="s1",state="back",text="x"); t.approve(); assert "have another agent try" in t.what(A)[0]; t.kept(); assert t.see()["stage"]=="done"
def approved_one_is_kept_and_no_early_compare():
    t=T().approved(); t.no(A,"report",rev=2,tried={"new-one/p":{"state":"kept","text":"x"}}); t.ok(A,"write",rev=2,set={"why":"z"}); r=t.see(); assert r["approved"]["plan"]["why"]=="w" and r["changed"]==["why"]
def plans_that_dont_hold_together():
    t=T(); t.ok(A,"write",rev=0,set=FULL); t.no(A,"write",rev=1,set={"steps/s1":step(["s2"])}); t.ok(A,"write",rev=1,remove=["steps/s2"]); assert "s2" in t.no(A,"send",rev=2)["says"]
def malformed():
    t=T().start(); q={"v":VER,"id":"q","project":"p"}; bad=[None,[],"x",{},{"id":1},{**q,"do":"fly"},{**q,"do":"read"},{"v":VER,"id":"q","do":"read","plan":"x"},{**q,"do":"read","plan":"nope"},{**q,"v":"9","do":"list"},{**q,"id":"\ud800","do":"list"},{**q,"project":"\ud800","do":"list"},{**q,"do":"write","plan":"y","args":{"rev":0,"set":{"title":float("nan")}}}]; deep=x={}
    for _ in range(5000): x["a"]={}; x=x["a"]
    bad.append({**q,"do":"write","plan":"y","args":{"rev":0,"set":{"title":"t","about":"a","deep":deep}}})
    for do in NEEDS:
        for a in({"rev":"1"},{"set":3},{"zz":1},{"on":"decisions/zz","choose":"a","saw":"x"},{"on":"decisions/d","seen":True,"saw":"x"},{"on":"decisions/d"},{"on":"line/99","taken":True},{"on":"small","taken":True},{"rev":1,"handled":[{"n":99,"did":"done","how":"x"}]},{"rev":1},{"rev":1,"set":{"steps":[]}},{"rev":1,"set":{"steps/s1":None}},{"rev":1,"set":{"":1}},{"rev":1,"set":{"steps/A b":step()}},{"rev":1,"set":{"decisions/e":{}}},{"rev":1,"remove":["title"]},{"on":"","words":"x"},{"on":"//","words":"x"}): bad.append({**q,"id":"b%d"%len(bad),"do":do,"plan":"x","args":a})
    for a in bad:
        for w in(O,A): r=t.b.handle(w,a); json.dumps(r).encode(); assert r["ok"] or set(r["why"])-{"details"}=={"code","field","says","instead"}
def many(f,k):
    b=Core(Sql(f))
    for j in range(15): assert b.handle(O,{"v":VER,"id":f"{k}-{j}","do":"say","project":"p","plan":"x","args":{"on":"plan","words":f"{k}-{j}"}})["ok"]
def writers_at_once():
    f=tempfile.mkdtemp()+"/x.db"; b=first(f); ps=[mp.Process(target=many,args=(f,k)) for k in range(6)]; [p.start() for p in ps]; [p.join() for p in ps]
    l=b.handle(O,{"v":VER,"id":"r","do":"read","project":"p","plan":"x"})["result"]["lines"]; assert len({x["words"] for x in l})==90 and [x["n"] for x in l]==list(range(1,91))
def talk(f,out):
    b=Core(Sql(f)); j=0
    while True:
        i=f"{os.getpid()}-{j}"; r=b.handle(O,{"v":VER,"id":i,"do":"say","project":"p","plan":"x","args":{"on":"plan","words":i}}); j+=1
        if r["ok"]: open(out,"a").write(i+"\n")
def killed_in_the_middle():
    d=tempfile.mkdtemp(); f,o=d+"/x.db",d+"/said"; b=first(f)
    for k in range(8): p=mp.Process(target=talk,args=(f,o)); p.start(); time.sleep(.25); os.kill(p.pid,signal.SIGKILL); p.join()
    said=open(o).read().split(); have=[l["words"] for l in b.handle(O,{"v":VER,"id":"r","do":"read","project":"p","plan":"x"})["result"]["lines"]]; assert said and not set(said)-set(have) and len(have)==len(set(have)); print("   confirmed before 8 kills:",len(said),"lost: 0")
if __name__=="__main__":
    n=0
    for k,f in list(globals().items()):
        if callable(f) and getattr(f,"__module__","")=="__main__" and k not in("T","many","why","talk","dec","step","ans","thing","L","X","first","World","find","Back"):
            try: f(); print("ok  ",k)
            except Exception as e: n+=1; print("BROKE",k,repr(e)[:300],[x.lineno for x in traceback.extract_tb(e.__traceback__)][:3])
    print("PASS" if not n else f"{n} broke")
