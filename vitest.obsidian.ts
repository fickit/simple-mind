/** Minimal Obsidian module stub for unit tests. */

/** Encodes an array buffer as base64 for export tests. */
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  return Buffer.from(buffer).toString("base64");
}

/** One entry added to a test menu. */
export interface StubMenuItem {
  title: string;
  click: () => void;
}

/** Menu stand-in that records items and exposes them to tests. */
export class Menu {
  readonly items: StubMenuItem[] = [];
  private pending: Partial<StubMenuItem> = {};

  addItem(build: (item: this) => void): this {
    this.pending = {};
    build(this);
    if (this.pending.title && this.pending.click) {
      this.items.push({ title: this.pending.title, click: this.pending.click });
    }
    return this;
  }

  setTitle(title: string): this {
    this.pending.title = title;
    return this;
  }

  onClick(click: () => void): this {
    this.pending.click = click;
    return this;
  }

  showAtMouseEvent(): void {}
}
