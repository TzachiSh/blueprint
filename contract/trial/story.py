"""One short story through 0.7, then every place where an earlier draft broke. Only through `handle`."""
import json,multiprocessing as mp,os,signal,sys,tempfile,threading,time,traceback
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from brain import Brain,Sql,VER,NEEDS
P=lambda *c:{"p":list(c)}
O={"name":"page","can":P("read","search","answer","approve")}; A={"name":"cli","can":P("read","search","write"),"session":"w1"}; B={**A,"session":"w2"}
ans=lambda n:{"name":n,"happens":n,"pros":"","cons":"","affects":"","improves":""}
def dec(q="q",pick="a"): return {"about":"d","today":"t","why":"w","question":q,"answers":[ans("a"),ans("b")],"pick":pick}
def step(d=[],t="s"): return {"title":t,"gets":"g","gives":"v","fails":"f","depends_on":d,"checks":[{"does":"d","gives":"g"}]}
FULL={"title":"t","about":"a","why":"w","today":"t","build":"b","contract/c":{"name":"c","gets":"g","gives":"v","fails":"f"},"steps/s1":step(),"steps/s2":step(["s1"]),"promises/p":{"about":"p","step":"s2"},"decisions/d":dec(),"small/m":{"about":"m"}}
def first(f): b=Brain(Sql(f)); assert b.handle(A,{"v":VER,"id":"1","do":"write","project":"p","plan":"x","args":{"rev":0,"set":FULL}})["ok"]; return b
class T:
    def __init__(s): s.f=tempfile.mkdtemp()+"/x.db"; s.b=Brain(Sql(s.f)); s.i=0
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
        for k in("s1","s2"): s.ok(A,"report",rev=s.see()["rev"],step=k,state="built",text="x")
    def kept(s): s.ok(A,"report",rev=s.see()["rev"],promise="p",state="kept",text="x")
def story():
    t=T(); assert "missing" in (t.ok(A,"write",rev=0,set={"title":"t","about":"a"}) and t.no(A,"send",rev=1))["says"]
    t=T().start(); assert t.what(O)==[{"choose":"d"},{"take":"small"}] and t.what(A)==[]
    t.choose("b"); t.ok(O,"say",on="steps/s1",words="smaller"); w=t.what(A); assert w[0]["words"]=="smaller" and w[1]["write it for"]=="b"
    t.no(A,"send",rev=1,handled=[{"n":1,"did":"done","how":"x"}]); t.ok(A,"write",rev=1,set={"steps/s1":step(t="small"),"decisions/d":dec(pick="b")}); t.no(A,"send",rev=2)
    t.ok(A,"send",rev=2,handled=[{"n":1,"did":"done","how":"cut"}]); assert t.what(O)==[{"take":"small"}]; t.cant(); t.small(); assert t.what(O)==[{"approve":2,"answers":[1]}] and t.see()["lines"][0]["how"]=="cut"; t.approve()
    assert t.what(A)[0]["build"]==["s1","s2"]; t.built(); assert "have a clean agent compare the code with" in t.what(A)[0]; t.kept(); assert t.see()["place"]=="done" and t.what(A)==t.what(O)==[]
def choice_on_text_written_for_another():
    t=T(); t.ok(A,"write",rev=0,set=FULL); t.ok(A,"write",rev=1,set={"decisions/d":dec(pick="b")}); t.ok(A,"send",rev=2); t.choose("a"); t.small(); assert t.what(A)==[{"write it for":"a","decision":"d","now":"b"}]; t.cant()
def question_written_anew_or_put_back_is_asked_again():
    t=T().start(); t.choose("a"); t.ok(A,"write",rev=1,set={"decisions/d":dec("delete all?")}); t.ok(A,"send",rev=2); assert {"choose":"d"} in t.what(O); t.choose("a")
    t.ok(A,"write",rev=2,remove=["decisions/d"]); t.ok(A,"write",rev=3,set={"decisions/d":dec("delete all?")}); t.ok(A,"send",rev=4); assert {"choose":"d"} in t.what(O); assert t.see()["gone"][0]["you said"]=="a"
def old_screen_choice(): t=T().start(); s=t.see()["marks"]["decisions/d"]; t.ok(A,"write",rev=1,set={"decisions/d":dec("other")}); t.no(O,"say",on="decisions/d",choose="a",saw=s)
def words_on_what_was_taken_out(): t=T().start(); t.ok(A,"write",rev=1,set={"promises/p":{"about":"p","step":"s1"}},remove=["steps/s2"]); t.ok(O,"say",on="steps/s2",words="never delete the log"); assert t.what(A)[0]["words"]=="never delete the log"
def reports_fall_on_every_approval():
    t=T().approved(); t.built(); t.kept(); t.ok(A,"write",rev=2,set={"contract/c":{"name":"c","gets":"other","gives":"v","fails":"f"}}); t.ok(A,"send",rev=3); t.approve(); assert t.what(A)[0]["build"]==["s1","s2"]
def new_window_hears_and_takes(): t=T().approved(); assert t.what(B)==[{"with another window":"w1"}]; t.no(B,"report",rev=2,step="s1",state="built",text="x"); t.ok(B,"take"); assert t.what(A)==[{"with another window":"w2"}] and "build" in t.what(B)[0]
def answer_names():
    assert not T()(O,"todo",wait=10**400)["ok"] and not T()(A,"write",rev=0,set={"title":"t"*2_000_000,"about":"a"})["ok"]
    for n in(1,"",None,{}): d=dec(); d["answers"][0]["name"]=n; assert not T()(A,"write",rev=0,set={"title":"t","about":"a","decisions/d":d})["ok"]
def stuck_and_an_answer(): t=T().approved(); t.ok(A,"report",rev=2,step="s1",state="stuck",text="which key?"); assert t.what(O)[0]["words"]=="stuck: which key?"; t.ok(O,"say",on="line/1",words="the old one"); assert t.what(A)[0]["words"]=="the old one"; t.ok(A,"send",rev=2,handled=[{"n":2,"did":"done","how":"used"}]); t.approve(); assert "s1" in t.what(A)[0]["build"]
def otherwise_waits_for_the_owner(): t=T().approved(); t.ok(A,"report",rev=2,step="s1",state="otherwise",text="did Y"); t.built(); t.kept(); assert t.see()["place"]=="approved"; t.ok(O,"say",on="line/1",taken=True); assert t.see()["place"]=="done"
def refusal_after_approval_is_told(): t=T().approved(); t.ok(O,"say",on="plan",words="also X"); t.no(A,"report",rev=2,step="s1",state="built",text="x"); t.ok(A,"send",rev=2,handled=[{"n":1,"did":"not","how":"no time"}]); assert "Not done, your line 1" in t.what(O)[0]["words"]; t.cant()
def old_check_falls(): t=T().approved(); t.built(); t.kept(); t.ok(A,"report",rev=2,step="s1",state="built",text="again"); assert t.see()["place"]=="approved" and "have a clean agent compare the code with" in t.what(A)[0]
def promise_not_kept(): t=T().approved(); t.built(); t.ok(A,"report",rev=2,promise="p",state="not",text="missing"); assert t.what(A)[0]["build"]==["s2"] and "missing" in t.what(O)[0]["words"]
def same_choice_twice(): t=T().approved(); t.choose("a"); assert t.see()["place"]=="approved"
def drop_is_final(): t=T().approved(); m=t(A,"todo")["mark"]; t.ok(O,"drop"); r=t(A,"todo",wait=2,mark=m); assert r["places"]=={"x":"dropped"} and r["result"]==[]; assert "dropped" in t.no(A,"report",rev=2,step="s1",state="built",text="x")["says"]
def capabilities():
    t=T().start(); R={"name":"look","can":P("read")}; S={"name":"new","can":P("read","search")}; W={"name":"team","can":P("read","answer")}; K={"name":"boss","can":P("read","approve")}
    assert t.what(R)==[] and t.ok(R,"read") and t.ok(R,"list")["can"]==["read"]
    for who,do,a in((R,"search",{"words":"x"}),(S,"write",{"rev":1,"set":{"why":"x"}}),(S,"say",{"on":"plan","words":"x"}),(W,"approve",{"saw":"x"}),(W,"drop",{}),(A,"say",{"on":"plan","words":"x"}),(A,"approve",{"saw":"x"}),(A,"drop",{}),(O,"write",{"rev":1,"set":{"why":"x"}}),(O,"take",{}),(K,"say",{"on":"plan","words":"x"})): assert "may not" in t.no(who,do,**a)["says"]
    for can in(["read","write","approve"],["read","write","answer"],["read","all"]): assert t.no({"name":"z","can":{"p":can},"session":"w"},"read")["field"]=="connection"
    for do in("take","todo"): assert t.no({"name":"z","can":P("read","write")},do)["field"]=="connection"
    assert t.what(W)==[{"choose":"d"},{"take":"small"}] and t.what(K)==[]; m=t.see()["marks"]; t.ok(W,"say",on="decisions/d",choose="a",saw=m["decisions/d"]); t.ok(W,"say",on="small",taken=True,saw=m["small"])
    assert t.what(W)==[] and t.what(K)==[{"approve":1,"answers":[]}]; assert t.see()["chosen"]["d"]["by"]=="team"; t.ok(K,"approve",saw=t.see()["view"]); assert t.see()["approved"]["by"]=="boss" and "build" in t.what(A)[0]
def finds():
    t=T().start(); t.ok(O,"say",on="steps/s1",words="Keep the Photos"); q=lambda w:[x["at"] for x in t.ok(O,"search",words=w)["result"]]; assert q("photos keep")==["line/1"] and q("nothing-like-it")==[] and "title" in q("t") and not t(O,"search",words=" ")["ok"]
    for k in range(60): t.ok(O,"say",on="plan",words=f"many {k}")
    r=t.ok(O,"search",words="many"); assert len(r["result"])==50 and r["more"]
def projects_apart():
    f=tempfile.mkdtemp()+"/x.db"; b=Brain(Sql(f)); n=[0]
    def go(who,do,pj=None,plan=None,**a): n[0]+=1; return b.handle(who,{"v":VER,"id":str(n[0]),"do":do,**({"project":pj} if pj else {}),**({"plan":plan} if plan else {}),"args":a})
    both={"name":"cli","session":"w1","can":{"shop":["read","search","write"],"bank":["read","search","write"]}}; shop={"name":"new","can":{"shop":["read","search"],"bank":[]}}; mixed={"name":"cli2","session":"w2","can":{"shop":["read","search","write"],"bank":["read"]}}
    for pj in("shop","bank"): assert go(both,"write",pj,"x",rev=0,set={**FULL,"why":"money of the "+pj})["ok"]
    assert go(shop,"list")["projects"]=={"shop":["read","search"]}
    unseen=[go(shop,do,pj,"x" if do=="read" else None,**({"words":"money"} if do=="search" else {}))["why"] for pj in("bank","nope") for do in("list","read","todo","search")]; assert all(w==unseen[0] for w in unseen)
    assert [x["text"] for x in go(both,"search","shop",words="money")["result"]]==["money of the shop"]
    c={"shop":["read"]}; late={"name":"late","can":c}; m=go(late,"todo","shop")["mark"]; threading.Timer(.2,lambda:(c.update(shop=[]),Brain(b.s.__class__(f)).handle(both,{"v":VER,"id":"t","do":"write","project":"shop","plan":"takeover","args":{"rev":0,"set":{"title":"t","about":"a"}}}))).start(); r=go(late,"todo","shop",wait=3,mark=m); assert not r["ok"] and "takeover" not in json.dumps(r)
    assert go(mixed,"take","shop","x")["ok"] and "may not write" in go(mixed,"take","bank","x")["why"]["says"] and go(mixed,"read","bank","x")["ok"]
def ids():
    t=T().start(); a={"v":VER,"id":"same","do":"take","project":"p","plan":"x"}; h=t.b.handle; assert h(A,a)["ok"] and h(B,a)["ok"] and h(A,a)["ok"] and t.see()["has"]=="w2"; assert not h(A,{**a,"do":"send","args":{"rev":1}})["ok"]
def wait():
    t=T().start(); m=t(O,"todo")["mark"]; s=time.time(); t(O,"todo",wait=.3,mark=m); assert .25<time.time()-s<1; m=t(A,"todo")["mark"]
    threading.Timer(.2,lambda:Brain(Sql(t.f)).handle(O,{"v":VER,"id":"z","do":"say","project":"p","plan":"x","args":{"on":"plan","words":"hi"}})).start(); s=time.time(); assert t(A,"todo",wait=5,mark=m)["result"] and time.time()-s<1
    t=T().approved(); t.built(); m=t(O,"todo")["mark"]; t.kept(); assert t(O,"todo",wait=2,mark=m)["places"]=={"x":"done"}
def taken_out_promise_shows():
    t=T().approved(); t.ok(A,"write",rev=2,set={"promises/q":{"about":"easy","step":"s1"},"steps/s2":step(t="delete all")},remove=["promises/p"]); t.ok(A,"send",rev=3); r=t.see(); assert r["gone"]==[{"was":"p"}] and {"take":"small"} in t.what(O) and r["changed"]==["promises/p","promises/q","steps/s2"]; t.cant()
def taken_out_small_and_rewritten_question_show():
    t=T().start(); t.choose("b"); t.ok(A,"write",rev=1,set={"decisions/d":dec("new")}); t.ok(A,"write",rev=2,remove=["decisions/d","small/m"],set={"nothing_small":"none"}); assert t.see()["gone"]==[{"was":"q","you said":"b"},{"was":"m"}]; t.ok(A,"send",rev=3); t.small(); assert t.see()["gone"]==[]; t.approve()
def answer_of_the_agent_is_announced():
    t=T().start(); t.choose("a"); t.small(); t.ok(O,"say",on="plan",words="does it delete files?"); t.ok(A,"send",rev=1,handled=[{"n":1,"did":"done","how":"yes, all"}]); assert t.what(O)==[{"approve":1,"answers":[1]}]; t.approve(); t.ok(O,"say",on="plan",words="ok"); t.ok(A,"send",rev=2,handled=[{"n":2,"did":"done","how":"-"}]); assert t.what(O)==[{"approve":2,"answers":[2]}]
def answer_that_came_after_the_screen():
    t=T().start(); t.choose("a"); t.small(); t.ok(O,"say",on="plan",words="deletes files?"); v=t.see()["view"]; t.ok(A,"send",rev=1,handled=[{"n":1,"did":"done","how":"yes, all"}]); t.no(O,"approve",saw=v); t.approve()
def wait_hears_a_quick_change():
    t=T().start(); m=t(O,"todo")["mark"]; t.ok(A,"write",rev=1,set={"decisions/d":dec("new")}); t.ok(A,"send",rev=2); s=time.time(); t(O,"todo",wait=3,mark=m); assert time.time()-s<1
def new_reason_doesnt_ask_again():
    t=T().start(); t.choose("b"); t.ok(A,"write",rev=1,set={"decisions/d":{**dec(pick="b"),"because":"you said","unless":"x"}}); t.ok(A,"send",rev=2); assert t.what(O)==[{"take":"small"}]
def late_report_is_refused():
    t=T().approved(); t.ok(O,"say",on="plan",words="new key"); t.ok(A,"send",rev=2,handled=[{"n":1,"did":"done","how":"ok"}]); t.approve(); t.no(A,"report",rev=2,step="s1",state="built",text="old key"); assert t.see()["approved"]["answers"]=={"d":"a"}
def misclick():
    t=T().approved(); t.choose("b"); t.choose("a"); assert t.what(A)==[] and "approve" in t.what(O)[0]; t.approve()
def approved_one_is_kept_and_no_early_compare():
    t=T().approved(); t.no(A,"report",rev=2,promise="p",state="kept",text="x"); t.ok(A,"write",rev=2,set={"why":"z"}); r=t.see(); assert r["approved"]["plan"]["why"]=="w" and r["changed"]==["why"]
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
    b=Brain(Sql(f))
    for j in range(15): assert b.handle(O,{"v":VER,"id":f"{k}-{j}","do":"say","project":"p","plan":"x","args":{"on":"plan","words":f"{k}-{j}"}})["ok"]
def writers_at_once():
    f=tempfile.mkdtemp()+"/x.db"; b=first(f); ps=[mp.Process(target=many,args=(f,k)) for k in range(6)]; [p.start() for p in ps]; [p.join() for p in ps]
    l=b.handle(O,{"v":VER,"id":"r","do":"read","project":"p","plan":"x"})["result"]["lines"]; assert len({x["words"] for x in l})==90 and [x["n"] for x in l]==list(range(1,91))
def talk(f,out):
    b=Brain(Sql(f)); j=0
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
        if callable(f) and getattr(f,"__module__","")=="__main__" and k not in("T","many","talk","dec","step","ans","first"):
            try: f(); print("ok  ",k)
            except Exception as e: n+=1; print("BROKE",k,repr(e)[:300],[x.lineno for x in traceback.extract_tb(e.__traceback__)][:3])
    print("PASS" if not n else f"{n} broke")
