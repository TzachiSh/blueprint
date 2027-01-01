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
