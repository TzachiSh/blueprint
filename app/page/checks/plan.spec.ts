// The owner at the page, in a real browser and at the width of a phone, with plans that an agent wrote in a terminal.
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { type Agent, example, Trial } from "./trial.ts";

const trial = new Trial();
const card = (page: Page) => page.getByRole("article");
const next = (page: Page) => page.getByRole("button", { name: "Next", exact: true });
const approve = (page: Page) => page.getByRole("button", { name: "Approve", exact: true });
const whole = (page: Page) => page.getByRole("heading", { name: "This is what you approve" });
/** Whatever opens with a press. */
const openAll = (page: Page) =>
  page.evaluate(() => {
    for (const one of document.querySelectorAll("details")) one.open = true;
  });
/** One more large decision, so that there is something that stays as it is. */
const plan = () => ({
  ...example(),
  "decisions/who": {
    about: "Who may delete",
    decided: "Only an admin",
    why: "A mistake here can't be taken back",
    instead: [{ says: "Whoever works here", means: "Nobody waits for an admin" }],
    weight: "large",
    settles: ["delete-user/admin"],
  },
});

for (const [name, viewport] of Object.entries({ wide: { width: 1280, height: 800 }, phone: { width: 390, height: 780 } })) {
  test.describe(name, () => {
    test.use({ viewport });
    let agent: Agent;
    test.beforeAll(async () => {
      agent = await trial.project(`page-${name}`);
    });
    test.beforeEach(({ page }) => trial.known(page));

    test("the owner goes through a plan, takes another way, sees that only that changed, and approves", async ({ page }) => {
      await page.goto(await agent.sends("story", plan()));

      // One decision on a screen, and Next leaves it.
      await expect(card(page)).toHaveCount(1);
      await expect(page.getByText("1 of 2")).toBeVisible();
      await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("They stay, without the name");
      await expect(card(page).getByText("Can’t be undone")).toBeVisible();
      await expect(next(page)).toBeInViewport({ ratio: 1 });
      // The bell of the owner's own press may bring its change before the answer. That is nothing new of the agent.
      const looked = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      let isSaved = false;
      await page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        const after = isSaved;
        const response = await route.fetch();
        if (ask.do === "say") {
          isSaved = true;
          await release.promise;
        }
        await route.fulfill({ response });
        if (ask.do === "read" && after) looked.resolve();
      });
      await page.getByRole("button", { name: /They are deleted too/ }).click();
      await looked.promise;
      await page.waitForTimeout(300);
      await expect(page.getByRole("button", { name: "Show the new one" })).toHaveCount(0);
      release.resolve();
      await expect(card(page).getByText("You take this one")).toBeVisible();
      await page.unrouteAll({ behavior: "wait" });
      await next(page).click();
      await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("Only an admin");
      await next(page).click();

      // Then the whole. While the agent has something to do there is no yes.
      await expect(whole(page)).toBeVisible();
      await expect(page.getByText("1 small decision")).toBeVisible();
      await expect(approve(page)).toBeDisabled();
      let screen = await agent.read("story");
      expect(Object.keys(screen.seen)).toEqual(["orders", "who"]);
      expect(screen.lines).toHaveLength(1);
      const [said] = screen.lines;
      expect(said.words).toBe("They are deleted too");

      // The agent writes that one place anew, in the terminal. The bell brings it, and the page says what changed.
      const orders = { ...example()["decisions/orders"], decided: "They are deleted too", why: "You want it so", instead: [] };
      const line = { ...example()["contract/delete-user/orders"], says: "The orders of a deleted user are deleted with them" };
      const { rev } = await agent.run({
        do: "write",
        plan: "story",
        args: { rev: screen.rev, set: { "decisions/orders": orders, "contract/delete-user/orders": line } },
      });
      await agent.run({ do: "send", plan: "story", args: { rev, handled: [{ n: said.n, did: "done", how: "The orders go too" }] } });
      await page.getByRole("button", { name: "Show the new one" }).click({ timeout: 15_000 });
      await page.goto(`${trial.page}/#/${agent.project}/story/plan`);
      const changes = page.locator(".changes").getByRole("listitem");
      await expect(changes).toHaveText(["They are deleted too", "The orders of a deleted user are deleted with them"]);

      // What isn't noticed by a person opens with a press.
      const detail = page.getByText("DELETE /users/{id} gives 204");
      await expect(detail).toBeHidden();
      await page.getByText("A deleted user can't sign in", { exact: true }).click();
      await expect(detail).toBeVisible();
      await expect(page.getByText("DELETE_UNDO_DAYS")).toBeVisible();

      // The first second after the plan changed by itself no press counts: it may be meant for what stood there.
      await expect(approve(page)).toBeEnabled();
      await page.waitForTimeout(1100);

      // Five seconds to take it back, and then it counts.
      await approve(page).click();
      await page.getByRole("button", { name: "Undo" }).click();
      await page.waitForTimeout(5500);
      screen = await agent.read("story");
      expect(screen.stage).toBe("with the owner");
      await approve(page).click();
      await expect(page.getByText("You approved this")).toBeVisible({ timeout: 9000 });
      screen = await agent.read("story");
      expect(screen.stage).toBe("approved");

      // What only they can set up, and Stop.
      const mail = page.getByRole("checkbox", { name: /The mail service/ });
      await expect(page.getByText("The building waits for what only you can set up")).toBeVisible();
      await mail.click();
      await expect(mail).toBeChecked();
      expect(Object.keys((await agent.read("story")).ready)).toEqual(["mail"]);
      await page.getByRole("button", { name: "Stop", exact: true }).click();
      await expect(page.getByText("You stopped the building")).toBeVisible();
      expect((await agent.read("story")).stage).toBe("with the owner");
    });

    test("whatever the agent writes anew is named, also without a word of the owner", async ({ page }) => {
      const first = { ...plan(), "things/order": { ...plan()["things/order"], about: "What a user bought" }, odd: "One", list: ["a"] };
      const at = await agent.sends("news", first);
      await page.goto(`${at}/decide/who`);
      await next(page).click();
      await page.goto(`${at}/plan`);
      await expect(whole(page)).toBeVisible();
      await expect(page.locator(".changes")).toHaveCount(0);
      const step = Object.keys(first).find((key) => key.startsWith("steps/")) ?? "";
      const { rev } = await agent.run({
        do: "write",
        plan: "news",
        args: {
          rev: 1,
          set: {
            about: "Users go, and their bills too",
            why: "Another reason",
            assumes: ["Nobody needs the bills"],
            build: "Two agents",
            odd: "Two",
            list: ["b"],
            "things/order": { ...first["things/order"], about: "What a user paid" },
            [step]: { ...first[step], title: "Another title of the step" },
            "setup/mail": { ...first["setup/mail"], how: "Ask the one who runs it" },
            "decisions/who": { ...first["decisions/who"], why: "The law says so" },
            "contract/delete-user/ask": { ...first["contract/delete-user/ask"], detail: "POST /ask" },
          },
          remove: ["contract/delete-user/undo"],
        },
      });
      await agent.run({ do: "send", plan: "news", args: { rev } });
      await page.getByRole("button", { name: "Show the new one" }).click({ timeout: 15_000 });
      const changes = page.locator(".changes");
      await expect(changes).toContainText("The rest is as it was");
      const all = [
        "What it gives", "Why", "What it takes as true", "How it is built", "odd", "list", "(about)", "Another title of the step",
        "(how)", "Only an admin", "(detail)", "Taken out A deleted user can be brought back",
      ];
      for (const one of all) await expect(changes.getByRole("listitem").filter({ hasText: one }), one).not.toHaveCount(0);
      await expect(changes.getByRole("listitem")).toHaveCount(all.length);
      // It stays over a reload, and the decision that they had looked at says so itself.
      await page.reload();
      await expect(changes.getByRole("listitem")).toHaveCount(all.length);
      await expect(page.getByRole("link", { name: /Only an admin/ }).filter({ hasText: "Written anew since you looked" })).toBeVisible();
      await page.goto(`${at}/decide/who`);
      await expect(card(page).getByText("Written anew since you looked")).toBeVisible();
    });

    test("every field of a plan is on the page", async ({ page }) => {
      // One plan with all that the schema has, and a field that nobody knows in each place. Each text is one of its own.
      const plans = JSON.parse(readFileSync(new URL("../../../contract/plan.schema.json", import.meta.url), "utf8"));
      const words: string[] = [];
      const word = (path: string) => {
        words.push(`Z${path.replace(/\W/g, "")}Z`);
        return words.at(-1);
      };
      const known: Record<string, unknown> = {
        "things.key": "thing", "contract.key": "thing/line", "contract.step": "step", "decisions.settles": ["thing/line"], "things.uses": ["other"],
        "steps.depends_on": ["other"], "decisions.weight": "large", "things.label": "entity", "things.state": "changes",
        "contract.setting.secret": false, "contract.already": true, "contract.ends": false,
      };
      type Schema = { type?: string; enum?: string[]; properties?: Record<string, Schema>; items?: Schema; additionalProperties?: Schema };
      const fill = (schema: Schema, path: string): unknown => {
        if (path in known) return known[path];
        if (schema.type === "boolean") return true;
        if (schema.type === "string") return word(path);
        if (schema.type === "array") return [fill(schema.items ?? {}, path)];
        const of = Object.entries(schema.properties ?? {}).map(([name, one]) => [name, fill(one, `${path}.${name}`)]);
        return { ...Object.fromEntries(of), [`odd${path.replace(/\W/g, "")}`]: word(`${path}.odd`) };
      };
      const set: Record<string, unknown> = { odd: word("odd"), "extensions/client": { odd: word("extensions") } };
      const keys: Record<string, string> = { decisions: "decision", things: "thing", contract: "thing/line", steps: "step", setup: "setup" };
      for (const [name, one] of Object.entries(plans.properties as Record<string, Schema>)) {
        if (["v", "id", "extensions"].includes(name)) continue;
        const key = keys[name];
        if (!key) set[name] = fill(one, name);
        else {
          known[`${name}.key`] = undefined;
          set[`${name}/${key}`] = JSON.parse(JSON.stringify(fill(one.items ?? {}, name)));
        }
      }
      set["things/other"] = { name: word("othername"), label: "feature", about: word("otherabout"), state: "there", uses: [] };
      set["things/old"] = { name: word("oldname"), label: "infrastructure", about: word("oldabout"), state: "goes", uses: [] };
      set["steps/other"] = { title: word("otherstep"), checks: [{ does: word("otherdoes"), gives: word("othergives") }] };
      const at = await agent.sends("every", set);
      let shown = "";
      for (const view of ["plan", "decide/decision"]) {
        await page.goto(`${at}/${view}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(view === "plan" ? whole(page) : card(page)).toBeVisible();
        await openAll(page);
        shown += await page.locator("#page").innerText();
      }
      expect(words.length).toBeGreaterThan(40);
      expect(words.filter((one) => !shown.includes(one))).toEqual([]);
      for (const one of ["Large", "Goes away", "entity", "So today", "Can’t be undone"]) expect(shown).toContain(one);
      // What a thing uses and what a step waits for, by name.
      expect(shown).toMatch(/Uses: Zothername/);
      expect(shown).toMatch(/After: Zotherstep/);
    });

    test("a long word doesn't push the page over the edge", async ({ page }) => {
      const long = "Donaudampfschifffahrtsgesellschaft".repeat(8);
      const set = structuredClone(plan()) as Record<string, Record<string, unknown> | string>;
      set.title = long;
      for (const value of Object.values(set)) {
        if (typeof value !== "object") continue;
        for (const field of ["about", "decided", "why", "says", "detail", "what", "how", "name", "title"]) if (field in value) value[field] = long;
      }
      set["things/user"] = { ...(set["things/user"] as object), [long]: long };
      const at = await agent.sends("long", set);
      for (const screen of [`${at}/decide/orders`, `${at}/plan`, `${trial.page}/#/`]) {
        await page.goto(screen);
        await expect(page.getByText(long).first()).toBeVisible();
        await openAll(page);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), screen).toBeLessThanOrEqual(0);
      }
    });

    test("the second one of a double press counts for no button that has just appeared", async ({ browser }) => {
      test.setTimeout(240_000);
      type How = (page: Page, x: number, y: number) => Promise<void>;
      const hows: Record<string, How> = {
        click: (page, x, y) => page.mouse.click(x, y),
        tap: (page, x, y) => page.touchscreen.tap(x, y),
        Enter: (page) => page.keyboard.press("Enter"),
        Space: (page) => page.keyboard.press("Space"),
      };
      const button = (page: Page, name: string) => page.locator(".bar").getByRole("button", { name, exact: true });
      const says = (page: Page) => page.locator(".bar .says");
      const yes = async (page: Page) => {
        await approve(page).click();
        await expect(page.getByText("You approved this")).toBeVisible({ timeout: 20_000 });
      };
      type State = { stage: string; seen: object; lines: unknown[] };
      type Case = { name: string; at: string; of?: (page: Page) => ReturnType<Page["locator"]>; first?: (page: Page) => Promise<void>; links?: true; after: (page: Page, got: State) => Promise<void> };
      const seen = (got: State) => Object.keys(got.seen).sort();
      const cases: Case[] = [
        { name: "Next", at: "/decide/orders", after: async (page, got) => {
          expect(seen(got)).toEqual(["orders"]);
          await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("Only an admin");
        } },
        { name: "Next", at: "/decide/who", first: async (page) => {
          await next(page).click();
          await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("They stay, without the name");
        }, after: async (page, got) => {
          expect(seen(got)).toEqual(["orders", "who"]);
          expect(got.stage).toBe("with the owner");
          await expect(approve(page)).toBeEnabled();
        } },
        { name: "Send, and next", at: "/decide/orders", first: async (page) => {
          await page.getByRole("button", { name: /None of these/ }).click();
          await page.getByRole("textbox").fill("Ask me first");
        }, after: async (_, got) => {
          expect(got.lines).toHaveLength(1);
          expect(seen(got)).toEqual(["orders"]);
        } },
        { name: "To the end", at: "/decide/orders", links: true, of: (page) => page.getByRole("link", { name: "To the end" }), after: async (page, got) => {
          expect([got.stage, seen(got)]).toEqual(["with the owner", []]);
          await expect(approve(page)).toBeEnabled();
        } },
        { name: "Decisions", at: "/plan", links: true, of: (page) => page.getByRole("link", { name: "Decisions" }), after: async (page, got) => {
          expect(seen(got)).toEqual([]);
          await expect(card(page)).toBeVisible();
        } },
        { name: "Approve", at: "/plan", after: async (page) => {
          await expect(page.getByText("You approved this")).toBeVisible({ timeout: 20_000 });
        } },
        { name: "Undo", at: "/plan", first: (page) => approve(page).click(), after: async (page, got) => {
          expect(got.stage).toBe("with the owner");
          await expect(approve(page)).toBeEnabled();
        } },
        { name: "Stop", at: "/plan", first: yes, after: async (page, got) => {
          expect(got.stage).toBe("with the owner");
          await expect(approve(page)).toBeEnabled();
        } },
      ];
      const context = await browser.newContext({ viewport, hasTouch: true });
      const all = cases.flatMap((one, n) => Object.entries(hows).flatMap(([how, press]) => (how === "Space" ? [150] : [80, 150, 250]).map((gap) => ({ ...one, n, how, press, gap }))));
      const one = async ({ name, at, of, first, links, after, n, how, press, gap }: (typeof all)[number]) => {
        // Space presses no link.
        if (links && how === "Space") return;
        const id = `twice-${n}-${how.toLowerCase()}-${gap}`;
        const page = await context.newPage();
        await trial.known(page);
        await page.goto(`${await agent.sends(id, plan())}${at}`);
        await first?.(page);
        const what = of?.(page) ?? button(page, name);
        await expect(what, id).toBeEnabled();
        await what.focus();
        const { x, y, width, height } = (await what.boundingBox())!;
        await press(page, x + width / 2, y + height / 2);
        await page.waitForTimeout(gap);
        await press(page, x + width / 2, y + height / 2);
        // Longer than the five seconds of an approval.
        await page.waitForTimeout(6500);
        await test.step(id, async () => after(page, await agent.read(id)));
        // The keyboard is somewhere, and not on a button that decides something.
        expect(await page.evaluate(() => [document.activeElement?.tagName, document.activeElement?.textContent]), id).not.toEqual(["BUTTON", expect.anything()]);
        if (["Approve", "Undo", "Stop"].includes(name)) await expect(says(page), id).toBeFocused();
        await page.close();
      };
      // A few at a time, so that a slow computer doesn't make the gaps longer.
      const left = [...all];
      await Promise.all(Array.from({ length: 12 }, async () => {
        for (let next = left.shift(); next; next = left.shift()) await one(next);
      }));
      await context.close();
    });

    test("whatever differs from what was last on the screen is listed, and nothing else", async ({ page }) => {
      test.setTimeout(180_000);
      // The same steps on each run.
      let seed = name === "wide" ? 8 : 28;
      const random = (n: number) => {
        seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
        return (seed >>> 8) % n;
      };
      const pick = <T>(all: T[]): T => all[random(all.length)] as T;
      type Places = Record<string, any>;
      const text = (value: unknown) => JSON.stringify(value, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
      const read = async () => {
        const all: Places = {};
        const screen = await agent.read("random");
        for (const [field, value] of Object.entries(screen.plan as Places)) {
          if (["decisions", "contract", "things", "steps", "setup"].includes(field)) for (const one of value) all[`${field}/${one.key}`] = one;
          else if (field === "extensions") for (const [client, one] of Object.entries(value)) all[`${field}/${client}`] = one;
          else if (!["v", "id"].includes(field)) all[field] = value;
        }
        return { screen, all };
      };
      const first = { ...plan(), odd: "One", assumes: ["One"], "extensions/x": { a: 1 }, "contract/delete-user/more": { says: "One more", step: "list", no_check: "Only a trial" } };
      const at = await agent.sends("random", first);
      // What the test knows: each place as it was last on the screen, and that from before the newest plan of the agent.
      let now = (await read()).all;
      let seen: Places = {};
      let before: Places = {};
      let isWhole = false;
      let wasWhole = false;
      let view = "";
      const steps: string[] = [];
      const look = () => {
        if (view === "plan") [seen, isWhole] = [{ ...now }, true];
        else if (`decisions/${view}` in now) seen = { ...seen, [`decisions/${view}`]: now[`decisions/${view}`], title: now.title };
      };
      const go = async (to: string) => {
        view = to;
        await page.goto(`${at}/${to === "plan" ? "plan" : `decide/${to}`}`);
        await expect(to === "plan" ? whole(page) : card(page)).toBeVisible();
        look();
      };
      const old: Record<string, any[]> = {};
      const kinds = new Set<string>();
      const change = (set: Places, remove: string[]) => {
        const free = Object.keys(now).filter((on) => !(on in set) && !remove.includes(on));
        const on = pick(free.filter((on) => on !== "today"));
        const value = now[on];
        const kind = pick(["change", "change", "add", "ends", "out", "back", "back"]);
        const isFree = /^contract\/delete-user\/(more|n\d+)$/.test(on) || /^(extensions|setup)\//.test(on) || on === "odd" || on === "assumes";
        const lines = free.filter((on) => on.startsWith("contract/"));
        if (kind === "add") set[pick([`contract/delete-user/n${steps.length}`, `setup/n${steps.length}`, `field${steps.length}`])] = undefined;
        else if (kind === "ends" && lines.length > 0) {
          const line = pick(lines);
          const { ends, ...others } = now[line];
          set[line] = ends ? others : { ...others, ends: true };
        } else if (kind === "out" && isFree) remove.push(on);
        else if (kind === "back") {
          const back = Object.keys(old).filter((on) => !(on in set) && !remove.includes(on) && old[on]?.some((one) => text(one) !== text(now[on])));
          if (back.length === 0) return;
          const on = pick(back);
          set[on] = pick((old[on] ?? []).filter((one) => text(one) !== text(now[on])));
        } else if (typeof value === "string") set[on] = `${value.slice(0, 40)} ${steps.length}`;
        else if (Array.isArray(value)) set[on] = [`Another ${steps.length}`];
        else set[on] = { ...value, [pick(["why", "about", "says", "what", "title", "detail", "how", "name"].filter((name) => name in value).concat("odd"))]: `Another ${steps.length}` };
        for (const key of Object.keys(set)) {
          set[key] ??= key.startsWith("contract/") ? { says: `Line ${steps.length}`, step: "list", no_check: "Only a trial" } : key.startsWith("setup/") ? { what: `Setup ${steps.length}` } : `Field ${steps.length}`;
        }
        kinds.add(kind);
      };
      const round = async () => {
        const set: Places = {};
        const remove: string[] = [];
        for (let n = 1 + random(3); n > 0; n--) change(set, remove);
        if (Object.keys(set).length + remove.length === 0) return;
        for (const on of [...Object.keys(set), ...remove]) if (now[on]) (old[on] ??= []).push(now[on]);
        for (const [on, value] of Object.entries(set)) {
          // The place says the key. The one that is remembered keeps it.
          if (value && typeof value === "object" && !Array.isArray(value)) {
            const { key: _, ...others } = value;
            set[on] = others;
          }
        }
        const { screen } = await read();
        const handled = screen.lines.filter((line: any) => line.by === "owner" && !line.closed).map((line: any) => {
          const then = remove.includes(line.on) ? undefined : (set[line.on] ?? now[line.on]);
          return { n: line.n, did: then?.says === line.words && !then.ends ? "done" : "not", how: "It is as it can be" };
        });
        const { rev } = await agent.run({ do: "write", plan: "random", args: { rev: screen.rev, set, ...(remove.length > 0 && { remove }) } });
        await agent.run({ do: "send", plan: "random", args: { rev, handled } });
        const shows = page.getByRole("button", { name: "Show the new one" });
        await expect(shows, `${steps.slice(-6).join(" | ")} | ${text(set)} -${remove}`).toBeVisible({ timeout: 15_000 });
        await shows.click();
        // While the agent writes, the page shows what there is, and nobody has seen it yet.
        await expect(page.getByText("The agent is writing it")).toHaveCount(0, { timeout: 15_000 });
        const next = (await read()).all;
        if (text(next) !== text(now)) [before, wasWhole] = [seen, isWhole];
        now = next;
        steps.push(`${Object.keys(set)} -${remove}`);
        look();
      };
      const write = async () => {
        if (view !== "plan") await go("plan");
        const on = pick(Object.keys(now).filter((on) => on.startsWith("contract/")));
        const mine = pick([`Mine ${steps.length}`, ...(old[on] ?? []).map((one) => one.says).filter((says) => says !== now[on].says)]);
        await page.waitForTimeout(1050);
        const line = page.locator(`[id="${on}"]`);
        // A line that the agent says something about is open already.
        await line.evaluate((one) => one.querySelector("details")?.setAttribute("open", ""));
        await line.getByRole("button", { name: "Write this line anew" }).click();
        await line.getByRole("textbox", { name: "How it should be" }).fill(mine);
        await line.getByRole("button", { name: "This is how it should be" }).click();
        await expect(line.getByRole("textbox")).toHaveCount(0);
        await expect(line.locator("summary > .text").first()).toHaveText(mine);
        await expect(line.getByText("Your words")).toBeVisible();
        (old[on] ??= []).push(now[on]);
        now = (await read()).all;
        expect(now[on].says).toBe(mine);
        seen = { ...seen, [on]: now[on] };
        before = { ...before, [on]: now[on] };
        steps.push(`owner ${on}`);
      };
      await go("plan");
      for (let n = 0; n < 32; n++) {
        const what = pick(["round", "round", "round", "plan", "decide", "decide", "line", "reload"]);
        if (what === "round") await round();
        else if (what === "line") await write();
        else if (what === "reload") await page.reload();
        else await go(what === "plan" ? "plan" : pick(["orders", "who", "ask"].filter((key) => `decisions/${key}` in now)));
        steps.push(`${what} ${view}`);
        const all = [...new Set([...Object.keys(before), ...Object.keys(now)])];
        const news = all.filter((on) => text(before[on]) !== text(now[on]) && (wasWhole || on in before)).sort();
        const said = steps.slice(-6).join(" | ");
        if (view === "plan") {
          await expect(whole(page)).toBeVisible();
          await expect.poll(() => page.locator(".changes li").evaluateAll((all) => all.map((one) => one.getAttribute("data-on")).sort()), said).toEqual(news);
          if (news.length > 0) await expect(page.locator(".changes h3"), said).toContainText(wasWhole ? "The rest is as it was" : "for the first time");
        } else {
          await expect(card(page)).toBeVisible();
          const others = news.filter((on) => on !== `decisions/${view}`).length;
          await expect(card(page).locator(".changes"), said).toHaveCount(others > 0 ? 1 : 0);
          if (others > 0) await expect(card(page).locator(".changes"), said).toContainText(new RegExp(`^${others} other place`));
        }
      }
      expect([...kinds].sort()).toEqual(["add", "back", "change", "ends", "out"]);
    });

    test("Next doesn't go back to a decision that it just left, also while Blueprint is slow", async ({ page }) => {
      await page.goto(`${await agent.sends("slow", plan())}/decide/who`);
      await expect(card(page)).toBeVisible();
      await page.route("**/ask", async (route) => {
        if (route.request().postDataJSON().do === "read") await new Promise((resolve) => setTimeout(resolve, 3000));
        await route.continue();
      });
      await next(page).click();
      await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("They stay, without the name");
      await next(page).click();
      await expect(whole(page)).toBeVisible();
      await page.unrouteAll({ behavior: "ignoreErrors" });
    });

    test("news without a pause doesn't keep the page from showing it", async ({ page }) => {
      const at = await agent.sends("storm", plan());
      await page.goto(`${at}/plan`);
      await expect(whole(page)).toBeVisible();
      // Each look takes longer than the time to the next news of another plan.
      await page.route("**/ask", async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 700));
        await route.continue();
      });
      let isOver = false;
      const storm = (async () => {
        await agent.sends("storm-more", plan());
        for (let rev = 1; !isOver; rev++) await agent.run({ do: "write", plan: "storm-more", args: { rev, set: { build: `Storm ${rev}` } } });
      })();
      const mail = page.getByRole("checkbox", { name: /The mail service/ });
      await mail.click();
      await expect(mail).toBeChecked({ timeout: 6000 });
      isOver = true;
      await storm;
      await page.unrouteAll({ behavior: "ignoreErrors" });
    });

    test("something else in the place of what the page kept is thrown away", async ({ page }) => {
      const at = await agent.sends("kept", plan());
      for (const old of ['{"last":{"rev":1}}', '{"last":null}', "[]", '"x"', "garbage", "5", '{"v":2}', '{"v":1,"last":{"rev":0,"plan":{},"lines":[]}}']) {
        await page.goto(trial.page);
        await page.evaluate(([at, old]) => {
          for (const name of [`saw/${at}`, `draft/${at}/plan`, "sent"]) localStorage.setItem(`blueprint/${name}`, old!);
        }, [`${agent.project}/kept`, old]);
        await page.goto(`${at}/plan`);
        await page.reload();
        await expect(whole(page), old).toBeVisible();
        await page.goto(`${at}/decide/orders`);
        await next(page).click();
        await expect(card(page).getByRole("heading", { level: 2 }), old).not.toHaveText("They stay, without the name");
      }
    });

    test("two tabs say what is so", async ({ page, context }) => {
      const at = `${await agent.sends("tabs", plan())}/plan`;
      const other = await context.newPage();
      await trial.known(other);
      await page.goto(at);
      await other.goto(at);
      await expect(whole(other)).toBeVisible();
      // What the owner says in one is in the other, and nobody says that it was the agent.
      await page.getByText("It asks once before it deletes", { exact: true }).click();
      const line = (tab: Page) => tab.locator('[id="contract/delete-user/ask"]');
      await line(page).getByRole("button", { name: "Write this line anew" }).click();
      await line(page).getByRole("textbox", { name: "How it should be" }).fill("It asks twice before it deletes");
      await line(page).getByRole("button", { name: "This is how it should be" }).click();
      await expect(line(other).getByText("Your words")).toBeVisible({ timeout: 15_000 });
      await expect(other.getByText("This plan changed")).toHaveCount(0);
      await expect(other.locator(".changes")).toHaveCount(0);

      // Approved in one while the yes of the other is on its way.
      const both = `${await agent.sends("both", plan())}/plan`;
      await page.goto(both);
      await other.goto(both);
      await approve(page).click();
      await page.waitForTimeout(1500);
      await approve(other).click();
      await expect(page.getByText("You approved this")).toBeVisible({ timeout: 9000 });
      await expect(other.getByText("You approved this")).toBeVisible({ timeout: 9000 });
      await page.waitForTimeout(5000);
      for (const tab of [page, other]) {
        await expect(tab.getByText("You approved this")).toBeVisible();
        await expect(tab.getByText(/isn’t approved|nothing is approved/)).toHaveCount(0);
      }
    });

    test("an answer that got lost: the page looks before it says whether it is approved", async ({ page }) => {
      for (const arrives of [true, false]) {
        const id = `lost-${arrives}`;
        await page.goto(`${await agent.sends(id, plan())}/plan`);
        await page.route("**/ask", async (route) => {
          const isYes = route.request().postDataJSON().do === "approve";
          if (isYes && arrives) await route.fetch();
          await (isYes ? route.abort() : route.continue());
        });
        await approve(page).click();
        if (arrives) await expect(page.getByText("You approved this")).toBeVisible({ timeout: 9000 });
        else await expect(page.getByRole("alert").filter({ hasText: "it isn’t approved" })).toBeVisible({ timeout: 9000 });
        await expect(page.getByText(/isn’t approved|nothing is approved/)).toHaveCount(arrives ? 0 : 1);
        expect((await agent.read(id)).stage).toBe(arrives ? "approved" : "with the owner");
        await page.unrouteAll({ behavior: "wait" });
      }
      // Pressed again, it counts.
      await approve(page).click();
      await expect(page.getByText("You approved this")).toBeVisible({ timeout: 9000 });
    });

    test("the same press later counts, also when an answer got lost before", async ({ page }) => {
      await page.goto(`${await agent.sends("again", plan())}/plan`);
      const mail = page.getByRole("checkbox", { name: /The mail service/ });
      await page.route("**/ask", async (route) => {
        const isLost = route.request().postDataJSON().do === "say";
        if (isLost) await route.fetch();
        await (isLost ? route.abort() : route.continue());
      });
      await mail.click();
      await expect(page.getByRole("alert").filter({ hasText: "away" })).toBeVisible();
      await page.unrouteAll({ behavior: "wait" });
      await expect(mail).toBeChecked({ timeout: 15_000 });
      await mail.click();
      await expect(mail).not.toBeChecked();
      await mail.click();
      await expect(mail).toBeChecked();
    });

    test("what the owner typed stays, over the bell, a reload and a refused press", async ({ page }) => {
      const at = await agent.sends("typed", plan());
      await page.goto(`${at}/decide/orders`);
      await page.getByRole("button", { name: /None of these/ }).click();
      const field = page.getByRole("textbox", { name: "What do you want otherwise?" });
      await field.fill("Keep them for a year");
      await page.reload();
      await expect(field).toHaveValue("Keep them for a year");

      // The agent writes the same place anew. Nothing moves until the owner wants to see it.
      const anew = { ...example()["decisions/orders"], why: "The tax office asks for them" };
      const { rev } = await agent.run({ do: "write", plan: "typed", args: { rev: 1, set: { "decisions/orders": anew } } });
      await agent.run({ do: "send", plan: "typed", args: { rev } });
      await expect(page.getByRole("button", { name: "Show the new one" })).toBeVisible({ timeout: 15_000 });
      await expect(field).toHaveValue("Keep them for a year");
      await expect(card(page).getByText("The tax office")).toHaveCount(0);

      // A press with the old text is refused. The new one is shown, and the words are still there.
      await page.getByRole("button", { name: /They are deleted too/ }).click();
      await expect(page.getByRole("alert").filter({ hasText: "wrote this anew" })).toBeVisible();
      await expect(card(page).getByText("The tax office")).toBeVisible();
      await expect(field).toHaveValue("Keep them for a year");
      expect((await agent.read("typed")).lines).toEqual([]);
      await page.getByRole("button", { name: "Send, and next" }).click();
      await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("Only an admin");
      expect((await agent.read("typed")).lines.map((line: { words: string }) => line.words)).toEqual(["Keep them for a year"]);
    });

    test("a line of the contract is written anew", async ({ page }) => {
      await page.goto(`${await agent.sends("line", plan())}/plan`);
      await page.getByText("It asks once before it deletes", { exact: true }).click();
      const line = page.locator('[id="contract/delete-user/ask"]');
      await line.getByRole("button", { name: "Write this line anew" }).click();
      await line.getByRole("textbox", { name: "How it should be" }).fill("It asks twice before it deletes");
      await line.getByRole("button", { name: "This is how it should be" }).click();
      await expect(line.getByText("Your words")).toBeVisible();
      const { plan: now } = await agent.read("line");
      expect(now.contract.find((one: { key: string }) => one.key === "delete-user/ask").says).toBe("It asks twice before it deletes");
    });

    test("a text of a plan is only text, and nothing is loaded from elsewhere", async ({ page }) => {
      const asked: string[] = [];
      page.on("request", (one) => asked.push(new URL(one.url()).origin));
      const evil = `<img src="http://evil.example/x" onerror="window.evil=1"><b>bold</b> [a](javascript:evil)`;
      const set = structuredClone(plan()) as Record<string, Record<string, unknown> | string>;
      for (const [key, value] of Object.entries(set)) {
        if (typeof value === "string") set[key] = evil;
        else for (const field of ["about", "decided", "why", "today", "says", "detail", "what", "how", "name", "title"]) if (field in value) value[field] = `${field} ${evil}`;
      }
      const at = await agent.sends("evil", set);
      await page.goto(at);
      await expect(card(page).getByRole("heading", { level: 2 })).toContainText("<b>bold</b>");
      await page.goto(`${at}/plan`);
      await expect(whole(page)).toBeVisible();
      await openAll(page);
      await page.goto(`${trial.page}/#/`);
      await expect(page.locator(`a[href="#/${agent.project}/evil"]`)).toContainText("<b>bold</b>");
      expect(await page.evaluate(() => "evil" in window)).toBe(false);
      expect(await page.locator("img").count()).toBe(0);
      expect(new Set(asked)).toEqual(new Set([trial.page]));
      const fonts = () => page.evaluate(() => [...document.fonts].filter((one) => one.status === "loaded").map((one) => one.family));
      await expect.poll(async () => (await fonts()).join()).toContain("Rubik Variable");
    });

    test("it works with the keyboard and a screen reader, in light and dark", async ({ page }) => {
      const at = await agent.sends("keys", plan());
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        for (const screen of [`${at}/decide/orders`, `${at}/plan`, `${trial.page}/#/`]) {
          await page.goto(screen);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await expect(page.getByText("Asking Blueprint…")).toHaveCount(0);
          await openAll(page);
          const { violations, incomplete } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
          expect(violations.map((one) => `${colorScheme} ${screen} ${one.id}: ${one.nodes.map((node) => node.target)}`)).toEqual([]);
          expect(incomplete.filter((one) => one.id !== "color-contrast")).toEqual([]);
          const wider = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          expect(wider, `${screen} goes over the edge`).toBeLessThanOrEqual(0);
        }
      }
      // From the first decision to the end without a mouse.
      await page.goto(`${at}/decide/orders`);
      await expect(next(page)).toBeEnabled();
      await next(page).focus();
      await page.keyboard.press("Enter");
      await expect(card(page).getByRole("heading", { level: 2 })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: /Whoever works here/ })).toBeFocused();
      await page.keyboard.press("Space");
      await expect(page.getByRole("button", { name: /Whoever works here/ })).toHaveAttribute("aria-pressed", "true");
    });
  });
}
