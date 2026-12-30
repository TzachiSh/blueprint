// The head of a plan, the same on each of its screens: the way back and what can be opened, the large title, and a thin row that
// comes back further down the page. And the window of its "i".
// Check: app/page/checks/head.spec.ts
import type { Screen } from "blueprint-sdk";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { same } from "./compare.ts";
import { type Here, planOf, Rest, Text, useHere } from "./here.tsx";
import { IdRow } from "./id.tsx";
import { Go, Icon, open, type Page, Removed, Row } from "./pop.tsx";
import { Press } from "./shell.tsx";
import { type Label, t } from "./texts.ts";
import "./head.css";

const INFO = "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18ZM12 11v5.5M12 7.5v.1";

/** What stands at the end of both rows. */
const Tools = () => (
  <div className="tools">
    <Press className="info" data-tool="about" aria-label={t("about")} onClick={() => open("about")}><Icon d={INFO} /></Press>
    <Press className="whole" data-tool="whole" onClick={() => open("whole")}>{t("plan")}<Go /></Press>
  </div>
);

export function Head({ title }: { title: string }) {
  const { project } = useHere();
  const large = useRef<HTMLHeadingElement>(null);
  return (
    <>
      <div className="plan-head">
        <nav className="where" aria-label={t("whereYouAre")}>
          <a href="#/"><Icon d="M15 5l-7 7 7 7" /><span>{t("plans")}</span></a>
          <b dir="auto">{project}</b>
        </nav>
        <Tools />
      </div>
      <h1 ref={large} className="plan-title" dir="auto" tabIndex={-1}>{title}</h1>
      <Thin title={title} large={large} />
    </>
  );
}

/** Where the row stays once the large title is gone. A phone on its side is as wide as a tablet, but has no height to give away. */
const STAYS = "(min-width: 51.25em) and (min-height: 30.01em)";
/** How far up somebody scrolls before the row comes, and how far down before it goes. A finger that rests moves a little. */
const [UP, DOWN] = [24, 8];

/** Whether the thin row is there. It changes only while the page scrolls, and never during a press. */
function useThin(row: RefObject<HTMLDivElement | null>, large: RefObject<HTMLElement | null>): boolean {
  const [isOn, setOn] = useState(false);
  const now = useRef(false);
  useEffect(() => {
    const stays = matchMedia(STAYS);
    let last = scrollY;
    /** Since the page last turned round. */
    let moved = 0;
    let isPressed = false;
    const look = () => {
      // Some browsers scroll past both ends, and back.
      const y = Math.max(0, Math.min(scrollY, document.documentElement.scrollHeight - innerHeight));
      const by = y - last;
      last = y;
      moved = Math.sign(by) === Math.sign(moved) ? moved + by : by;
      if (isPressed || !large.current || !row.current) return;
      const isPast = large.current.getBoundingClientRect().bottom <= 0;
      const hasKeyboard = !!row.current.querySelector(":focus-visible");
      const is = isPast && (stays.matches || (now.current ? moved < DOWN || hasKeyboard : moved <= -UP));
      if (is === now.current) return;
      now.current = is;
      // The focus goes to the same button on top. Otherwise the keyboard would begin at the start of the page.
      const at = document.activeElement;
      if (!is && at instanceof HTMLElement && row.current.contains(at)) {
        document.querySelector<HTMLElement>(`.plan-head [data-tool="${at.dataset.tool ?? "about"}"]`)?.focus({ preventScroll: true });
      }
      setOn(is);
    };
    const ends = new AbortController();
    const { signal } = ends;
    addEventListener("scroll", look, { passive: true, signal });
    stays.addEventListener("change", look, { signal });
    addEventListener("pointerdown", (e) => void (isPressed = e.button === 0 && !e.ctrlKey), { signal });
    // A menu of the browser swallows the end of a press.
    addEventListener("pointermove", (e) => void (e.buttons === 0 && (isPressed = false)), { passive: true, signal });
    // A finger that begins to scroll ends its press.
    addEventListener("pointercancel", () => void (isPressed = false), { signal });
    addEventListener("pointerup", (e) => {
      isPressed = false;
      // Only a mouse can scroll while it presses. Its click is over by then, and that of a finger may still come.
      if (e.pointerType === "mouse") setTimeout(look);
    }, { signal });
    return () => ends.abort();
  }, [row, large]);
  return isOn;
}

/** It lies over the page and moves nothing. The large title says the name to screen readers, so the small one doesn't. */
function Thin({ title, large }: { title: string; large: RefObject<HTMLElement | null> }) {
  const row = useRef<HTMLDivElement>(null);
  const name = useRef<HTMLElement>(null);
  const isOn = useThin(row, large);
  const [isCut, setCut] = useState(false);
  const [isOpen, setOpen] = useState(false);
  useLayoutEffect(() => {
    const one = name.current;
    if (!one) return;
    const look = () => setCut(one.scrollWidth > one.clientWidth);
    const sees = new ResizeObserver(look);
    sees.observe(one);
    look();
    void document.fonts.ready.then(look);
    return () => sees.disconnect();
  }, [title]);
  const isFull = isOn && isCut && isOpen;
  useEffect(() => {
    if (!isFull) return;
    const ends = new AbortController();
    const { signal } = ends;
    const close = () => setOpen(false);
    addEventListener("scroll", close, { passive: true, signal });
    addEventListener("click", (e) => void (name.current?.parentElement?.contains(e.target as Node) || close()), { signal });
    addEventListener("keydown", (e) => void (e.key === "Escape" && close()), { signal });
    return () => ends.abort();
  }, [isFull]);
  return (
    <div ref={row} className={isOn ? "thin on" : "thin"} inert={!isOn}>
      <div>
        <button type="button" className="name" disabled={!isCut} aria-hidden={!isCut} aria-label={`${t("fullTitle")}: ${title}`} aria-expanded={isFull} onClick={() => setOpen(!isFull)}>
          <b ref={name} dir="auto">{title}</b>
        </button>
        <Tools />
      </div>
      {/* It isn't a part of the row's own height, so nothing in the row moves. */}
      <p className="full" dir="auto" hidden={!isFull} aria-hidden="true">{title}</p>
    </div>
  );
}

// ---- The window of the "i" ----

const when = (at: number) => new Date(at).toLocaleString("en", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Whether this version is the one that they approved. A build that they stopped is open again with the same plan. */
const isApproved = ({ plan, approved }: Screen) => !!approved && same(approved.plan, plan);
function stateOf(screen: Screen): Label {
  const { stage, stopped, approved } = screen;
  if (stage === "with the owner") return stopped && isApproved(screen) ? "stopped" : approved ? "changed" : "open";
  return stage === "writing" ? "draft" : stage;
}

/** The pages `about` and, when they approved another version before, `approved`. */
export function aboutPages({ screen }: Pick<Here, "screen">): Page[] {
  const { approved } = screen;
  const before = approved && !isApproved(screen) ? approved : undefined;
  // Blueprint tells when they approved, and not when the agent sent.
  const at = approved && !before ? `${when(approved.at)} · ` : "";
  const about: Page = {
    id: "about",
    title: t("about"),
    body: (
      <>
        <div className="version"><p>{t("thisVersion")}</p><small>{at}{t(stateOf(screen))}</small></div>
        {before && <Row to="approved" className="version">{t("approvedVersion")}<small>{when(before.at)}</small></Row>}
        <IdRow />
      </>
    ),
  };
  return before ? [about, { id: "approved", up: "about", isApart: true, title: t("approvedVersion"), body: <Approved plan={before.plan as Screen["plan"]} /> }] : [about];
}

/** What they approved, only to read. */
function Approved({ plan: all }: { plan: Screen["plan"] }) {
  const { today: holds } = useHere().screen;
  const { title, about, why, today, decisions = [], contract = [], setup = [], steps = [], build, assumes = [] } = planOf({ plan: all } as Screen);
  const parts: [Label, (string | undefined)[]][] = [
    ["aboutPart", [about]],
    ["context", [why, today]],
    ["decisionsPart", decisions.map((one) => `${one.about}: ${one.decided}`)],
    ["requirements", contract.filter(({ ends }) => !ends).map((one) => one.says)],
    ["setup", setup.map((one) => one.what)],
    ["steps", [build, ...steps.map((one) => one.title)]],
    ["assumptions", assumes],
  ];
  const shown = ["v", "id", "title", "about", "why", "today", "decisions", "contract", "setup", "steps", "build", "assumes", "things", "short"];
  return (
    <>
      <p dir="auto"><b>{title}</b></p>
      {parts.map(([label, texts]) => {
        const there = texts.filter((one) => !!one);
        return there.length > 0 && <section className="part" key={label}><h3>{t(label)}</h3><ul className="was-approved">{there.map((one, n) => <li key={n}><Text>{one}</Text></li>)}{label === "requirements" && contract.filter(({ ends }) => ends).map((one) => <li key={one.key}><Removed isInForce={!!holds[one.key]} /> <s dir="auto">{one.says}</s></li>)}</ul></section>;
      })}
      <Rest of={all as Record<string, unknown>} but={shown} />
      <p className="quiet">{t("notHere")}</p>
    </>
  );
}
