// The owner at the page, in a real browser and at the width of a phone, with plans that an agent wrote in a terminal.
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { test } from "./still.ts";
import { changesAtOnce, type Agent, approve, approves, approved, card, example, marked, next, plan, progress, savedBox, showSent, Trial, whole, inShort } from "./trial.ts";

const trial = new Trial();
/** Whatever opens with a press, by that press. */
const openAll = (page: Page) =>
  page.evaluate(() => {
    for (const one of document.querySelectorAll<HTMLElement>("details:not([open]) > summary")) one.click();
  });

/** A page of the popup, the one that is open. Its rows lead to the other ones. */
const pop = (page: Page) => page.locator(".pop > .page").filter({ visible: true });
const rowOf = (page: Page, on: string) => pop(page).locator(`.to-page[data-to="${on}"]`);
/** The whole plan opens over the screen where they approve. */
const opensWhole = async (page: Page) => {
  await whole(page).click();
  await expect(pop(page).locator(".to-page").first()).toBeVisible();
};
const closes = (page: Page) => page.getByRole("button", { name: "Close" }).click();
/** They close the whole plan, ask for the new one, and open that. */
const showsNew = async (page: Page) => {
  await closes(page);
  await showSent(page);
  await opensWhole(page);
};
const ASK = "contract/delete-user/ask";
/** Every place that has a mark in the whole plan. */
const placesOf = (page: Page) => marked(page).evaluateAll((all) => all.map((one) => (one as HTMLElement).dataset.on).sort());
/** The number on top of the whole plan. */
const numberOf = (page: Page) => pop(page).locator(".head-of", { has: page.getByRole("heading", { name: "Changes", exact: true }) }).locator(".n");
/** From the whole plan: the owner writes a line of the contract anew. */
const rewrites = async (page: Page, on: string, says: string) => {
  await rowOf(page, on).click();
  await pop(page).getByRole("button", { name: "Rewrite" }).click();
  await pop(page).getByRole("textbox", { name: "How it should be" }).fill(says);
  await pop(page).getByRole("button", { name: "This is how it should be" }).click();
};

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
      await expect(card(page).locator(".about").getByText("Danger", { exact: true })).toBeVisible();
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
      await expect(page.getByRole("heading", { name: "Agent decisions" })).toHaveCount(1);
      // What they open they have seen, so a change of it is one.
      await opensWhole(page);
      await closes(page);
      await expect(approve(page)).toBeDisabled();
      // Next waits for nothing, so what it says may come a moment later.
      await expect.poll(async () => Object.keys((await agent.read("story")).seen)).toEqual(["orders", "who"]);
      let screen = await agent.read("story");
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
      await showSent(page);
      await opensWhole(page);
      await expect.poll(() => placesOf(page)).toEqual(["contract/delete-user/orders", "decisions/orders"]);
      for (const [on, says] of [["decisions/orders", "They are deleted too"], ["contract/delete-user/orders", "The orders of a deleted user are deleted with them"]] as const) {
        await expect(rowOf(page, on)).toContainText(says, { useInnerText: true });
      }

      // What isn't noticed by a person opens with a press.
      const detail = pop(page).getByText("DELETE /users/{id} gives 204");
      await expect(detail).toBeHidden();
      await expect(pop(page).getByText("DELETE_UNDO_DAYS")).toBeVisible();
      await pop(page).getByText("A deleted user can't sign in", { exact: true }).click();
      await expect(detail).toBeVisible();
      await closes(page);

      // Five seconds to take it back, and then it counts.
      await approves(page);
      await page.getByRole("button", { name: /^Undo/ }).click();
      await page.waitForTimeout(5500);
      screen = await agent.read("story");
      expect(screen.stage).toBe("with the owner");
      await approves(page);
      await expect(approved(page)).toBeVisible({ timeout: 9000 });
      screen = await agent.read("story");
      expect(screen.stage).toBe("approved");

      // What only they can set up, and Stop.
      const mail = page.getByRole("checkbox", { name: /the switch at the mail service/ });
      await expect(progress(page).getByRole("heading", { level: 2 })).toHaveText("Your turn");
      await mail.click();
      // Once all of it is done, Setup is one line.
      await expect(progress(page).getByRole("button", { name: /^Setup/ })).toHaveText("Setup Done");
      expect(Object.keys((await agent.read("story")).ready)).toEqual(["mail"]);
      // Right after it folded, the page takes no press for 0.7 seconds.
      await page.waitForTimeout(800);
      await progress(page).getByRole("button", { name: /^Setup/ }).click();
      await expect(savedBox(mail)).toBeChecked();
      await page.getByRole("button", { name: "Stop", exact: true }).click();
      await expect(progress(page).getByText("Nobody builds until you approve again.")).toBeVisible();
      expect((await agent.read("story")).stage).toBe("with the owner");
    });

    test("the decisions that the owner isn't led through stand by name in the whole plan", async ({ page }) => {
      const { instead: _, ...who } = plan()["decisions/who"];
      const names = Array.from({ length: 12 }, (_, n) => [`What about case ${n + 1}?`, `Case ${n + 1} stays as it is`]);
      const small = names.map(([about, decided], n) => [`decisions/small-${n + 1}`, { ...who, about, decided, weight: "small" }]);
      await page.goto(`${await agent.sends("small", { ...plan(), ...Object.fromEntries(small) })}/plan`);
      await opensWhole(page);
      for (const text of names.flat()) await expect(pop(page).getByText(text, { exact: true })).toBeVisible();
    });

    test("whatever the agent writes anew is named, also without a word of the owner", async ({ page }) => {
      const first = { ...plan(), "things/order": { ...plan()["things/order"], about: "What a user bought" }, odd: "One", list: ["a"] };
      const at = await agent.sends("news", first);
      await page.goto(`${at}/decide/who`);
      await next(page).click();
      await page.goto(`${at}/plan`);
      await opensWhole(page);
      await expect(marked(page)).toHaveCount(0);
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
      await showsNew(page);
      const all = [
        "about", "why", "assumes", "build", "odd", "list", "things/order", "setup/mail", "decisions/who", ASK,
      ].sort();
      await expect.poll(() => placesOf(page)).toEqual(all);
      await expect(numberOf(page)).toHaveText(`${all.length}`);
      // The step and its other requirement are on the card of the first one, so they count with it. Each has its mark all the same.
      await expect(rowOf(page, step).getByText("Replaced", { exact: true })).toBeVisible();
      const undone = rowOf(page, "contract/delete-user/undo");
      await expect(undone.getByText("Not in this plan any more", { exact: true })).toBeVisible();
      await expect(undone.locator(".text")).toHaveText(first["contract/delete-user/undo"].says);
      await expect(undone.locator("s")).toHaveCount(0);
      // It stays over a reload, and the decision that they had looked at says so itself.
      await page.reload();
      await expect.poll(() => placesOf(page)).toEqual(all);
      await expect(rowOf(page, "decisions/who").getByText("Replaced", { exact: true })).toBeVisible();
      await page.goto(`${at}/decide/who`);
      await expect(card(page).getByText("Changed since you looked")).toBeVisible();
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
        "contract.setting.secret": false, "contract.already": true, "contract.ends": false, "short.was.line": "thing/line",
      };
      type Schema = { type?: string; enum?: string[]; properties?: Record<string, Schema>; items?: Schema; additionalProperties?: Schema };
      const fill = (schema: Schema, path: string): unknown => {
        if (path in known) return known[path];
        if (schema.type === "boolean") return true;
        if (schema.type === "string") return word(path);
        if (schema.type === "array") return [fill(schema.items ?? {}, path)];
        // A reason is about one place only: a requirement, a decision or a step.
        const of = Object.entries(schema.properties ?? {}).filter(([name]) => path !== "short.was" || !["decision", "step"].includes(name)).map(([name, one]) => [name, fill(one, `${path}.${name}`)]);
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
      const pages = ["decisions/decision", "contract/thing/line", "setup/setup", "steps/step", "steps/other"].map((on) => `/whole/${encodeURIComponent(on)}`);
      for (const view of ["decide/decision", ...["", "/approve", "/about", "/examples", "/whole", ...pages].map((one) => `plan${one}`)]) {
        await page.goto(`${at}/${view}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(view.startsWith("plan") ? whole(page) : card(page).first()).toBeVisible();
        if (view.startsWith("plan/")) await expect(pop(page)).toBeVisible();
        await openAll(page);
        shown += await page.locator("#page").innerText();
      }
      expect(words.length).toBeGreaterThan(40);
      expect(words.filter((one) => !shown.includes(one))).toEqual([]);
      for (const one of ["Large", "Goes away", "entity", "So today", "Danger"]) expect(shown).toContain(one);
      // What a thing uses and what a step waits for, by name.
      expect(shown).toMatch(/Uses: Zothername/);
      expect(shown).toMatch(/After these\s+Zotherstep/);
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
      for (const screen of [`${at}/decide/orders`, `${at}/plan`, `${at}/plan/whole`, `${trial.page}/#/`]) {
        await page.goto(screen);
        await expect(page.getByText(long).filter({ visible: true }).first()).toBeVisible();
        await openAll(page);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), screen).toBeLessThanOrEqual(0);
      }
    });

    test("a decision screen counts as seen with its title, and the old text stands under Before", async ({ page }) => {
      const at = await agent.sends("before", { ...plan(), title: "The first title" });
      const says = async (set: object) => {
        const { rev } = await agent.read("before");
        await agent.run({ do: "write", plan: "before", args: { rev, set } });
        await agent.run({ do: "send", plan: "before", args: { rev: rev + 1, handled: [] } });
        if (await pop(page).count()) await showsNew(page);
        else await showSent(page);
      };
      const { why } = example()["decisions/orders"];
      const was = () => card(page).locator("details").filter({ hasText: "Before" });
      // Only one decision was ever on the screen, and the title above it.
      await page.goto(`${at}/decide/orders`);
      await expect(card(page)).toBeVisible();
      await says({ title: "The second title", about: "Another aim", "decisions/orders": { ...example()["decisions/orders"], why: "The law says so" } });
      await expect(card(page).locator(".changes")).toContainText("1 other place");
      await expect(card(page).locator(".about .tag.new")).toHaveText("Replaced");
      await was().locator("summary").click();
      await expect(was()).toContainText(why);
      await expect(was()).not.toContainText("The law says so");
      await page.goto(`${at}/plan/whole`);
      await expect.poll(() => placesOf(page)).toEqual(["decisions/orders", "title"]);
      await expect(numberOf(page)).toHaveText("2");

      // Now all of it was there.
      const ask = example()["contract/delete-user/ask"];
      await says({ about: "A third aim", "contract/delete-user/ask": { ...ask, says: "It never asks" } });
      await expect.poll(() => placesOf(page)).toEqual(["about", ASK]);
      await expect(numberOf(page)).toHaveText("2");
      const about = pop(page).locator(".part").filter({ has: page.getByRole("heading", { name: "About", exact: true }) }).locator(".part", { hasText: "Old version" });
      await expect(about).toContainText("Another aim");
      await expect(about).not.toContainText("A third aim");
      await expect(rowOf(page, ASK).locator("s")).toHaveText(ask.says);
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
        // Nothing of the screen before is under the finger: nobody goes to an address with a press.
        await page.goto("about:blank");
        await page.goto(`${at}/${to === "plan" ? "plan/whole" : `decide/${to}`}`);
        await expect(to === "plan" ? pop(page) : card(page)).toBeVisible();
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
          set[key] ??= key.startsWith("contract/") ? { says: `Line ${steps.length}`, step: "list", no_check: "Only a trial" } : key.startsWith("setup/") ? { what: `Setup ${steps.length}`, name: `Setup ${steps.length}` } : `Field ${steps.length}`;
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
        await (view === "plan" ? showsNew(page) : showSent(page));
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
        await rewrites(page, on, mine);
        // Their sentence is in the plan at once. The page shows it there when they go on.
        await showsNew(page);
        await expect(rowOf(page, on).locator(".text").first()).toHaveText(mine);
        await expect(rowOf(page, on).getByText("Your words")).toBeVisible();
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
          await expect(pop(page)).toBeVisible();
          // A rule that ends, and that they never approved so, stays marked also once they saw it: their yes ends it.
          const marks = [...new Set([...news, ...Object.keys(now).filter((on) => on.startsWith("contract/") && now[on].ends)])].sort();
          await expect.poll(() => placesOf(page), said).toEqual(marks);
          await (marks.length > 0 ? expect(numberOf(page), said).toHaveText(`${marks.length}`) : expect(numberOf(page), said).toHaveCount(0));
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
      const mail = page.getByRole("checkbox", { name: /the switch at the mail service/ });
      await mail.click();
      await expect(savedBox(mail)).toBeChecked({ timeout: 6000 });
      isOver = true;
      await storm;
      await page.unrouteAll({ behavior: "ignoreErrors" });
    });

    test("something else in the place of what the page kept is thrown away", async ({ page }) => {
      const at = await agent.sends("kept", plan());
      for (const old of ['{"last":{"rev":1}}', '{"last":null}', "[]", '"x"', "garbage", "5", '{"rev":1}']) {
        await page.goto(trial.page);
        await page.evaluate(([at, old]) => {
          for (const name of [`saw/${at}`, `draft/${at}/plan`]) localStorage.setItem(`blueprint/${name}`, old!);
          for (const ask of [old, '{"do":"say"}', '{"do":"say","project":"x","plan":"kept"}', '{"do":"say","project":"x","plan":"kept","args":{}}']) {
            localStorage.setItem(`blueprint/said/${at}/${ask}`, `{"id":"x","by":"x","turn":1,"rev":1,"ask":${ask}}`);
          }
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
      for (const tab of [page, other]) await opensWhole(tab);
      await rewrites(page, ASK, "It asks twice before it deletes");
      for (const tab of [page, other]) {
        await showsNew(tab);
        await expect(rowOf(tab, ASK).getByText("Your words")).toBeVisible();
        await expect(marked(tab)).toHaveCount(0);
      }

      // Approved in one while the yes of the other is on its way.
      const both = `${await agent.sends("both", plan())}/plan`;
      await page.goto(both);
      await other.goto(both);
      await approves(page);
      await page.waitForTimeout(1500);
      await approves(other);
      await expect(approved(page)).toBeVisible({ timeout: 9000 });
      await expect(approved(other)).toBeVisible({ timeout: 9000 });
      await page.waitForTimeout(5000);
      for (const tab of [page, other]) {
        await expect(approved(tab)).toBeVisible();
        await expect(tab.getByText(/isn’t approved|nothing is approved/)).toHaveCount(0);
      }
    });

    test("an answer that got lost: the page looks before it says whether it is approved", async ({ page }) => {
      for (const arrives of [true, false]) {
        const id = `lost-${arrives}`;
        await page.goto("about:blank");
        await page.goto(`${await agent.sends(id, plan())}/plan`);
        await page.route("**/ask", async (route) => {
          const isYes = route.request().postDataJSON().do === "approve";
          if (isYes && arrives) await route.fetch();
          await (isYes ? route.abort() : route.continue());
        });
        await approves(page);
        if (arrives) await expect(approved(page)).toBeVisible({ timeout: 15_000 });
        else await expect(page.getByRole("alert").filter({ hasText: "Your yes didn’t go out. Press again." })).toBeVisible({ timeout: 9000 });
        await expect(page.getByText(/isn’t approved|nothing is approved|didn’t go out/)).toHaveCount(arrives ? 0 : 1);
        expect((await agent.read(id)).stage).toBe(arrives ? "approved" : "with the owner");
        await page.unrouteAll({ behavior: "wait" });
      }
      // Pressed again, it counts.
      await approves(page);
      await expect(approved(page)).toBeVisible({ timeout: 9000 });
    });

    test("the same press later counts, also when an answer got lost before", async ({ page }) => {
      await page.goto(`${await agent.sends("again", plan())}/plan`);
      const mail = page.getByRole("checkbox", { name: /the switch at the mail service/ });
      // The looks come after the page said that the answer is lost: they show that the plan has it all the same.
      const told = Promise.withResolvers<void>();
      await expect(whole(page)).toBeVisible();
      await page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        const isLost = ask.do === "say";
        if (isLost) await route.fetch();
        if (ask.do === "read") await told.promise;
        await (isLost ? route.abort() : route.continue());
      });
      await mail.click();
      await expect(page.getByRole("alert").filter({ hasText: "away" })).toBeVisible();
      told.resolve();
      await page.unrouteAll({ behavior: "wait" });
      await expect(savedBox(mail)).toBeChecked({ timeout: 15_000 });
      await expect(page.getByRole("alert")).toHaveCount(0);
      await mail.click();
      await expect(savedBox(mail)).not.toBeChecked();
      await mail.click();
      await expect(savedBox(mail)).toBeChecked();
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

      // A press with the old text is refused, and says so. The new one comes when they ask for it, and the words are still there.
      await page.getByRole("button", { name: /They are deleted too/ }).click();
      const bar = page.locator(".bar");
      await expect(bar.getByRole("alert").filter({ hasText: "changed this since you looked" })).toBeInViewport({ ratio: 1 });
      await bar.getByRole("button", { name: "Show the new one" }).click();
      await expect(card(page).getByText("The tax office")).toBeVisible();
      await expect(field).toHaveValue("Keep them for a year");
      expect((await agent.read("typed")).lines).toEqual([]);
      await page.getByRole("button", { name: "Send, and next" }).click();
      await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("Only an admin");
      await expect.poll(async () => (await agent.read("typed")).lines.map((line: { words: string }) => line.words)).toEqual(["Keep them for a year"]);
    });

    test("what they said counts as saved only when it is, and no yes goes past it", async ({ page }) => {
      const way = "They are deleted too";
      const [yes, going, not] = ["Your choice", "Sending", "Not saved"].map((text) => rowOf(page, "decisions/orders").getByText(text, { exact: true }));
      for (const [ends, says] of [["saved", ""], ["arrived", ""], ["store", "can’t save right now"], ["lost", "Blueprint is away"]] as const) {
        const id = `said-${ends}`;
        const at = await agent.sends(id, plan());
        const open = async () => (await agent.read(id)).lines.map((line: { words: string }) => line.words);
        const answer = Promise.withResolvers<void>();
        await page.route("**/ask", async (route) => {
          const ask = route.request().postDataJSON();
          if (ask.do !== "say" || !ask.args.choose) return route.continue();
          await answer.promise;
          if (ends === "saved") return route.continue();
          // It is saved, and only its answer gets lost.
          if (ends === "arrived") await route.fetch();
          if (ends !== "store") return route.abort();
          await route.fulfill({ json: { id: ask.id, ok: false, why: { code: "store_busy", field: "store", says: "it is away", instead: "again" } } });
        });
        await page.goto(`${at}/decide/orders`);
        await page.getByRole("button", { name: way }).click();
        await expect(page.getByText("What you press is on its way.").first()).toBeVisible();
        await expect(page.getByRole("button", { name: way })).toHaveAttribute("aria-pressed", "false");
        await page.getByRole("link", { name: "To the end" }).click();
        await opensWhole(page);
        await expect(going!).toBeVisible();
        await expect(yes!).toBeHidden();
        await expect(approve(page)).toBeDisabled();
        answer.resolve();
        const isSaved = ends === "saved" || ends === "arrived";
        await expect(isSaved ? yes! : not!).toBeVisible({ timeout: 15_000 });
        if (isSaved) await expect(page.locator(".bar").getByRole("alert")).toHaveCount(0, { timeout: 15_000 });
        if (isSaved) await expect(not!).toBeHidden();
        await expect(going!).toBeHidden();
        await expect(approve(page)).toBeDisabled();
        if (!isSaved) {
          await expect(yes!).toBeHidden();
          await expect(page.locator(".bar").getByRole("alert")).toContainText(`Not saved: “${way}” for “The orders of a deleted user”.`);
          await expect(page.locator(".bar").getByRole("alert")).toContainText(says);
          expect(await open()).toEqual([]);
          // Pressed again, it is saved.
          await page.unrouteAll({ behavior: "wait" });
          await closes(page);
          await page.goto(`${at}/decide/orders`);
          await expect(card(page).getByText("isn’t saved")).toBeVisible();
          await page.getByRole("button", { name: way }).click();
          await expect(card(page).getByText("You take this one")).toBeVisible();
          await page.getByRole("link", { name: "To the end" }).click();
          await opensWhole(page);
          await expect(yes!).toBeVisible();
          await expect(page.locator(".bar").getByRole("alert")).toHaveCount(0);
        }
        expect(await open()).toEqual([way]);
        await page.unrouteAll({ behavior: "wait" });
      }
    });

    test("what they press reaches Blueprint in that order", async ({ page }) => {
      const at = await agent.sends("order", plan());
      const came: string[] = [];
      let isFirst = true;
      await page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        if (["read", "list", "todo"].includes(ask.do)) return route.continue();
        // Only the first one is slow, so without an order the second one is there before it.
        const isSlow = isFirst;
        isFirst = false;
        if (isSlow) await page.waitForTimeout(1500);
        came.push(ask.args.choose ?? ask.args.words ?? (ask.args.seen ? "seen" : ask.do));
        await route.continue();
      });
      await page.goto(`${at}/decide/orders`);
      await page.getByRole("button", { name: "They are deleted too" }).click();
      await next(page).click();
      await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("Only an admin");
      await page.goBack();
      await page.getByRole("button", { name: "They stay, without the name" }).click();
      await expect(card(page).getByText("It stays as the agent decided.")).toBeVisible();
      await expect.poll(() => came).toEqual(["They are deleted too", "They stay, without the name"]);
      await expect.poll(async () => (await agent.read("order")).lines.filter((line: { closed: boolean }) => !line.closed)).toEqual([]);

      // One that fails is over when they pressed another way after it.
      await page.route("**/ask", async (route) => {
        const ask = route.request().postDataJSON();
        if (ask.args?.choose !== "They are deleted too") return route.fallback();
        await page.waitForTimeout(1000);
        await route.fulfill({ json: { id: ask.id, ok: false, why: { code: "store_busy", field: "store", says: "it is away", instead: "again" } } });
      });
      await page.getByRole("button", { name: "They are deleted too" }).click();
      await page.getByRole("button", { name: "A user who has orders can't be deleted" }).click();
      await expect(card(page).getByText("You take this one")).toBeVisible();
      await expect(page.getByRole("alert")).toHaveCount(0);
      await page.getByRole("button", { name: "They stay, without the name" }).click();
      await expect(card(page).getByText("It stays as the agent decided.")).toBeVisible();

      // Words take back a yes that waits its five seconds, also when they are slow and get lost.
      await page.goto(`${at}/plan`);
      await approves(page);
      came.length = 0;
      await changesAtOnce(page);
      await page.getByRole("textbox").fill("Wait");
      await page.route("**/ask", async (route) => {
        if (route.request().postDataJSON().args?.words !== "Wait") return route.fallback();
        await page.waitForTimeout(3000);
        await route.abort();
      });
      await pop(page).getByRole("button", { name: "Send", exact: true }).click();
      await expect(pop(page).getByRole("alert")).toContainText("Not saved", { timeout: 25_000 });
      await closes(page);
      await expect(approve(page)).toBeDisabled();
      await page.waitForTimeout(5500);
      expect(came).toEqual([]);
      expect((await agent.read("order")).stage).toBe("with the owner");
    });

    test("what they type while the text before it goes out stays", async ({ page }) => {
      const at = await agent.sends("while", plan());
      const words = async () => (await agent.read("while")).lines.map((line: { words: string }) => line.words);
      await page.route("**/ask", async (route) => {
        if (!route.request().postDataJSON().args?.words) return route.continue();
        const response = await route.fetch();
        await page.waitForTimeout(1500);
        await route.fulfill({ response });
      });
      await page.goto(`${at}/plan`);
      await page.getByRole("button", { name: "Change", exact: true }).click();
      const field = page.getByRole("textbox");
      await field.fill("First words");
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await field.pressSequentially(" and more");
      // All of it stays, because what they typed may belong to what is sent already.
      await expect(page.getByRole("button", { name: "Send", exact: true })).toBeEnabled();
      await expect(field).toHaveValue("First words and more");
      expect(await words()).toEqual(["First words"]);
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await expect(field).toHaveValue("First words and more");
      await expect.poll(words).toEqual(["First words", "First words and more"]);

      // On a decision they go on at once. When they come back and write, that stays too.
      await page.goto(`${at}/decide/orders`);
      await page.getByRole("button", { name: /None of these/ }).click();
      await field.fill("Ask me");
      await page.getByRole("button", { name: "Send, and next" }).click();
      await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("Only an admin");
      await page.goBack();
      await field.fill("Ask me first");
      await expect(page.getByRole("button", { name: "Send it to the agent" })).toBeEnabled({ timeout: 9000 });
      await expect(field).toHaveValue("Ask me first");
      expect(await words()).toEqual(["First words", "First words and more", "Ask me"]);
      // The last answer is still under way: a look that has the words doesn't wait for it.
      await page.unrouteAll({ behavior: "wait" });
      await expect(field).toHaveValue("Ask me first");
    });

    test("a line of the contract is written anew", async ({ page }) => {
      await page.goto(`${await agent.sends("line", plan())}/plan`);
      await opensWhole(page);
      await rewrites(page, ASK, "It asks twice before it deletes");
      await showsNew(page);
      await expect(rowOf(page, ASK).getByText("Your words")).toBeVisible();
      const { plan: now } = await agent.read("line");
      expect(now.contract.find((one: { key: string }) => one.key === "delete-user/ask").says).toBe("It asks twice before it deletes");
      // Their own sentence is nothing new to them, so a second one counts too.
      await rewrites(page, ASK, "It asks three times");
      const send = pop(page).getByRole("button", { name: "This is how it should be" });
      await expect(send).toHaveAttribute("aria-pressed", "true");
      await pop(page).getByRole("textbox", { name: "How it should be" }).fill("It asks four times");
      await send.click();
      await expect.poll(async () => (await agent.read("line")).wrote["delete-user/ask"].says).toBe("It asks four times");
      await expect(page.getByRole("alert")).toHaveCount(0);
    });

    test("a sentence of the owner is nothing new to them in any browser, and what the agent changes beside it is", async ({ page, browser }) => {
      const at = `${await agent.sends("own", plan())}/plan`;
      const { "contract/delete-user/ask": ask } = example();
      const [closed, open] = await Promise.all([1, 2].map(async () => (await browser.newContext({ viewport })).newPage()));
      for (const tab of [closed!, open!]) {
        await trial.known(tab);
        await tab.goto(at);
        await opensWhole(tab);
      }
      await closed!.goto("about:blank");
      await page.goto(at);
      await opensWhole(page);
      await rewrites(page, ASK, "It asks twice");
      await expect(open!.getByRole("button", { name: "Show the new one" })).toBeVisible({ timeout: 15_000 });
      await closed!.goto(at);
      for (const again of [false, true]) {
        if (again) await closed!.reload();
        else await opensWhole(closed!);
        await expect(rowOf(closed!, ASK).getByText("Your words")).toBeVisible();
        await expect(marked(closed!)).toHaveCount(0);
      }

      // Nobody asked for the new one in the others yet, and they still know the sentence.
      const { rev } = await agent.read("own");
      const check = { ...ask.check, gives: "Two questions" };
      await agent.run({ do: "write", plan: "own", args: { rev, set: { "contract/delete-user/ask": { ...ask, says: "It asks twice", check } } } });
      await agent.run({ do: "send", plan: "own", args: { rev: rev + 1, handled: [{ n: 1, did: "done", how: "It does" }] } });
      for (const tab of [page, open!, closed!]) {
        await showsNew(tab);
        await expect.poll(() => placesOf(tab)).toEqual([ASK]);
        await expect(rowOf(tab, ASK).getByText("Your words")).toBeVisible();
        // Their sentence stands, and what is new is its example.
        await rowOf(tab, ASK).click();
        await expect(pop(tab).locator(".part", { hasText: "Old version" })).toContainText(ask.check.gives);
      }
      for (const tab of [closed!, open!]) await tab.context().close();
    });

    test("the way that they took is shown also when the decision doesn't have it any more, and words are no way", async ({ page }) => {
      const at = await agent.sends("way", plan());
      const orders = rowOf(page, "decisions/orders");
      const yours = orders.getByText("Your choice", { exact: true });
      // The same words, only typed.
      await trial.ask("page", { do: "say", project: agent.project, plan: "way", args: { on: "decisions/orders", words: "They are deleted too" } });
      await page.goto(`${at}/plan/whole`);
      await expect(orders).toContainText("They stay, without the name", { useInnerText: true });
      await expect(yours).toBeHidden();
      await page.goto(`${at}/decide/orders`);
      await expect(card(page).getByText("It stays as the agent decided.")).toBeVisible();

      await page.getByRole("button", { name: "They are deleted too" }).click();
      await expect(card(page).getByText("You take this one")).toBeVisible();
      const { rev } = await agent.read("way");
      const [, other] = example()["decisions/orders"].instead;
      await agent.run({ do: "write", plan: "way", args: { rev, set: { "decisions/orders": { ...example()["decisions/orders"], instead: [other] } } } });
      await page.getByRole("button", { name: "Show the new one" }).click({ timeout: 15_000 });
      await expect(card(page).getByText("Changed since you looked")).toBeVisible();
      await expect(card(page).getByRole("status")).toContainText("You take “They are deleted too”.");
      // The agent still writes, so the whole plan stands on the screen itself.
      await page.goto("about:blank");
      await page.goto(`${at}/plan`);
      const writing = page.locator(".go", { hasText: "The orders of a deleted user" });
      await expect(writing.getByText("Your way", { exact: true })).toBeVisible();
      await expect(writing).toContainText("They are deleted too", { useInnerText: true });

      // Once the agent handled it, what it wrote stands, and that is their way.
      const { rev: last, lines } = await agent.read("way");
      const settled = { ...example()["contract/delete-user/orders"], says: "The orders go too" };
      const own = { says: "They stay, without the name", means: "Every order stays", ...inShort("The orders stay, without the name") };
      const theirs = { ...example()["decisions/orders"], decided: "They are deleted too", instead: [own, other] };
      const { rev: now } = await agent.run({ do: "write", plan: "way", args: { rev: last, set: { "decisions/orders": theirs, "contract/delete-user/orders": settled } } });
      await agent.run({ do: "send", plan: "way", args: { rev: now, handled: lines.map(({ n }: { n: number }) => ({ n, did: "done", how: "They go too" })) } });
      await showSent(page);
      await opensWhole(page);
      await expect(yours).toBeHidden();
      await expect(orders).toContainText("They are deleted too", { useInnerText: true });
    });

    test("going back to the agent's own way says what is so, whether the agent wrote for the other one or not", async ({ page }) => {
      const at = await agent.sends("back", plan());
      const card_ = card(page);
      const [stays, takes] = [card_.getByText("It stays as the agent decided."), card_.getByText("You take this one")];
      const [own, other] = ["They stay, without the name", "They are deleted too"].map((name) => page.getByRole("button", { name }));
      await page.goto(`${at}/decide/orders`);
      const { rev } = await agent.read("back");
      await other!.click();
      await expect(takes).toBeVisible();
      await own!.click();
      await expect(stays).toBeVisible();
      await expect(own!).toHaveAttribute("aria-pressed", "true");
      expect(await agent.todo("back")).toEqual([]);
      // What the agent began for the other way is refused, and nothing new came for the owner.
      const line = { ...example()["contract/delete-user/orders"], says: "The orders go too" };
      const write = (rev: number) => agent.run({ do: "write", plan: "back", args: { rev, set: { "contract/delete-user/orders": line } } });
      await expect(write(rev)).rejects.toThrow(/the newest is/);
      await page.waitForTimeout(1000);
      await expect(page.getByRole("button", { name: "Show the new one" })).toHaveCount(0);

      // Now it writes for the other way first, so going back gives it something to do.
      await other!.click();
      await expect(takes).toBeVisible();
      await expect.poll(async () => (await agent.todo("back")).length).toBe(1);
      await write((await agent.read("back")).rev);
      const shows = page.getByRole("button", { name: "Show the new one" });
      if (await shows.waitFor({ timeout: 5000 }).then(() => true, () => false)) await shows.click();
      await own!.click();
      await expect.poll(async () => (await agent.todo("back"))[0]).toMatchObject({ words: "They stay, without the name", chosen: true });
      await expect(own!).toHaveAttribute("aria-pressed", "true");
      await expect(takes).toBeVisible();
      await expect(stays).toBeHidden();
      // The agent writes, so there is no yes.
      await page.goto(`${at}/plan`);
      await expect(page.getByRole("heading", { name: "What the agent wrote so far" })).toBeVisible();
      await expect(approve(page)).toHaveCount(0);
    });

    test("an approved plan that the owner opened and left as it was waits for their approval, and the page says so", async ({ page }) => {
      const at = await agent.sends("opened", plan());
      const stage = async () => (await agent.read("opened")).stage;
      const [own, other] = ["They stay, without the name", "They are deleted too"].map((name) => page.getByRole("button", { name }));
      const says = approved(page);
      await page.goto(`${at}/plan`);
      await approves(page);
      await expect(says).toBeVisible({ timeout: 9000 });

      // The way that stands opens nothing.
      await page.goto("about:blank");
      await page.goto(`${at}/decide/orders`);
      await own!.click();
      await page.goto("about:blank");
      await page.goto(`${at}/plan`);
      await expect(says).toBeVisible();
      expect(await stage()).toBe("approved");

      await page.goto("about:blank");
      await page.goto(`${at}/decide/orders`);
      await other!.click();
      await expect(card(page).getByText("You take this one")).toBeVisible();
      await own!.click();
      await expect(card(page).getByText("It stays as the agent decided.")).toBeVisible();
      await page.goto("about:blank");
      await page.goto(`${at}/plan`);
      await expect(approve(page)).toBeEnabled();
      await expect(says).toBeHidden();
      expect(await stage()).toBe("with the owner");
      expect(await agent.todo("opened")).toEqual([]);
      await approves(page);
      await expect(says).toBeVisible({ timeout: 9000 });
      expect(await stage()).toBe("approved");
    });

    test("a step is next only when nothing keeps it from being built", async ({ page }) => {
      await page.goto(`${await agent.sends("next", { ...plan(), "steps/after": { title: "After the list", depends_on: ["list"], checks: [{ does: "Look", gives: "It is there" }] } })}/plan`);
      await approves(page);
      await expect(progress(page).getByRole("button", { name: /^Build/ })).toHaveText("Build After setup");
      await expect(approved(page)).toBeVisible({ timeout: 15_000 });
      await page.reload();
      const current = progress(page).locator('[aria-current="step"]');
      await expect(progress(page).getByRole("heading", { level: 2 })).toHaveText("Your turn");
      await expect(current).toHaveCount(1);
      await expect(current).toContainText("Setup");
      await page.getByRole("checkbox", { name: /the switch at the mail service/ }).click();
      await expect(progress(page).getByRole("heading", { level: 2 })).toHaveText("Agent’s turn");
      await expect(current).toHaveCount(1);
      await expect(current).toContainText("Build", { useInnerText: true });
      await expect(current).not.toContainText("After setup", { useInnerText: true });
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
      await opensWhole(page);
      await page.goto(`${trial.page}/#/`);
      await expect(page.locator(`a[href="#/${agent.project}/evil"]`)).toContainText("<b>bold</b>");
      expect(await page.evaluate(() => "evil" in window)).toBe(false);
      expect(await page.locator("img").count()).toBe(0);
      expect(new Set(asked)).toEqual(new Set([trial.page]));
      const fonts = () => page.evaluate(() => [...document.fonts].filter((one) => one.status === "loaded").map((one) => one.family));
      await expect.poll(async () => (await fonts()).join()).toContain("Inter Variable");
    });

    for (const colorScheme of ["light", "dark"] as const) test(`it works with a screen reader, and all can be pressed, in ${colorScheme}`, async ({ page }) => {
      const at = await agent.sends(`reader-${colorScheme}`, plan());
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      const sizes = async () => (await new AxeBuilder({ page }).withRules(["target-size"]).analyze());
      for (const screen of [`${at}/decide/orders`, `${at}/plan`, `${at}/plan/whole`, `${trial.page}/#/`]) {
        await page.goto(screen);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.getByText("Asking Blueprint…")).toHaveCount(0);
        await openAll(page);
        const { violations, incomplete } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).disableRules(["target-size"]).analyze();
        // In their window, but for what the bar covers in part: whoever scrolls a little sees all of that. So the same once more in a
        // window that is high enough for everything.
        const real = await sizes();
        const bars = await page.evaluate(() => [...document.querySelectorAll(".bar, dialog[open] footer, dialog[open] .goes-on > *")].filter((one) => one.checkVisibility({ visibilityProperty: true })).map((one) => one.getBoundingClientRect().top));
        for (const one of real.violations) {
          const nodes = [];
          for (const node of one.nodes) {
            const box = await page.locator(String(node.target[0])).first().boundingBox();
            if (!box || !bars.some((top) => box.y < top && box.y + box.height > top)) nodes.push(node);
          }
          if (nodes.length > 0) violations.push({ ...one, nodes });
        }
        await page.setViewportSize({ ...viewport, height: 3000 });
        const high = await sizes();
        await page.setViewportSize(viewport);
        violations.push(...high.violations);
        incomplete.push(...high.incomplete);
        expect(violations.map((one) => `${colorScheme} ${screen} ${one.id}: ${one.nodes.map((node) => node.target)}`)).toEqual([]);
        expect(incomplete.filter((one) => one.id !== "color-contrast")).toEqual([]);
        const wider = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(wider, `${screen} goes over the edge`).toBeLessThanOrEqual(0);
      }
    });

    test("it works with the keyboard", async ({ page }) => {
      const at = await agent.sends("keys", plan());
      // From the first decision to the end without a mouse.
      await page.goto(`${at}/decide/orders`);
      await next(page).focus();
      await page.keyboard.press("Enter");
      await expect(card(page).getByRole("heading", { level: 2 })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: /Only an admin/ })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: /Whoever works here/ })).toBeFocused();
      await page.keyboard.press("Space");
      await expect(page.getByRole("button", { name: /Whoever works here/ })).toHaveAttribute("aria-pressed", "true");
    });
  });
}
