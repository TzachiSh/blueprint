// Something broke that the owner can't mend alone: in Blueprint, or in the page itself. A button copies it for their agent.
// In what it copies are only words of this file, and names and numbers that lead to the cause. Never a sentence of a refusal, of a plan or
// of the owner, no message of a fault, and no address.
// Check: app/page/checks/broke.spec.ts
import { Component, type ReactNode, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Broke } from "./blueprint.ts";
import { copy } from "./clipboard.ts";
import { Swap, type Wrong } from "./here.tsx";
import { useCame } from "./pop.tsx";
import { Press } from "./shell.tsx";
import { type Label, t } from "./texts.ts";
import "./broke.css";

/** What an agent needs to find the lines of this ask. A link can bring any name, so each stays in quotes and in its line. */
const ofAsk = ({ code, ask, id, at }: Broke): string => [
  "Something broke inside Blueprint while I used its page. Please find the cause.",
  "",
  `When: ${new Date(at).toISOString()}`,
  `Code: ${code}`,
  `Ask: ${ask.do}`,
  `Id: ${id}`,
  ...("project" in ask && ask.project ? [`Project: ${JSON.stringify(ask.project)}`] : []),
  ...("plan" in ask && ask.plan ? [`Plan: ${JSON.stringify(ask.plan)}`] : []),
  "",
  "Every line about this ask in Blueprint's log has this id. The log is telemetry.jsonl, on the computer where Blueprint runs: in ~/.blueprint, or in the folder that BLUEPRINT_HOME names. When the setting `telemetry` is set, that is the log instead.",
].join("\n");

/** The kind of the fault and where in the script it was. What a fault says can have a part of a plan in it. */
function ofFault(fault: unknown): string {
  const { name = "", message = "", stack = "" } = fault instanceof Error ? fault : {};
  // In some browsers the stack begins with the message.
  const [, own = ""] = stack.replace(message, "").split(`${location.origin}/`);
  const at = /^([\w./-]+):(\d+):(\d+)/.exec(own);
  return [
    "Blueprint's page broke in its own code. Please find the cause.",
    "",
    `When: ${new Date().toISOString()}`,
    `Fault: ${/^\w{1,40}$/.test(name) ? name : "unknown"}`,
    `Place: ${at ? `${at[1]}, line ${at[2]}, column ${at[3]}` : "unknown"}`,
    "",
    "The place is in the built page, in app/page/dist of Blueprint's own folder. Blueprint's log has nothing about it.",
  ].join("\n");
}

const NAMES: Label[] = ["copyForAgent", "copied", "marked"];
/** Where the browser doesn't let the page copy, the text opens, marked, to copy by hand. */
function Copies({ text, className = "link copies" }: { /** Without one nobody sees the button, and its place is kept. */ text: string | undefined; className?: string }) {
  const [last, setLast] = useState<{ text: string | undefined; is: Label }>();
  // It can come over something that they were about to press.
  const isNew = useCame(text !== undefined, true);
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDialogElement>(null);
  const all = useRef<HTMLPreElement>(null);
  const is = last && last.text === text ? last.is : "copyForAgent";
  const press = async (text: string) => {
    // Some browsers copy only when something is marked.
    if (button.current) getSelection()?.selectAllChildren(button.current);
    const isCopied = await copy(text);
    getSelection()?.removeAllRanges();
    // The text is there before its window opens, which has its size from it.
    flushSync(() => setLast({ text, is: isCopied ? "copied" : "marked" }));
    if (isCopied) return;
    box.current?.showModal();
    if (all.current) getSelection()?.selectAllChildren(all.current);
  };
  return (
    <>
      <Press ref={button} className={className} isAway={text === undefined} isOff={isNew} aria-label={t(is)} onClick={() => text !== undefined && void press(text)}><Swap all={NAMES.map((name) => t(name))} is={t(is)} /></Press>
      <span className="heard" role="status">{is === "copyForAgent" ? "" : t(is)}</span>
      <dialog ref={box} className="by-hand" aria-label={t("copyForAgent")}>
        <p>{t("copyByHand")}</p>
        {/* What they pressed for, also when another error comes while they copy it. */}
        <pre ref={all} dir="auto">{last?.text}</pre>
        <Press className="ghost" onClick={() => box.current?.close()}>{t("close")}</Press>
      </dialog>
    </>
  );
}

export const CopyBroke = ({ broke }: { broke: Broke | undefined }) => <Copies text={broke && ofAsk(broke)} />;
/** What went wrong, wherever it is told: in a bar, in a window and under a field. What helps stands in its text, and the button below it. */
export const Trouble = ({ is: { says, broke }, isAway, scrolls }: { is: Wrong; /** All of the page says so, so it isn't called out. */ isAway?: boolean; /** It has little room, so the keyboard gets to it. */ scrolls?: boolean }) => (
  <div role={isAway ? undefined : "alert"} className="trouble" tabIndex={scrolls ? 0 : undefined}>
    <p>{says}</p>
    {broke && <CopyBroke broke={broke} />}
  </div>
);

function Screen({ title, says, text }: { title: Label; says?: Label; text: string }) {
  return (
    <main>
      <section className="card start">
        <h1>{t(title)}</h1>
        {says && <p>{t(says)}</p>}
        <div className="row">
          <Press className="main" onClick={() => location.reload()}>{t("loadAgain")}</Press>
          <Copies className="ghost" text={text} />
        </div>
      </section>
    </main>
  );
}
/** In place of what a look would have shown. */
export const NotLooked = ({ broke }: { broke: Broke }) => <Screen title="lookBroke" says="lookBrokeSays" text={ofAsk(broke)} />;

/** Around the whole page. When its own code breaks, this stands there, with nothing of a plan: that may be what broke it. */
export class Catches extends Component<{ children: ReactNode }, { text?: string }> {
  override state: { text?: string } = {};
  static getDerivedStateFromError(fault: unknown) {
    return { text: ofFault(fault) };
  }
  override render() {
    const { text } = this.state;
    return text === undefined ? this.props.children : <Screen title="pageBroke" text={text} />;
  }
}
