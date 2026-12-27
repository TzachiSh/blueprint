// Everything that can be pressed is pressed once, on every screen of a plan that a link leads to, while the agent writes,
// while Blueprint refuses, and while it is away. still.ts looks that nothing moves. No button is named here: the ones that
// are there are found on the page.
import { expect, type Page } from "@playwright/test";
import { CAN, test } from "./still.ts";
import { type Agent, approve, example, plan, Trial } from "./trial.ts";

const trial = new Trial();
test.describe.configure({ mode: "parallel" });
const MANY = "A reason that is a good deal longer than most of them, so that it needs more room than there is. ".repeat(3);

for (const [name, viewport] of Object.entries({ wide: { width: 1280, height: 800 }, phone: { width: 390, height: 780 } })) {
  test.describe(name, () => {
    test.use({ viewport });
    let agent: Agent;
    test.beforeEach(async ({ page }, { testId }) => {
      agent = await trial.project(`still-${name}-${testId}`);
      await trial.known(page);
    });

    /** The agent answers whatever the owner said, and writes something anew in many places. */
    let turn = 0;
    const writes = async (id: string, did = "done") => {
      const { rev, stage, lines, plan: now } = await agent.read(id);
      if (stage === "dropped") return;
      turn++;
      const asks = now.contract.find((one: { key: string }) => one.key === "delete-user/ask");
      const { key: _, ...ask } = asks;
      const set = { about: `${MANY} ${turn}`, "contract/delete-user/ask": { ...ask, detail: `${MANY} ${turn}` }, "contract/delete-user/new": { says: "A new one", detail: `${turn}`, step: "list", no_check: "Only a trial" } };
      await agent.run({ do: "write", plan: id, args: { rev, set } });
      const handled = lines.filter((line: { by: string; closed: boolean }) => line.by === "owner" && !line.closed);
      await agent.run({ do: "send", plan: id, args: { rev: rev + 1, handled: handled.map(({ n, on }: { n: number; on: string }) => ({ n, did: on.startsWith("decisions/") ? "not" : did, how: `It can't be so. ${MANY}` })) } });
    };
    /** A plan with something of each kind: lines of the agent, something taken out, and words that weren't sent. */
    const full = async (page: Page, id: string) => {
      const more = { ...example()["setup/mail"], what: "Another account" };
      const at = await agent.sends(id, { ...plan(), "setup/more": more, "contract/delete-user/more": { says: "One more", step: "list", no_check: "Only a trial" } });
      for (const on of ["contract/delete-user/more", "contract/delete-user/undo", "plan"]) {
        await trial.ask("page", { do: "say", project: agent.project, plan: id, args: { on, words: "Otherwise" } });
      }
      await writes(id, "not");
      await page.addInitScript((start) => {
        if (sessionStorage.typed) return;
        sessionStorage.typed = "yes";
        for (const one of ["setup/more", "decisions/orders"]) localStorage.setItem(`${start}${one}`, JSON.stringify(`Typed at ${one}`));
      }, `blueprint/draft/${agent.project}/${id}/`);
      return at;
    };

    /** Presses each thing once. `between` runs after each tenth press. */
    const walk = async (page: Page, at: string, between: () => Promise<unknown>) => {
      const asks = new Set<object>();
      page.on("request", (one) => one.url().endsWith("/ask") && asks.add(one));
      page.on("requestfinished", (one) => asks.delete(one));
      page.on("requestfailed", (one) => asks.delete(one));
      const settles = async () => {
        await page.waitForTimeout(120);
        await expect.poll(() => asks.size, { timeout: 20_000 }).toBe(0);
        await page.waitForTimeout(80);
      };
      const go = async (screen: string) => {
        await page.goto(`${at}/${screen}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      };
      // Every screen that a link leads to from another one.
      const mine = `#/${agent.project}/${at.split("/").at(-1)}/`;
      const screens = ["plan"];
      for (const screen of screens) {
        await go(screen);
        for (const to of await page.locator(`a[href^="${mine}"]`).evaluateAll((all) => all.map((one) => one.getAttribute("href") ?? ""))) {
          if (!screens.includes(to.slice(mine.length))) screens.push(to.slice(mine.length));
        }
      }
      expect([...screens].sort()).toEqual(["decide/ask", "decide/orders", "decide/who", "plan"]);
      const pressed: string[] = [];
      // The whole plan is the last, because there it is dropped.
      for (const screen of screens.reverse()) {
        const here = `${at}/${screen}`;
        await go(screen);
        for (;;) {
          await settles();
          const found = await page.evaluate(({ CAN, pressed }) => {
            const all = [...document.querySelectorAll<HTMLElement>(CAN)];
            for (const [nth, one] of all.entries()) {
              if (!one.checkVisibility({ visibilityProperty: true }) || one.matches(":disabled, [aria-disabled=true]")) continue;
              const around = one.closest("li, .talk, .gone, section, article, nav")?.textContent?.slice(0, 40);
              const name = `${location.hash} ${one.tagName} ${one.getAttribute("aria-label") ?? (one as HTMLInputElement).labels?.[0]?.textContent ?? one.textContent} in ${around}`;
              if (pressed.includes(name)) continue;
              one.scrollIntoView({ block: "center" });
              return { nth, name };
            }
            return undefined;
          }, { CAN, pressed });
          if (!found) break;
          const { nth, name } = found;
          pressed.push(name);
          const one = page.locator(CAN).nth(nth);
          const box = await one.boundingBox();
          if (!box) continue;
          const top = await page.evaluate(() => scrollY);
          await page.mouse.click(box.x + Math.min(box.width / 2, 60), box.y + box.height / 2);
          if (name.includes(" TEXTAREA ")) await page.keyboard.type("More");
          await settles();
          if (pressed.length % 10 === 0) {
            await between();
            await settles();
          }
          if (page.url() !== here) await page.goto(here);
          else if (!/ Show (it|the new one) in /.test(name)) expect.soft(await page.evaluate(() => scrollY), `${name} moved the page`).toBe(top);
        }
      }
      expect(pressed.length).toBeGreaterThan(70);
    };

    test("whatever the owner presses, and whatever the agent writes meanwhile", async ({ page }) => {
      test.setTimeout(400_000);
      const at = await full(page, "walk");
      await walk(page, at, () => writes("walk"));
    });

    test("while it is approved, and is built", async ({ page }) => {
      test.setTimeout(400_000);
      const at = await agent.sends("built", { ...plan(), "setup/more": { ...example()["setup/mail"], what: "Another account" } });
      await page.goto(`${at}/plan`);
      await approve(page).click();
      // The yes goes out while they go on pressing.
      await walk(page, at, () => writes("built"));
    });

    test("while Blueprint refuses, loses answers, and goes away and comes back", async ({ page }) => {
      test.setTimeout(600_000);
      const at = await full(page, "faults");
      let n = 0;
      let isAway = false;
      await page.route(/\/(ask|health)$/, async (route) => {
        const ask = route.request().postDataJSON();
        if (isAway) return route.abort();
        if (!ask || !["say", "approve", "drop"].includes(ask.do)) return route.continue();
        n++;
        if (n % 3 === 0) return route.abort();
        const why = { field: n % 3 === 1 ? "saw" : "on", says: MANY, instead: "-" };
        await route.fulfill({ json: { id: ask.id, ok: false, why } });
      });
      let times = 0;
      await walk(page, at, async () => {
        if (times++ % 4 !== 1) return;
        isAway = true;
        const away = page.locator(".bar").getByText("Blueprint is away. What you see");
        await expect(away).toBeVisible({ timeout: 25_000 });
        isAway = false;
        await expect(away).toHaveCount(0, { timeout: 25_000 });
      });
    });

    test("on the projects, when there is another plan", async ({ page }) => {
      await agent.sends("first", plan());
      await page.goto(`${trial.page}/#/`);
      await expect(page.locator(`a[href="#/${agent.project}/first"]`)).toBeVisible();
      await agent.sends("second", { ...plan(), title: MANY });
      // Other checks write plans too, so the first new one may not have it yet.
      await expect(async () => {
        await page.getByRole("button", { name: "Show the new one" }).click({ timeout: 3000 });
        await expect(page.locator(`a[href="#/${agent.project}/second"]`)).toBeVisible({ timeout: 500 });
      }).toPass({ timeout: 20_000 });
    });
  });
}
