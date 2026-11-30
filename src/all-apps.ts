import { FocusGroup } from './focus';
import { child } from './dom';
import { installedApps, native } from './native';
import { apps as dockApps } from './apps';

/**
 * "Alle Apps": every installed TV app in a grid, with a search field on top. Opened from the top
 * bar's first button, or by its magnifier straight into the search (a Fire TV doesn't let other apps
 * open its own search, so the launcher searches its apps itself).
 *
 * The arrows move through the grid (FocusGroup); OK opens an app; on the search field OK starts
 * typing with the TV's keyboard, and ↓ or OK on the keyboard goes to the results. Back closes.
 */
interface Entry {
  pkg: string;
  label: string;
}

export class AllAppsPanel {
  readonly el: HTMLElement;
  private grid: HTMLElement;
  private input: HTMLInputElement;
  private countEl: HTMLElement;
  private focus: FocusGroup;
  private list: Entry[] = [];
  private open = false;
  /** App icons already asked from Android (a bridge call each), by package. */
  private icons = new Map<string, string>();

  constructor(stage: HTMLElement, private onClose: () => void) {
    const el = document.createElement('div');
    el.className = 'allapps';
    el.innerHTML = `
      <div class="aa-head">
        <div class="aa-title">Alle Apps</div>
        <div class="aa-count"></div>
        <label class="aa-search" data-focus="search">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/></svg>
          <input type="search" placeholder="Apps durchsuchen" autocomplete="off" autocapitalize="off" spellcheck="false" />
        </label>
      </div>
      <div class="aa-grid"></div>`;
    stage.appendChild(el);
    this.el = el;
    this.grid = child(el, '.aa-grid');
    this.countEl = child(el, '.aa-count');
    const input = el.querySelector('input');

    if (!(input instanceof HTMLInputElement)) throw new Error('Calm TV: all apps search field missing');
    this.input = input;

    this.focus = new FocusGroup(el, {
      onBack: () => this.close(),
      onKey: (e) => this.typingKey(e),
    });

    // OK (or a tap) on the search field: type with the TV's keyboard.
    child(el, '.aa-search').addEventListener('click', () => this.startTyping());
    this.input.addEventListener('input', () => this.render());
    this.input.addEventListener('keydown', (e) => {
      // The keyboard's own Enter/Done: show the results.
      if (e.key === 'Enter') { e.preventDefault(); this.stopTyping(true); }
    });
  }

  isOpen(): boolean {
    return this.open;
  }

  /** Shows the panel; with [search], straight into the search field with the keyboard up. */
  show(search: boolean): void {
    this.list = this.load();
    this.input.value = '';
    this.open = true;
    this.el.classList.add('open');
    document.documentElement.classList.add('allapps-open');
    this.render();

    if (search) {
      this.focus.focus('search');
      this.startTyping();
    } else {
      this.focus.focus(this.list[0] ? `app-${this.list[0].pkg}` : 'search');
    }
  }

  close(): void {
    if (!this.open) return;
    this.input.blur();
    this.open = false;
    this.el.classList.remove('open');
    document.documentElement.classList.remove('allapps-open');
    this.onClose();
  }

  handleKey(e: KeyboardEvent): void {
    this.focus.handleKey(e);
  }

  /** Installed apps from Android, by name; in a desktop browser, the dock's apps stand in. */
  private load(): Entry[] {
    const found = installedApps() ?? dockApps.filter((a) => a.pkg).map((a) => ({ pkg: a.pkg ?? '', label: a.name }));

    return found.sort((a, b) => a.label.localeCompare(b.label, 'de'));
  }

  private render(): void {
    const q = this.input.value.trim().toLowerCase();
    const shown = q ? this.list.filter((a) => a.label.toLowerCase().includes(q)) : this.list;
    this.countEl.textContent = q ? `${shown.length} von ${this.list.length}` : `${this.list.length} Apps`;
    this.grid.innerHTML = '';

    if (!shown.length) {
      this.grid.innerHTML = '<div class="aa-empty">Keine App gefunden</div>';
    }

    shown.forEach((a) => {
      const tile = document.createElement('div');
      tile.className = 'aa-tile';
      tile.dataset.focus = `app-${a.pkg}`;
      const icon = this.icon(a.pkg);
      tile.innerHTML = `<div class="aa-plate">${icon ? `<img alt="" src="${icon}">` : `<span>${escapeHtml(a.label.charAt(0))}</span>`}</div><div class="aa-label"></div>`;
      child(tile, '.aa-label').textContent = a.label;
      tile.addEventListener('click', () => this.launch(a));
      this.grid.appendChild(tile);
    });
    this.focus.paint();
  }

  private icon(pkg: string): string {
    let url = this.icons.get(pkg);

    if (url === undefined) {
      url = native?.appIcon?.(pkg) ?? '';
      this.icons.set(pkg, url);
    }

    return url;
  }

  private launch(a: Entry): void {
    if (native && !native.launch(a.pkg)) return;
    this.close();
  }

  // ---------- typing in the search field ----------

  private startTyping(): void {
    this.input.focus();
  }

  /** Leaves the field; with [toResults], the focus goes to the first app found. */
  private stopTyping(toResults: boolean): void {
    this.input.blur();
    const first = this.grid.querySelector<HTMLElement>('[data-focus]');

    if (toResults && first?.dataset.focus) this.focus.focus(first.dataset.focus);
  }

  /**
   * While the field has the keyboard, keys belong to it (letters, Backspace, ←/→ in the text), except
   * ↓ (to the results), ↑ (stays) and Escape/Back (closes the keyboard first).
   */
  private typingKey(e: KeyboardEvent): boolean {
    if (document.activeElement !== this.input) return false;

    if (e.key === 'ArrowDown') { e.preventDefault(); this.stopTyping(true); return true; }

    if (e.key === 'Escape') { e.preventDefault(); this.stopTyping(false); return true; }

    if (e.key === 'ArrowUp') { e.preventDefault(); return true; }

    return true; // everything else goes to the field as typed
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
