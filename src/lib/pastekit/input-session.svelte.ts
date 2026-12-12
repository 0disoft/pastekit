import type { BlockSelection } from "./locations";
import type { CodeOptions, Mode } from "../converter/types";
import { documentBase } from "../converter/links";
import type { Input } from "./input";
import { saveSource } from "./save";

const recoveryKey = "pastekit.session.v1";

export class InputSession {
  selection?: BlockSelection;
  source = $state("");
  mode = $state<Mode>("markdown");
  language = $state("javascript");
  baseUrl = $state("");
  settings = $state<CodeOptions>({
    theme: "github-light",
    lineNumbers: false,
    showFilename: true,
    filename: "",
    highlights: "",
  });
  recover = $state(false);
  storageError = $state(false);
  fileError = $state(false);
  saveError = $state(false);
  exported = $state(false);
  previous = $state.raw<Input>();
  private request = 0;
  private wasEnabled = false;

  snapshot(): Input {
    return {
      source: this.source,
      baseUrl: this.baseUrl || undefined,
      mode: this.mode,
      language: this.language,
      filename: this.settings.filename ?? "",
      highlights: this.settings.highlights ?? "",
    };
  }

  // The source download depends only on the text and the file type.
  setMode(mode: Mode) {
    if (this.mode === mode) return;
    this.selection = undefined;
    this.mode = mode;
    this.exported = this.saveError = false;
  }

  edit(source: string) {
    if (!source) this.selection = undefined;
    this.request++;
    this.source = source;
    this.previous = undefined;
    this.exported = this.saveError = this.fileError = false;
  }

  private apply(input: Input, previous?: Input) {
    this.selection = undefined;
    this.edit(input.source);
    this.previous = previous;
    this.baseUrl = input.baseUrl ?? "";
    this.mode = input.mode;
    this.language = input.language;
    this.settings.filename = input.filename;
    this.settings.highlights = input.highlights;
  }

  clear() {
    const previous = this.snapshot();
    this.apply({ ...previous, baseUrl: "", source: "", filename: "", highlights: "" }, previous);
  }

  undo() {
    if (this.previous) this.apply(this.previous);
  }

  async openFiles(files: FileList, canReplace: () => boolean) {
    const id = ++this.request;
    this.fileError = files.length !== 1;
    if (this.fileError) return;
    try {
      const file = files[0];
      const { readInput } = await import("./input");
      const input = await readInput(file);
      if (id !== this.request || !canReplace()) return;
      this.apply(input, this.source ? this.snapshot() : undefined);
    } catch {
      if (id === this.request) this.fileError = true;
    }
  }

  downloadSource() {
    try {
      saveSource(this.source, this.mode === "markdown");
      this.exported = true;
      this.saveError = false;
    } catch {
      this.saveError = true;
    }
  }

  async restore() {
    try {
      const raw = sessionStorage.getItem(recoveryKey);
      if (raw === null) return;
      const id = this.request;
      const { parseInput } = await import("./input");
      if (id !== this.request) return;
      this.apply(parseInput(raw));
      this.recover = true;
    } catch {
      // Storage or the saved input may be unavailable.
    }
  }

  private removeSaved() {
    try {
      sessionStorage.removeItem(recoveryKey);
      this.storageError = false;
    } catch {
      this.storageError = true;
    }
  }

  persist(input = this.snapshot()) {
    if (!this.recover) return;
    try {
      sessionStorage.setItem(
        recoveryKey,
        JSON.stringify({ ...input, baseUrl: documentBase(input.baseUrl)?.href }),
      );
      this.storageError = false;
    } catch {
      this.removeSaved();
      this.storageError = true;
    }
  }

  schedulePersistence() {
    if (!this.recover) {
      if (this.wasEnabled) this.removeSaved();
      this.wasEnabled = false;
      return;
    }
    this.wasEnabled = true;
    const input = this.snapshot();
    const timeout = setTimeout(() => this.persist(input), 200);
    return () => clearTimeout(timeout);
  }
}
