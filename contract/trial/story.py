"""The stories. They speak only the contract, through `handle`."""
import json,multiprocessing as mp,os,signal,sys,tempfile,threading,time,traceback
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import core
from owner import Core,Sql,VER,NEEDS,seal
P=lambda *c:{"p":list(c)}
O={"name":"page","can":P("read","search","answer","approve")}; A={"name":"cli","can":P("read","search","write"),"session":"w1"}; B={**A,"session":"w2"}
ans=lambda n:{"name":n,"happens":n,"pros":"","cons":"","affects":"","improves":""}
def dec(q="q",pick="a"): return {"about":"d","today":"t","why":"w","question":q,"answers":[ans("a"),ans("b")],"pick":pick,"settles":["new-one/p"]}
def step(d=[],t="s"): return {"title":t,"depends_on":d}
def L(says="p",step="s2",**k): return {"says":says,"step":step,"check":{"does":"d","gives":"g"},**k}
def thing(state,uses=(),name="n"): return {"name":name,"label":"feature","about":"a","state":state,"uses":list(uses)}
C="contract/new-one/"; P1=C+"p"; M1=C+"m"
FULL={"title":"t","about":"a","why":"w","today":"t","build":"b","things/new-one":thing("new"),P1:L(),M1:L("m",step="s1",small=True),"steps/s1":step(),"steps/s2":step(["s1"]),"decisions/d":dec()}
def first(f): b=Core(Sql(f)); assert b.handle(A,{"v":VER,"id":"1","do":"write","project":"p","plan":"x","args":{"rev":0,"set":FULL}})["ok"]; return b
class T:
    def __init__(s): s.f=tempfile.mkdtemp()+"/x.db"; s.b=Core(Sql(s.f)); s.i=0
    def __call__(s,who,do,**a): s.i+=1; return s.b.handle(who,{"v":VER,"id":str(s.i),"do":do,"project":"p","plan":"x","args":a})
    def ok(s,*a,**k): r=s(*a,**k); assert r["ok"],r; return r
    def no(s,*a,**k): r=s(*a,**k); assert not r["ok"],("should be refused",a,k); return r["why"]
    def see(s): return s.ok(O,"read")["result"]
    def what(s,who): r=s(who,"todo")["result"]; return r[0]["what"] if r else []
    def start(s): s.ok(A,"write",rev=0,set=FULL); s.ok(A,"send",rev=1); return s
    def choose(s,c,saw=None): return s.ok(O,"say",on="decisions/d",choose=c,saw=saw or s.see()["marks"]["decisions/d"])
    def small(s): s.ok(O,"say",on="small",taken=True,saw=s.see()["marks"]["small"])
    def approve(s): s.ok(O,"approve",saw=s.see()["view"])
    def cant(s): s.no(O,"approve",saw=s.see()["view"])
    def approved(s): s.start(); s.choose("a"); s.small(); s.approve(); return s
    def built(s):
        for k in("s1","s2"): s.step(k); s.step(k,"accepted")
    def step(s,k,st="built",f="ok",**a): return getattr(s,f)(A,"report",rev=s.see()["rev"],step=k,state=st,text="x",**a)
    def kept(s): s.ok(A,"report",rev=s.see()["rev"],tried={"new-one/p":{"state":"kept","text":"x"},"new-one/m":{"state":"kept","text":"x"}}); s.ok(A,"report",rev=s.see()["rev"],noticed={})
def story():
    t=T(); assert "missing" in (t.ok(A,"write",rev=0,set={"title":"t","about":"a"}) and t.no(A,"send",rev=1))["says"]
    t=T().start(); assert t.what(O)==[{"choose":"d"},{"take":"small"}] and t.what(A)==[]
    t.choose("b"); t.ok(O,"say",on="steps/s1",words="smaller"); w=t.what(A); assert w[0]["words"]=="smaller" and w[1]["write it for"]=="b"
    t.no(A,"send",rev=1,handled=[{"n":1,"did":"done","how":"x"}]); t.ok(A,"write",rev=1,set={"steps/s1":step(t="small"),"decisions/d":dec(pick="b"),P1:L("for b")}); t.no(A,"send",rev=2)
    t.ok(A,"send",rev=2,handled=[{"n":1,"did":"done","how":"cut"}]); assert t.what(O)==[{"take":"small"}]; t.cant(); t.small(); assert t.what(O)==[{"approve":2,"handled":[1]}] and t.see()["lines"][0]["how"]=="cut"; t.approve()
    assert t.what(A)==[{"rev":3,"build":["s1"]}]; t.built(); assert "have another agent try" in t.what(A)[0]; t.kept(); assert t.see()["stage"]=="done" and t.what(A)==t.what(O)==[]
def choice_on_text_written_for_another():
    t=T(); t.ok(A,"write",rev=0,set=FULL); t.ok(A,"write",rev=1,set={"decisions/d":dec(pick="b")}); t.ok(A,"send",rev=2); t.choose("a"); t.small(); assert t.what(A)==[{"write it for":"a","decision":"d","now":"b","in":["new-one/p"]}]; t.cant()
def question_written_anew_or_put_back_is_asked_again():
    t=T().start(); t.choose("a"); t.ok(A,"write",rev=1,set={"decisions/d":dec("delete all?")}); t.ok(A,"send",rev=2); assert {"choose":"d"} in t.what(O); t.choose("a")
    t.ok(A,"write",rev=2,remove=["decisions/d"]); t.ok(A,"write",rev=3,set={"decisions/d":dec("delete all?")}); t.ok(A,"send",rev=4); assert {"choose":"d"} in t.what(O); assert t.see()["gone"][0]["you said"]=="a"
def old_screen_choice(): t=T().start(); s=t.see()["marks"]["decisions/d"]; t.ok(A,"write",rev=1,set={"decisions/d":dec("other")}); t.no(O,"say",on="decisions/d",choose="a",saw=s)
def words_on_what_was_taken_out(): t=T().start(); t.ok(A,"write",rev=1,set={P1:L(step="s1")},remove=["steps/s2"]); t.ok(O,"say",on="steps/s2",words="never delete the log"); assert t.what(A)[0]["words"]=="never delete the log"
def accepted_stays_and_a_changed_step_is_built_again():
    t=T().approved(); t.built(); t.kept(); assert t.see()["stage"]=="done"; t.ok(A,"write",rev=2,set={"steps/s2":step(["s1"],"other")}); t.no(A,"report",rev=2,step="s1",state="back",text="x"); t.ok(A,"send",rev=3); t.approve(); assert t.what(A)==[{"rev":4,"build":["s2"],"accepted":["s1"]}]; t.step("s2"); t.step("s2","accepted"); assert "have another agent try" in t.what(A)[0]
    t=T().approved(); t.built(); t.kept(); t.ok(A,"write",rev=2,set={"why":"z"}); t.ok(A,"send",rev=3); t.approve(); assert "have another agent try" in t.what(A)[0]
def step_is_reviewed_before_the_next():
    t=T().approved(); t.step("s2",f="no"); t.step("s1","accepted","no"); t.step("s1","back","no"); t.step("s1",change="https://example.com/1"); assert t.what(A)==[{"rev":2,"have another agent review":["s1"]}] and t.see()["told"][-1]["change"]=="https://example.com/1"; t.step("s2",f="no")
    t.step("s1","back"); assert t.what(A)==[{"rev":2,"build":["s1"]}] and t.what(O)==[] and t.see()["told"][-1]["state"]=="back"; t.step("s1","accepted","no"); t.step("s1"); t.step("s1","accepted"); assert t.what(A)==[{"rev":2,"build":["s2"],"accepted":["s1"]}]
def owner_writes_on_an_accepted_step():
    t=T().approved(); t.step("s1"); t.step("s1","accepted"); t.ok(O,"say",on="steps/s1",words="wrong, do it again"); t.ok(A,"send",rev=2,handled=[{"n":1,"did":"done","how":"will do"}]); t.approve(); assert t.what(A)==[{"rev":3,"have another agent review":["s1"]}]; t.step("s1","accepted")
    t.ok(A,"write",rev=3,set={"why":"z"}); t.ok(A,"send",rev=4); t.approve(); assert t.what(A)==[{"rev":5,"build":["s2"],"accepted":["s1"]}]
def accepted_and_then_found_wrong(): t=T().approved(); t.built(); t.kept(); t.step("s1","back"); assert t.see()["stage"]=="approved" and t.what(A)==[{"rev":2,"build":["s1"],"accepted":["s2"]}]; t.step("s1"); t.step("s1","accepted"); assert "have another agent try" in t.what(A)[0]
def another_window_goes_on(): t=T().approved(); t.step("s1"); t.step("s1","accepted"); t.ok(B,"take"); assert t.what(B)==[{"rev":2,"build":["s2"],"accepted":["s1"]}]; t.no(A,"report",rev=2,step="s2",state="built",text="x"); t.ok(B,"report",rev=2,step="s2",state="built",text="x")
def bug_is_kept():
    g={"seen":"Two users with one email","cause":"Capital letters","fix":"Compared in small letters"}; t=T().start(); t.no(A,"report",bug=g); t=T().approved(); t.built(); t.kept(); t.no(O,"report",bug=g); t.no(A,"report",bug={"seen":"x"}); t.ok(B,"report",bug=g,change="abc123"); r=t.see(); assert r["stage"]=="done" and r["told"][-1]["bug"]==g and r["told"][-1]["by"].endswith("w2") and t.what(O)==[]
def bug_is_found():
    t=T().approved(); t.built(); t.kept(); t.ok(B,"report",bug={"seen":"Two users with one email","cause":"Capital letters","fix":"Compared in small letters"}); x=t.ok(A,"search",words="capital letters")["result"]; assert [y["at"] for y in x]==["told/6"],x
def new_window_hears_and_takes(): t=T().approved(); assert t.what(B)==[{"with another window":"w1"}]; t.no(B,"report",rev=2,step="s1",state="built",text="x"); t.ok(B,"take"); assert t.what(A)==[{"with another window":"w2"}] and "build" in t.what(B)[0]
def answer_names():
    assert not T()(O,"todo",wait=10**400)["ok"] and not T()(A,"write",rev=0,set={"title":"t"*2_000_000,"about":"a"})["ok"]
    for n in(1,"",None,{}): d=dec(); d["answers"][0]["name"]=n; assert not T()(A,"write",rev=0,set={"title":"t","about":"a","decisions/d":d})["ok"]
def stuck_and_an_answer(): t=T().approved(); t.ok(A,"report",rev=2,step="s1",state="stuck",text="which key?"); assert t.what(O)[0]["words"]=="stuck: which key?" and t.what(A)==[{"rev":2,"waits for the owner":["s1"]}]; t.step("s1",f="no"); t.ok(O,"say",on="line/1",words="the old one"); assert t.what(A)[0]["words"]=="the old one" and t.what(A)[0]["about"]=="steps/s1"; t.ok(A,"send",rev=2,handled=[{"n":2,"did":"done","how":"used"}]); t.approve(); assert "s1" in t.what(A)[0]["build"]
def refusal_after_approval_is_told(): t=T().approved(); t.ok(O,"say",on="plan",words="also X"); t.no(A,"report",rev=2,step="s1",state="built",text="x"); t.ok(A,"send",rev=2,handled=[{"n":1,"did":"not","how":"no time"}]); assert "Not done, your line 1" in t.what(O)[0]["words"]; t.cant()
def old_check_falls(): t=T().approved(); t.built(); t.kept(); t.step("s1"); assert t.see()["stage"]=="approved" and t.what(A)==[{"rev":2,"have another agent review":["s1"],"accepted":["s2"]}]; t.step("s1","accepted"); assert "have another agent try" in t.what(A)[0]
def line_not_kept(): t=T().approved(); t.built(); t.ok(A,"report",rev=2,tried={"new-one/p":{"state":"not","text":"missing"}}); assert t.what(A)==[{"rev":2,"build":["s2"],"accepted":["s1"]}] and t.what(O)==[]
def same_choice_twice(): t=T().approved(); t.choose("a"); assert t.see()["stage"]=="approved"
def drop_is_final(): t=T().approved(); m=t(A,"todo")["mark"]; t.ok(O,"drop"); r=t(A,"todo",wait=2,mark=m); assert r["stages"]=={"x":"dropped"} and r["result"]==[]; assert "dropped" in t.no(A,"report",rev=2,step="s1",state="built",text="x")["says"]
def capabilities():
    t=T().start(); R={"name":"look","can":P("read")}; S={"name":"new","can":P("read","search")}; W={"name":"team","can":P("read","answer")}; K={"name":"boss","can":P("read","approve")}
    assert t.what(R)==[] and t.ok(R,"read") and t.ok(R,"list")["can"]==["read"]
    for who,do,a in((R,"search",{"words":"x"}),(S,"write",{"rev":1,"set":{"why":"x"}}),(S,"say",{"on":"plan","words":"x"}),(W,"approve",{"saw":"x"}),(W,"drop",{}),(A,"say",{"on":"plan","words":"x"}),(A,"approve",{"saw":"x"}),(A,"drop",{}),(O,"write",{"rev":1,"set":{"why":"x"}}),(O,"take",{}),(K,"say",{"on":"plan","words":"x"})): assert "may not" in t.no(who,do,**a)["says"]
    for can in(["read","write","approve"],["read","write","answer"],["read","all"]): assert t.no({"name":"z","can":{"p":can},"session":"w"},"read")["field"] in("can","args/can/1")
    for do in("take","todo"): assert t.no({"name":"z","can":P("read","write")},do)["field"]=="connection"
    assert t.what(W)==[{"choose":"d"},{"take":"small"}] and t.what(K)==[]; m=t.see()["marks"]; t.ok(W,"say",on="decisions/d",choose="a",saw=m["decisions/d"]); t.ok(W,"say",on="small",taken=True,saw=m["small"])
    assert t.what(W)==[] and t.what(K)==[{"approve":1,"handled":[]}]; assert t.see()["chosen"]["d"]["by"]=="team"; t.ok(K,"approve",saw=t.see()["view"]); a=t.see()["approved"]; assert a["by"]=="boss" and a["at"]>1.7e9 and t.see()["chosen"]["d"]["at"]>1.7e9 and "build" in t.what(A)[0]
class World(T):      # several plans in one project
    def ask(s,who,do,pl=None,**a): s.i+=1; return s.b.handle(who,{"v":VER,"id":str(s.i),"do":do,"project":"p",**({"plan":pl} if pl else {}),"args":a})
    def sure(s,*x,**k): r=s.ask(*x,**k); assert r["ok"],(x,k,r["why"]); return r
    def of(s,pl): return s.sure(O,"read",pl)["result"]
    def approves(s,pl):
        v=s.of(pl)
        if v["plan"].get("decisions"): s.sure(O,"say",pl,on="decisions/d",choose="a",saw=v["marks"]["decisions/d"])
        s.sure(O,"say",pl,on="small",taken=True,saw=v["marks"]["small"]); s.sure(O,"approve",pl,saw=s.of(pl)["view"]); return s.of(pl)["rev"]
    def text(s,**x): return {"title":"t","about":"a","why":"w","today":"t","build":"b","steps/s1":{**step(),"checks":[{"does":"d","gives":"g"}]},"things/base":thing("there"),"contract/base/b":L("b","s1",already=True),**{k.replace("_","/").replace("~","-"):v for k,v in x.items()}}
    def plan(s,pl,**x): s.sure(A,"write",pl,rev=0,set=s.text(**x)); s.sure(A,"send",pl,rev=1); return s.approves(pl)
    def build(s,pl):
        v=s.of(pl)
        if v["reports"].get("steps/s1")!="accepted": [s.sure(A,"report",pl,rev=v["rev"],step="s1",state=st,text="x") for st in("built","accepted")]
        s.sure(A,"report",pl,rev=v["rev"],tried={x["key"]:{"state":"kept","text":"x"} for x in v["plan"]["contract"]}); s.sure(A,"report",pl,rev=v["rev"],noticed={}); assert s.of(pl)["stage"]=="done"
    def again(s,pl): n=s.sure(O,"say",pl,on="plan",words="thanks")["n"]; s.sure(A,"send",pl,rev=s.of(pl)["rev"],handled=[{"n":n,"did":"done","how":"ok"}]); return s.approves(pl)
    def know(s): return s.sure(A,"things")["result"]
    def line(s,k): t,l=k.split("/"); return s.sure(A,"things",thing=t)["result"]["contract"].get(l) if t=="project" or t in s.know() else None
def things():
    w=World(); assert w.know()=={} and w.sure(A,"things")["project"]=={}; w.sure(A,"write","x",rev=0,set=w.text(things_user=thing("there"),things_mail=thing("changes",["user"]),things_order=thing("new",["user","mail"]),contract_order_a=L("one at a time",step="s1"))); w.sure(A,"send","x",rev=1); assert w.know()=={}      # nothing before the approval
    w.approves("x"); k=w.know(); assert {x:y["state"] for x,y in k.items()}=={"base":"there","user":"there","mail":"changing","order":"planned"} and k["user"]["used_by"]==["mail","order"] and k["order"]["open"]==["x"] and k["user"]["open"]==[]; assert w.line("order/a")["state"]=="planned" and w.line("base/b")["state"]=="there"
    w.build("x"); k=w.know(); assert k["order"]["state"]==k["mail"]["state"]=="there" and k["order"]["plans"]==["x"] and k["order"]["open"]==[]; assert w.line("order/a")=={"says":"one at a time","check":{"does":"d","gives":"g"},"plan":"x","state":"there","open":[]}
    w.sure(O,"say","x",on="plan",words="more"); assert w.know()["order"]["state"]=="there"      # opened again, and what was built is still there
    w.plan("y",things_mail=thing("goes"),things_user=thing("changes",name="person"),contract_user_u=L("u",step="s1")); w.build("y"); k=w.know(); assert "mail" not in k and k["user"]["name"]=="person" and k["user"]["plans"]==["y"] and k["user"]["used_by"]==["order"]
    w.plan("z",things_late=thing("new"),contract_project_all=L("all",step="s1")); assert w.know()["late"]["state"]=="planned" and w.sure(A,"things")["project"]["all"]["open"]==["z"]; w.sure(O,"drop","z"); assert "late" not in w.know() and w.sure(A,"things")["project"]=={}; w.sure(O,"drop","y"); assert "mail" not in w.know() and w.line("user/u")["state"]=="there"      # dropped: what was only planned is gone, what is built stays
    assert not w.ask(A,"things",thing="nope")["ok"] and w.ask({"name":"look","can":P("read")},"things")["ok"]
def the_answer_goes_into_the_contract():
    w=World(); D={**dec(),"question":"How long is a book kept?","answers":[{**ans("a"),"happens":"Seven days"},{**ans("b"),"happens":"Until they come"}],"settles":["reserve/kept"]}; K=lambda t,**k: L(t,"s1",**k); Q="contract/reserve/kept"
    q=lambda pl: w.sure(O,"approve",pl,saw=w.of(pl)["view"])
    w.sure(A,"write","r",rev=0,set=w.text(things_reserve=thing("new"),contract_reserve_kept=K("A book is kept for seven days"),decisions_d=D)); assert w.sure(A,"send","r",rev=1)["new"]==["base/b","reserve/kept"]; m=w.of("r")["marks"]["decisions/d"]; w.sure(O,"say","r",on="decisions/d",choose="b",saw=m); assert not w.ask(O,"approve","r",saw=w.of("r")["view"])["ok"]
    w.sure(A,"write","r",rev=1,set={"decisions/d":{**D,"pick":"b"}}); x=w.ask(A,"send","r",rev=2); assert "reserve/kept says the same as before" in x["why"]["says"] and w.sure(A,"todo")["result"][0]["what"][0]=={"write it for":"b","decision":"d","now":"a","in":["reserve/kept"]}      # the answer has to be in the contract
    w.sure(A,"write","r",rev=2,set={Q:K("A book is kept until they come")}); w.sure(A,"send","r",rev=3); q("r"); w.build("r"); assert w.line("reserve/kept")["says"]=="A book is kept until they come"
def nothing_changes_quietly():
    w=World(); K=lambda t,**k: L(t,"s1",**k); Q="contract/reserve/kept"; w.plan("r",things_reserve=thing("new"),contract_reserve_kept=K("until they come"),contract_project_all=K("nobody sees a phone number")); w.build("r")
    c=w.text(things_reserve=thing("there"),contract_reserve_kept=K("a month",already=True)); w.sure(A,"write","s",rev=0,set=c); r=w.sure(A,"send","s",rev=1); assert r["changes"]==["reserve/kept"] and w.of("s")["today"]["reserve/kept"]["says"]=="until they come" and w.of("s")["holds"]["project/all"]["says"]=="nobody sees a phone number"; v=w.of("s")["view"]      # whatever the agent says, the owner sees both
    w.plan("q",things_reserve=thing("changes"),contract_reserve_kept=K("a day")); w.build("q"); assert w.of("s")["today"]["reserve/kept"]["says"]=="a day" and not w.ask(O,"approve","s",saw=v)["ok"]; w.sure(O,"drop","s"); assert w.line("reserve/kept")["says"]=="a day"
    S=lambda d: K("How long",setting={"name":"DAYS","type":"n","default":d}); w.plan("t",contract_reserve_days=S("7"),things_reserve=thing("there")); w.build("t"); assert w.know()["reserve"]["plans"]==["r","q","t"]; w.sure(A,"write","u",rev=0,set=w.text(contract_reserve_days=S("0"),things_reserve=thing("there"))); assert w.sure(A,"send","u",rev=1)["changes"]==["reserve/days"] and w.of("u")["today"]["reserve/days"]["setting"]["default"]=="7"      # a setting too
    w.sure(O,"drop","u"); w.sure(A,"write","v",rev=0,set=w.text(contract_reserve_kep=K("-",ends=True),things_reserve=thing("there"))); assert "isn't in the contract" in w.ask(A,"send","v",rev=1)["why"]["says"]
    w.sure(A,"write","v",rev=1,set={"things/reserve":thing("goes")},remove=["contract/reserve/kep"]); x=w.ask(A,"send","v",rev=2)["why"]["says"]; assert "reserve/kept is in its contract" in x and "reserve/days" in x; w.sure(A,"write","v",rev=2,set={Q:K("-",ends=True),"contract/reserve/days":K("-",ends=True)}); assert w.sure(A,"send","v",rev=3)["ends"]==["reserve/kept","reserve/days"]; w.approves("v"); w.build("v"); assert "reserve" not in w.know() and not w.b.s.get("project","p","")[1]["contract"].get("reserve/kept")
    r=w.of("r")["rev"]; w.sure(A,"write","r",rev=r,remove=["contract/project/all"]); assert w.of("r")["gone"]==[{"line":"project/all","was":"nobody sees a phone number"}] and w.of("r")["holds"]["project/all"]["says"]=="nobody sees a phone number"; w.sure(A,"send","r",rev=r+1); assert {"take":"small"} in [x for q in w.sure(O,"todo")["result"] if q["plan"]=="r" for x in q["what"]]; w.sure(O,"drop","r"); assert w.line("project/all")      # left out, and still agreed
def two_plans_on_one_line():
    w=World(); X=lambda t: dict(things_k=thing("new"),contract_k_l=L(t,"s1"))
    w.plan("a",**X("one")); w.plan("b",**X("two")); assert w.line("k/l")["open"]==["a","b"]; w.sure(A,"write","c",rev=0,set=w.text(**X("three"))); w.sure(A,"send","c",rev=1); v=w.of("c"); w.build("a"); assert not w.ask(O,"approve","c",saw=v["view"])["ok"] and w.of("c")["today"]["k/l"]["says"]=="one"; w.approves("c")      # they see it now
    r=w.of("b")["rev"]; assert w.of("b")["outdated"]==["k/l says now: one"] and w.ask(A,"report","b",rev=r,step="s1",state="built",text="x")["why"]["says"]=="k/l says now: one"; w.sure(A,"send","b",rev=r); w.approves("b"); w.build("b"); assert w.line("k/l")["says"]=="two" and w.of("c")["stage"]=="writing"
    z=World(); z.plan("a",**X("one")); z.plan("b",**X("two")); r=z.of("b")["rev"]; [z.sure(A,"report","b",rev=r,step="s1",state=q,text="x") for q in("built","accepted")]; z.sure(A,"report","b",rev=r,tried={"base/b":{"state":"kept","text":"x"},"k/l":{"state":"kept","text":"x"}}); z.build("a"); assert not z.ask(A,"report","b",rev=r,noticed={})["ok"] and z.line("k/l")["says"]=="one"      # also not with the last report
    y=World(); y.plan("a",things_mail=thing("new")); y.build("a"); y.plan("b",things_mail=thing("there"),contract_mail_x=L("x","s1")); y.plan("c",things_mail=thing("goes")); y.build("c"); assert y.of("b")["outdated"]==["mail is gone"]
    y.plan("d",things_base=thing("there"),contract_base_b=L("b2","s1")); y.build("d"); y.plan("e",contract_base_b=L("b2","s1",already=True)); y.plan("f",contract_base_b=L("b3","s1")); y.build("f"); assert y.of("e")["outdated"]==["base/b says now: b3"]      # also a line that only has to keep holding
def a_changed_line_is_built_again():
    t=T().approved(); t.built(); t.ok(O,"say",on=P1,words="is it so?"); t.ok(A,"send",rev=2,handled=[{"n":1,"did":"done","how":"yes"}]); t.approve(); r=t.see()["reports"]; assert r["steps/s1"]=="accepted" and r["steps/s2"]=="built"      # the owner wrote on its line
    t=T().approved(); t.step("s1"); t.step("s1","accepted"); t.step("s2"); t.ok(A,"write",rev=2,set={P1:L("p more")}); t.ok(A,"send",rev=3); t.approve(); r=t.see()["reports"]; assert r.get("steps/s1")=="accepted" and "steps/s2" not in r,r
def an_old_plan_doesnt_win():
    w=World(); w.plan("a",things_mail=thing("new"),contract_mail_x=L("old","s1")); w.build("a"); w.plan("b",things_mail=thing("changes",name="post"),contract_mail_x=L("newer","s1")); w.build("b"); assert w.of("a")["stage"]=="done"; rev=w.of("a")["rev"]
    w.sure(A,"report","a",rev=rev,step="s1",state="back",text="x"); assert w.of("a")["stage"]=="writing" and w.sure(A,"todo")["result"][0]["what"]==[{"write and send":rev,"because":["mail/x says now: newer"]}] and not w.ask(A,"report","a",rev=rev,step="s1",state="built",text="x")["ok"]      # it isn't built on a contract that isn't there any more
    assert w.sure(A,"send","a",rev=rev)["changes"]==["mail/x"]; w.sure(A,"write","a",rev=rev,set={"contract/mail/x":L("newer","s1")}); assert "changes" not in w.sure(A,"send","a",rev=rev+1); w.approves("a"); w.build("a"); assert w.line("mail/x")["says"]=="newer" and w.know()["mail"]["name"]=="post"
    w.plan("c",things_mail=thing("goes"),contract_mail_x=L("-","s1",ends=True)); assert w.line("mail/x")["says"]=="newer" and w.line("mail/x")["open"]==["c"]; w.build("c"); assert "mail" not in w.know() and w.of("b")["stage"]=="done"; w.again("c"); w.build("c"); w.sure(O,"drop","c"); assert "mail" not in w.know()
    w.plan("d",things_k=thing("new")); w.plan("e",things_k=thing("changes")); k=w.know()["k"]; assert k["state"]=="planned" and k["open"]==["d","e"]
def what_was_ended_stays_ended():
    w=World(); w.plan("old",things_base=thing("there")); w.build("old"); w.plan("e",contract_base_b=L("b","s1",already=True)); w.plan("f",contract_base_b=L("-","s1",ends=True)); w.build("f"); assert w.of("e")["outdated"]==["base/b isn't in the contract any more"] and w.of("e")["stage"]=="writing"
    w.plan("a",things_m=thing("new"),contract_base_b=L("x","s1")); w.build("a"); w.plan("g",contract_base_b=L("-","s1",ends=True)); w.build("g"); w.sure(A,"report","a",rev=w.of("a")["rev"],step="s1",state="back",text="x"); assert w.of("a")["stage"]=="writing"
    w.plan("h",contract_base_c=L("c","s1")); w.build("h"); c={**L("c","s1"),"check":{"does":"other","gives":"g"}}; w.sure(A,"write","i",rev=0,set=w.text(contract_base_c=c,contract_base_b=L("b","s1"))); assert w.sure(A,"send","i",rev=1)["changes"]==["base/c"]      # another example is a change too
    w.sure(A,"write","j",rev=0,set=w.text(contract_base_b=L("b","s1"))); w.sure(A,"send","j",rev=1); w.sure(O,"say","j",on="small",taken=True,saw=w.of("j")["marks"]["small"]) if 0 else None; v=w.of("j")["view"]; w.approves("i"); w.build("i"); assert not w.ask(O,"approve","j",saw=v)["ok"]      # what else holds is on the screen too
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
    t.ok(A,"report",rev=2,step="s1",state="back",text="x"); t.built(); t.ok(A,"report",rev=2,noticed={"new-one/order":X("The list is sorted by name now")}); assert t.what(O)==[]; assert "other words" in t.no(A,"report",rev=2,noticed={"new-one/order":X("By date")})["says"]; t.no(A,"report",rev=2,noticed={"mail/x":X("x")})      # not asked twice
    t=T().approved(); t.built(); t.ok(A,"report",rev=2,noticed={"new-one/date":X("It asks for a date")}); t.ok(A,"report",rev=2,tried={"new-one/p":{"state":"kept","text":"x"},"new-one/m":{"state":"kept","text":"x"}}); t.ok(O,"say",on="line/1",words="take that out"); assert t.ok(A,"things")["result"]["new-one"]["state"]=="planned"; assert t.see()["stage"]=="with the owner" and t.what(A)[0]["about"]=="contract/new-one/date"
def a_line_has_an_example():
    t=T(); x=L(); del x["check"]; t.ok(A,"write",rev=0,set={**FULL,P1:x}); assert "check" in t.no(A,"send",rev=1)["says"]; t.ok(A,"write",rev=1,set={P1:{**x,"no_check":"only a person can see it"}}); t.no(A,"write",rev=2,set={P1:{**x,"no_check":" "}}); t.ok(A,"send",rev=2)
def the_plan_hangs_together():
    t=T(); t.ok(A,"write",rev=0,set=FULL); r=1
    for q,w in(({"steps/s3":step()},"step s3 keeps no line"),({P1:L(step="s9")},"kept by s9"),({"contract/mail/x":L()},"is about mail"),({"decisions/d":{**dec(),"settles":["new-one/zz"]}},"settles new-one/zz")):
        t.ok(A,"write",rev=r,set=q); assert w in t.no(A,"send",rev=r+1)["says"],w; t.ok(A,"write",rev=r+1,set={P1:L(),"decisions/d":dec()},remove=[k for k in q if k not in FULL] or ["assumes"] if not all(k in FULL for k in q) else ["build"]) if 0 else None
        back={k:FULL[k] for k in q if k in FULL}; gone=[k for k in q if k not in FULL]; t.ok(A,"write",rev=r+1,**({"set":back} if back else {}),**({"remove":gone} if gone else {})); r+=2
    t.ok(A,"write",rev=r,set={"steps/s3":{**step(),"checks":[{"does":"d","gives":"g"}]}}); t.ok(A,"send",rev=r+1)
def nothing_alone_nothing_to_take():
    t=T(); t.ok(A,"write",rev=0,set={**FULL,M1:L("m",step="s1")}); t.ok(A,"send",rev=1); assert t.what(O)==[{"choose":"d"}]; t.choose("a"); assert t.what(O)==[{"approve":1,"handled":[]}]; t.approve()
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
    t=T().approved(); t.ok(A,"write",rev=2,set={C+"q":L("easy",step="s2"),"steps/s2":step(t="delete all"),"decisions/d":{**dec(),"settles":["new-one/q"]}},remove=[P1]); t.ok(A,"send",rev=3); r=t.see(); assert r["gone"]==[{"line":"new-one/p","was":"p"}] and {"take":"small"} in t.what(O) and r["changed"]==["contract/new-one/p","contract/new-one/q","decisions/d","steps/s2"]; t.cant()
def taken_out_small_and_rewritten_question_show():
    t=T().start(); t.choose("b"); t.ok(A,"write",rev=1,set={"decisions/d":dec("new")}); t.ok(A,"write",rev=2,remove=["decisions/d",M1],set={P1:L(step="s2"),"steps/s1":{**step(),"checks":[{"does":"d","gives":"g"}]}}); assert t.see()["gone"]==[{"was":"q","you said":"b"},{"line":"new-one/m","was":"m"}]; t.ok(A,"send",rev=3); t.small(); assert t.see()["gone"]==[]; t.approve()
def answer_of_the_agent_is_announced():
    t=T().start(); t.choose("a"); t.small(); t.ok(O,"say",on="plan",words="does it delete files?"); t.ok(A,"send",rev=1,handled=[{"n":1,"did":"done","how":"yes, all"}]); assert t.what(O)==[{"approve":1,"handled":[1]}]; t.approve(); t.ok(O,"say",on="plan",words="ok"); t.ok(A,"send",rev=2,handled=[{"n":2,"did":"done","how":"-"}]); assert t.what(O)==[{"approve":2,"handled":[2]}]
def answer_that_came_after_the_screen():
    t=T().start(); t.choose("a"); t.small(); t.ok(O,"say",on="plan",words="deletes files?"); v=t.see()["view"]; t.ok(A,"send",rev=1,handled=[{"n":1,"did":"done","how":"yes, all"}]); t.no(O,"approve",saw=v); t.approve()
def wait_hears_a_quick_change():
    t=T().start(); m=t(O,"todo")["mark"]; t.ok(A,"write",rev=1,set={"decisions/d":dec("new")}); t.ok(A,"send",rev=2); s=time.time(); t(O,"todo",wait=3,mark=m); assert time.time()-s<1
def new_reason_doesnt_ask_again():
    t=T().start(); t.choose("b"); t.ok(A,"write",rev=1,set={"decisions/d":{**dec(pick="b"),"because":"you said","unless":"x"},P1:L("for b")}); t.ok(A,"send",rev=2); assert t.what(O)==[{"take":"small"}]
def late_report_is_refused():
    t=T().approved(); t.ok(O,"say",on="plan",words="new key"); t.ok(A,"send",rev=2,handled=[{"n":1,"did":"done","how":"ok"}]); t.approve(); t.no(A,"report",rev=2,step="s1",state="built",text="old key"); assert t.see()["approved"]["answers"]=={"d":"a"}
def extensions():
    t=T().start(); v=t.see()["view"]; e={"when_offline":"continue","deep":{"n":[1]}}; t.ok(A,"write",rev=1,set={"extensions/claude-plugin":e,"extensions/other":{"x":1}}); t.ok(A,"send",rev=2); assert t.see()["plan"]["extensions"]["claude-plugin"]==e; t.choose("a"); t.small(); t.ok(A,"write",rev=2,set={"extensions/other":{"x":1,"y":0}}); t.ok(A,"send",rev=3); assert t.what(O)==[{"take":"small"}]; t.ok(A,"write",rev=3,set={"extensions/other":{"x":1}}); t.ok(A,"send",rev=4)
    t.choose("a"); t.small(); t.no(O,"approve",saw=v); t.approve(); assert t.see()["approved"]["plan"]["extensions"]["other"]=={"x":1}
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
    t=T().start(); t.b.s.c.execute("insert into r select kind,project,'bad',1,'{broken',at from r where plan='x' and n=1"); r=t.ok(O,"list"); assert r["unreadable"]==["bad"] and r["result"][0]["plan"]=="x" and t.what(O) and t.b.handle(O,{"v":VER,"id":"b","do":"read","project":"p","plan":"bad"})["why"]["says"]=="it can't be read"
def one_of_a_wrong_shape():
    t=T().start()
    for i,x in enumerate(('{}','[]','{"plan":{"v":"0.9","id":"b"}}','{"plan":{"v":"0.9","id":"b"},"rev":0,"state":"writing","lines":[],"gone":[],"chosen":{},"small_taken":null,"approved":null,"reports":{},"told":[]}','{"plan":{"v":"9.9","id":"b"},"chosen":{},"approved":null}','"x"')): t.b.s.c.execute("insert into r select kind,project,?,1,?,at from r where plan='x' and n=1",("bad%d"%i,x))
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
    S=lambda z,**k: L("How long somebody stays signed in",setting=z,**k); K=C+"hours"; t=T().start(); s={"name":"SESSION_HOURS","type":"a number of hours","default":"24"}; t.choose("a"); t.small(); t.ok(A,"write",rev=1,set={K:S(s)}); t.ok(A,"send",rev=2); assert t.what(O)==[{"take":"small"}]; t.cant(); t.small(); t.approve(); assert t.see()["approved"]["plan"]["contract"][-1]["setting"]["default"]=="24"
    t.ok(A,"write",rev=3,remove=[K]); assert t.see()["gone"]==[{"line":"new-one/hours","was":S(s)["says"]}]; t.ok(A,"write",rev=4,set={C+"db":S({"name":"DB_PASSWORD","type":"text","secret":True})})
    for x in({"name":"DB_PASSWORD","default":"hunter2"},{"name":"PAY","secret":True,"default":"hunter2"},{"name":"stripe_api_key","default":"hunter2"},{"name":"STRIPE_KEY","value":"hunter2"},{"name":"SMTP_PASS","default":"hunter2"},{"name":"X","secret":True,"value":"hunter2"},{"name":"DB_PASSWORD","default":"1234"},{"name":"STORE","default":"mysql://root:hunter2@host/db"},{"name":"MAILBOX","password":"hunter2"},{"name":"STORE","value":"mysql://root:hunter2@h/db"},{"name":"SMTP_PW","default":"hunter2"},{"name":"DOOR_PIN","default":"1234"},{"name":"AI","default":"sk-proj-hunter2"},{"name":"X","default":["hunter2"]},{"name":"X","type":["hunter2"]}): r=t.no(A,"write",rev=5,set={C+"x":S({"type":"text",**x})}); assert "hunter2" not in str(r) and r["field"].startswith(C+"x"),r
    t.ok(A,"write",rev=5,set={C+"limit":S({"name":"MAX_TOKENS","type":"a number","default":"unlimited","secret":False}),C+"show":S({"name":"SHOW_PASSWORD","type":"yes or no","default":"no","secret":False})})
def order_of_fields_doesnt_matter():
    t=T().start(); t.choose("a"); t.small(); m=t.see()["marks"]; t.ok(A,"write",rev=1,set={"decisions/d":dict(reversed(dec().items())),M1:dict(reversed(L("m",step="s1",small=True).items()))}); assert t.see()["marks"]==m; t.ok(A,"send",rev=2); assert t.what(O)==[{"approve":2,"handled":[]}],t.what(O)
def guide():
    t=T(); g=t.b.handle({**A,"session":""},{"v":VER,"id":"1","do":"guide"}); assert g["ok"] and all(f'"{k}' in g["text"] for k in("title","decisions/<key>","contract/<thing>/<line>","build")) and '"extensions' not in g["text"]
    assert t.b.handle(t.b.owner,{"v":VER,"id":"1","do":"guide"})["ok"] and not Core.handle(t.b,{"key":"nobody"},{"v":VER,"id":"1","do":"guide"})["ok"]
    r=t.no(A,"write",rev=0,set={"title":5,"about":"a","steps/s1":{"depends_on":[]},"decisions/d":{**dec(),"answers":[]}}); assert all(x in r["says"] for x in("title:","steps/s1:","decisions/d/answers:")),r
    w=t.ok(A,"write",rev=0,set=FULL)["words"]; assert w==23,w; assert t.ok(A,"send",rev=1)["stage"]=="with the owner"
def depth_and_numbers():
    d=x={}
    for _ in range(40): x["a"]={}; x=x["a"]
    for v in(d,2**60): assert not T()(A,"write",rev=0,set={"title":"t","about":"a","new":v})["ok"]
def another_version(): r=T().b.handle(O,{"v":"0.1","id":"1","do":"list"}); assert r["why"]["field"]=="v" and VER in r["why"]["says"] and "0.1" in r["why"]["says"]
def bell_and_trace_that_break():
    def boom(*a,**k): raise OSError
    c=Core(Sql(tempfile.mkdtemp()+"/x.db"),boom,boom); assert c.handle(A,{"v":VER,"id":"1","do":"write","project":"p","plan":"x","args":{"rev":0,"set":{"title":"t","about":"a"}}})["ok"]
def misclick():
    t=T().approved(); t.choose("b"); t.choose("a"); assert t.what(A)==[] and "approve" in t.what(O)[0]; t.approve()
def approved_one_is_kept_and_no_early_compare():
    t=T().approved(); t.no(A,"report",rev=2,tried={"new-one/p":{"state":"kept","text":"x"}}); t.ok(A,"write",rev=2,set={"why":"z"}); r=t.see(); assert r["approved"]["plan"]["why"]=="w" and r["changed"]==["why"]
def plans_that_dont_hold_together():
    t=T(); t.ok(A,"write",rev=0,set=FULL); t.no(A,"write",rev=1,set={"steps/s1":step(["s2"])}); t.ok(A,"write",rev=1,remove=["steps/s2"]); assert "s2" in t.no(A,"send",rev=2)["says"]
def malformed():
    t=T().start(); q={"v":VER,"id":"q","project":"p"}; bad=[None,[],"x",{},{"id":1},{**q,"do":"fly"},{**q,"do":"read"},{"v":VER,"id":"q","do":"read","plan":"x"},{**q,"do":"read","plan":"nope"},{**q,"v":"9","do":"list"},{**q,"id":"\ud800","do":"list"},{**q,"project":"\ud800","do":"list"},{**q,"do":"write","plan":"y","args":{"rev":0,"set":{"title":float("nan")}}}]; deep=x={}
    for _ in range(5000): x["a"]={}; x=x["a"]
    bad.append({**q,"do":"write","plan":"y","args":{"rev":0,"set":{"title":"t","about":"a","deep":deep}}})
    for do in NEEDS:
        for a in({"rev":"1"},{"set":3},{"zz":1},{"on":"decisions/zz","choose":"a","saw":"x"},{"on":"line/99","taken":True},{"on":"small","taken":True},{"rev":1,"handled":[{"n":99,"did":"done","how":"x"}]},{"rev":1},{"rev":1,"set":{"steps":[]}},{"rev":1,"set":{"steps/s1":None}},{"rev":1,"set":{"":1}},{"rev":1,"set":{"steps/A b":step()}},{"rev":1,"set":{"decisions/e":{}}},{"rev":1,"remove":["title"]},{"on":"","words":"x"},{"on":"//","words":"x"}): bad.append({**q,"id":"b%d"%len(bad),"do":do,"plan":"x","args":a})
    for a in bad:
        for w in(O,A): r=t.b.handle(w,a); json.dumps(r).encode(); assert r["ok"] or set(r["why"])=={"field","says","instead"}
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
        if callable(f) and getattr(f,"__module__","")=="__main__" and k not in("T","many","talk","dec","step","ans","thing","L","X","first","World"):
            try: f(); print("ok  ",k)
            except Exception as e: n+=1; print("BROKE",k,repr(e)[:300],[x.lineno for x in traceback.extract_tb(e.__traceback__)][:3])
    print("PASS" if not n else f"{n} broke")
