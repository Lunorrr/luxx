import type React from 'react';

/**
 * Updates CSS spotlight variables on interactive obsidian cards so the
 * platinum rim and inner radial glow track the user's cursor smoothly.
 */
export function handleCardGlowMove(e: React.PointerEvent<HTMLElement> | React.MouseEvent<HTMLElement>) {
  const target = e.currentTarget;
  const rect = target.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
  const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
  target.style.setProperty('--lux-mx', `${x}%`);
  target.style.setProperty('--lux-my', `${y}%`);
}

export function handleCardGlowLeave(e: React.PointerEvent<HTMLElement> | React.MouseEvent<HTMLElement>) {
  const target = e.currentTarget;
  target.style.removeProperty('--lux-mx');
  target.style.removeProperty('--lux-my');
}
