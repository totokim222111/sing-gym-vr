const releaseDelay = 600;
const gapLimit = 100;

/** Uses the XR frame clock, independently of the audio clock used for swing speed. */
export class LobbyHitGuard {
  private shownAt = -Infinity;
  private lastFrame = -Infinity;
  private readonly lastTracked = [-Infinity, -Infinity];
  private readonly outside = [new Set<string>(), new Set<string>()];
  blocked = true;
  gap = true;

  request() {
    this.shownAt = Infinity;
    this.blocked = true;
    this.resetContacts();
  }

  shown(ms: number) { this.shownAt = ms; }

  resetContacts() {
    for (const targets of this.outside) targets.clear();
  }

  frame(ms: number, left: boolean, right: boolean) {
    let gap = ms - this.lastFrame > gapLimit;
    this.lastFrame = ms;
    for (let hand = 0; hand < 2; hand++) {
      if (hand ? right : left) {
        gap ||= ms - this.lastTracked[hand] > gapLimit;
        this.lastTracked[hand] = ms;
      } else this.outside[hand].clear();
    }
    this.gap = gap;
    this.blocked = gap || ms < this.shownAt + releaseDelay;
    if (this.blocked) this.resetContacts();
    return !this.blocked;
  }

  contact(hand: number, target: string, inside: boolean) {
    if (this.blocked) return false;
    const outside = this.outside[hand];
    const armed = outside.has(target);
    if (!inside) outside.add(target);
    return armed;
  }
}
