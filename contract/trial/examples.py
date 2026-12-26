"""Writes ../examples.json from a real run."""
import json,os
from story import *
t=T(); out=[]; n=[0]
def x(who,do,note,**a):
    n[0]+=1; q={"v":VER,"id":f"r{n[0]}","do":do,**({} if a.pop("no_project",0) else {"project":"shop"})}
    if do not in("list","todo","search"): q["plan"]="delete-user"
    if a: q["args"]=a
    r=t.b.handle(who,q); out.append({"who":who["name"],"what":note,"ask":q,"answer":r}); return r
w="An admin can delete a user"
D={"about":"The orders of a deleted user","today":"Every order shows a name","why":"The sums need the orders","question":"What happens to the orders?","answers":[{"name":"stay","happens":"They stay, without the name","pros":"The sums stay right","cons":"Nobody sees whose they were","affects":"Reports","improves":"Privacy"},{"name":"go","happens":"They go too","pros":"Nothing is left","cons":"The sums change","affects":"Reports","improves":"Order"}],"pick":"stay","because":"The sums stay right"}
S={"title":"Delete in the list","gets":"A press on Delete","gives":"The user is gone","fails":"It says why","checks":[{"does":"Delete a user, look at the list","gives":"Not there"}]}
F={"title":w,"about":"A user can be removed for good","why":"People ask for it","today":"There is no way to do it","build":"Small. One agent","contract/delete":{"name":"Delete user","gets":"A user","gives":"Gone","fails":"Not an admin"},"decisions/orders":D,"small/ask":{"about":"It asks once before it deletes"},"steps/list":S,"promises/gone":{"about":"A deleted user can't sign in","step":"list"}}
P=lambda *c:{"shop":list(c)}; A=A1={**A,"can":P("read","search","write")}; O={**O,"can":{**P("read","search","answer","approve"),"blog":["read"]}}
x(O,"list","Which projects this connection sees, and what it may do in each",no_project=1)
x(A1,"write","A first line of a plan",rev=0,set={"title":w,"about":F["about"]})
x(A1,"send","Too early: a refusal looks like this",rev=1)
x(A1,"write","The rest",rev=1,set=F); x(A1,"send","To the owner",rev=2)
x(O,"todo","What waits for the owner"); r=x(O,"read","The screen")["result"]
x(O,"say","Another answer than the one it is written for",on="decisions/orders",choose="go",saw=r["marks"]["decisions/orders"]); x(O,"say","The small things are taken",on="small",taken=True,saw=r["marks"]["small"]); x(O,"say","Own words",on="steps/list",words="Does it also delete the photos?")
x(A1,"todo","What waits for the agent",wait=60,mark="none-yet"); x(A1,"write","Written for the other answer",rev=2,set={"decisions/orders":{**D,"pick":"go","because":"You chose it"},"steps/list":{**S,"gives":"The user and the orders are gone"}})
x(A1,"send","How each line was handled",rev=3,handled=[{"n":1,"did":"done","how":"Yes, the photos go too"}])
x(O,"todo","The answer to the owner's words is named"); x(O,"approve","Of what is on the screen",saw=t.b.handle(O,{"v":VER,"id":"look","do":"read","project":"shop","plan":"delete-user"})["result"]["view"])
x(A1,"todo","Approved: what to build"); x({**A,"session":"w2"},"todo","The same, for another window"); x({**A,"session":"w2"},"take","The other window takes it, when the user asks"); W={**A,"session":"w2"}
x(W,"report","A step",rev=4,step="list",state="built",text="Tried on two users"); x(W,"todo","Then the check"); x(W,"report","A promise",rev=4,promise="gone",state="kept",text="A clean agent tried to sign in"); x(O,"search","Words, anywhere in the project",words="photos"); x(O,"list","Done, and what this connection may do"); x(A1,"approve","Refused: this connection may not",saw="any")
json.dump(out,open(os.path.dirname(os.path.abspath(__file__))+"/../examples.json","w"),indent=1,ensure_ascii=False)
print([(o["who"],o["ask"]["do"],o["answer"]["ok"]) for o in out])
