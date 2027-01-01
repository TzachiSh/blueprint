// The list of many projects is left before its ask is answered. Nothing waits for it then, and it asks for nothing more.
import { createServer, type IncomingMessage, request } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, expect, test } from "@playwright/test";
import { plan, Trial, whole } from "./trial.ts";

const PROJECTS = 110;
/** The list comes in two pages here. */
const NEXT = "next";

for (const isRefused of [false, true]) test(`the plan doesn't wait behind the list that the owner left${isRefused ? ", also after it was refused" : ""}`, async () => {
  const trial = new Trial();
  const agent = await trial.project(`left-${test.info().testId}`);
  const at = await agent.sends("one", plan());
  const { host, port } = new URL(trial.page);
  /** What came of the page, in that order, and what answers those that are held. */
  const came: string[] = [];
  const held: { passes: () => void; refuses: () => void }[] = [];
  let isHeld = true;

  const between = createServer(async (from, to) => {
    const text = Buffer.concat(await Array.fromAsync(from as AsyncIterable<Buffer>));
    const ask = from.url === "/ask" ? JSON.parse(text.toString()) : undefined;
    const isList = ask?.do === "list" && !ask.project;
    const isNext = ask?.args?.page_token === NEXT;
    if (isNext) delete ask.args.page_token;
    const body = isNext ? Buffer.from(JSON.stringify(ask)) : text;
    const passes = () => {
      const on = request({ host: "127.0.0.1", port, path: from.url, method: from.method, headers: { ...from.headers, "content-length": body.length } }, async (got: IncomingMessage) => {
        let has = Buffer.concat(await Array.fromAsync(got as AsyncIterable<Buffer>));
        if (isList && !ask.args?.done) {
          // All those projects are this one.
          const all = JSON.parse(has.toString());
          const [line] = all.result.filter((one: { project: string }) => one.project === agent.project);
          const names = Array.from({ length: PROJECTS }, (_, n) => `other-${n}`);
          all.projects = isNext ? undefined : Object.fromEntries(names.map((name) => [name, all.projects[agent.project]]));
          all.result = names.filter((_, n) => n < PROJECTS / 2 !== isNext).map((project) => ({ ...line, project }));
          all.next_page_token = isNext ? undefined : NEXT;
          has = Buffer.from(JSON.stringify(all));
        }
        to.writeHead(got.statusCode ?? 500, { ...got.headers, "content-length": has.length }).end(has);
      });
      on.on("error", () => to.destroy());
      on.end(body);
    };
    if (!ask) return passes();
    came.push(isList ? "list" : `${ask.do} ${ask.project}`);
    const why = { code: "store_busy", field: "store", says: "it is away, or busy", instead: "try again" };
    const refuses = () => to.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ v: ask.v, id: ask.id, ok: false, why }));
    if (isHeld && isList) held.push({ passes, refuses });
    else passes();
  });
  await new Promise<void>((done) => between.listen(0, "127.0.0.1", done));
  const browser = await chromium.launch({ args: [`--host-resolver-rules=MAP ${host} 127.0.0.1:${(between.address() as AddressInfo).port}`] });
  try {
    const page = await browser.newPage();
    await trial.known(page);
    await page.goto(`${trial.page}/#/`);
    // Of the open plans. Those that are done or dropped are asked for after them.
    await expect.poll(() => held.length).toBe(1);
    if (isRefused) {
      for (const { refuses } of held.splice(0)) refuses();
      // It asks again by itself.
      await expect.poll(() => held.length, { timeout: 15_000 }).toBe(1);
    }
    const before = came.length;
    // The list is still held.
    await page.goto(`${at}/plan`);
    await expect(whole(page)).toBeVisible();
    expect(came.slice(before)).toContain(`read ${agent.project}`);

    isHeld = false;
    for (const { passes } of held) passes();
    // An ask that was ended is no fault, and the list that was left asks for no other page.
    await page.waitForTimeout(1000);
    await expect(page.locator(".trouble")).toHaveCount(0);
    expect(came.slice(before)).not.toContain("list");

    // The list is whole when the owner comes back.
    await page.goto(`${trial.page}/#/`);
    await expect(page.getByRole("heading", { name: /^other-/ })).toHaveCount(PROJECTS, { timeout: 15_000 });
    // Also the plans of the second page.
    await expect(page.locator('a[href$="/one"]')).toHaveCount(PROJECTS);
    await expect(page.locator(".trouble")).toHaveCount(0);
  } finally {
    await browser.close();
    between.close();
    between.closeAllConnections();
  }
});
