// Each press is on its way, saved, not saved, or nobody knows yet, and the page says which. What nobody knows is forgotten by
// nothing that the owner does elsewhere: a look settles it, or a new press on the same thing.
import { expect, type Page, type Route } from "@playwright/test";
import { test } from "./still.ts";
import { type Agent, approve, card, next, plan, Trial, whole } from "./trial.ts";

type Got = any;
type Ask = { id: string; do: string; args?: Got };
const trial = new Trial();
let agent: Agent;
test.describe.configure({ timeout: 90_000 });
test.beforeAll(async () => {
  agent = await trial.project("press");
});
/** Every text that the bar had, also one that stood there for one frame. */
test.beforeEach(async ({ page, context }) => {
  await context.addInitScript(() => {
    const w = window as Got;
    w.heard = [];
    const frame = () => {
      requestAnimationFrame(frame);
      const text = document.querySelector<HTMLElement>(".bar .says")?.innerText.replace(/\s+/g, " ").trim();
      if (text && w.heard.at(-1) !== text) w.heard.push(text);
    };
    requestAnimationFrame(frame);
  });
  await trial.known(page);
});
const heard = async (page: Page) => (await page.evaluate(() => (window as Got).heard as string[])).join("\n");

const [WAY, ABOUT] = ["They are deleted too", "The orders of a deleted user"];
const STORE = { field: "store", says: "it is away, or busy", instead: "the same ask again" };
const BROKE = { field: "blueprint", says: "it broke here, and may have been saved", instead: "the same ask again, with the same id" };
const bar = (page: Page) => page.locator(".bar .says");
const alert = (page: Page) => page.getByRole("alert");
const mark = (page: Page) => page.getByRole("checkbox", { name: /The mail service/ });
const undo = (page: Page) => page.getByRole("button", { name: "Undo" });
const stop = (page: Page) => page.getByRole("button", { name: "Stop", exact: true });
const way = (page: Page) => page.getByRole("button", { name: WAY });
const nap = (ms: number) => new Promise((done) => setTimeout(done, ms));
const asks = (args: object) => ({ project: "press", ...args });
const own = async (id: string, on: string, args: object) => trial.ask("page", asks({ do: "say", plan: id, args: { on, ...args, saw: (await agent.read(id)).marks[on] } }));
const yes = async (id: string) => trial.ask("page", asks({ do: "approve", plan: id, args: { saw: (await agent.read(id)).view } }));
const agentWrites = async (id: string, set: object = { build: "Another way" }) => {
  const { rev } = await agent.read(id);
  await agent.run({ do: "write", plan: id, args: { rev, set } });
  await agent.run({ do: "send", plan: id, args: { rev: rev + 1 } });
};

type Does = (route: Route, ask: Ask) => Promise<unknown>;
const goes: Does = (route) => route.continue();
const never: Does = (route) => route.abort();
const answerLost: Does = async (route) => {
  await route.fetch();
  await route.abort();
};
const refuses = (why: object): Does => (route, ask) => route.fulfill({ json: { id: ask.id, ok: false, why } });
/** It is saved all the same. */
const savesAndSays = (why: object): Does => async (route, ask) => {
  await route.fetch();
  await refuses(why)(route, ask);
};
/** What becomes of each press, and of each look. Both can be changed at any time. */
async function network(page: Page) {
  const is = { press: goes, look: goes, health: goes, out: [] as Ask[] };
  await page.route(/\/(ask|health)$/, async (route) => {
    const ask: Ask | undefined = route.request().url().endsWith("/ask") ? route.request().postDataJSON() : undefined;
    const isPress = !!ask && ["say", "approve", "drop"].includes(ask.do);
    if (isPress) is.out.push(ask);
    await (ask ? (isPress ? is.press : is.look) : is.health)(route, ask ?? { id: "", do: "health" }).catch(() => {});
  });
  const away = () => void Object.assign(is, { press: never, look: never, health: never });
  const back = () => void Object.assign(is, { press: goes, look: goes, health: goes });
  /** The looks wait until this is called. */
  const holdsLooks = () => {
    const { promise, resolve } = Promise.withResolvers<void>();
    is.look = async (route) => {
      await promise;
      await route.continue();
    };
    return () => {
      is.look = goes;
      resolve();
    };
  };
  return { is, away, back, holdsLooks };
}
const opens = async (page: Page, id: string, screen: string) => {
  const at = await agent.sends(id, plan());
  await page.goto(`${at}/${screen}`);
  await expect(screen === "plan" ? whole(page) : card(page)).toBeVisible();
  return at;
};
const MAYBE = `Maybe this isn’t sent: “${WAY}” for “${ABOUT}”. Blueprint didn’t answer. The page looks again.`;
const DOUBTS = "Blueprint didn’t say yes or no.";

test("a refused yes is told as refused, and never as one that nobody knows of", async ({ page }) => {
  await opens(page, "changed", "plan");
  const net = await network(page);
  const looks = net.holdsLooks();
  await approve(page).click();
  await agentWrites("changed");
  await expect(alert(page)).toHaveText("Your yes didn’t count: the plan changed before it came.", { timeout: 15_000 });
  await expect(approve(page)).toBeDisabled();
  looks();
  await expect(alert(page)).toHaveText("The plan changed before your yes came, so nothing is approved.", { timeout: 15_000 });
  expect(await heard(page)).not.toContain(DOUBTS);
});

test("a yes that the store couldn't save is told as that for as long as it is away", async ({ page }) => {
  await opens(page, "store", "plan");
  const { is } = await network(page);
  await approve(page).click();
  is.press = is.look = refuses(STORE);
  await expect(alert(page)).toHaveText("Your yes didn’t count: Blueprint couldn’t save it. Press again.", { timeout: 15_000 });
  await nap(7000);
  await expect(alert(page)).toHaveText("Your yes didn’t count: Blueprint couldn’t save it. Press again.");
  // It says that they can.
  await expect(approve(page)).toBeEnabled();
  is.press = is.look = goes;
  await expect(alert(page)).toHaveText("Nothing is approved. Blueprint couldn’t save it. Press again.", { timeout: 15_000 });
  expect(await heard(page)).not.toContain(DOUBTS);
});

for (const isSaved of [false, true]) {
  test(`a way that nobody knows of outlives Next, and is told: ${isSaved ? "saved" : "not saved"}`, async ({ page }) => {
    const id = `next-${isSaved}`;
    const at = await opens(page, id, "decide/orders");
    const { is, away, back } = await network(page);
    away();
    if (isSaved) is.press = answerLost;
    await way(page).click();
    await expect(alert(page)).toHaveText(MAYBE, { timeout: 15_000 });
    await expect(bar(page)).toContainText("You can go on, and still hear of it.");
    await expect(card(page).getByRole("status")).toContainText("Nobody knows yet whether your last press here is saved.");
    is.press = never;
    await next(page).click();
    await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("Only an admin");
    await expect(alert(page)).toContainText(`“${WAY}” for “${ABOUT}”`);
    await page.goto(`${at}/plan`);
    await expect(whole(page)).toBeVisible();
    await expect(page.getByText(`Maybe not saved: ${WAY}`, { exact: true }).filter({ visible: true })).toHaveCount(1);
    await expect(approve(page)).toBeDisabled();
    expect(await heard(page)).not.toContain("Not saved: “They");
    back();
    if (isSaved) {
      await expect(bar(page)).toContainText("The agent still works on 1 thing you said.", { timeout: 15_000 });
      expect(await heard(page)).not.toContain("Not saved: “They");
      return;
    }
    await expect(alert(page)).toContainText(`Not saved: “${WAY}” for “${ABOUT}”. It didn’t arrive. Press again.`, { timeout: 15_000 });
    await expect(bar(page)).toContainText("Look at it, then approve.");
    await expect(approve(page)).toBeDisabled();
    expect((await agent.read(id)).lines).toEqual([]);
    // They saw it. Now Next lets go of it.
    await page.getByRole("button", { name: "Show it" }).click();
    await expect(bar(page)).toContainText("Next goes on without your last press.");
    await next(page).click();
    await expect(bar(page)).not.toContainText(WAY);
  });
}

test("a Stop that nobody knows of outlives a mark, and is told until nobody builds", async ({ page }) => {
  const at = await agent.sends("stop", plan());
  await yes("stop");
  await page.goto(`${at}/plan`);
  const { away, back, is } = await network(page);
  await expect(stop(page)).toBeVisible();
  await expect(bar(page)).toContainText("You approved this. The building waits for you.");
  away();
  await stop(page).click();
  const DOUBT = "Maybe this isn’t sent: your Stop. Until it arrives, the agent may go on building.";
  await expect(alert(page)).toHaveText(DOUBT, { timeout: 15_000 });
  // It may be stopped, so nothing says what the agent does.
  await expect(bar(page)).not.toContainText(/You approved this|builds it|waits for you/);
  await mark(page).click();
  await expect(alert(page)).toContainText("your Stop");
  await expect(alert(page)).toContainText("your mark on", { timeout: 15_000 });
  back();
  await expect(alert(page)).toContainText("Not saved: your Stop", { timeout: 15_000 });
  // One more press doesn't make it untrue.
  await mark(page).click();
  await expect(mark(page)).toBeChecked({ timeout: 15_000 });
  await expect(alert(page)).toHaveText("Not saved: your Stop. It didn’t arrive. Press again. Until it arrives, the agent may go on building.");
  expect(is.out.at(-1)?.args.ready).toBe(true);
  await stop(page).click();
  await expect(alert(page)).toHaveCount(0, { timeout: 15_000 });
  await expect.poll(async () => !!(await agent.read("stop")).stopped).toBe(true);
});

// The screen is from before the press then, so it tells nothing of it.
for (const [by, why] of Object.entries({ store: STORE, blueprint: { ...BROKE, says: "it broke here" } })) {
  for (const [became, does] of Object.entries({ saved: answerLost, "not saved": never })) {
    test(`a look that is refused by ${by} settles nothing: ${became}`, async ({ page }) => {
      const id = `refused-look-${by}-${became.replace(" ", "-")}`;
      await opens(page, id, "plan");
      const { is, back } = await network(page);
      is.look = refuses(why);
      is.press = does;
      await mark(page).click();
      await expect(alert(page)).toContainText("Maybe this isn’t sent: your mark on", { timeout: 15_000 });
      // It looks again by itself, and each time it is refused.
      let looks = 0;
      is.look = async (route, ask) => {
        looks++;
        await refuses(why)(route, ask);
      };
      await expect.poll(() => looks, { timeout: 20_000 }).toBeGreaterThan(3);
      await expect(alert(page)).toContainText("Maybe this isn’t sent: your mark on");
      expect(await heard(page)).not.toContain("Not saved");
      back();
      if (became === "saved") {
        await expect(alert(page)).toHaveCount(0, { timeout: 15_000 });
        await expect(mark(page)).toBeChecked();
      } else await expect(alert(page)).toContainText("Not saved: your mark on", { timeout: 15_000 });
    });
  }
}

// Going back to the agent's own way gives the agent something to do only when somebody wrote for the other one.
for (const hasWritten of [false, true]) {
  for (const [became, does] of Object.entries({ saved: answerLost, "not saved": never })) {
    test(`a way back that nobody knows of, ${hasWritten ? "after" : "before"} the agent wrote for the other one: ${became}`, async ({ page }) => {
      const id = `goes-back-${hasWritten}-${became.replace(" ", "-")}`;
      const at = await agent.sends(id, plan());
      await own(id, "decisions/orders", { choose: WAY });
      if (hasWritten) await agent.run({ do: "write", plan: id, args: { rev: (await agent.read(id)).rev, set: { build: "Another way" } } });
      await page.goto(`${at}/decide/orders`);
      await expect(way(page)).toHaveAttribute("aria-pressed", "true");
      const { away, back, is } = await network(page);
      away();
      is.press = does;
      await page.getByRole("button", { name: "They stay, without the name" }).click();
      await expect(alert(page)).toContainText("Maybe this isn’t sent: “They stay, without the name”", { timeout: 15_000 });
      await expect(card(page)).toContainText("Nobody knows yet whether your last press here is saved.", { useInnerText: true });
      back();
      if (became === "saved") await expect(alert(page)).toHaveCount(0, { timeout: 15_000 });
      else await expect(alert(page)).toContainText("It isn’t so now. Press again.", { timeout: 15_000 });
      await expect(way(page)).toHaveAttribute("aria-pressed", `${became !== "saved"}`);
      const { lines } = await agent.read(id);
      expect(lines.some((line: Got) => line.chosen && !line.closed && line.words !== WAY)).toBe(became === "saved" && hasWritten);
    });
  }
}

test("a yes that nobody knows of outlives a mark", async ({ page }) => {
  await opens(page, "yes-mark", "plan");
  const { away, back } = await network(page);
  away();
  await approve(page).click();
  await expect(bar(page)).toContainText(DOUBTS, { timeout: 20_000 });
  await mark(page).click();
  await expect(alert(page)).toContainText("Maybe this isn’t sent: your mark on", { timeout: 15_000 });
  await expect(bar(page)).toContainText(DOUBTS);
  back();
  await expect(bar(page)).toContainText("Your yes didn’t arrive: it isn’t approved. Press again.", { timeout: 15_000 });
  expect((await agent.read("yes-mark")).stage).toBe("with the owner");
});

test("a Stop that was refused because nobody builds says no more than that", async ({ page }) => {
  const at = await agent.sends("nobody", plan());
  await yes("nobody");
  await page.goto(`${at}/plan`);
  await expect(stop(page)).toBeVisible();
  const looks = (await network(page)).holdsLooks();
  await trial.ask("page", asks({ do: "say", plan: "nobody", args: { on: "plan", words: "Wait" } }));
  await stop(page).click();
  await expect(alert(page)).toHaveText(/^Not saved: your Stop\. This was refused: nobody builds it: it is with the owner\.$/, { timeout: 15_000 });
  looks();
  await expect(alert(page)).toHaveCount(0, { timeout: 15_000 });
});

for (const isSaved of [false, true]) {
  test(`"may have been saved" is told as that, and then as ${isSaved ? "saved" : "not saved"}`, async ({ page }) => {
    const id = `broke-${isSaved}`;
    await opens(page, id, "decide/orders");
    const net = await network(page);
    const looks = net.holdsLooks();
    net.is.press = (isSaved ? savesAndSays : refuses)(BROKE);
    await way(page).click();
    await expect(alert(page)).toHaveText(`Maybe this isn’t saved: “${WAY}” for “${ABOUT}”. Blueprint couldn’t tell. The page looks again.`, { timeout: 15_000 });
    looks();
    if (isSaved) {
      await expect(card(page).getByText("You take this one")).toBeVisible({ timeout: 15_000 });
      await expect(alert(page)).toHaveCount(0);
      expect(await heard(page)).not.toContain("Not saved");
    } else await expect(alert(page)).toHaveText(`Not saved: “${WAY}” for “${ABOUT}”. It broke in Blueprint. Press again.`, { timeout: 15_000 });
  });
}

test("a yes that may have been saved isn't told as refused", async ({ page }) => {
  await opens(page, "broke-yes", "plan");
  const net = await network(page);
  net.is.press = savesAndSays(BROKE);
  await approve(page).click();
  await expect(bar(page)).toContainText("You approved this.", { timeout: 15_000 });
  expect(await heard(page)).not.toMatch(/nothing is approved|Nothing is approved|didn’t count/);
});

test("a first try that is saved isn't told as refused because a second one is", async ({ page }) => {
  await opens(page, "tries", "decide/orders");
  const net = await network(page);
  const looks = net.holdsLooks();
  net.is.press = async (route, ask) => {
    net.is.press = refuses(STORE);
    await answerLost(route, ask);
  };
  await way(page).click();
  await expect(alert(page)).toContainText("Maybe this isn’t saved", { timeout: 15_000 });
  expect(net.is.out.map(({ id }) => id)).toEqual([net.is.out[0]!.id, net.is.out[0]!.id]);
  looks();
  await expect(card(page).getByText("You take this one")).toBeVisible({ timeout: 15_000 });
  await expect(alert(page)).toHaveCount(0);
  expect(await heard(page)).not.toContain("Not saved");
});

for (const ends of ["saved", "not saved"] as const) {
  test(`a yes waits with its Undo while nobody knows of a mark, which is ${ends}`, async ({ page }) => {
    const id = `waits-${ends === "saved"}`;
    await opens(page, id, "plan");
    const { is, away, back } = await network(page);
    await approve(page).click();
    away();
    if (ends === "saved") is.press = answerLost;
    await mark(page).click();
    await expect(alert(page)).toContainText("Maybe this isn’t sent: your mark on", { timeout: 15_000 });
    // Longer than the five seconds.
    await nap(6000);
    await expect(undo(page)).toBeVisible();
    await expect(bar(page)).toContainText("Your yes waits until that is saved.");
    expect(is.out.filter((ask) => ask.do === "approve")).toEqual([]);
    back();
    if (ends === "saved") {
      await expect(bar(page)).toContainText("You approved this.", { timeout: 20_000 });
      expect(await heard(page)).not.toMatch(/othing is approved|Not saved/);
      return;
    }
    await expect(alert(page)).toContainText("Something that you said wasn’t saved, so nothing is approved.", { timeout: 20_000 });
    await expect(undo(page)).toHaveCount(0);
    await nap(6000);
    expect((await agent.read(id)).stage).toBe("with the owner");
  });
}

test("a yes that waited long doesn't count for a plan that changed meanwhile, and the owner hears it", async ({ page }) => {
  await opens(page, "long", "plan");
  const { is, away, back } = await network(page);
  await approve(page).click();
  away();
  is.press = answerLost;
  await mark(page).click();
  await expect(alert(page)).toContainText("Maybe this isn’t sent: your mark on", { timeout: 15_000 });
  await agentWrites("long");
  await nap(20_000);
  await expect(undo(page)).toBeVisible();
  back();
  await expect(alert(page)).toHaveText("The plan changed before your yes came, so nothing is approved.", { timeout: 20_000 });
  await expect(undo(page)).toHaveCount(0);
  expect(await agent.read("long")).toMatchObject({ stage: "with the owner", ready: { mail: {} } });
});

test("Undo takes back a yes that waits, and one that is left there doesn't go out behind the owner's back", async ({ page }) => {
  await opens(page, "left", "plan");
  const { is, away, back } = await network(page);
  const waits = async () => {
    away();
    await approve(page).click();
    is.press = answerLost;
    await mark(page).click();
    await expect(alert(page)).toContainText("Maybe this isn’t sent: ", { timeout: 15_000 });
    await expect(undo(page)).toBeVisible();
  };
  await waits();
  await undo(page).click();
  await expect(bar(page)).not.toContainText("Your yes");
  back();
  await expect(mark(page)).toBeChecked({ timeout: 15_000 });
  await waits();
  // There is no Undo on the other screen.
  await page.getByRole("link", { name: "Decisions", exact: true }).click();
  await expect(alert(page)).toContainText("Your yes didn’t go out. Press again.");
  back();
  await expect(alert(page)).toHaveText("Your yes didn’t arrive: it isn’t approved. Press again.", { timeout: 15_000 });
  await nap(6000);
  expect((await agent.read("left")).stage).toBe("with the owner");
});

test("a yes that never went out isn't told as one that nobody knows of", async ({ page, context }) => {
  const at = await opens(page, "crash", "plan");
  await approve(page).click();
  await expect(undo(page)).toBeVisible();
  await page.goto("chrome://crash").catch(() => {});
  const back = await context.newPage();
  await trial.known(back);
  await back.goto(`${at}/plan`);
  await expect(alert(back)).toHaveText("Your yes didn’t arrive: it isn’t approved. Press again.", { timeout: 15_000 });
  expect(await heard(back)).not.toContain(DOUBTS);
});

test("what is saved is told as saved, also before a look has it", async ({ page }) => {
  await opens(page, "saved", "plan");
  const net = await network(page);
  const looks = net.holdsLooks();
  await mark(page).click();
  await expect(bar(page)).toHaveText("What you said is saved.");
  await expect(approve(page)).toBeDisabled();
  looks();
});

test("a yes that is saved is told as saved, also before a look has it", async ({ page }) => {
  await opens(page, "saved-2", "plan");
  const looks = (await network(page)).holdsLooks();
  await approve(page).click();
  await expect(bar(page)).toHaveText("Your yes is saved.", { timeout: 15_000 });
  looks();
});

test("a mark that arrived and was taken back elsewhere isn't told as one that didn't arrive", async ({ page }) => {
  await opens(page, "back", "plan");
  const net = await network(page);
  const looks = net.holdsLooks();
  net.is.press = answerLost;
  await mark(page).click();
  await expect(alert(page)).toContainText("Maybe this isn’t sent: your mark on", { timeout: 15_000 });
  await own("back", "setup/mail", { ready: false });
  looks();
  await expect(alert(page)).toHaveText(/^Not saved: your mark on “.+”\. It isn’t there now\. Press again\.$/, { timeout: 15_000 });
});

test("other words don't take the place of words that nobody knows of", async ({ page }) => {
  await opens(page, "words", "plan");
  const net = await network(page);
  await page.getByRole("button", { name: "Write to the agent about the whole plan" }).click();
  const field = page.getByRole("textbox", { name: "About the whole plan" });
  const send = page.getByRole("button", { name: "Send it to the agent" }).last();
  net.away();
  await field.fill("Not on a Friday");
  await send.click();
  await expect(alert(page)).toContainText("Maybe this isn’t sent: “Not on a Friday”.", { timeout: 15_000 });
  const looks = net.holdsLooks();
  net.is.press = net.is.health = goes;
  await field.fill("Nor on a Monday");
  await send.click();
  await expect.poll(async () => (await agent.read("words")).lines.length).toBe(1);
  await expect(alert(page)).toContainText("“Not on a Friday”");
  looks();
  // It stands in its field again, and goes out from there.
  await expect(alert(page)).toHaveText("Not saved: “Not on a Friday”. It didn’t arrive. Press again. What you typed is still here.", { timeout: 15_000 });
  await expect(field).toHaveValue("Not on a Friday");
  // Thrown away while nobody knows, it is let go once it is known that it isn't there.
  net.away();
  await send.click();
  await expect(alert(page)).toContainText("Maybe this isn’t sent", { timeout: 15_000 });
  await page.getByRole("button", { name: "Throw it away" }).last().click();
  await expect(alert(page)).toContainText("Maybe this isn’t sent: “Not on a Friday”.");
  // Nor does it come back when others are saved there.
  const later = net.holdsLooks();
  net.is.press = net.is.health = goes;
  await field.fill("Nor in May");
  await send.click();
  await expect.poll(async () => (await agent.read("words")).lines.length).toBe(2);
  await expect(alert(page)).toContainText("“Not on a Friday”");
  later();
  await expect(bar(page)).toHaveText("The agent still works on 2 things you said. You approve after that.", { timeout: 15_000 });
  await expect(page.locator(".unsent")).toHaveCount(0);
  expect((await agent.read("words")).lines.map((line: Got) => line.words)).toEqual(["Nor on a Monday", "Nor in May"]);
});

/** Every sentence that the bar of a decision has of its own, letter by letter. */
test("the bar of a decision says what Next does", async ({ page }) => {
  await opens(page, "says", "decide/orders");
  const { is, away, back } = await network(page);
  const at = page.url();
  /** With the space between what went wrong and the rest. */
  const says = (text: string) => expect(bar(page)).toHaveText(text, { useInnerText: true, timeout: 15_000 });
  const comes = async () => {
    await page.goto(at);
    await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("They stay, without the name");
  };
  await says("Next leaves it like this.");
  is.press = refuses(STORE);
  await way(page).click();
  const LOST = `Not saved: “${WAY}” for “${ABOUT}”. Blueprint couldn’t save it. Press again.`;
  await says(`${LOST} Next goes on without your last press.`);
  await next(page).click();
  is.press = goes;
  await comes();
  away();
  await way(page).click();
  await expect(bar(page)).toContainText(MAYBE, { timeout: 15_000 });
  await expect(bar(page)).toHaveText(/You can go on, and still hear of it\.\s*$/, { useInnerText: true });
  back();
  await says(`Not saved: “${WAY}” for “${ABOUT}”. It didn’t arrive. Press again. Next goes on without your last press.`);
  await way(page).click();
  await says("Your way stays.");
  await page.getByRole("button", { name: /None of these/ }).click();
  await card(page).getByRole("textbox").fill("Ask me first");
  await says("Next sends what you wrote to the agent.");
  await card(page).getByRole("button", { name: "Throw it away" }).click();
  await agent.run({ do: "write", plan: "says", args: { rev: 1, set: {}, remove: ["decisions/orders"] } });
  await page.getByRole("button", { name: "Show the new one" }).click({ timeout: 15_000 });
  await says("Next goes on without it.");
});

for (const width of [320, 360, 390, 1280]) {
  test(`what has no room in the bar has a sign at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await opens(page, `room-${width}`, "decide/orders");
    const { is } = await network(page);
    const says = bar(page);
    /** Whether text goes on below, and whether that end looks otherwise than the rest of the bar. */
    const looks = async () => {
      await page.addStyleTag({ content: ".says, .says * { color: transparent !important }" });
      const { x, y, width, height } = (await says.boundingBox())!;
      const strip = (top: number) => page.screenshot({ clip: { x: Math.ceil(x) + 2, y: Math.round(top), width: Math.floor(width) - 24, height: 4 } });
      const [middle, end] = [await strip(y + height / 2), await strip(y + height - 5)];
      return { goesOn: await says.evaluate((one) => one.scrollHeight - one.clientHeight - one.scrollTop > 1), isLit: !middle.equals(end) };
    };
    expect(await looks()).toEqual({ goesOn: false, isLit: false });
    is.press = refuses({ ...STORE, field: "on", says: "nobody knows why, and it takes many words to say so ".repeat(12) });
    await way(page).click();
    await expect(alert(page)).toContainText("Not saved", { timeout: 15_000 });
    expect(await looks()).toEqual({ goesOn: true, isLit: true });
    await says.evaluate((one) => one.scrollTo(0, one.scrollHeight));
    expect(await looks()).toEqual({ goesOn: false, isLit: false });
  });
}

test("what an earlier version of the page kept has its state, and nothing of it is lost", async ({ page }) => {
  const at = await agent.sends("older", plan());
  const { marks } = await agent.read("older");
  await page.goto(`${trial.page}/health`);
  await page.evaluate(([project, saw, why]) => {
    const put = (id: string, args: object, more: object) =>
      localStorage.setItem(`blueprint/said/${project}/older/${id}`, JSON.stringify({ id, by: "gone", turn: 1, rev: 1, ask: { do: "say", project, plan: "older", args }, ended: 2, ...more }));
    localStorage.setItem(`blueprint/draft/${project}/older/plan`, JSON.stringify("Not on a Friday"));
    put("a", { on: "decisions/orders", choose: "They are deleted too", saw }, { about: "The orders of a deleted user", why: "away" });
    put("b", { on: "plan", words: "Not on a Friday" }, { field: "plan", why });
  }, [agent.project, marks["decisions/orders"], STORE] as const);
  await page.goto(`${at}/plan`);
  await expect(alert(page)).toContainText(`“${WAY}” for “${ABOUT}”`, { timeout: 15_000 });
  await expect(alert(page)).toContainText("Not saved: “Not on a Friday”. Blueprint couldn’t save it. Press again.");
  await expect(alert(page)).toContainText("It didn’t arrive. Press again.");
});
