/** Puts it on the clipboard. A page that came without https from another computer has only the old way. */
export async function copy(text: string): Promise<boolean> {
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
