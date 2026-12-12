import { carryFailures } from "./comparison/carry-failures";
import type { PartialCopy, Trial } from "./comparison/recheck";
import type { CopyController, Payload } from "./copy-controller.svelte";
import { fitsHistory, partTransfer, type PartPayload, type Transfer } from "./transfer";

type RecordRequest =
  | { origin: "editor"; basis: Transfer }
  | { origin: "comparison"; basis: Transfer; part?: PartPayload; trial?: Trial };

export class CopyHistory {
  last = $state.raw<Transfer>();
  partial = $state.raw<PartialCopy>();
  limited = $state(false);
  private preferPart = $state(false);
  private generation = 0;

  get preferred() {
    return this.preferPart && this.partial ? "partial" : this.last ? "last" : "preview";
  }

  clear() {
    this.generation++;
    this.last = this.partial = undefined;
    this.limited = this.preferPart = false;
  }

  record(request: RecordRequest, manual: boolean) {
    const { basis } = request;
    let item: PartialCopy;
    let part = true;
    if (request.origin === "comparison" && request.part) {
      const fragment = partTransfer(basis, request.part, manual);
      item = carryFailures({ ...fragment, trial: request.trial }, this.partial);
    } else if (basis === this.partial) {
      const trial = this.partial.trial;
      item = { ...basis, manual, trial: trial && { ...trial, checked: false } };
    } else if (basis.kind === "table") {
      item = partTransfer(basis, { text: basis.text, format: "table" }, manual);
    } else {
      part = false;
      item = { ...basis, manual };
    }
    this.limited = !fitsHistory(item);
    if (part) this.partial = this.limited ? undefined : item;
    else this.last = this.limited ? undefined : item;
    this.preferPart = part && !this.limited;
  }

  async write(
    controller: CopyController,
    payload: Payload,
    container?: HTMLElement,
    request?: RecordRequest,
  ) {
    const generation = this.generation;
    const status = await controller.write(payload, container);
    if (!request || generation !== this.generation) return status;
    switch (status) {
      case "copied":
        this.record(request, false);
        break;
      case "copiedAfterEdit":
        // Only the editor keeps an earlier draft. A closed comparison discards its attempt.
        if (request.origin === "editor") this.record(request, false);
        break;
      case "busy":
      case "denied":
      case "superseded":
        break;
    }
    return status;
  }
}
