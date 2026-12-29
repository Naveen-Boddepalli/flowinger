import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { MODIFIER, parts as partsOf, type Modifiers } from './keys.ts';
import { isEditable } from './pointer.ts';

export interface UseKeyPressOptions {
  /** Where to listen. Default `document`. */
  target?: Document | HTMLElement | Window | null;
  /** Whether a combination with Ctrl, ⌘ or Alt still counts inside a text field. Default true. */
  actInsideInputWithModifier?: boolean;
}

/** The modifiers a combination needs (as the event flags that say they are held), and the key that completes it. */
interface Combo extends Modifiers {
  key: string;
}

const CAPTURE = { capture: true, passive: true };

type Flag = keyof Modifiers;
const FLAGS: Flag[] = ['ctrlKey', 'shiftKey', 'altKey', 'metaKey'];
const flagOf = (name: string): Flag | undefined => MODIFIER[name as keyof typeof MODIFIER];

/** `'Meta+s'` → the modifiers it needs and the key that completes it. A lone `'+'` is the plus key. */
function parse(code: string): Combo {
  const combo: Combo = { ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, key: '' };
  const parts = partsOf(code);
  const last = parts.pop() ?? '';
  for (const part of parts) {
    const flag = flagOf(part.toLowerCase());
    if (flag) combo[flag] = true;
  }
  combo.key = last.toLowerCase();
  return combo;
}

const matches = (e: KeyboardEvent, c: Combo): boolean => {
  // A blank key matches nothing — not even a soft keyboard's event, whose `code` is blank too.
  if (c.key === '') return false;
  if (e.key.toLowerCase() !== c.key && e.code.toLowerCase() !== c.key) return false;
  // Exactly the modifiers asked for — `s` is not `Meta+s` — bar the one a modifier key is itself.
  const own = flagOf(c.key);
  return FLAGS.every((flag) => (c[flag] || own === flag) === e[flag]);
};

/**
 * Whether a key (or a combination — `'Meta+s'`, `'Shift+ArrowUp'`) is held. Give
 * a list and any of them counts; `null` never matches. Matches `KeyboardEvent.key`
 * or `.code`, ignoring case. False on the server, and on losing focus — a key
 * released in another window is not seen. A combination pressed again counts again, though macOS never says
 * the `z` of `Meta+z` was let go while ⌘ is held: it goes false, then true. A modifier whose release was never
 * said is let go at the next key, mouse press or wheel that says it is up.
 */
export function useKeyPress(
  keyCode: string | readonly string[] | null,
  { target, actInsideInputWithModifier = true }: UseKeyPressOptions = {},
): boolean {
  const [pressed, setPressed] = useState(false);
  const listKey = keyCode === null ? null : typeof keyCode === 'string' ? keyCode : keyCode.join('\u0000');

  useEffect(() => {
    if (listKey === null) return;
    const combos = listKey.split('\u0000').map(parse);
    const el = target === undefined ? document : target;
    if (!el) return;

    /** The keys that completed a combination and have not been seen let go, each with the modifiers it needs held. */
    const held = new Map<string, Flag[]>();
    const idOf = (e: KeyboardEvent) => (e.code || e.key).toLowerCase();

    /**
     * Lets go of what an event says cannot be held: macOS can swallow a modifier's keyup (its screenshot tool
     * does). Rendered at once, so that this event's own handlers see it.
     */
    const dropStale = (e: Modifiers) => {
      if (held.size === 0) return;
      for (const [id, needs] of held) if (needs.some((flag) => !e[flag])) held.delete(id);
      if (held.size > 0) return;
      flushSync(() => {
        setPressed(false);
      });
    };
    const point = (e: PointerEvent | WheelEvent) => {
      // A finger or a pen does not say which modifiers are held.
      if (!('pointerType' in e) || e.pointerType === 'mouse') dropStale(e);
    };

    const down = (event: Event) => {
      const e = event as KeyboardEvent;
      dropStale(e);
      const modified = e.ctrlKey || e.metaKey || e.altKey;
      // Typing in a field is not a shortcut — unless it is a modified one, and the caller allows that.
      if (isEditable(e.target ?? el) && !(actInsideInputWithModifier && modified)) return;
      const combo = combos.find((c) => matches(e, c));
      if (!combo) return;
      // Down again without being let go, and not the key repeating: its keyup was lost. Rendered at once, or
      // React would batch the two into no change.
      if (!e.repeat && held.has(idOf(e))) {
        flushSync(() => {
          setPressed(false);
        });
      }
      held.set(idOf(e), FLAGS.filter((flag) => combo[flag] || flagOf(combo.key) === flag));
      setPressed(true);
    };
    const up = (event: Event) => {
      const e = event as KeyboardEvent;
      const key = e.key.toLowerCase();
      const code = e.code.toLowerCase();
      held.delete(idOf(e));
      // Released: the key that completes a combination, or one of the modifiers it needed.
      const released = combos.some((c) => {
        const flag = flagOf(key);
        return key === c.key || code === c.key || (flag !== undefined && c[flag]);
      });
      if (released) {
        held.clear();
        setPressed(false);
      }
    };
    const blur = () => {
      held.clear();
      setPressed(false);
    };
    el.addEventListener('keydown', down);
    el.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    // Capturing, for a handler may stop them on the way (the canvas does).
    window.addEventListener('pointerdown', point, CAPTURE);
    window.addEventListener('wheel', point, CAPTURE);
    return () => {
      el.removeEventListener('keydown', down);
      el.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      window.removeEventListener('pointerdown', point, CAPTURE);
      window.removeEventListener('wheel', point, CAPTURE);
      setPressed(false);
    };
  }, [listKey, target, actInsideInputWithModifier]);

  return pressed;
}
