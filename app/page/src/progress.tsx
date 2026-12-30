// After the yes: whose turn it is, and how far the plan is. It says only what Blueprint knows.
import { useEffect, useLayoutEffect, useState } from "react";
import { SetupRows, useNow } from "./approval.tsx";
import { planOf, Swap, useHere, useSay } from "./here.tsx";
import { Icon, onceCalm, rest, Row, Unfold, useCame } from "./pop.tsx";
import { argsOf, isLost, isYes, undo } from "./said.ts";
import { Press } from "./shell.tsx";
import { type Label, t } from "./texts.ts";

const TICK = "M5 12.5l4.5 4.5L19 7.5";
type Is = "done" | "now" | "later";
const Dot = ({ is }: { is: Is }) => <span className={`dot ${is}`}>{is === "done" && <Icon d={TICK} />}</span>;
const dayAndTime = (at: number) => new Date(at).toLocaleString("en", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

export function Progress({ onEnd }: { /** They press Undo or Stop. */ onEnd: () => void }) {
  const { screen, now, said } = useHere();
  const { label, mayUndo } = useNow();
  // They just pressed Approve in the window. See .after-yes.
  const [isAfterYes] = useState(mayUndo);
  // They think that nobody builds.
  const isNotStopped = said.some((one) => isLost(one) && argsOf(one).stop);
  const { approved, not_ready, reports } = now.screen;
  const { setup = [], steps = [] } = planOf(screen);
  const isApproved = label === t("approved");
  const missing = now.parts.setup ? not_ready.length : 0;
  const of = (key: string) => reports[`steps/${key}`];
  const isStuck = steps.some(({ key }) => of(key) === "stuck");
  // Once all of it is done it is one line. It folds and opens between two presses, and then the page takes none for a moment.
  const isWanted = missing > 0 || !isApproved;
  const [isListed, setListed] = useState(isWanted);
  useLayoutEffect(() => {
    if (isListed !== isWanted) return onceCalm(".way-on", () => (rest(), setListed(isWanted)));
  }, [isListed, isWanted]);
  const n = steps.filter(({ key }) => of(key) === "accepted").length;
  const has = Object.keys(reports).length > 0;
  const isBuilt = has && n === steps.length;
  const says = missing > 0 ? t("afterSetup") : isBuilt ? t("stepDone") : [isStuck && t("stuck"), has && t("countOf", { n, all: steps.length })].filter(Boolean).join(" · ");
  const build: Is = isBuilt ? "done" : isApproved && missing === 0 ? "now" : "later";
  return (
    <div className={isAfterYes ? "after-yes" : undefined}>
    <section className="card progress" data-is={isListed ? "listed" : "folded"}>
      <div className="turn">
        <h2>{label === t("approve") ? t("notApproved") : !isApproved ? t("approving") : missing > 0 || isStuck ? t("yourTurn") : t("agentTurn")}</h2>
        <UndoOrStop mayUndo={mayUndo} onEnd={onEnd} />
        {isNotStopped ? <p role="alert" className="trouble">{t("notStopped")}</p> : (
          <p className="quiet" style={isApproved && approved ? undefined : { visibility: "hidden" }}>{t("approvedAt", { at: dayAndTime(approved?.at ?? 0) })}</p>
        )}
      </div>
      <ol className="way-on">
        {setup.length > 0 && (
          <li aria-current={isApproved && missing > 0 ? "step" : undefined}>
            <Dot is={missing === 0 && now.parts.setup ? "done" : isApproved ? "now" : "later"} />
            {isListed ? (
              <div className="stage">
                <b>{t("stepSetup")}</b>
                <SetupRows />
                {now.parts.setup && <p className="quiet" style={missing > 0 ? undefined : { visibility: "hidden" }}>{t("setupBlocks")}</p>}
              </div>
            ) : <div className="stage"><Unfold className="ghost unfold" head={<><b>{t("stepSetup")}</b> <small>{t("stepDone")}</small></>}><SetupRows /></Unfold></div>}
          </li>
        )}
        <li aria-current={build === "now" ? "step" : undefined}>
          <Dot is={build} />
          <div className="stage">
            {steps.length > 0 ? (
              <Unfold className="ghost unfold" head={<><b>{t("stepBuild")}</b> <small className={isStuck ? "trouble" : undefined}><Swap all={[t("afterSetup")]} is={says} /></small></>}><Tasks /></Unfold>
            ) : <p><b>{t("stepBuild")}</b> <small>{says}</small></p>}
          </div>
        </li>
        <li><Dot is="later" /><p className="stage"><b>{t("stepTest")}</b> {!isBuilt && <small>{t("afterBuild")}</small>}</p></li>
      </ol>
    </section>
    </div>
  );
}

const STATES: Record<string, Label> = { accepted: "accepted", built: "inReview", back: "redo", stuck: "stuck" };
/** The tasks in their order. One that is done or waits has only its mark. */
function Tasks() {
  const { screen, now } = useHere();
  const { steps = [] } = planOf(screen);
  return (
    <>
      <p className="quiet">{steps.length === 1 ? t("taskOne") : t("tasks", { n: steps.length })}</p>
      <ul className="tasks">
        {steps.map(({ key, title }) => {
          const is = now.screen.reports[`steps/${key}`] ?? "";
          const state = t(STATES[is] ?? "taskWaits");
          return (
            <li key={key}>
              <Row to={`steps/${key}`}>
                <span className={`spot ${is}`} role="img" aria-label={state}>{is === "accepted" && <Icon d={TICK} />}</span>
                <span dir="auto">{title}{is !== "" && is !== "accepted" && <small className={is === "stuck" ? "trouble" : undefined}>{state}</small>}</span>
              </Row>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Undo for five seconds, and then Stop in the same place. A late press on Undo that meets Stop keeps the agent from building as well. */
function UndoOrStop({ mayUndo, onEnd }: { mayUndo: boolean; onEnd: () => void }) {
  const { at, now, can, said } = useHere();
  const say = useSay();
  const mayStop = now.screen.stage === "approved" && now.parts.stop && can.length > 0;
  const goes = said.some((one) => !one.why && !isYes(one) && argsOf(one).stop);
  const ends = said.findLast((one) => isYes(one) && one.ended === undefined)?.turn ?? 0;
  const [left, setLeft] = useState(5);
  useEffect(() => {
    if (!mayUndo) return;
    const look = () => setLeft(Math.min(5, Math.max(1, Math.ceil((ends - Date.now()) / 1000))));
    look();
    const every = setInterval(look, 200);
    return () => clearInterval(every);
  }, [mayUndo, ends]);
  // A late press on Undo. Not when the page opens with Stop: nothing else stood there.
  const isNew = useCame(mayStop && !mayUndo);
  return (
    <div className="undo-or-stop">
      {/* The number stands in no text of the button, so that it isn't read out each second. */}
      <Press className="ghost undo" isAway={!mayUndo} onClick={() => (onEnd(), undo(at))}>{t("undo")} <small aria-hidden="true" data-left={left === 1 ? t("second") : t("seconds", { n: left })} /></Press>
      <Press className="ghost stop" isAway={!mayStop} isOff={goes || isNew} onClick={() => (onEnd(), say({ on: "plan", stop: true }))}>{t("stop")}</Press>
    </div>
  );
}

export const Stopped = () => <section className="card progress"><h2>{t("stopped")}</h2><p>{t("changeStops")}</p></section>;
