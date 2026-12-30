// The id of a part, for whoever wants to name it to an agent. It is its place, as `write` and `say` name it.
// Check: app/page/checks/head.spec.ts
import { useRef, useState } from "react";
import { Swap, useHere } from "./here.tsx";
import { Press } from "./shell.tsx";
import { t } from "./texts.ts";
import "./id.css";

/** Puts it on the clipboard. A page that came without https from another computer has only the old way. */
async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    let isTaken = false;
    const give = (e: ClipboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      e.clipboardData?.setData("text/plain", text);
      isTaken = !!e.clipboardData;
    };
    addEventListener("copy", give, { capture: true, once: true });
    const isDone = document.execCommand("copy");
    removeEventListener("copy", give, true);
    return isDone && isTaken;
  }
}

/**
 * `on`: the place, and without it the plan. Copy takes the project and the plan with it. No place and no id of a plan has a `#`, and
 * no id of a plan has a `/`, so read from its end it means one thing, whatever the project is called.
 */
export function IdRow({ on }: { on?: string }) {
  const { project, plan } = useHere();
  const whole = `${project}/${plan}${on ? `#${on}` : ""}`;
  const [now, setNow] = useState<"copy" | "copied" | "marked">("copy");
  const code = useRef<HTMLElement>(null);
  const press = async () => {
    // Marked first, because some browsers copy only when something is.
    if (code.current) getSelection()?.selectAllChildren(code.current);
    const isCopied = await copy(whole);
    if (isCopied) getSelection()?.removeAllRanges();
    setNow(isCopied ? "copied" : "marked");
  };
  return (
    <div className="id-row">
      {/* Where nothing can be copied, all of it stands there to be taken by hand. */}
      <p><small>{t("id")}</small> <code ref={code} dir="ltr">{now === "marked" ? whole : (on ?? whole)}</code></p>
      <Press className="link" aria-label={`${t(now === "copy" ? "copyId" : now)}: ${whole}`} onClick={() => void press()}>
        <Swap all={[t("copy"), t("copied"), t("marked")]} is={t(now)} />
      </Press>
      <span className="heard" role="status">{now === "copy" ? "" : t(now)}</span>
    </div>
  );
}
