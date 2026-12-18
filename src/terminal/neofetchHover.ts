import { NEOFETCH_MODELS, type NeofetchMediaEntry } from '../config/neofetchModels';
import type { DotHeadCanvas } from '../scene/DotHeadCanvas';
import { loadMediaFromEntry, type MediaPointCloudData } from '../scene/mediaCloud';

export interface HoverTarget {
  /** `Spec` for rows, `Spec::Token` for sub-voices. Doubles as the drag-and-drop override key. */
  id: string;
  entry: NeofetchMediaEntry | null;
}

/**
 * Debounced hover intent for neofetch rows and sub-voice tokens.
 * Tells the live dot head to burst into the hovered model/photo, and back into the
 * resting head model once nothing is hovered. Fast sweeps across neighbours retarget
 * directly (A -> B) without bouncing through the head.
 */
export class NeofetchHover {
  private desired: HoverTarget | null = null;
  private applied: string | null = null;
  private timer = 0;
  private seq = 0;
  private overrides = new Map<string, MediaPointCloudData>();

  constructor(
    private getHead: () => DotHeadCanvas | null,
    private setCaption: (text: string | null) => void,
  ) {}

  public request(target: HoverTarget | null): void {
    if ((target?.id ?? null) === (this.desired?.id ?? null)) return;
    this.desired = target;
    window.clearTimeout(this.timer);
    const d = NEOFETCH_MODELS.resolvedDefaults;
    this.timer = window.setTimeout(() => void this.settle(), target ? d.hoverDelayMs : d.leaveDelayMs);
  }

  /** Live-preview a dropped file on a row or token for this session. */
  public setOverride(id: string, cloud: MediaPointCloudData): void {
    this.overrides.set(id, cloud);
    this.desired = { id, entry: null };
    this.applied = null;
    window.clearTimeout(this.timer);
    void this.settle();
  }

  private async settle(): Promise<void> {
    const mySeq = ++this.seq;
    const target = this.desired;
    const head = this.getHead();
    if (!head) return;

    if (!target) {
      if (head.isShowingMedia()) head.restoreBase();
      this.applied = null;
      this.setCaption(null);
      return;
    }
    if (this.applied === target.id && head.isShowingMedia()) return;

    const cloud = this.overrides.get(target.id) ?? (await loadMediaFromEntry(target.entry));
    if (mySeq !== this.seq || this.desired?.id !== target.id) return;

    const liveHead = this.getHead();
    if (!liveHead) return;
    if (!cloud) {
      // Nothing configured for this target: keep (or return to) the resting head
      if (liveHead.isShowingMedia()) liveHead.restoreBase();
      this.applied = null;
      this.setCaption(null);
      return;
    }
    liveHead.showMedia(cloud);
    this.applied = target.id;
    this.setCaption(cloud.sourceLabel);
  }
}
