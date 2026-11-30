import { icon } from './icons';
import { native } from './native';
import { child } from './dom';

/**
 * The bar along the top of every screen, laid out like a games console's home: who's here and how the
 * house is on the left, five round buttons in the middle, the time on the right.
 *
 * ↑ on the first screen moves into the bar; ←/→ pick a button, OK presses it, ↓ or Back go back down.
 * The button for the screen on show has a soft fill; Settings carries a green dot when something
 * needs attention (the Home button service is off).
 */
export type TopBarAction = 'library' | 'store' | 'smarthome' | 'search' | 'settings';

const STROKE = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';

const BUTTONS: { action: TopBarAction; label: string; svg: string }[] = [
  {
    action: 'library',
    label: 'Alle Apps',
    svg: `<svg viewBox="0 0 24 24" ${STROKE}><path d="M4 4v16M9 4v16M14 4v16M17.5 4.5l3.5 15"/></svg>`,
  },
  {
    action: 'store',
    label: 'Store',
    svg: `<svg viewBox="0 0 24 24" ${STROKE}><path d="M5 2.8v18.4L21 12z"/><path d="M5 2.8 15 15.2M5 21.2 15 8.8"/></svg>`,
  },
  {
    action: 'smarthome',
    label: 'Smart Home',
    svg: `<svg viewBox="0 0 24 24" ${STROKE}><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>`,
  },
  {
    action: 'search',
    label: 'Suche',
    svg: `<svg viewBox="0 0 24 24" ${STROKE}><circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/></svg>`,
  },
  { action: 'settings', label: 'Einstellungen', svg: icon('settings') },
];

export class TopBar {
  readonly el: HTMLElement;
  private buttons: HTMLElement[] = [];
  private nameEl: HTMLElement;
  private statusEl: HTMLElement;
  private clockEl: HTMLElement;
  private avatarEl: HTMLElement;
  /** The focused button, or -1 while the screens below have the remote. */
  private index = -1;

  constructor(
    stage: HTMLElement,
    private onAction: (a: TopBarAction) => void,
    /** ↓ or Back: hand the remote back to the screen below. */
    private onLeave: () => void,
  ) {
    const el = document.createElement('div');
    el.id = 'xbar';
    el.innerHTML = `
      <div class="xb-left"><div class="xb-avatar"></div><div><div class="xb-name"></div><div class="xb-status"></div></div></div>
      <div class="xb-icons"></div>
      <div class="xb-clock"></div>`;
    const row = child(el, '.xb-icons');
    BUTTONS.forEach((b, i) => {
      const btn = document.createElement('div');
      btn.className = `xb-btn xb-${b.action}`;
      btn.setAttribute('aria-label', b.label);
      btn.innerHTML = `${b.svg}<i class="xb-dot"></i>`;
      // A tap or click does what OK does.
      btn.addEventListener('click', () => { this.index = i; this.paint(); this.press(); });
      row.appendChild(btn);
      this.buttons.push(btn);
    });
    this.nameEl = child(el, '.xb-name');
    this.statusEl = child(el, '.xb-status');
    this.clockEl = child(el, '.xb-clock');
    this.avatarEl = child(el, '.xb-avatar');
    stage.appendChild(el);
    this.el = el;

    this.setName(native?.deviceName?.() || 'Calm TV');
    this.setStatus('');
    this.tick();
    window.setInterval(() => this.tick(), 1000);
  }

  get focused(): boolean {
    return this.index >= 0;
  }

  /** Takes the remote, on the button for the screen on show (or the first). */
  enter(): void {
    const active = this.buttons.findIndex((b) => b.classList.contains('is-active'));
    this.index = active >= 0 ? active : 0;
    this.paint();
  }

  /** Gives the remote back; quiet unless [notify], so a caller that moves on itself isn't told twice. */
  leave(notify = true): void {
    if (this.index < 0) return;
    this.index = -1;
    this.paint();

    if (notify) this.onLeave();
  }

  handleKey(e: KeyboardEvent): void {
    switch (e.key) {
      case 'ArrowLeft':
        e.preventDefault();
        this.index = Math.max(0, this.index - 1);
        this.paint();
        break;
      case 'ArrowRight':
        e.preventDefault();
        this.index = Math.min(this.buttons.length - 1, this.index + 1);
        this.paint();
        break;
      case 'ArrowDown':
      case 'Escape':
      case 'Backspace':
        e.preventDefault();
        this.leave();
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        this.press();
        break;
      case 'ArrowUp':
        e.preventDefault(); // already at the top
        break;
      default:
    }
  }

  /** Marks the button of the screen on show (null: none of them). */
  setActive(action: TopBarAction | null): void {
    BUTTONS.forEach((b, i) => this.buttons[i].classList.toggle('is-active', b.action === action));
  }

  /** The green dot on Settings: something there needs attention. */
  setNotice(on: boolean): void {
    this.buttons[BUTTONS.findIndex((b) => b.action === 'settings')].classList.toggle('notice', on);
  }

  setName(name: string): void {
    this.nameEl.textContent = name;
    this.avatarEl.textContent = name.trim().charAt(0).toUpperCase();
  }

  /** The line under the name, e.g. "3 Lichter an · 4° Bewölkt". Empty hides it. */
  setStatus(text: string): void {
    this.statusEl.textContent = text;
    this.statusEl.hidden = !text;
  }

  private press(): void {
    const b = BUTTONS[this.index];

    if (b) this.onAction(b.action);
  }

  private paint(): void {
    this.buttons.forEach((b, i) => b.classList.toggle('is-focus', i === this.index));
    document.documentElement.classList.toggle('xbar-focus', this.index >= 0);
  }

  private tick(): void {
    const d = new Date();
    this.clockEl.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
}

/** German names for Home Assistant's weather conditions, for the status line. */
export function weatherWord(condition: string): string {
  const words: Record<string, string> = {
    'clear-night': 'Klar',
    cloudy: 'Bewölkt',
    exceptional: 'Unwetter',
    fog: 'Nebel',
    hail: 'Hagel',
    lightning: 'Gewitter',
    'lightning-rainy': 'Gewitter',
    partlycloudy: 'Teils bewölkt',
    pouring: 'Starkregen',
    rainy: 'Regen',
    snowy: 'Schnee',
    'snowy-rainy': 'Schneeregen',
    sunny: 'Sonnig',
    windy: 'Windig',
    'windy-variant': 'Windig',
  };

  return words[condition] ?? '';
}
