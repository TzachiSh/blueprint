// A window and its More are one: in each frame where the window goes on below, More is there, and in no other one.
import { expect, type Page } from "@playwright/test";
import { test } from "./still.ts";
import { type Agent, approve, Trial, SHORT } from "./trial.ts";

const trial = new Trial();
test.describe.configure({ mode: "parallel" });
const lost = Array.from({ length: 9 }, (_, n) => ({ what: `The bills of ${n + 1}, and every address in them`, when: "When a user is deleted" }));

const PLAN = {
  title: "Orders in a list", about: "One list of all orders", why: "The owner asked on Dec 28", today: "Orders stand in five places", build: "Small. One agent",
  "steps/list": { title: "The list" }, "things/orders": { name: "Orders", label: "feature", about: "What people bought", state: "changes", uses: [] },
  "contract/orders/list": { says: "All orders stand in one list", step: "list", no_check: "Only a trial" },
  short: SHORT,
};

/** Runs in the page. `apart` gets what was wrong in a frame, and `frames` counts those with an open window. */
function follow() {
  const seen = { apart: [] as string[], frames: 0 };
  Object.assign(window, { seen });
  const frame = () => {
    requestAnimationFrame(frame);
    const page = document.querySelector<HTMLElement>("dialog[open] > .page:not([hidden])");
    const more = page?.querySelector(".goes-on button");
    if (!page || !more) return;
    seen.frames++;
    const isBelow = [page, page.querySelector(".in")!].some((one) => getComputedStyle(one).overflowY === "auto" && one.scrollTop + one.clientHeight < one.scrollHeight - 8);
    const isThere = more.checkVisibility({ visibilityProperty: true });
    if (isBelow !== isThere) seen.apart.push(`frame ${seen.frames}: ${isBelow ? "it goes on below without More" : "More at the end"}`);
  };
  requestAnimationFrame(frame);
}

for (const [name, sizes] of Object.entries({ wide: { low: [1280, 460], high: [1280, 1000] }, phone: { low: [320, 460], high: [390, 1000] } } as const)) {
  test.describe(name, () => {
    let agent: Agent;
    test.beforeEach(async ({ page }, { testId }) => {
      agent = await trial.project(`more-${name}-${testId}`);
      await trial.known(page);
      await page.addInitScript(follow);
      await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: 6 });
    });
    const at = (page: Page, [width, height]: readonly [number, number]) => page.setViewportSize({ width, height });
    /** Three frames later whatever comes a step too late has come. */
    const apart = (page: Page) =>
      page.evaluate(async () => {
        for (let n = 0; n < 3; n++) await new Promise(requestAnimationFrame);
        const { seen } = window as unknown as { seen: { apart: string[]; frames: number } };
        return { apart: seen.apart.splice(0), isOpen: seen.frames > 0 };
      });
    const ONE = { apart: [], isOpen: true };
    const more = (page: Page) => page.getByRole("dialog").getByRole("button", { name: "More" });

    test("More comes and goes in the same step as what it is about", async ({ page }) => {
      test.setTimeout(90_000);
      const plan = await agent.sends("more", { ...PLAN, short: { gets: "A list", lost } });
      await at(page, sizes.low);
      await page.goto(`${plan}/plan`);
      await approve(page).click();
      await expect(more(page)).toBeVisible();
      expect.soft(await apart(page), "it opens").toEqual(ONE);
      await at(page, sizes.high);
      await expect(more(page)).toBeHidden();
      expect.soft(await apart(page), "the window gets higher").toEqual(ONE);
      await page.getByRole("dialog").getByRole("button", { name: "Show all 9" }).click();
      await expect(more(page)).toBeVisible();
      expect.soft(await apart(page), "something opens in place").toEqual(ONE);
      while (await more(page).isVisible()) {
        await more(page).click();
        await page.waitForTimeout(60);
      }
      expect.soft(await apart(page), "it was read to its end").toEqual(ONE);
      await at(page, sizes.low);
      await expect(more(page)).toBeVisible();
      expect.soft(await apart(page), "the window gets lower").toEqual(ONE);
    });
  });
}
