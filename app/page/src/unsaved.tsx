// What the owner said and Blueprint didn't save, all kinds in one window. Nothing goes out again and nothing is forgotten without a
// press of theirs here, or on the place itself.
import { useState } from "react";
import { nameAt } from "./approval.tsx";
import { CopyBroke } from "./broke.tsx";
import { places } from "./compare.ts";
import { hasPlace, type Here, link, pressed, Swap, useCan, useHere } from "./here.tsx";
import { again, argsOf, brokenOf, discard, isIn, isLost, passes, type Said } from "./said.ts";
import { useCame } from "./pop.tsx";
import { Press } from "./shell.tsx";
import { type Label, t } from "./texts.ts";

/** The place that it was about. An answer to a line of the agent is about the place of that line. */
function placeOf({ screen, now }: Here, on: string): string {
  const line = [...now.screen.lines, ...screen.lines].find(({ n }) => on === `line/${n}`);
  return line ? line.on : on;
}
/** Only the store or the connection was away. Any other answer stays the same, however often they press. */
const isForNow = (one: Said, began: number) => typeof one.why !== "object" || !!passes(one, began) || one.why.field === "connection";
const told = (row: Row, state: Label): Label => (row.tried && state === "couldNotSave" ? "stillNotSaved" : state);
function stateOf(here: Here, one: Said): Label {
  if (!hasPlace(here.now.screen, one)) return "goneSince";
  if (one.why === "old") return "approvedSince";
  if (passes(one, here.now.began) === "maybe") return "maybeSaved";
  if (isForNow(one, here.now.began)) return "couldNotSave";
  return typeof one.why === "object" && one.why.field === "saw" ? "changedSince" : "refused";
}

const STATES: Label[] = ["couldNotSave", "maybeSaved", "changedSince", "goneSince", "approvedSince", "saving", "stillNotSaved", "saved", "discarded"];
/** `tried`: how often they pressed Try again. */
type Row = { key: string; one: Said; isSaved?: boolean; tried?: number };
/** Each keeps its place for as long as the window is open, also when it is over. So nothing comes under a finger. */
export function Unsaved({ isAway }: { /** Nothing can be saved now. */ isAway: boolean }) {
  // It opens over the page, so a second press of a quick double press throws nothing away.
  const isNew = useCame(true, true);
  const here = useHere();
  const { at, said, now, project, plan, show } = here;
  const can = useCan();
  const lost = said.filter(isLost);
  const [trying, setTrying] = useState<string[]>([]);
  const [rows, setRows] = useState<Row[]>(() => lost.map((one) => ({ key: one.id, one })));
  const next = rows.map((row) => {
    const is = said.find(({ id }) => id === row.one.id);
    const isSaved = !!row.isSaved || (is ? is.ended !== undefined && !is.why : isIn(now.screen, row.one));
    return isSaved === !!row.isSaved ? row : { ...row, isSaved };
  });
  const more = lost.filter((one) => !rows.some((row) => row.one.id === one.id)).map((one): Row => ({ key: one.id, one }));
  if (more.length > 0 || next.some((row, n) => row !== rows[n])) setRows([...next, ...more]);
  const tries = (row: Row, one: Said) => {
    const id = again(at, one, now.screen.rev);
    setRows(rows.map((other) => (other === row ? { key: row.key, one: { ...one, id }, tried: (row.tried ?? 0) + 1 } : other)));
    // An answer can come at once. They see that something was tried all the same.
    setTrying((all) => [...all, id]);
    setTimeout(() => setTrying((all) => all.filter((other) => other !== id)), 600);
  };
  const goTo = (on: string) => {
    const place = placeOf(here, on);
    // The same screen with another window: what is new there comes with it.
    addEventListener("hashchange", show, { once: true });
    location.hash = place === "plan" ? link(project, plan, "plan") : link(project, plan, "plan", "whole", place);
  };
  const isOver = rows.every((row) => row.isSaved || !said.some(({ id }) => id === row.one.id));
  return (
    <div className="not-saved">
      <ul>
        {rows.map((row) => {
          const one = said.find(({ id }) => id === row.one.id);
          const state: Label = row.isSaved && !trying.includes(row.one.id) ? "saved" : !one && !row.isSaved ? "discarded" : one?.why && !trying.includes(one.id) ? told(row, stateOf(here, one)) : "saving";
          const isFailed = !!one?.why && !row.isSaved && state !== "saving";
          const isFinal = isFailed && ["goneSince", "changedSince", "refused"].includes(state);
          const on = argsOf(row.one).on ?? "";
          // Of an answer to the agent, `about` is the name of its button.
          const about = (argsOf(row.one).taken ? undefined : row.one.about) ?? nameAt(here, on);
          return (
            <li key={row.key}>
              <b dir="auto">{pressed(row.one)}</b>
              {about && <p className="quiet" dir="auto">{about}</p>}
              <div className="state">
                <small role="status" className={isFailed ? "trouble" : undefined}><Swap all={STATES.map((label) => t(label))} is={t(state)} /></small>
                {/* One place for the two, because what is final never broke. */}
                <div className="ways">
                  <Press className="link" isAway={!isFinal || !(placeOf(here, on) in places(now.screen.plan))} onClick={() => goTo(on)}>{t("goTo")}</Press>
                  <CopyBroke broke={isFailed && !isFinal && one ? brokenOf(one) : undefined} />
                </div>
              </div>
              <div className="row">
                <Press className="ghost" isAway={!can || isFinal || (!isFailed && state !== "saving")} isOff={isNew || isAway || !isFailed || state === "maybeSaved"} onClick={() => one && tries(row, one)}>{t("tryAgain")}</Press>
                <Press className="ghost" isAway={!isFailed && state !== "saving"} isOff={isNew || !isFailed} onClick={() => one && discard(at, one)}>{t("discard")}</Press>
              </div>
            </li>
          );
        })}
      </ul>
      <p role="status" style={isOver ? undefined : { visibility: "hidden" }}><b>{t("nothingUnsaved")}</b></p>
    </div>
  );
}
