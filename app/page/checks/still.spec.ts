// Everything that can be pressed is pressed once, on every screen of a plan that a link leads to, while the agent writes,
// while Blueprint refuses, and while it is away. still.ts looks that nothing moves. No button is named here: the ones that
// are there are found on the page.
import { expect, type Page } from "@playwright/test";
import { CAN, test } from "./still.ts";
import { type Agent, approves, example, plan, Trial } from "./trial.ts";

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
      if (stage === "dropped") return false;
      turn++;
      const asks = now.contract.find((one: { key: string }) => one.key === "delete-user/ask");
      const { key: _, ...ask } = asks;
      const set = { about: `${MANY} ${turn}`, "contract/delete-user/ask": { ...ask, detail: `${MANY} ${turn}` }, "contract/delete-user/new": { says: "A new one", detail: `${turn}`, step: "list", no_check: "Only a trial" } };
      await agent.run({ do: "write", plan: id, args: { rev, set } });
      const handled = lines.filter((line: { by: string; closed: boolean }) => line.by === "owner" && !line.closed);
      await agent.run({ do: "send", plan: id, args: { rev: rev + 1, handled: handled.map(({ n, on }: { n: number; on: string }) => ({ n, did: on.startsWith("decisions/") ? "not" : did, how: `It can't be so. ${MANY}` })) } });
      return true;
    };
    /** The agent writes, and the page tells it before the owner goes on. */
    const tells = async (page: Page, at: string, id: string) => {
      if (!(await writes(id)) || !page.url().startsWith(at)) return;
      await expect(page.getByRole("button", { name: "Show the new one" })).toBeVisible({ timeout: 20_000 });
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
        for (const one of ["setup/more", "decisions/orders"]) localStorage.setItem(`${start}${one}`, JSON.stringify({ text: `Typed at ${one}` }));
      }, `blueprint/typed/${agent.project}/${id}/`);
      return at;
    };

    const go = async (page: Page, at: string, screen: string) => {
      // Nobody goes to an address with a press, so nothing stands under the finger.
      await page.evaluate(() => document.body?.click());
      await page.goto(`${at}/${screen}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    };
    /** Every screen that a link leads to from another one. The plan alone leads to its first question, and nothing else does before a yes. */
    const screensOf = async (page: Page, at: string) => {
      const mine = `#/${agent.project}/${at.split("/").at(-1)}/`;
      await page.goto(at);
      await expect(page).toHaveURL(/\/decide\//);
      const screens = ["plan", page.url().slice(at.length + 1)];
      for (const screen of screens) {
        await go(page, at, screen);
        for (const to of await page.locator(`a[href^="${mine}"]`).evaluateAll((all) => all.map((one) => one.getAttribute("href") ?? ""))) {
          if (!screens.includes(to.slice(mine.length))) screens.push(to.slice(mine.length));
        }
      }
      // Before a yes the small decision opens in a popup of the plan, and `walk` looks that it was there.
      const isBuilt = screens.includes("decide/ask");
      expect([...screens].sort()).toEqual([...(isBuilt ? ["decide/ask"] : []), "decide/orders", "decide/who", "plan"]);
      return screens;
    };
    /** Goes over the screens, and over each popup that a press opened there: it has an address of its own. The one that drops the plan is the last. */
    async function* each(page: Page, at: string, screens: string[]) {
      const todo = [...screens];
      const known = new Set(screens);
      const found = () => {
        const screen = page.url().slice(at.length + 1);
        if (!page.url().startsWith(`${at}/plan/`) || known.has(screen)) return;
        known.add(screen);
        todo.push(screen);
      };
      while (todo.length > 0) {
        const next = todo.findIndex((screen) => !screen.endsWith("/drop"));
        const [screen] = todo.splice(Math.max(next, 0), 1);
        yield { screen: screen!, found };
        // What a dropped plan shows can be pressed too.
        if (screen!.endsWith("/drop")) yield { screen: "plan", found };
      }
    }

    /** From a page of a popup they press Back there. Any other way is an address. */
    const returns = async (page: Page, here: string) => {
      const back = page.locator(".pop .up").filter({ visible: true });
      if (page.url().startsWith(`${here}/`) && (await back.count())) await back.click();
      if (page.url() !== here) await page.goto(here);
      await expect(page).toHaveURL(here);
    };
    /** The page has drawn what is so now, and still.ts has looked at it. */
    const draws = (page: Page) => page.evaluate(() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))));
    /** Presses the first thing on the screen that isn't in `pressed` yet. Nothing when there is none. */
    const presses = async (page: Page, pressed: string[]) => {
      for (;;) {
        const found = await page.evaluate(({ CAN, pressed }) => {
          const all = [...document.querySelectorAll<HTMLElement>(CAN)];
          const popup = document.querySelector("dialog[open]");
          // Nobody can press what lies behind it.
          if (popup && !popup.matches(":modal")) throw new Error(`${location.hash}: what is behind the popup can be pressed`);
          for (const [nth, one] of all.entries()) {
            if (popup && !popup.contains(one)) continue;
            if (!one.checkVisibility({ visibilityProperty: true }) || one.matches(":disabled, [aria-disabled=true]")) continue;
            const around = one.closest("li, .talk, .gone, section, article, nav")?.textContent?.slice(0, 40);
            const name = `${location.hash} ${one.tagName} ${one.getAttribute("aria-label") ?? (one as HTMLInputElement).labels?.[0]?.textContent ?? one.textContent} in ${around}`;
            if (pressed.includes(name)) continue;
            one.scrollIntoView({ block: "center" });
            return { nth, name };
          }
          return undefined;
        }, { CAN, pressed });
        if (!found) return undefined;
        const { nth, name } = found;
        pressed.push(name);
        const one = page.locator(CAN).nth(nth);
        const box = await one.boundingBox();
        if (!box) continue;
        const top = await page.evaluate(() => scrollY);
        await page.mouse.click(box.x + Math.min(box.width / 2, 60), box.y + box.height / 2);
        if (name.includes(" TEXTAREA ")) await page.keyboard.type("More");
        return {
          /** Pressing didn't scroll, apart from what is there to do that. */
          stood: async () => {
            if (!/ (Show (it|the new one)|Needs your answer|\d+ changes? needs? your answer|Not sent) in /.test(name)) expect.soft(await page.evaluate(() => scrollY), `${name} moved the page`).toBe(top);
          },
        };
      }
    };

    /** Presses each thing once. `between` runs after each tenth press, or after the next one when a yes still has its Undo: it may go out meanwhile. */
    const walk = async (page: Page, at: string, between: () => Promise<unknown>) => {
      /** What the owner pressed and the page doesn't know the end of. It keeps that before the click is over. A yes has an Undo until its turn. */
      const waits = () => page.evaluate((start) => {
        const all = Object.keys(localStorage).filter((key) => key.startsWith(start)).map((key) => JSON.parse(localStorage.getItem(key) ?? "{}"));
        const left = all.filter((one) => !one.why);
        const hasUndo = left.some((one) => one.ask.do === "approve" && !one.isOut && one.turn > Date.now());
        return { hasUndo, isGoing: left.length > (hasUndo ? 1 : 0) || !!document.querySelector(".asking") };
      }, `blueprint/press/${at.split("#/")[1]}/`);
      // Looks don't count: they go on for as long as anybody saves something.
      const settles = async () => {
        await draws(page);
        await expect.poll(async () => (await waits()).isGoing, { timeout: 20_000 }).toBe(false);
        await draws(page);
      };
      const screens = await screensOf(page, at);
      const pressed: string[] = [];
      let due = 10;
      // The whole plan is the last, because there it is dropped.
      for await (const { screen, found } of each(page, at, screens.reverse())) {
        const here = `${at}/${screen}`;
        await go(page, at, screen);
        for (;;) {
          await settles();
          const one = await presses(page, pressed);
          if (!one) break;
          await settles();
          if (pressed.length >= due && !(await waits()).hasUndo) {
            due += 10;
            await between();
            await settles();
          }
          found();
          if (page.url() !== here) await returns(page, here);
          else await one.stood();
        }
      }
      expect(pressed.length).toBeGreaterThan(70);
      for (const way of ["It asks once", "The admin types the name"]) expect(pressed.filter((one) => one.includes(way)), way).not.toEqual([]);
      test.info().annotations.push({ type: "pressed", description: `${pressed.length}` });
    };

    test("whatever the owner presses, and whatever the agent writes meanwhile", async ({ page }) => {
      test.setTimeout(400_000);
      const at = await full(page, "walk");
      await walk(page, at, () => tells(page, at, "walk"));
    });

    test("while it is approved, and is built", async ({ page }) => {
      test.setTimeout(400_000);
      const at = await agent.sends("built", { ...plan(), "setup/more": { ...example()["setup/mail"], what: "Another account" } });
      await page.goto(`${at}/plan`);
      await approves(page);
      // From here they go to each screen by its address. Whoever types one has let go of what they pressed.
      await page.keyboard.press("Shift");
      // The yes goes out while they go on pressing.
      await walk(page, at, () => tells(page, at, "built"));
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
        const why = { code: n % 3 === 1 ? "new_since" : "not_in_plan", field: n % 3 === 1 ? "saw" : "on", says: MANY, instead: "-" };
        await route.fulfill({ json: { id: ask.id, ok: false, why } });
      });
      let times = 0;
      await walk(page, at, async () => {
        if (times++ % 4 !== 1) return;
        isAway = true;
        const away = page.locator(".bar").getByText(/^Blueprint is away\. What you see|^Can’t save\. Blueprint doesn’t answer\.$/).filter({ visible: true });
        await expect(away).toBeVisible({ timeout: 25_000 });
        isAway = false;
        await expect(away).toHaveCount(0, { timeout: 25_000 });
      });
    });

    for (const [screen, first] of [["decide/orders", "button:has-text('They are deleted too')"], ["decide/who", "button:has-text('Whoever works here')"], ["plan", "input[type=checkbox]"]] as const) {
      test(`whatever can be pressed on ${screen} while a press is under way`, async ({ page }) => {
        test.setTimeout(400_000);
        const id = "going";
        // This takes longer than half a minute on a busy computer, and the page would give up on the first one by then.
        await page.addInitScript(() => {
          const real = AbortSignal.timeout.bind(AbortSignal);
          AbortSignal.timeout = (ms) => (ms === 30_000 ? new AbortController().signal : real(ms));
        });
        const at = await full(page, id);
        const { promise, resolve } = Promise.withResolvers<void>();
        const answers: { ask: { id: string; do: string; args?: { words?: string } }; ok: boolean }[] = [];
        let out = 0;
        await page.route("**/ask", async (route) => {
          const ask = route.request().postDataJSON();
          if (["read", "list", "todo"].includes(ask.do)) return route.continue();
          out++;
          await promise;
          const response = await route.fetch();
          answers.push({ ask, ok: (await response.json()).ok });
          await route.fulfill({ response });
        });
        const kept = () => page.evaluate((start) => Object.keys(localStorage).filter((one) => one.startsWith(start)).length, `blueprint/press/${agent.project}/${id}/`);

        await go(page, at, screen);
        await page.locator(first).first().click();
        await expect.poll(() => out).toBe(1);
        const pressed: string[] = [];
        for await (const { screen: on, found } of each(page, at, [screen])) {
          if (on !== screen) await go(page, at, on);
          for (;;) {
            await draws(page);
            const one = await presses(page, pressed);
            if (!one) break;
            await draws(page);
            found();
            if (page.url() === `${at}/${on}`) await one.stood();
            else {
              await returns(page, `${at}/${on}`);
              await go(page, at, on);
            }
          }
        }
        // All of that was while the first one had no answer.
        expect(out).toBe(1);
        const all = await kept();
        expect(all).toBeGreaterThan(3);
        resolve();
        // On the whole plan these are some forty, one after the other.
        await expect.poll(kept, { timeout: 90_000 }).toBe(0);
        await draws(page);
        // Each of them counts, and the words are there. On the whole plan they also drop it, and what they pressed after that is refused.
        expect(answers).toHaveLength(all);
        const dropped = answers.findIndex(({ ask }) => ask.do === "drop");
        expect(answers.map(({ ok }) => ok)).toEqual(answers.map((_, n) => dropped < 0 || n <= dropped));
        const ids = (await agent.read(id)).lines.map((line: { id?: string }) => line.id);
        expect(ids).toEqual(expect.arrayContaining(answers.filter(({ ask, ok }) => ok && ask.args?.words).map(({ ask }) => ask.id)));
      });
    }

    test("a double click on a link opens its screen, and presses nothing there", async ({ page }) => {
      test.setTimeout(400_000);
      const at = await full(page, "links");
      // Whatever the page would tell Blueprint: only looks may go out.
      const said: object[] = [];
      page.on("request", (one) => {
        const ask = one.url().endsWith("/ask") ? one.postDataJSON() : undefined;
        if (ask && !["read", "list", "todo"].includes(ask.do)) said.push(ask.args);
      });
      const before = await agent.read("links");
      const wrong: string[] = [];
      for (const screen of [...(await screensOf(page, at)), ""]) {
        // Without a name it is the list of the projects, and there only the plan of this check.
        const here = screen ? `${at}/${screen}` : `${trial.page}/#/`;
        const links = page.locator(screen ? "a[href^='#']" : `a[href="#/${agent.project}/links"]`);
        const opens = async () => {
          await page.evaluate(() => document.body.click());
          await page.goto(here);
          await expect(links.first()).toBeAttached();
          // A link in a closed fold is one too.
          await page.evaluate(() => { for (const one of document.querySelectorAll("details")) if (!one.open) one.querySelector("summary")?.click(); });
        };
        await opens();
        const all = await links.count();
        for (let nth = 0; nth < all; nth++) {
          // What stands under the finger afterwards depends on where the link was in the window.
          const stood = new Set<string>();
          for (const [part, side] of [0.1, 0.25, 0.4, 0.55, 0.7].flatMap((part) => [[part, 0.2], [part, 0.8]] as const)) {
            await opens();
            const link = links.nth(nth);
            await link.evaluate((one, part) => scrollBy(0, one.getBoundingClientRect().y - part * innerHeight), part);
            const { x, y, width, height } = (await link.boundingBox())!;
            const [X, Y] = [x + width * side, y + height / 2];
            // The page may not scroll that far, and the bar may cover it there.
            if (stood.has(`${X} ${Y}`) || !(await link.evaluate((one, [x, y]) => one.contains(document.elementFromPoint(x!, y!)), [X, Y]))) continue;
            stood.add(`${X} ${Y}`);
            const name = `${screen || "projects"}: ${(await link.getAttribute("aria-label")) ?? (await link.textContent())} (at ${Math.round(X)}, ${Math.round(Y)})`;
            await page.mouse.move(X, Y);
            await page.mouse.down({ clickCount: 1 });
            await page.mouse.up({ clickCount: 1 });
            // The address of a plan alone leads on to one of its screens.
            await expect(page).not.toHaveURL(/\/links$/);
            await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
            await page.waitForTimeout(120);
            const on = page.url();
            // What a click could have done there without a word to Blueprint.
            const looks = () => page.evaluate(() => [...document.querySelectorAll("details, input, [aria-expanded], [aria-pressed]")].map((one) => `${one.textContent?.slice(0, 30)} ${(one as HTMLDetailsElement).open} ${(one as HTMLInputElement).checked} ${one.ariaExpanded} ${one.ariaPressed}`));
            const was = await looks();
            await page.mouse.down({ clickCount: 2 });
            await page.mouse.up({ clickCount: 2 });
            await page.waitForTimeout(120);
            if (on !== here) {
              if (page.url() !== on) wrong.push(`${name}: went on to ${page.url()}`);
              const is = await looks();
              wrong.push(...is.filter((one) => !was.includes(one)).map((one) => `${name}: ${one}`));
            }
            if (said.length > 0) wrong.push(`${name}: ${JSON.stringify(said.splice(0))}`);
          }
          if (stood.size === 0) wrong.push(`${screen}: link ${nth} was never pressed`);
          expect(wrong).toEqual([]);
        }
      }
      const { seen, lines, ready, wrote, stage } = await agent.read("links");
      expect({ seen, lines, ready, wrote, stage }).toEqual({ seen: before.seen, lines: before.lines, ready: before.ready, wrote: before.wrote, stage: before.stage });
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
