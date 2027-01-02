// What an older page kept in this browser, and a tab with that page that is still open. This goes out together with src/moved.ts.
import { expect, type Page } from "@playwright/test";
import { test } from "./still.ts";
import { type Agent, example, Trial } from "./trial.ts";

const trial = new Trial();
let agent: Agent;
test.beforeEach(async ({ context }, { testId }) => {
  agent = await trial.project(`moved-${testId}`);
  context.setDefaultTimeout(20_000);
  await agent.sends("one", example());
});
const field = (page: Page) => page.locator(".pop").getByRole("textbox", { name: "Question or change" });
const send = (page: Page) => page.locator(".pop .page").filter({ visible: true }).getByRole("button", { name: "Send", exact: true });
async function opens(page: Page): Promise<void> {
  await trial.known(page);
  await page.goto(`${trial.page}/#/${agent.project}/one/plan/ask`);
  await expect(field(page)).toBeVisible();
}
/** What the tab with the older page does to what the browser keeps. */
const older = (page: Page, what: string, value?: unknown) =>
  page.evaluate(([key, value]) => (value === undefined ? localStorage.removeItem(key!) : localStorage.setItem(key!, value)), [`blueprint/${what}`, value === undefined ? undefined : JSON.stringify(value)]);
const draft = () => `draft/${agent.project}/one/plan`;
const lines = async () => (await agent.read("one")).lines.map((line: { words: string }) => line.words);

test("words that an older page couldn’t save stand in their field, and go out once", async ({ page }) => {
  await opens(page);
  const one = { id: crypto.randomUUID(), by: "older", turn: 1, rev: (await agent.read("one")).rev, field: "plan", isOut: true, ended: 2, why: "away", isInField: true };
  await older(page, `said/${agent.project}/one/${one.id}`, { ...one, ask: { do: "say", project: agent.project, plan: "one", args: { on: "plan", words: "Wait" } } });
  await older(page, draft(), "Wait");
  await page.reload();
  await expect(field(page)).toHaveValue("Wait");
  await send(page).click();
  await expect.poll(lines, { timeout: 20_000 }).toEqual(["Wait"]);
  await expect(page.locator(".bar")).toContainText("Waiting for agent", { useInnerText: true });
  await expect(page.locator(".bar")).not.toContainText("Not saved", { useInnerText: true });
  await page.reload();
  await expect(field(page)).toHaveValue("");
});

test("a tab with an older page takes nothing out of a field, and what they type there isn’t lost", async ({ page, context }) => {
  const other = await context.newPage();
  for (const tab of [page, other]) await opens(tab);
  await field(page).fill("Wait");
  // It heard that the same words were saved.
  await older(other, draft());
  await page.reload();
  await expect(field(page)).toHaveValue("Wait");
  await older(other, draft(), "Typed there");
  await page.reload();
  // One field has one text. The other one waits until it is free.
  await expect(field(page)).toHaveValue("Wait");
  await send(page).click();
  await expect.poll(lines, { timeout: 20_000 }).toEqual(["Wait"]);
  await page.reload();
  await expect(field(page)).toHaveValue("Typed there");
});
