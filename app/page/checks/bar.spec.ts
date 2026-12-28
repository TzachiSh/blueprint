// Each sentence in the bar of a plan is so, and none that has to be there is missing. The owner, in two tabs and elsewhere, and
// the agent do things in a random order, and answers come late, get lost or are refused. Each frame that stands still is held
// against what Blueprint answered and what the browser keeps. A sentence that isn't in SAYS fails: whoever adds one to the bar
// says here what makes it true. More games: GAMES=60 SEED=100.
import { expect, type Page } from "@playwright/test";
import { test } from "./still.ts";
import { type Agent, approve, plan, Trial, whole } from "./trial.ts";

type Got = any;
/** What one tab showed, and what it could know by then. */
type Frame = {
  tab: number;
  at: number;
  where: string;
  text: string;
  /** The plan as this tab heard it last, and as it was when the owner last went on. */
  now: Got;
  shown: Got;
  health: Got;
  said: Got[];
  drafts: Record<string, string>;
  height: number;
  isCut: boolean;
  /** It isn't known which of two plans it shows. */
  isUnsure: boolean;
};

/** Runs in the page. `frame` tells. */
function watch() {
  const w = window as Got;
  let [now, shown, health]: Got[] = [];
  /** So many frames the page may need until it has drawn what it heard. */
  const SOON = 10;
  let [frames, heard, wentOn, isUnsure] = [0, -SOON, -SOON, false];
  /** The page takes both answers of a look, or none. An ask that got lost goes out again with its id. */
  const looks = new Map<string, { read?: Got; list?: Got }>();
  let look: { read?: Got; list?: Got } = {};
  const real = w.fetch;
  w.fetch = async (to: Got, how: Got) => {
    const isHealth = `${to?.url ?? to}`.endsWith("/health");
    const ask = `${to?.url ?? to}`.endsWith("/ask") ? JSON.parse(how?.body ?? "{}") : {};
    if (ask.do === "read" && !looks.has(ask.id)) look = {};
    // Both go out in one go.
    if (!looks.has(ask.id)) looks.set(ask.id, look);
    const mine = looks.get(ask.id)!;
    try {
      const got = await real(to, how);
      const answer = await got.clone().json().catch(() => undefined);
      if (isHealth) health = answer;
      if (answer?.ok && (ask.do === "read" || ask.do === "list")) {
        mine[ask.do as "read"] = answer;
        if (mine.read?.result.plan && mine.list) {
          if (now && frames - wentOn < SOON) isUnsure = true;
          now = mine.read.result;
          heard = frames;
        }
      }
      return got;
    } catch (e) {
      if (isHealth) health = "away";
      throw e;
    }
  };
  const goesOn = () => {
    // Whether the page had drawn what it heard by then, nobody can see from here.
    isUnsure = frames - heard < SOON;
    shown = undefined;
    wentOn = frames;
  };
  addEventListener("hashchange", goesOn, true);
  addEventListener("click", ({ target }) => (target as Element).textContent === "Show the new one" && goesOn(), true);
  let last = "";
  let told = "";
  let still = 0;
  const frame = () => {
    requestAnimationFrame(frame);
    frames++;
    const says = document.querySelector<HTMLElement>(".bar .says");
    if (!says || !now) return;
    shown ??= now;
    const kept = (kind: string) => Object.entries(localStorage).filter(([name]) => name.startsWith(`blueprint/${kind}/`)).map(([name, value]) => [name.split("/").slice(4).join("/"), JSON.parse(value as string)]);
    const text = says.innerText.replace(/\s+/g, " ").trim();
    const is = { isUnsure, where: location.hash.split("/").slice(3).join("/"), text, now, shown, health, said: kept("said").map(([, one]) => one), drafts: Object.fromEntries(kept("draft")), height: says.closest(".bar")!.getBoundingClientRect().height, isCut: says.scrollHeight > says.clientHeight + 1 };
    const key = JSON.stringify(is);
    still = key === last ? still + 1 : 0;
    last = key;
    // What came a moment ago isn't drawn yet.
    if (still < SOON || key === told) return;
    told = key;
    w.frame({ ...is, at: Date.now() });
  };
  requestAnimationFrame(frame);
}

const ON = "contract/delete-user/ask";
const MORE = "contract/delete-user/more";
const isYes = (one: Got) => one.ask.do === "approve";
const isIn = (is: string) => (one: Got) => one.is === is;
/** Why it isn't saved, by its field when Blueprint said it. */
const whyOf = ({ why }: Got) => why?.field ?? why;
/** What was refused, or never came. `whys`: for one of these. */
const isNot = (all: Got[], ...whys: string[]) => all.some((one) => isIn("not")(one) && (whys.length === 0 || whys.includes(whyOf(one))));
/** A yes in a tab with its Undo. */
const isWaiting = (one: Got) => isIn("going")(one) && !one.isOut;
const isStop = (one: Got) => !!one.ask.args?.stop;
/** What may have opened an approved plan again. */
const opens = (one: Got) => isStop(one) || !!textOf(one) || (!!one.ask.args?.choose && !one.isOwn);
const textOf = (one: Got) => one.ask.args?.words ?? one.ask.args?.says;
const opened = (screen: Got, by: string) => screen.lines.filter((line: Got) => line.by === by && !line.closed).length;
/** The parts of a frame that the sentences speak of. */
function of({ now, shown, said, drafts, where }: Frame, agentWrote: number[]) {
  const presses = said.filter((one) => !isYes(one));
  const new_ = (line: Got) => !shown.lines.some(({ n }: Got) => n === line.n);
  return {
    going: presses.filter(isIn("going")),
    saved: presses.filter(isIn("saved")),
    maybe: presses.filter(isIn("unknown")),
    not: presses.filter(isIn("not")),
    yes: said.filter(isYes),
    typed: Object.keys(drafts).filter((name) => drafts[name]!.trim() && !presses.some((one) => one.field === name && textOf(one) === drafts[name]!.trim())),
    /** The agent wrote, answered or said something since. The test knows what it wrote, and the lines say who they are of. */
    agents: agentWrote.some((rev) => rev > shown.rev && rev <= now.rev) ||
      now.lines.some((line: Got) => (line.by === "agent" ? new_(line) : line.how && !shown.lines.find(({ n }: Got) => n === line.n)?.how)),
    /** The owner wrote a line of the contract anew since. */
    owners: now.lines.some((line: Got) => line.by === "owner" && line.rewritten && new_(line)),
    here: where.replace("decide/", "decisions/"),
  };
}
type Is = ReturnType<typeof of> & { now: Got; health: Got; drafts: Record<string, string> };
const isOpen = ({ going, saved, maybe, not, typed }: Is) => going.length + saved.length + maybe.length + not.length + typed.length > 0;
/** No yes goes past it. */
const isNeeded = (one: Got) => one.ask.do === "say" && !one.ask.args.seen && !isStop(one);
const isWayOn = (here: string) => (one: Got) => one.ask.args?.on === here && !!one.ask.args.choose;
const isWith = ({ now }: Is) => now.stage === "with the owner";
const NAME = "(?:“.+?”(?: for “.+?”)?|your Stop|that you looked at “.+?”|your mark on “.+?”|that you took your mark away on “.+?”)";
const [NAMES, TAIL] = [`(${NAME}(?:, ${NAME})*)`, "(?= |$)"];
/** What a press is called there. Of words and a way, that is what they say. */
const nameOf = (one: Got): string => {
  const { ready, seen } = one.ask.args ?? {};
  return isStop(one) ? "your Stop" : ready === true ? "your mark on" : ready === false ? "that you took your mark away" : seen ? "that you looked at" : (textOf(one) ?? "");
};
/** Each name stands for a press that is so. */
const isNamed = (all: Got[], names: string) => all.some((one) => names.includes(nameOf(one))) &&
  [...names.matchAll(/your Stop|your mark on|that you took your mark away|that you looked at/g)].every(([name]) => all.some((one) => nameOf(one) === name));

/** Every sentence of the bar, and when it is so. */
const SAYS: [string, (is: Is, names: string) => boolean][] = [
  ["There is a newer plan\\.", ({ agents }) => agents],
  ["A line you wrote is saved\\.", ({ owners }) => owners],
  ["Blueprint is away\\. What you see is from before, and what you type stays here\\.", ({ health }) => health === "away"],
  ["The store is away, so nothing can be saved right now\\. What you type stays here\\.", ({ health }) => health.store === false],
  ["What you see is from before\\.", ({ agents, owners }) => agents || owners],
  [`Not saved: ${NAMES}\\.`, ({ not }, names) => isNamed(not, names)],
  ["Maybe this isn’t sent: your Stop\\. Until it arrives, the agent may go on building\\.", ({ maybe }) => maybe.some((one) => isStop(one) && one.why === "away")],
  ["Maybe this isn’t saved: your Stop\\. Until it is, the agent may go on building\\.", ({ maybe }) => maybe.some((one) => isStop(one) && one.why !== "away")],
  [`Maybe this isn’t sent: ${NAMES}\\. Blueprint didn’t answer\\. The page looks again\\.`, ({ maybe }, names) => isNamed(maybe.filter((one) => one.why === "away"), names)],
  [`Maybe this isn’t saved: ${NAMES}\\. Blueprint couldn’t tell\\. The page looks again\\.`, ({ maybe }, names) => isNamed(maybe.filter((one) => one.why !== "away"), names)],
  ["It didn’t arrive\\. Press again\\.", ({ not }) => isNot(not, "away")],
  ["It isn’t (?:there|so) now\\. Press again\\.", ({ not }) => isNot(not, "gone")],
  ["It broke in Blueprint\\. Press again\\.", ({ not, yes }) => isNot([...not, ...yes], "blueprint")],
  ["Blueprint couldn’t save it\\. Press again\\.", ({ not, yes }) => isNot([...not, ...yes], "store")],
  ["This was written anew before your press came\\.", ({ not }) => isNot(not, "saw")],
  ["So this didn’t count\\.", ({ not }) => isNot(not, "saw")],
  ["You approved the plan after that, so it doesn’t count\\. Press again if you want it\\.", ({ not }) => isNot(not, "old")],
  ["This was refused: .+?\\.", ({ not, yes }) => [...not, ...yes].some(({ why }) => why?.says)],
  ["Until it arrives, the agent may go on building\\.", ({ not, now }) => isNot(not.filter(isStop), "away", "store", "connection", "blueprint") && now.stage === "approved"],
  ["What you typed is still here\\.", ({ drafts }) => Object.keys(drafts).length > 0],
  ["Your yes didn’t go out: something that you said wasn’t saved\\.", ({ yes }) => isNot(yes, "held")],
  ["Something that you said wasn’t saved, so nothing is approved\\.", ({ yes, now }) => isNot(yes, "held") && now.stage !== "approved"],
  ["Your yes didn’t go out\\. Press again\\.", ({ yes }) => isNot(yes, "unsent")],
  ["Your yes didn’t arrive: it isn’t approved\\. Press again\\.", ({ yes, now }) => isNot(yes, "away", "unsent") && now.stage !== "approved"],
  ["Your yes didn’t count: the plan changed before it came\\.", ({ yes }) => isNot(yes, "saw")],
  ["The plan changed before your yes came, so nothing is approved\\.", ({ yes, now }) => isNot(yes, "saw") && now.stage !== "approved"],
  ["Your yes didn’t count: Blueprint couldn’t save it\\. Press again\\.", ({ yes }) => isNot(yes, "store")],
  ["Your yes didn’t count\\.", ({ yes }) => isNot(yes)],
  ["Nothing is approved\\.", ({ yes, now }) => isNot(yes) && now.stage !== "approved"],
  ["Your yes goes out in five seconds\\.", ({ yes, going, maybe }) => yes.some(isWaiting) && going.length === 0 && !maybe.some(isNeeded)],
  ["Your yes goes out when what you said is saved, and not before five seconds\\.", ({ yes, going }) => yes.some(isWaiting) && going.length > 0],
  ["Your yes waits until that is saved\\.", ({ yes, going, maybe }) => yes.some(isWaiting) && going.length === 0 && maybe.some(isNeeded)],
  ["Your yes is on its way\\.", ({ yes }) => yes.some((one) => isIn("going")(one) && one.isOut)],
  ["Your yes is saved\\.", ({ yes }) => yes.some(isIn("saved"))],
  ["Blueprint didn’t say yes or no\\. The page looks whether it is approved\\.", ({ yes }) => yes.some(isIn("unknown"))],
  ["What you said is on its way\\.", ({ going }) => going.length > 0],
  ["What you said is saved\\.", ({ saved }) => saved.length > 0],
  ["You wrote something and didn’t send it\\.", ({ typed, now }) => typed.length > 0 && now.stage !== "dropped"],
  ["What you wrote and didn’t send stays here\\.", ({ typed, now }) => typed.length > 0 && now.stage === "dropped"],
  ["Look at it, then approve\\.", ({ not }) => not.some(isNeeded)],
  ["You approve after that\\.", ({ maybe }) => maybe.some(isNeeded)],
  ["The agent still works on (\\d+) things? you said\\. You approve after that\\.", (is, n) => isWith(is) && opened(is.now, "owner") === Number(n)],
  ["The agent says something that waits for you\\.", (is) => isWith(is) && opened(is.now, "agent") > 0],
  ["The agent is writing\\. You approve when it sends the plan\\.", ({ now }) => now.stage === "writing"],
  ["You approved this\\.", ({ now }) => now.stage === "approved"],
  ["The building waits for you\\.", ({ now }) => now.not_ready.length > 0],
  ["The agent builds it\\.", ({ now, maybe, saved }) => now.stage === "approved" && now.not_ready.length === 0 && ![...maybe, ...saved].some(opens)],
  ["\\d+/\\d+/\\d+, \\d+:\\d+:\\d+ [AP]M\\.?", ({ now }) => !!now.approved],
  ["You dropped this plan\\.", ({ now }) => now.stage === "dropped"],
  ["Nobody goes on with it\\.", ({ now }) => now.stage === "dropped"],
  ["Your yes covers all of it: (\\d+) lines? of the contract\\.", (is, n) => isWith(is) && is.now.plan.contract.length === Number(n) && !isOpen(is) && opened(is.now, "owner") + opened(is.now, "agent") === 0],
  ["You didn’t look at \\d+ decisions?\\.?", ({ now }) => (now.approved ?? now).not_looked_at.length + now.not_looked_at.length > 0],
  ["The agent goes on where it was\\.", ({ now }) => !!now.stopped],
  ["It is built as soon as you have set up what only you can\\.", ({ now }) => now.not_ready.length > 0],
  ["After your yes the agent builds it, without asking again\\.", ({ now }) => now.not_ready.length === 0],
  ["Next sends what you wrote to the agent\\.", ({ typed, maybe, not, here, now }) => now.stage !== "dropped" && (typed.includes(here) || [...maybe, ...not].some(({ field }) => field === here))],
  ["What you wrote here isn’t sent\\.", ({ drafts, here, now }) => !!drafts[here] && now.stage === "dropped"],
  ["Next goes on without it\\.", ({ now, here }) => !now.marks[here]],
  ["Your way stays\\.", ({ now, here, saved }) => now.lines.some((line: Got) => line.on === here && line.chosen) || saved.some((one) => one.ask.args.on === here && !!one.ask.args.choose && !one.isOwn)],
  ["You can go on, and still hear of it\\.", ({ maybe, here }) => maybe.some(isWayOn(here))],
  ["Next goes on without your last press\\.", ({ maybe, not, here }) => not.some(isWayOn(here)) && !maybe.some(isWayOn(here))],
  ["Next leaves it like this\\.", ({ typed, maybe, not, here }) => !typed.includes(here) && ![...maybe, ...not].some(isWayOn(here))],
];

/** All that is wrong with a frame. */
function wrongIn(frame: Frame, agentWrote: number[], core: Got): string[] {
  const { text, now, health, drafts, where, at } = frame;
  const is: Is = { ...of(frame, agentWrote), now, health, drafts };
  const wrong: string[] = [];
  let left = text;
  while (left) {
    const found = SAYS.flatMap(([says, isSo]) => {
      const m = new RegExp(`^${says}${TAIL}`).exec(left);
      return m ? [{ m, isSo }] : [];
    })[0];
    if (!found) {
      wrong.push(`nobody knows this sentence: "${left}"`);
      break;
    }
    if (!found.isSo(is, found.m[1] ?? "")) wrong.push(`it isn't so: "${found.m[0]}"`);
    left = left.slice(found.m[0].length).trim();
  }
  // Blueprint itself, and not only what the page heard of it.
  for (const one of is.not) {
    const line = core.lines.find(({ id }: Got) => id === one.id);
    if (line && line.at < at - 5000 && /Not saved/.test(text)) wrong.push(`Blueprint has it: "${textOf(one)}"`);
  }
  const needs = (so: boolean, says: RegExp) => so && !says.test(text) && wrong.push(`it doesn't say ${says}`);
  needs(is.agents, /There is a newer plan/);
  needs(is.owners, /There is a newer plan|A line you wrote is saved\. What you see is from before/);
  for (const one of is.not) needs(true, new RegExp(`Not saved: .*${nameOf(one)}`));
  for (const one of is.maybe) needs(true, new RegExp(`Maybe this isn’t ${one.why !== "away" ? "saved" : "sent"}: .*${nameOf(one)}`));
  for (const one of is.yes) if (isNot([one])) needs(true, /Your yes didn’t|othing is approved/);
  if (where === "plan") {
    needs(is.typed.length > 0, /didn’t send/);
    needs(is.going.length > 0, /What you said is on its way|when what you said is saved/);
  } else needs(is.typed.includes(is.here), /Next sends what you wrote|What you wrote here isn’t sent/);
  // What went wrong names all of it, and may need more room. One scrolls there.
  if (frame.isCut && is.not.length + is.maybe.length === 0 && !isNot(is.yes) && !is.yes.some(isIn("unknown")) && health !== "away") wrong.push("it is longer than its room");
  return wrong;
}

const trial = new Trial();
const nap = (ms: number) => new Promise((done) => setTimeout(done, ms));
const bar = (page: Page) => page.locator(".bar .says");
let agent: Agent;
test.beforeAll(async () => {
  agent = await trial.project("bar");
});

test.beforeEach(({ page }) => trial.known(page));
/** With one line more, one that is so today, and one that ends: what the owner writes there isn't `already`, and doesn't end. */
const [SO, ENDS] = ["contract/delete-user/admin", "contract/delete-user/orders"];
async function begins(id: string): Promise<string> {
  const all = plan() as Record<string, object>;
  const more = { says: "One more", step: "list", no_check: "Only a trial" };
  return agent.sends(id, { ...all, [SO]: { ...all[SO], already: true }, [ENDS]: { ...all[ENDS], ends: true }, [MORE]: more });
}
const own = (id: string, args: object) => trial.ask("page", { do: "say", project: "bar", plan: id, args });
const yes = async (id: string) => trial.ask("page", { do: "approve", project: "bar", plan: id, args: { saw: (await agent.read(id)).view } });
/** Whatever they can press beside a line of their own, a yes and a Stop. None of it makes a newer plan. */
async function presses(id: string, words: string, isBack = false): Promise<object[]> {
  const { marks, ready, plan: is } = await agent.read(id);
  const [who, orders, setup] = ["decisions/who", "decisions/orders", "setup/mail"];
  const { decided, instead } = is.decisions.find(({ key }: Got) => key === "orders");
  return [
    { on: who, seen: true, saw: marks[who] },
    { on: orders, saw: marks[orders], choose: isBack ? decided : instead[0].says },
    { on: setup, saw: marks[setup], ready: !ready.mail },
    { on: ON, words },
  ];
}
async function types(page: Page, words: string): Promise<void> {
  const opens = page.getByRole("button", { name: "Write to the agent about the whole plan" });
  if ((await opens.getAttribute("aria-disabled")) !== "true") await opens.click();
  await page.getByRole("textbox", { name: "About the whole plan" }).fill(words);
}
const sends = (page: Page) => page.getByRole("textbox", { name: "About the whole plan" }).locator("..").getByRole("button", { name: /Send/ }).click();
async function rewrites(page: Page, says: string): Promise<void> {
  const line = page.locator(`[id="${ON}"]`);
  const opens = line.getByRole("button", { name: "Write this line anew" });
  if (!(await opens.isVisible())) await line.locator("summary").click();
  if ((await opens.getAttribute("aria-disabled")) !== "true") await opens.click();
  await line.getByRole("textbox", { name: "How it should be" }).fill(says);
  await line.getByRole("button", { name: "This is how it should be" }).click();
}

test("a line that is saved says nothing of what isn't", async ({ page, context }) => {
  const at = await begins("line");
  const other = await context.newPage();
  await trial.known(other);
  await page.goto(`${at}/plan`);
  await expect(whole(page)).toBeVisible();
  await other.goto(`${at}/decide/orders`);
  await other.getByRole("button", { name: /None of these/ }).click();
  await other.getByRole("article").getByRole("textbox").fill("Ask me first");
  await rewrites(page, "It asks twice before it deletes");
  // Something is typed in the other tab. Both say it.
  for (const tab of [page, other]) await expect(bar(tab)).toContainText("What you see is from before.", { timeout: 15_000 });
  await expect(bar(page)).toContainText("You wrote something and didn’t send it.");
  await expect(bar(other)).toContainText("Next sends what you wrote to the agent.");
  await other.getByRole("button", { name: "Throw it away" }).click();
  for (const tab of [page, other]) await expect(bar(tab)).toContainText("A line you wrote is saved. What you see is from before.");

  await types(page, "Keep them for a year");
  await expect(bar(page)).toHaveText("You wrote something and didn’t send it. A line you wrote is saved. What you see is from before.");
  const lost = Promise.withResolvers<void>();
  // Whichever tab sends it.
  await context.route("**/ask", async (route) => {
    if (route.request().postDataJSON().do !== "say") return route.continue();
    await lost.promise;
    await route.abort();
  });
  await sends(page);
  await expect(bar(page)).toHaveText("What you said is on its way. A line you wrote is saved. What you see is from before.");
  lost.resolve();
  await expect(bar(page)).toContainText("Not saved: “Keep them for a year”. It didn’t arrive.", { timeout: 15_000 });
});

for (const then of ["stop", "write"]) {
  test(`after their own yes they ${then}, and the plan is no newer one`, async ({ page }) => {
    const at = await begins(then);
    await agent.run({ do: "write", plan: then, args: { rev: 1, set: {}, remove: [MORE] } });
    await agent.run({ do: "send", plan: then, args: { rev: 2 } });
    await page.goto(`${at}/plan`);
    await expect(page.locator(".gone")).toHaveCount(1);
    await approve(page).click();
    await expect(bar(page)).toContainText("You approved this.", { timeout: 15_000 });
    if (then === "stop") await page.getByRole("button", { name: "Stop", exact: true }).click();
    else {
      await types(page, "Not on a Friday");
      await sends(page);
    }
    await expect(bar(page)).toContainText(then === "stop" ? "Your yes covers all of it" : "The agent still works on 1 thing you said.", { timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Show the new one" })).toHaveCount(0);
    // And what the agent takes out after that is told.
    const { rev, lines } = await agent.read(then);
    await agent.run({ do: "write", plan: then, args: { rev, set: {}, remove: ["decisions/who"] } });
    await expect(bar(page)).toContainText("There is a newer plan.", { timeout: 15_000 });
    expect(lines.length).toBe(then === "stop" ? 0 : 1);
  });
}

test("nothing that the owner presses makes a newer plan", async ({ page }) => {
  const at = await begins("presses");
  await agent.run({ do: "write", plan: "presses", args: { rev: 1, set: {}, remove: [MORE] } });
  await agent.run({ do: "send", plan: "presses", args: { rev: 2 } });
  await page.goto(`${at}/plan`);
  await expect(page.locator(".gone")).toHaveCount(1);
  const saves = async (args: object, says = "") => {
    // The page heard of it when it looked once more.
    const looks = page.waitForResponse(async (got) => got.request().postData()?.includes('"do":"read"') === true && (await got.json()).result?.view === (await agent.read("presses")).view);
    await own("presses", args);
    await looks;
    await nap(300);
    await expect(bar(page), JSON.stringify(args)).toContainText(says);
    await expect(bar(page), JSON.stringify(args)).not.toContainText("newer plan");
  };
  for (const args of await presses("presses", "Not on a Friday")) await saves(args);
  await expect(bar(page)).not.toContainText("from before");
  for (const on of [ON, SO, ENDS]) await saves({ on, saw: (await agent.read("presses")).marks[on], says: "As they want it" }, "A line you wrote is saved.");
});

test("what the agent changed is told, also on a line that the owner wrote anew after it", async ({ page }) => {
  const at = await begins("both");
  await page.goto(`${at}/plan`);
  await expect(whole(page)).toBeVisible();
  // The page hears of both at once.
  const over = Promise.withResolvers<void>();
  await page.route("**/ask", async (route) => {
    await over.promise;
    await route.continue();
  });
  const { key: _, ...line } = (await agent.read("both")).plan.contract.find(({ key }: Got) => `contract/${key}` === ON);
  await agent.run({ do: "write", plan: "both", args: { rev: 1, set: { [ON]: { ...line, check: { does: "Delete one", gives: "Nobody is asked" } } } } });
  await own("both", { on: ON, saw: (await agent.read("both")).marks[ON], says: "It asks twice before it deletes" });
  over.resolve();
  await expect(bar(page)).toContainText("There is a newer plan.", { timeout: 15_000 });
});

const FROM = Number(process.env.SEED ?? 1);
const SIZES = [{ width: 360, height: 640 }, { width: 390, height: 780 }, { width: 1280, height: 800 }];
for (let seed = FROM; seed < FROM + Number(process.env.GAMES ?? 4); seed++) {
  test(`game ${seed}`, async ({ context }) => {
    test.setTimeout(180_000);
    let s = (seed * 2654435761) % 4294967296;
    const random = (n: number) => {
      s = (s * 1664525 + 1013904223) % 4294967296;
      return Math.floor((s / 4294967296) * n);
    };
    const id = `game-${seed}`;
    const at = await begins(id);
    const tabs: Page[] = [];
    const frames: Frame[] = [];
    const agentWrote: number[] = [];
    const log: { at: number; what: string }[] = [];
    await context.exposeBinding("frame", ({ page }, frame) => void frames.push({ ...frame, tab: tabs.indexOf(page) }));
    await context.addInitScript(watch);
    let how = "ok";
    for (let n = 0; n < 2; n++) {
      const page = await context.newPage();
      tabs.push(page);
      // What can't be pressed now isn't pressed.
      page.setDefaultTimeout(1500);
      await page.setViewportSize(SIZES[seed % SIZES.length]!);
      await trial.known(page);
      await page.route(/\/(ask|health)$/, async (route) => {
        const mine = how;
        const ask = route.request().url().endsWith("/ask") ? route.request().postDataJSON() : {};
        try {
          if (mine === "away") return await route.abort();
          if (!["say", "approve"].includes(ask.do) || mine === "ok") return await route.continue();
          if (mine === "never came") return await route.abort();
          if (mine === "refused") return await route.fulfill({ json: { id: ask.id, ok: false, why: { field: "store", says: "it is away", instead: "again" } } });
          if (mine === "maybe saved" || mine === "maybe not saved") {
            if (mine === "maybe saved") await route.fetch();
            return await route.fulfill({ json: { id: ask.id, ok: false, why: { field: "blueprint", says: "it broke here, and may have been saved", instead: "again" } } });
          }
          if (mine === "comes late") {
            await nap(1500);
            return await route.continue();
          }
          const response = await route.fetch();
          if (mine === "answer lost") return await route.abort();
          await nap(1500);
          return await route.fulfill({ response });
        } catch {
          // The page went on without it.
        }
      });
      await page.goto(`${at}/plan`);
      await expect(whole(page)).toBeVisible();
    }
    let turn = 0;
    const write = async (set: object, remove: string[] = []) => {
      const { rev } = await agent.read(id);
      agentWrote.push((await agent.run({ do: "write", plan: id, args: { rev, set, remove } })).rev);
    };
    const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
    const inTab: Record<string, (page: Page) => Promise<unknown>> = {
      "types about the plan": (page) => types(page, `Words ${++turn}`),
      "sends about the plan": async (page) => {
        await types(page, `Words ${++turn}`);
        await sends(page);
      },
      "writes a line": (page) => rewrites(page, `It asks ${++turn} times before it deletes`),
      "types on a decision": async (page) => {
        await page.goto(`${at}/decide/orders`);
        await page.getByRole("button", { name: /None of these/ }).click();
        await page.getByRole("article").getByRole("textbox").fill(`Words ${++turn}`);
      },
      "takes a way": async (page) => {
        await page.goto(`${at}/decide/orders`);
        await page.getByRole("button", { name: random(2) ? /They are deleted too/ : /They stay, without/ }).click();
      },
      "presses Next": (page) => page.getByRole("button", { name: /^(Send, and next|Next)$/ }).click(),
      "marks the setup": (page) => page.getByRole("checkbox").first().click(),
      "goes to the plan": (page) => page.goto(`${at}/plan`),
      shows: (page) => press(page, "Show the new one"),
      approves: (page) => press(page, "Approve"),
      "approves and waits": async (page) => {
        await press(page, "Approve");
        await nap(5500);
      },
      stops: (page) => press(page, "Stop"),
      "throws away": (page) => press(page, "Throw it away"),
    };
    const others: Record<string, () => Promise<unknown>> = {
      "the agent writes": () => write({ build: `Another way ${++turn}` }),
      "the agent writes on the owner's line": async () => {
        const { key: _, ...line } = (await agent.read(id)).plan.contract.find(({ key }: Got) => `contract/${key}` === ON);
        await write({ [ON]: { ...line, check: { does: `Delete one ${++turn}`, gives: "It asks" } } });
      },
      "the agent takes a line out, or puts it back": async () => {
        const isThere = (await agent.read(id)).plan.contract.some(({ key }: Got) => `contract/${key}` === MORE);
        // It never comes back as it was, so whatever the agent did can be seen.
        await (isThere ? write({}, [MORE]) : write({ build: `Another way ${++turn}`, [MORE]: { says: `One more ${turn}`, step: "list", no_check: "Only a trial" } }));
      },
      "the agent sends": async () => {
        const { rev, lines } = await agent.read(id);
        const open = lines.filter((line: Got) => line.by === "owner" && !line.closed);
        await agent.run({ do: "send", plan: id, args: { rev, handled: open.map(({ n, chosen }: Got) => ({ n, did: chosen ? "not" : "done", how: `So it is ${n}` })) } });
      },
      "elsewhere they write a line": async () => {
        const on = [ON, SO, ENDS][random(3)]!;
        await own(id, { on, saw: (await agent.read(id)).marks[on], says: `It asks ${++turn} times before it deletes` });
      },
      "elsewhere they press all there is": async () => {
        for (const args of await presses(id, `Words ${++turn}`, random(2) === 0)) await own(id, args);
      },
      "elsewhere they answer the agent": async () => {
        const { lines } = await agent.read(id);
        for (const { n, by, closed } of lines) if (by === "agent" && !closed) await own(id, { on: `line/${n}`, ...(random(2) ? { taken: true } : { words: `Words ${++turn}` }) });
      },
      "elsewhere they approve": async () => {
        for (const { n, by, closed } of (await agent.read(id)).lines) if (by === "agent" && !closed) await own(id, { on: `line/${n}`, taken: true });
        await yes(id);
      },
      "elsewhere they stop": () => own(id, { on: "plan", stop: true }),
    };
    const often = ["the agent sends", "the agent sends", "elsewhere they approve", "types about the plan", "writes a line", "goes to the plan", "takes a way", "presses Next", "presses Next", "marks the setup", "approves and waits", "shows", "shows", "shows"];
    const names = [...Object.keys(inTab), ...Object.keys(others), ...often];
    const goesOn = async (what: string) => {
      const tab = random(2);
      log.push({ at: Date.now(), what: `${what}${inTab[what] ? ` in ${tab}` : ""}, ${how}` });
      await (inTab[what]?.(tabs[tab]!) ?? others[what]!()).catch(() => log.push({ at: Date.now(), what: "(not possible)" }));
      await nap(200 + random(1200));
    };
    const rests = async () => {
      how = "ok";
      const core = await agent.read(id);
      for (const n of tabs.keys()) await expect.poll(() => frames.findLast(({ tab }) => tab === n)?.now?.view, { timeout: 40_000 }).toBe(core.view);
    };
    for (let step = 0; step < 16; step++) {
      how = ["ok", "ok", "ok", "ok", "never came", "answer lost", "comes late", "answers late", "refused", "away", "maybe saved", "maybe not saved"][random(12)]!;
      await goesOn(names[random(names.length)]!);
    }
    how = "ok";
    await nap(5500);
    await rests();
    if (random(2)) {
      await trial.ask("page", { do: "drop", project: "bar", plan: id });
      await rests();
      await nap(500);
    }
    const core = await agent.read(id);
    const wrong = new Map<string, string>();
    for (const frame of frames.filter(({ isUnsure }) => !isUnsure)) {
      const before = log.filter(({ at }) => at <= frame.at).slice(-7).map(({ what }) => what).join(" > ");
      for (const what of wrongIn(frame, agentWrote, core)) if (!wrong.has(what)) wrong.set(what, `${what}\n  in tab ${frame.tab} at ${frame.where}: "${frame.text}"\n  after ${before}`);
    }
    expect([...wrong.values()].join("\n"), `${frames.length} frames`).toBe("");
    expect(new Set(frames.map(({ height }) => height)).size, "the bar has one height").toBe(1);
  });
}
