/** Getting down to hide: one press gets her down and the next gets her up. Holding it works too. */
export class Stoop {
  on = false;
  private held = false;
  private t = 0;

  /** `held` is the button; `can` is whether she could be down at all just now. */
  update(dt: number, held: boolean, can: boolean): boolean {
    held &&= can;
    if (held && !this.held) {
      this.on = !this.on;
      this.t = 0;
    } else if (held) this.t += dt;
    else if (this.held && this.t > 0.45) this.on = false;
    this.held = held;
    if (!can) this.on = false;
    return this.on;
  }
}
