import { copyPlainText, copyRichText } from "../clipboard/write";

export type Payload = { html?: string; text: string };
export type CopyKind = "rich" | "html" | "text" | "source";

export class CopyController {
  busy = $state(false);
  copied = $state(false);
  private timer?: ReturnType<typeof setTimeout>;
  private revision = 0;
  reset() {
    this.revision++;
    clearTimeout(this.timer);
    this.copied = false;
  }
  success() {
    clearTimeout(this.timer);
    this.copied = true;
    this.timer = setTimeout(() => (this.copied = false), 2500);
  }
  // Start writing synchronously within the user gesture. A superseded
  // write may finish, but must never reopen a dialog or report stale success.
  async write(payload: Payload, container?: HTMLElement) {
    if (this.busy) return "busy";
    this.reset();
    const revision = this.revision;
    this.busy = true;
    try {
      if (payload.html !== undefined) await copyRichText(payload.html, payload.text, container);
      else await copyPlainText(payload.text, container);
      if (revision !== this.revision) return "copiedAfterEdit";
      this.success();
      return "copied";
    } catch {
      return revision === this.revision ? "denied" : "superseded";
    } finally {
      this.busy = false;
    }
  }
}
