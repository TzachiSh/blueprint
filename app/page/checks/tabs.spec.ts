// Two tabs share what the owner said and the plan doesn't have yet. Each shows a press until a look of its own tells what became of it,
// also when another tab knew it earlier. Here the looks of the first tab come late, and those of the others at once.
import { expect, type Page } from "@playwright/test";
import { test } from "./still.ts";
import { type Agent, approves, example, SAVED_BOX, Trial } from "./trial.ts";

const trial = new Trial();
const OWN = "contract/orders/a";
const line = (says: string) => ({ says, step: Object.keys(example()).find((key) => key.startsWith("steps/"))?.slice(6), check: { does: "Open the list", gives: "It is there" } });
const things = { "things/orders": { name: "Orders", label: "entity", about: "What a user bought", state: "there", uses: [] } };
const button = (page: Page, name: RegExp | string) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();

let agent: Agent;
test.beforeEach(async ({ context }, { testId }) => {
  agent = await trial.project(`tabs-${testId}`);
  context.setDefaultTimeout(20_000);
});
/** Approved, and then one line differs. Without a reason it asks for an answer. */
async function changed(plan: string, hasReason: boolean): Promise<void> {
  await agent.sends(plan, { ...example(), ...things, [OWN]: line("Old") });
  await trial.ask("page", { do: "approve", project: agent.project, plan, args: { saw: (await agent.read(plan)).view } });
  const was = hasReason ? [{ line: "orders/a", name: "The list", why: "It is shorter" }] : [];
  const { rev } = await agent.read(plan);
  const wrote = await agent.run({ do: "write", plan, args: { rev, set: { [OWN]: line("New"), short: { gets: "A better list", lost: [], was } } } });
  await agent.run({ do: "send", plan, args: { rev: wrote.rev } });
}
/** The answers of the looks of this tab come later than those of the others. */
const looksLate = (page: Page) =>
  page.route("**/ask", async (route) => {
    if (route.request().postDataJSON().do !== "read") return route.continue();
    const response = await route.fetch();
    await new Promise((done) => setTimeout(done, 3000));
    await route.fulfill({ response });
  });
/** What the page says of the press, one entry for each change: not at all, on its way, or that the plan has it. */
async function follows(page: Page, has?: string): Promise<() => Promise<string[]>> {
  const all = await page.evaluateHandle((has) => {
    const all: string[] = [];
    const frame = () => {
      const bar = document.querySelector<HTMLElement>(".bar")?.innerText ?? "";
      const isThere = (has !== undefined && !!document.querySelector(has)) || bar.includes("Change requested");
      const is = isThere ? "there" : /Sending|Approving/.test(bar) ? "on its way" : "nothing";
      if (is !== all.at(-1)) all.push(is);
      requestAnimationFrame(frame);
    };
    frame();
    return all;
  }, has);
  return () => all.evaluate((all) => [...all]);
}
const approvedAlready = async (plan: string) => void (await trial.ask("page", { do: "approve", project: agent.project, plan, args: { saw: (await agent.read(plan)).view } }));
async function opens(tab: Page, plan: string): Promise<void> {
  await trial.known(tab);
  await tab.goto(`${trial.page}/#/${agent.project}/${plan}/plan`);
  await expect(tab.locator(".approval")).toBeVisible();
}

const PRESSES: Record<string, { before: () => Promise<unknown>; press: (page: Page) => Promise<void>; has?: string }> = {
  Approve: { before: () => agent.sends("one", example()), press: approves, has: ".after-yes .stop:not([style*=hidden])" },
  Stop: { before: async () => (await agent.sends("one", example()), await approvedAlready("one")), press: (page) => button(page, "Stop").click(), has: "[data-is=stopped]" },
  Setup: { before: () => agent.sends("one", example()), press: (page) => page.getByRole("checkbox").first().click(), has: `.approval ${SAVED_BOX}:checked` },
  Restore: { before: () => changed("one", true), press: (page) => button(page, "Revert").click() },
  Accept: { before: () => changed("one", false), press: (page) => button(page, "Accept").click(), has: ".change [aria-pressed=true]" },
};
for (const [name, { before, press, has }] of Object.entries(PRESSES)) {
  test(`${name} never vanishes from the tab where it was pressed, when others know earlier what became of it`, async ({ page, context }) => {
    await before();
    const other = await context.newPage();
    for (const tab of [page, other]) await opens(tab, "one");
    await page.bringToFront();
    await looksLate(page);
    const said = await follows(page, has);
    // Either tab may send it.
    const saved = context.waitForEvent("response", (one) => one.url().endsWith("/ask") && ["say", "approve"].includes(one.request().postDataJSON().do));
    await press(page);
    await saved;
    // It looks after that, so it knows, and has nothing more to send.
    await other.reload();
    await expect.poll(async () => (await said()).at(-1), { timeout: 20_000 }).toBe("there");
    expect(await said()).toEqual(["nothing", "on its way", "there"]);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });
}

test("what they type again in another tab stays, when the first tab hears late that the same words were saved", async ({ page, context }) => {
  await agent.sends("typed", example());
  const other = await context.newPage();
  for (const tab of [page, other]) await opens(tab, "typed");
  const field = (tab: Page) => tab.getByRole("dialog").getByRole("textbox", { name: "Question or change" });
  await looksLate(page);
  await button(page, "Change").click();
  await field(page).fill("Wait");
  await page.getByRole("dialog").getByRole("button", { name: "Send", exact: true }).click();
  // The other one has looked, so it took the press out. The first still waits for its look.
  await expect(other.locator(".bar")).toContainText("Waiting for agent", { useInnerText: true, timeout: 15_000 });
  await button(other, "Change").click();
  // What was sent still stands in the field, and typed once more it is new.
  await field(other).fill("Wait for me");
  await field(other).fill("Wait");
  await expect(page.locator(".bar")).toContainText("Waiting for agent", { useInnerText: true, timeout: 20_000 });
  // Not after a reload: there the browser fills in by itself what stood in the field.
  const third = await context.newPage();
  await opens(third, "typed");
  await button(third, "Change").click();
  for (const tab of [other, third]) await expect(field(tab)).toHaveValue("Wait");
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("a tab whose looks fail goes by the plan as soon as one comes back, also for what others took out", async ({ page, context }) => {
  await changed("one", true);
  const other = await context.newPage();
  for (const tab of [page, other]) await opens(tab, "one");
  await page.route("**/ask", (route) => (route.request().postDataJSON().do === "read" ? route.abort() : route.continue()));
  await button(page, "Revert").click();
  await expect(other.locator(".bar")).toContainText("Change requested", { useInnerText: true, timeout: 15_000 });
  await expect(page.locator(".bar")).toContainText("Sending", { useInnerText: true });
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await expect(page.locator(".bar")).toContainText("Change requested", { useInnerText: true, timeout: 40_000 });
});

test("that a press isn’t saved, and that they let it go, comes to a tab whose looks are late", async ({ page, context }) => {
  await changed("one", true);
  const other = await context.newPage();
  for (const tab of [page, other]) await opens(tab, "one");
  await looksLate(other);
  await page.route("**/ask", (route) => (route.request().postDataJSON().do === "say" ? route.abort() : route.continue()));
  await button(page, "Revert").click();
  for (const tab of [page, other]) await expect(tab.locator(".bar")).toContainText("Not saved", { useInnerText: true, timeout: 15_000 });
  await button(page, "Not saved").click();
  await page.getByRole("dialog").getByRole("button", { name: "Discard" }).filter({ visible: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  for (const tab of [page, other]) {
    await expect(tab.locator(".bar")).not.toContainText("Not saved", { useInnerText: true, timeout: 15_000 });
    await expect(tab.locator(".act .yes")).toBeEnabled();
  }
  await other.unrouteAll({ behavior: "ignoreErrors" });
});

/** Where they write something about the whole plan, with its button. */
const field = (page: Page) => page.locator(".pop").getByRole("textbox", { name: "Question or change" });
const send = (page: Page) => page.locator(".pop .page").filter({ visible: true }).getByRole("button", { name: "Send", exact: true });
const discard = (page: Page) => page.locator(".pop .page").filter({ visible: true }).getByRole("button", { name: "Discard", exact: true });
async function writesIn(tab: Page): Promise<void> {
  await trial.known(tab);
  await tab.goto(`${trial.page}/#/${agent.project}/one/plan/ask`);
  await expect(field(tab)).toBeVisible();
}
/** Whatever this tab asks of this kind waits until the check lets it go, one by one or all. `came` counts them. */
async function holds(page: Page, what: "read" | "say") {
  const waits: (() => void)[] = [];
  let isOpen = false;
  const is = { came: 0, letsFirst: () => waits.shift()?.(), lets: () => ((isOpen = true), waits.forEach((go) => go())) };
  await page.route("**/ask", async (route) => {
    if (route.request().postDataJSON().do !== what) return route.fallback();
    is.came++;
    if (!isOpen) await new Promise<void>((go) => waits.push(go));
    await route.fallback();
  });
  return is;
}
/** The pressed tab has the turn to send. This one asks for it only when the check says so. */
async function waitsForTurn(tab: Page): Promise<() => Promise<void>> {
  await tab.addInitScript(() => {
    const real = navigator.locks.request.bind(navigator.locks) as (...all: unknown[]) => Promise<unknown>;
    const may = new Promise<void>((go) => Object.assign(window, { mayTurn: go }));
    navigator.locks.request = (async (name: string, ...more: unknown[]) => {
      if (name.startsWith("press/") && !sessionStorage.hadTurn) await may;
      return real(name, ...more);
    }) as typeof navigator.locks.request;
  });
  return () => tab.evaluate(() => {
    sessionStorage.hadTurn = "yes";
    (window as unknown as { mayTurn: () => void }).mayTurn();
  });
}
/** The words are saved, and this tab knows it. */
const hears = async (tab: Page) => {
  await expect(tab.locator(".bar")).toContainText("Waiting for agent", { useInnerText: true, timeout: 20_000 });
  await expect(tab.locator(".bar")).not.toContainText("Sending", { useInnerText: true });
};
const lines = async () => (await agent.read("one")).lines.map((line: { words: string }) => line.words);
/** They type it anew, over all that stands there. */
const typesAgain = async (tab: Page, words: string) => {
  await field(tab).press("ControlOrMeta+a");
  await field(tab).pressSequentially(words);
};
/** New words stand there in every tab, also after a reload, and go out as such. */
async function staysNew(tabs: Page[], words: string): Promise<void> {
  for (const isReloaded of [false, true]) {
    for (const tab of tabs) {
      if (isReloaded) await tab.reload();
      await expect(field(tab)).toHaveValue(words);
      await expect(send(tab)).toBeEnabled();
    }
  }
  expect(await lines()).toEqual([words]);
  await send(tabs[0]!).click();
  await expect.poll(lines, { timeout: 20_000 }).toEqual([words, words]);
  for (const tab of tabs) await expect(send(tab)).toBeDisabled({ timeout: 20_000 });
}
/**
 * It says that they were sent, and nothing is left to send. After a reload the field is empty. But where they typed a word more and took
 * it away again, the words stay until they discard them: only the owner takes out what they typed.
 */
async function isSent(tabs: Page[], words: string, isTyped: boolean): Promise<void> {
  for (const tab of tabs) await hears(tab);
  for (const isReloaded of [false, true]) {
    for (const tab of tabs) {
      if (isReloaded) await tab.reload();
      if (isReloaded && !isTyped) await expect(field(tab)).toHaveValue("");
      else {
        await expect(field(tab)).toHaveValue(words);
        await expect(send(tab)).toHaveAttribute("aria-pressed", "true");
      }
      await expect(send(tab)).toBeDisabled();
    }
  }
  if (isTyped) {
    await discard(tabs[0]!).click();
    for (const tab of tabs) {
      await tab.reload();
      await expect(field(tab)).toHaveValue("");
    }
  }
  expect(await lines()).toEqual([words]);
}

test("the same words typed again stay, also when other tabs hear only then that the first ones are saved", async ({ page, context }) => {
  await agent.sends("one", example());
  const [other, third] = [await context.newPage(), await context.newPage()];
  for (const tab of [other, third]) await waitsForTurn(tab);
  for (const tab of [page, other, third]) await writesIn(tab);
  const late = [await holds(page, "read"), await holds(third, "read")];
  await field(page).fill("Wait");
  await send(page).click();
  await hears(other);
  await expect(page.locator(".bar")).toContainText("Sending", { useInnerText: true });
  await typesAgain(other, "Wait");
  for (const { lets } of late) lets();
  for (const tab of [page, third]) await hears(tab);
  await staysNew([page, other, third], "Wait");
});

test("the same words typed again stay in the tab that goes on for a closed one, and the first ones don't go out again", async ({ page, context }) => {
  await agent.sends("one", example());
  const other = await context.newPage();
  const mayTurn = await waitsForTurn(other);
  for (const tab of [page, other]) await writesIn(tab);
  const saved = Promise.withResolvers<void>();
  // It is saved, and its answer never comes.
  await page.route("**/ask", async (route) => {
    if (route.request().postDataJSON().do !== "say") return route.fallback();
    await route.fetch();
    saved.resolve();
  });
  // The pressed tab never looks again, so the words still wait when it closes.
  const looks = await holds(page, "read");
  const reads = await holds(other, "read");
  const says = await holds(other, "say");
  await field(page).fill("Wait");
  await send(page).click();
  await saved.promise;
  // First the look that the bell brings, and then the one before it would send.
  await expect.poll(() => reads.came, { timeout: 20_000 }).toBe(1);
  await mayTurn();
  await page.close();
  looks.lets();
  await expect.poll(() => reads.came, { timeout: 20_000 }).toBe(2);
  reads.letsFirst();
  await hears(other);
  await typesAgain(other, "Wait");
  reads.lets();
  says.lets();
  // Whatever waited had its turn, and one more look came after it.
  await expect.poll(() => other.evaluate(async () => (await navigator.locks.query()).held?.some(({ name }) => name?.startsWith("press/")))).toBe(false);
  await other.evaluate(() => dispatchEvent(new Event("online")));
  await expect.poll(() => reads.came, { timeout: 20_000 }).toBeGreaterThan(2);
  expect(says.came).toBe(0);
  await staysNew([other], "Wait");
});

for (const first of ["another tab", "the pressed tab"]) {
  for (const [name, key] of [["a space", " "], ["a letter", "x"]] as const) {
    test(`words that are on their way stay the same after ${name} more and less, when ${first} hears first that they are saved`, async ({ page, context }) => {
      await agent.sends("one", example());
      const other = await context.newPage();
      await waitsForTurn(other);
      for (const tab of [page, other]) await writesIn(tab);
      const isOther = first === "another tab";
      const late = await holds(isOther ? page : other, "read");
      const says = await holds(page, "say");
      if (isOther) says.lets();
      await field(page).fill("Wait");
      await send(page).click();
      if (isOther) await hears(other);
      await expect(page.locator(".bar")).toContainText("Sending", { useInnerText: true });
      await field(page).press("End");
      await field(page).press(key);
      await expect(field(page)).toHaveValue(`Wait${key}`);
      await field(page).press("Backspace");
      await expect(field(page)).toHaveValue("Wait");
      says.lets();
      if (!isOther) await hears(page);
      late.lets();
      await isSent([page, other], "Wait", name === "a letter");
    });
  }
}

test("a letter that they take away again only after the words are saved makes no new words", async ({ page }) => {
  await agent.sends("one", example());
  await writesIn(page);
  const says = await holds(page, "say");
  await field(page).fill("Wait");
  await send(page).click();
  await field(page).press("End");
  await field(page).press("x");
  says.lets();
  await hears(page);
  await expect(field(page)).toHaveValue("Waitx");
  await expect(send(page)).toBeEnabled();
  await field(page).press("Backspace");
  await isSent([page], "Wait", true);
});

test("the same words typed again while the first ones are on their way are new, in every tab", async ({ page, context }) => {
  await agent.sends("one", example());
  const other = await context.newPage();
  await waitsForTurn(other);
  for (const tab of [page, other]) await writesIn(tab);
  const says = await holds(page, "say");
  await field(page).fill("Wait");
  await send(page).click();
  await field(page).fill("");
  await expect(field(page)).toHaveValue("");
  await field(page).pressSequentially("Wait");
  // Touched in the other tab, they stay what they are.
  await expect(field(other)).toHaveValue("Wait");
  await field(other).press("End");
  await field(other).press("x");
  await field(other).press("Backspace");
  says.lets();
  for (const tab of [page, other]) await hears(tab);
  await staysNew([page, other], "Wait");
});

test("words that they typed on from sent ones stay, also when what is left are the sent ones again", async ({ page }) => {
  await agent.sends("one", example());
  await writesIn(page);
  const says = await holds(page, "say");
  await field(page).fill("Use the blue one");
  await send(page).click();
  await field(page).press("End");
  await field(page).pressSequentially(" and");
  says.lets();
  await hears(page);
  await page.reload();
  await expect(field(page)).toHaveValue("Use the blue one and");
  await field(page).press("End");
  for (let n = 0; n < " and".length; n++) await field(page).press("Backspace");
  for (const isReloaded of [false, true]) {
    if (isReloaded) await page.reload();
    await expect(field(page)).toHaveValue("Use the blue one");
  }
  expect(await lines()).toEqual(["Use the blue one"]);
});

test("words that they send while the browser has no more room stay until they are saved", async ({ page }) => {
  await agent.sends("one", example());
  await writesIn(page);
  await field(page).fill("Wait");
  await page.evaluate(() => {
    // What somebody saw makes room for what they type, so that goes first.
    for (const key of Object.keys(localStorage)) if (key.startsWith("blueprint/saw/")) localStorage.removeItem(key);
    let all = "";
    for (let more = 2 ** 23; more >= 1; more /= 2) {
      try {
        localStorage.setItem("full", all + "x".repeat(more));
        all += "x".repeat(more);
      } catch {
        // Less than that.
      }
    }
  });
  await page.route("**/ask", (route) => (route.request().postDataJSON().do === "say" ? route.abort() : route.fallback()));
  await send(page).click();
  await page.reload();
  await expect(field(page)).toHaveValue("Wait");
  await expect(send(page)).toBeEnabled();
});

test("words that weren’t saved go out once, also when they typed a letter more and less meanwhile", async ({ page }) => {
  await agent.sends("one", example());
  await writesIn(page);
  const gets = Promise.withResolvers<void>();
  await page.route("**/ask", async (route) => {
    if (route.request().postDataJSON().do !== "say") return route.fallback();
    await gets.promise;
    await route.abort();
  });
  await field(page).fill("Wait");
  await send(page).click();
  await field(page).press("End");
  await field(page).press("x");
  await field(page).press("Backspace");
  await expect(send(page)).toBeDisabled();
  gets.resolve();
  await expect(page.locator(".bar")).toContainText("Not saved", { useInnerText: true, timeout: 20_000 });
  await page.reload();
  await expect(field(page)).toHaveValue("Wait");
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await send(page).click();
  await hears(page);
  await expect(page.locator(".bar")).not.toContainText("Not saved", { useInnerText: true });
  await page.reload();
  await expect(field(page)).toHaveValue("");
  expect(await lines()).toEqual(["Wait"]);
});

for (const [size, viewport] of Object.entries({ wide: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } })) {
  test(`${size}: a sentence that isn’t saved is never told as sent, also after “Try again”, and Discard throws it away`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const at = await agent.sends("one", example());
    await trial.known(page);
    await page.route("**/ask", (route) => (route.request().postDataJSON().do === "say" ? route.abort() : route.fallback()));
    const pop = page.locator(".pop .page").filter({ visible: true });
    const sentence = pop.getByRole("textbox", { name: "How it should be" });
    const sends = pop.getByRole("button", { name: "This is how it should be" });
    const rewrites = async () => {
      await page.goto(`${at}/plan/whole/${encodeURIComponent("contract/delete-user/ask")}`);
      if (!(await sentence.isVisible())) await pop.getByRole("button", { name: /^Rewrite/ }).click();
    };
    const inWindow = async (name: string) => {
      await page.goto(`${at}/plan/unsaved`);
      await pop.getByRole("button", { name, exact: true }).click();
    };
    await rewrites();
    await sentence.fill("Mine");
    await sends.click();
    await expect(page.locator(".bar")).toContainText("Not saved", { useInnerText: true, timeout: 20_000 });
    await sentence.press("End");
    await sentence.press("x");
    await sentence.press("Backspace");
    await inWindow("Try again");
    await expect(pop.locator(".not-saved")).toContainText("Still not saved", { useInnerText: true, timeout: 20_000 });
    for (const isReloaded of [false, true]) {
      if (isReloaded) await page.reload();
      await rewrites();
      await expect(sentence).toHaveValue("Mine");
      await expect(sends).toBeEnabled();
      await expect(sends).toHaveAttribute("aria-pressed", "false");
    }
    await inWindow("Discard");
    await expect(page.locator(".act .to-lost")).not.toContainText("1", { useInnerText: true });
    await page.reload();
    await expect(page.locator(".act .yes")).toBeEnabled();
    await rewrites();
    await expect(sentence).not.toHaveValue("Mine");
  });

  test(`${size}: one Discard throws away words that weren’t saved, also when they typed a letter more and less meanwhile`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await agent.sends("one", example());
    await writesIn(page);
    const gets = Promise.withResolvers<void>();
    await page.route("**/ask", async (route) => {
      if (route.request().postDataJSON().do !== "say") return route.fallback();
      await gets.promise;
      await route.abort();
    });
    await field(page).fill("Wait");
    await send(page).click();
    await field(page).press("End");
    await field(page).press("x");
    await field(page).press("Backspace");
    gets.resolve();
    await expect(page.locator(".bar")).toContainText("Not saved", { useInnerText: true, timeout: 20_000 });
    await discard(page).click();
    await expect(send(page)).toBeDisabled();
    await page.reload();
    await expect(field(page)).toHaveValue("");
    await expect(page.locator(".bar")).not.toContainText("Not saved", { useInnerText: true });
  });
}

test("a tab whose look comes late shows the newest words that weren’t saved, and none that another tab replaced", async ({ page, context }) => {
  await agent.sends("one", example());
  const other = await context.newPage();
  // So that the other one sends, whose looks are in time.
  await waitsForTurn(page);
  for (const tab of [page, other]) {
    await writesIn(tab);
    await tab.route("**/ask", (route) => (route.request().postDataJSON().do === "say" ? route.abort() : route.fallback()));
  }
  await field(other).fill("Wait");
  await send(other).click();
  for (const tab of [page, other]) await expect(tab.locator(".bar")).toContainText("Not saved", { useInnerText: true, timeout: 20_000 });
  await expect(field(page)).toHaveValue("Wait");
  const reads = await holds(page, "read");
  await typesAgain(other, "Ok");
  await send(other).click();
  await expect(discard(other)).toBeEnabled({ timeout: 20_000 });
  await expect(field(page)).toHaveValue("Ok");
  await expect(discard(page)).toBeEnabled();
  await discard(other).click();
  await expect(discard(page)).toBeDisabled();
  await expect(send(page)).toBeDisabled();
  reads.lets();
});

/** Every read is refused until `ends`, each time for another reason. `looks` begins one and waits until the page shows what it makes of it. */
async function unreadable(page: Page) {
  const codes = ["broke", "too_many", "ask_too_slow"];
  let isOver = false;
  let n = 0;
  await page.route("**/ask", async (route) => {
    const ask = route.request().postDataJSON();
    if (ask.do !== "read" || isOver) return route.fallback();
    await route.fulfill({ json: { id: ask.id, ok: false, why: { code: codes[n++ % codes.length], field: "plan", says: "it broke", instead: "again" } } });
  });
  const looks = async () => {
    const came = page.waitForResponse((got) => got.url().endsWith("/ask") && got.request().postDataJSON().do === "read");
    await page.evaluate(() => dispatchEvent(new Event("online")));
    await came;
    await page.waitForTimeout(500);
  };
  return { looks, ends: () => void (isOver = true) };
}

test("sent words stay told as sent while nobody can read the plan", async ({ page }) => {
  await agent.sends("one", example());
  await writesIn(page);
  const says = await holds(page, "say");
  await field(page).fill("Wait");
  await send(page).click();
  await field(page).press("End");
  await field(page).press("x");
  await field(page).press("Backspace");
  const reads = await unreadable(page);
  says.lets();
  await expect.poll(lines, { timeout: 20_000 }).toEqual(["Wait"]);
  for (let n = 0; n < 3; n++) {
    await reads.looks();
    await expect(page.locator(".bar")).toContainText("it broke", { useInnerText: true });
    await expect(field(page)).toHaveValue("Wait");
    await expect(send(page)).toBeDisabled();
  }
  reads.ends();
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await hears(page);
  await expect(field(page)).toHaveValue("Wait");
  await expect(send(page)).toBeDisabled();
  expect(await lines()).toEqual(["Wait"]);
});

test("a yes that is saved is not asked for again while nobody can read the plan", async ({ page }) => {
  await agent.sends("one", example());
  await opens(page, "one");
  const reads = await unreadable(page);
  await approves(page);
  await expect.poll(async () => (await agent.read("one")).stage, { timeout: 20_000 }).toBe("approved");
  for (let n = 0; n < 3; n++) {
    await reads.looks();
    await expect(page.locator(".act .yes")).toBeDisabled();
  }
  reads.ends();
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await expect(page.locator(".after-yes .stop")).toBeVisible({ timeout: 20_000 });
});

for (const what of ["a yes", "words"]) {
  test(`${what}: saved, the answer lost, and the next try in doubt. Nobody knows what became of it until the plan was read`, async ({ page }) => {
    await agent.sends("one", example());
    await (what === "words" ? writesIn(page) : opens(page, "one"));
    const ids: string[] = [];
    await page.route("**/ask", async (route) => {
      const ask = route.request().postDataJSON();
      if (!["say", "approve"].includes(ask.do)) return route.fallback();
      ids.push(ask.id);
      if (ids.length > 1) return route.fulfill({ json: { id: ask.id, ok: false, why: { code: "maybe_saved", field: "store", says: "it may be saved", instead: "look" } } });
      await route.fetch();
      await route.abort();
    });
    const reads = await unreadable(page);
    if (what === "words") {
      await field(page).fill("Wait");
      await send(page).click();
    } else await approves(page);
    await expect.poll(() => ids.length, { timeout: 20_000 }).toBe(2);
    expect(ids[1]).toBe(ids[0]);
    const one = await agent.read("one");
    expect(what === "words" ? one.lines.length : one.stage).toBe(what === "words" ? 1 : "approved");
    const bar = page.locator(".bar");
    for (let n = 0; n < 3; n++) {
      await reads.looks();
      await expect(bar).toContainText(what === "words" ? "This may be saved" : "Approving", { useInnerText: true });
      await expect(bar).not.toContainText("Not approved", { useInnerText: true });
      await expect(page.locator(".act .yes")).toBeDisabled();
    }
    reads.ends();
    await page.evaluate(() => dispatchEvent(new Event("online")));
    if (what === "words") {
      await isSent([page], "Wait", false);
      expect(await lines()).toEqual(["Wait"]);
    } else await expect(page.locator(".after-yes .stop")).toBeVisible({ timeout: 20_000 });
    expect(ids).toHaveLength(2);
  });
}
