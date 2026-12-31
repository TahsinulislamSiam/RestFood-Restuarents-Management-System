import { useEffect } from 'react';

/**
 * Global click effect: every button gets the ".border-draw" animation class so
 * the gold border strokes itself around the button that was pressed.
 *
 * Runs in the bubble phase and never forces a synchronous reflow, so the
 * button's own action (navigate, toggle, submit…) happens immediately — the
 * animation is only a visual layer on top of it.
 */
export default function ButtonDraw() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest('button') as HTMLButtonElement | null;
      if (!button || button.disabled) return;

      // Restart the stroke on rapid clicks without blocking the click handler.
      button.classList.remove('border-draw');
      window.requestAnimationFrame(() => {
        button.classList.add('border-draw');
        window.setTimeout(() => button.classList.remove('border-draw'), 700);
      });
    };

    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  return null;
}
