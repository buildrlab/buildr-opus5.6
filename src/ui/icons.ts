/** Small line drawings for buttons, all on a 24 grid. */
const icon = (body: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const icons = {
  jump: icon('<path d="M12 19V6M6.5 11.5 12 6l5.5 5.5"/>'),
  way: icon('<path d="M12 3.5 18.5 20 12 16.5 5.5 20Z" fill="currentColor"/>'),
  glide: icon('<path d="M2.5 13C6 7 18 7 21.5 13 17 11.4 14 12 12 14c-2-2-5-2.6-9.5-1Z"/><path d="M12 14v4"/>'),
  whistle: icon('<path d="M3 9h9.5a5 5 0 1 1-4.7 6.6L3 13.5Z"/><circle cx="12.5" cy="14" r="1.5"/><path d="M17 5l1.5-2M20 7l2-1"/>'),
  shield: icon('<path d="M12 21c-3 0-4.5-2-4.5-4.3 0-3 3-4.2 3.3-7.2 2.7 1.5 5.7 4 5.7 7.2C16.5 19 15 21 12 21Z"/><path d="M4 18C2.5 12 6 5.5 12 3"/>'),
  hide: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="15" cy="9" r="2.4"/><path d="M4 21c1-5 3-8 7-8.5l3 2-2 5.5M3 21h18M5 17 3 12M8 15 7 9M19 21l1-7"/></svg>',
  use: icon('<path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V12m0-1a1.5 1.5 0 0 1 3 0v4c0 3.5-2.5 6-6 6-3 0-4.5-1.5-6-4l-2-3.5c-.8-1.6 1.2-2.7 2.3-1.4L9 14"/>'),
  menu: icon('<path d="M5 7h14M5 12h14M5 17h14"/>'),
  camera: icon('<path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4Z"/><circle cx="12" cy="13" r="3.5"/>'),
};
