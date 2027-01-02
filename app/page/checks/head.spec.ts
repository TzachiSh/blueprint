// The head of a plan: the row on top, the large title, the thin row that comes back, the window of the "i", and the id of each part.
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test as free } from "@playwright/test";
import { test } from "./still.ts";
import { type Agent, example, letters, Trial, inShort } from "./trial.ts";

const trial = new Trial();
/** The checks can run again on the same Blueprint. */
const fresh = (name: string) => trial.project(`${name}${randomUUID().slice(0, 8)}`);
test.describe.configure({ mode: "parallel" });

const LONG = "An admin can delete a user and all that the shop knows of them, also from the list of orders";
/** So many small decisions that every window has something to scroll. */
const many = Object.fromEntries(Array.from({ length: 30 }, (_, n) => [`decisions/small-${n}`, { about: `Small thing ${n}`, decided: `Way ${n}`, ...inShort(`Way ${n}`), why: "The shortest", instead: [{ says: `Other ${n}`, means: "Longer", ...inShort(`Other ${n}`) }], weight: "small", settles: ["delete-user/admin"] }]));
const long = () => ({ ...example(), ...many, title: LONG, short: { ...example().short, gets: LONG } });
const thin = (page: Page) => page.locator(".thin");
const pop = (page: Page) => page.getByRole("dialog");
const top = (page: Page) => page.locator(".plan-head");
const title = (page: Page) => page.getByRole("heading", { level: 1 });

/** A finger on the glass, beside whatever can be pressed. `by`: how far the page goes, down when it is more than nothing. */
async function finger(page: Page) {
  const glass = await page.context().newCDPSession(page);
  const { height } = page.viewportSize()!;
  let at = 0;
  const touch = (type: string) => glass.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: type === "touchEnd" ? [] : [{ x: 5, y: at }] });
  const down = async () => {
    at = height / 2;
    await touch("touchStart");
  };
  const up = () => touch("touchEnd");
  const scrolls = async (by: number) => {
    const step = Math.sign(by) * 10;
    for (let left = by; left !== 0; left -= Math.abs(left) < 10 ? left : step) {
      if (at < 60 || at > height - 60) {
        await up();
        await down();
      }
      at -= Math.abs(left) < 10 ? left : step;
      await touch("touchMove");
      await page.waitForTimeout(8);
    }
  };
  const drags = async (by: number) => {
    at = by > 0 ? height - 100 : 100;
    await touch("touchStart");
    await scrolls(by);
    // It rests before it leaves, so the page doesn't go on by itself.
    await page.waitForTimeout(100);
    await up();
  };
  return { down, up, drags };
}

for (const [name, viewport] of Object.entries({ small: { width: 320, height: 640 }, phone: { width: 390, height: 844 }, side: { width: 844, height: 390 } })) {
  test.describe(`with a finger, ${name}`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });
    let agent: Agent;
    test.beforeEach(async ({ page }) => {
      agent = await fresh("head-");
      await trial.known(page);
      await page.goto(`${await agent.sends("long", long())}/plan`);
      await expect(title(page)).toBeVisible();
    });

    test("the thin row goes on the way down, and comes back a little up", async ({ page }) => {
      const { drags } = await finger(page);
      await expect(thin(page)).toBeHidden();
      await drags(600);
      await expect(title(page)).not.toBeInViewport();
      await expect(thin(page)).toBeHidden();
      await drags(-60);
      await expect(thin(page)).toBeVisible();
      await expect(thin(page).getByRole("button", { name: "Whole plan" })).toBeInViewport({ ratio: 1 });
      const { x, y, width } = (await thin(page).boundingBox())!;
      expect([x, y, width]).toEqual([0, 0, viewport.width]);
      await drags(60);
      await expect(thin(page)).toBeHidden();
      await drags(-60);
      await expect(thin(page)).toBeVisible();
      await page.evaluate(() => scrollTo(0, 0));
      await expect(thin(page)).toBeHidden();
    });

    test("nothing comes or goes under a finger, whatever the page does", async ({ page }) => {
      const { down, up, drags } = await finger(page);
      await drags(600);
      await down();
      await page.evaluate(() => scrollBy(0, -100));
      await page.waitForTimeout(400);
      await expect(thin(page)).toBeHidden();
      await up();
      await drags(-60);
      await expect(thin(page)).toBeVisible();
      await down();
      await page.evaluate(() => scrollBy(0, 100));
      await page.waitForTimeout(400);
      await expect(thin(page)).toBeVisible();
      await up();
    });

    test("a small title that is cut shows the whole one, and nothing moves for it", async ({ page }) => {
      const { drags } = await finger(page);
      await drags(600);
      await drags(-60);
      const small = thin(page).getByRole("button", { name: `Show full title: ${LONG}` });
      const whole = thin(page).locator(".full");
      const { height } = (await thin(page).boundingBox())!;
      await small.tap();
      await expect(whole).toHaveText(LONG);
      await expect(whole).toBeInViewport({ ratio: 1 });
      expect((await thin(page).boundingBox())!.height).toBe(height);
      await small.tap();
      await expect(whole).toBeHidden();
      await small.tap();
      await drags(30);
      await expect(whole).toBeHidden();
    });

    test("the row covers no heading that the page goes to", async ({ page }) => {
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      const heading = page.locator("main h2").first();
      await heading.evaluate((one) => one.scrollIntoView());
      await page.waitForTimeout(400);
      const row = await thin(page).evaluate((one) => (one.matches(".on") ? one.getBoundingClientRect().bottom : 0));
      expect((await heading.boundingBox())!.y).toBeGreaterThanOrEqual(row);
    });
  });
}

for (const [width, height] of [[320, 640], [390, 844], [844, 390]] as const) {
  free.describe(`${width} by ${height}`, () => {
    free.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    // It puts something into the page itself, so what moves then says nothing.
    free("two more buttons beside the i find room: first the project goes, then the word Plans", async ({ page }) => {
      const agent = await fresh("head-");
      await trial.known(page);
      await agent.sends("long", long());
      for (const percent of [100, 200]) {
        await letters(page, percent);
        await page.goto(`${trial.page}/#/${agent.project}/long/plan`);
        for (const n of [0, 1, 2]) {
          if (n > 0) await top(page).locator(".tools").evaluate((tools) => {
            const one = document.createElement("button");
            one.style.cssText = "width: 44px; flex: none";
            one.ariaLabel = "Later";
            tools.prepend(one);
          });
          await expect(top(page).getByRole("button", { name: "Whole plan" })).toBeInViewport({ ratio: 1 });
          await expect(top(page).getByRole("link", { name: "Plans" })).toBeInViewport({ ratio: 1 });
          expect(await top(page).evaluate((row) => [...row.querySelectorAll("a, button")].every((one) => {
            const { left, right, height, width } = one.getBoundingClientRect();
            return left >= 0 && right <= innerWidth && width >= 44 && height >= 44;
          }))).toBe(true);
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        }
      }
    });
  });
}

test.describe("on a computer", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  let agent: Agent;
  test.beforeEach(async ({ page }) => {
    // Any name may stand there.
    agent = await fresh("head#");
    await trial.known(page);
  });
  const at = (plan: string) => `${trial.page}/#/${encodeURIComponent(agent.project)}/${plan}/plan`;
  const yes = async (plan: string) => trial.ask("page", { do: "approve", project: agent.project, plan, args: { saw: (await agent.read(plan)).view } });
  const says = async (page: Page, state: RegExp | string) => {
    await top(page).getByRole("button", { name: "About this plan" }).click();
    await expect(pop(page).getByRole("heading", { name: "About this plan" })).toBeVisible();
    await expect(pop(page).locator(".version").filter({ visible: true }).first()).toContainText(state);
  };

  test("the row stays once the large title is gone", async ({ page }) => {
    await agent.sends("long", long());
    await page.goto(at("long"));
    await expect(title(page)).toBeVisible();
    await page.mouse.move(700, 400);
    await page.mouse.wheel(0, 700);
    await expect(thin(page)).toBeVisible();
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(400);
    await expect(thin(page)).toBeVisible();
  });

  test("on each screen of a plan the head is the same, and the i says how the plan stands", async ({ page }) => {
    await agent.sends("each", example());
    const heads: unknown[] = [];
    const looks = async (state: RegExp | string) => {
      await page.goto("about:blank");
      await page.goto(at("each"));
      await expect(title(page)).toHaveCount(1);
      heads.push(await page.evaluate(() => [".plan-head", ".plan-head a", ".plan-head .info", ".plan-head .whole", "h1"].map((one) => {
        const { x, y } = document.querySelector(one)!.getBoundingClientRect();
        return [one, x, y];
      })));
      await says(page, state);
    };
    await looks("Not approved yet");
    await yes("each");
    await looks(/\d\d:\d\d · Approved$/);
    await trial.ask("page", { do: "say", project: agent.project, plan: "each", args: { on: "plan", stop: true } });
    await looks(/\d\d:\d\d · Stopped$/);
    await expect(pop(page).getByText("Approved version")).toBeHidden();
    const { rev } = await agent.read("each");
    const wrote = await agent.run({ do: "write", plan: "each", args: { rev, set: { about: "Something else now" } } });
    await agent.run({ do: "send", plan: "each", args: { rev: wrote.rev } });
    await looks(/^This versionChanged after approval$/);
    // It is as high as what stands in it, and not as the long page that it leads to.
    expect((await pop(page).boundingBox())!.height).toBeLessThan(400);
    await pop(page).getByRole("button", { name: /^Approved version/ }).click();
    await expect(pop(page).getByRole("heading", { name: "Approved version" })).toBeVisible();
    await expect(pop(page).getByText(example().about).filter({ visible: true })).toBeVisible();
    await expect(pop(page).getByText("Something else now").filter({ visible: true })).toHaveCount(0);
    await trial.ask("page", { do: "drop", project: agent.project, plan: "each" });
    await looks("Dropped");
    for (const head of heads) expect(head).toEqual(heads[0]);
  });

  test("Copy takes the project, the plan and the place, also where the browser has only the old way", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await agent.sends("ids", example());
    const [decision] = (await agent.read("ids")).plan.decisions;
    const place = `decisions/${decision.key}`;
    const copies = async (id: string) => {
      const copy = pop(page).getByRole("button", { name: `Copy ID: ${id}`, exact: true }).filter({ visible: true });
      await copy.click();
      await expect(pop(page).getByRole("button", { name: `Copied: ${id}`, exact: true })).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(id);
    };
    for (const isOld of [false, true]) {
      if (isOld) await page.addInitScript(() => void (navigator.clipboard.writeText = () => Promise.reject(new Error("not here"))));
      await page.goto("about:blank");
      await page.goto(at("ids"));
      await top(page).getByRole("button", { name: "About this plan" }).click();
      await copies(`${agent.project}/ids`);
      await page.goto("about:blank");
      await page.goto(`${at("ids")}/whole/${encodeURIComponent(place)}`);
      await expect(pop(page).locator(".id-row code").filter({ visible: true })).toHaveText(place);
      await copies(`${agent.project}/ids#${place}`);
    }
  });

  test("a second press on a row that meets Copy changes nothing in the plan, quick or late", async ({ page }) => {
    await agent.sends("under", example());
    const before = await agent.read("under");
    const sent: string[] = [];
    page.on("request", (one) => {
      const ask = one.method() === "POST" ? one.postDataJSON() : undefined;
      if (ask && !["read", "list", "todo"].includes(ask.do)) sent.push(ask.do);
    });
    for (const gap of [80, 900]) {
      await page.goto("about:blank");
      await page.goto(`${at("under")}/whole`);
      const row = pop(page).locator('.to-page[data-to="contract/delete-user/gone"]');
      // Not at the lower edge, where the next page has its buttons.
      await row.evaluate((one) => one.scrollIntoView({ block: "center" }));
      await row.click();
      const copy = pop(page).getByRole("button", { name: /^Cop(y ID|ied): / }).filter({ visible: true });
      const its = (await copy.boundingBox())!;
      const [x, y] = [its.x + its.width / 2, its.y + its.height / 2];
      await pop(page).getByRole("button", { name: "Back" }).click();
      // They have scrolled so that the row lies where its Copy will be.
      await row.evaluate((one, y) => {
        let box = one.parentElement!;
        while (getComputedStyle(box).overflowY !== "auto") box = box.parentElement!;
        box.scrollTop += one.getBoundingClientRect().bottom - y;
      }, its.y + its.height);
      await expect.poll(() => row.evaluate((one, [x, y]) => one.contains(document.elementFromPoint(x!, y!)), [x, y])).toBe(true);
      await page.waitForTimeout(400);
      await page.mouse.click(x, y);
      await page.waitForTimeout(gap);
      expect(await copy.evaluate((one, [x, y]) => one.contains(document.elementFromPoint(x!, y!)), [x, y])).toBe(true);
      // The second click of a double one. `mouse.click` with 2 would send a first one of its own before it.
      const clickCount = gap < 400 ? 2 : 1;
      await page.mouse.down({ clickCount });
      await page.mouse.up({ clickCount });
      await expect(copy).toHaveAccessibleName(gap < 400 ? /^Copy ID: / : /^Copied: /);
      await page.waitForTimeout(1000);
    }
    expect(sent).toEqual([]);
    const { lines, ready, seen, rev, stage } = await agent.read("under");
    expect({ lines, ready, seen, rev, stage }).toEqual({ lines: before.lines, ready: before.ready, seen: before.seen, rev: before.rev, stage: before.stage });
  });

  test("where nothing can be copied, the whole id stands there, marked", async ({ page }) => {
    await page.addInitScript(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error("not here"));
      document.execCommand = () => false;
    });
    await agent.sends("ids", example());
    await page.goto(`${at("ids")}/about`);
    await pop(page).getByRole("button", { name: /^Copy ID/ }).click();
    await expect(pop(page).getByRole("button", { name: /^Marked/ })).toBeVisible();
    expect(await page.evaluate(() => String(getSelection()))).toBe(`${agent.project}/ids`);
  });

  test("the keyboard keeps the row, and finds the same button on top when it goes", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await agent.sends("long", long());
    await page.goto(at("long"));
    await expect(title(page)).toBeVisible();
    await page.mouse.move(200, 400);
    await page.mouse.wheel(0, 700);
    await page.waitForTimeout(200);
    await page.mouse.wheel(0, -100);
    await expect(thin(page)).toBeVisible();
    await page.keyboard.press("Shift");
    await thin(page).getByRole("button", { name: "Whole plan" }).focus();
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(400);
    await expect(thin(page)).toBeVisible();
    await page.mouse.wheel(0, -3000);
    await expect(thin(page)).toBeHidden();
    await expect(top(page).getByRole("button", { name: "Whole plan" })).toBeFocused();
  });

  test("with less motion the row stands there at once", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await agent.sends("long", long());
    await page.goto(at("long"));
    expect(await thin(page).evaluate((one) => getComputedStyle(one).transitionDuration)).toBe("0s");
  });
});

for (const [width, height] of [[320, 640], [390, 844], [820, 1180], [844, 390], [1440, 900]] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width} by ${height}, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });
      test("the head and its window can be read and pressed, also with letters of twice the size", async ({ page }) => {
        const agent = await fresh("head-");
        await trial.known(page);
        await agent.sends("long", long());
        for (const percent of [100, 200]) {
          await letters(page, percent);
          await page.goto(`${trial.page}/#/${agent.project}/long/plan`);
          await expect(title(page)).toBeVisible();
          const looks = async (where: string) => {
            await page.waitForTimeout(250);
            expect((await new AxeBuilder({ page }).include(where).analyze()).violations).toEqual([]);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
            expect(await page.locator(where).locator("button, a").filter({ visible: true }).evaluateAll((all) => all.filter((one) => one.getBoundingClientRect().height < 43.9 || one.getBoundingClientRect().width < 43.9).map((one) => one.textContent))).toEqual([]);
          };
          await looks(".plan-head");
          await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
          await page.waitForTimeout(100);
          await page.evaluate(() => scrollBy(0, -200));
          await expect(thin(page)).toBeVisible();
          await looks(".thin");
          expect((await thin(page).boundingBox())!.height).toBeLessThanOrEqual(64);
          await thin(page).getByRole("button", { name: "About this plan" }).click();
          await expect(pop(page).getByRole("button", { name: /^Copy ID/ })).toBeVisible();
          await looks(".pop");
        }
      });
    });
  }
}
