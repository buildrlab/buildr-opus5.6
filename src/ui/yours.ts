/** All that has to do with somebody's own week: its days, a card of it, taking it elsewhere, and what to do when something is wrong. */
import { install, installer } from './install';
import './yours.css';

export interface Yours {
  days: { day: number; name: string; title: string; now: boolean }[];
  /** Where she was before she went back to an earlier day, if that was further on. */
  further: string | null;
  goBack(day?: number): void;
  /** An address with the week in it. */
  link: string | null;
  /** A picture of the week so far: what was said of keeping it. */
  card: (() => Promise<string>) | null;
  /** What to say about this device, for whoever is to look into it. */
  details(): string;
  issues: string;
  click(): void;
  close(): void;
}

const escape = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function openYours(ask: (name: string, html: string) => HTMLElement, y: Yours): void {
  const how = installer();
  const box = ask('menu-layer yours', /* html */ `
    <div class="menu" role="dialog" aria-label="Your week">
      <h2>${y.days.length ? 'Your week' : 'Skerrylight on your phone'}</h2>
      ${y.days.length ? `<section><h3>Go back to a day</h3>
        <p>It starts again from that morning, and the days after it are yours to do differently.</p>
        <div class="days">${y.days.map((d) => `<button data-day="${d.day}"${d.now ? ' class="now"' : ''}><b>${escape(d.name)}</b>${escape(d.title)}</button>`).join('')}${y.further ? `<button data-day="on" class="on"><b>Back to where you were</b>${escape(y.further)}</button>` : ''}</div></section>` : ''}
      ${y.link ? `<section><h3>Carry it to another phone or computer</h3>
        <p>This link has your place in the week in it. Send it to yourself, open it on the other one, and carry on.</p>
        <button data-a="carry">Send myself the link</button></section>` : ''}
      ${y.card ? `<section><h3>A card of your week</h3><p>What you did on the island, with a picture of it.</p><button data-a="card">Make the card</button></section>` : ''}
      ${how ? `<section><h3>Put it on your home screen</h3>
        <p>${how === 'ask' ? 'It opens like an app, on the whole screen, and plays with no signal.' : `It opens on the whole screen, and plays with no signal. In Safari, tap <b>Share</b> (it may be behind the <b>…</b> button), then <b>Add to Home Screen</b>.${y.link ? ' Your week comes with it.' : ''}`}</p>
        ${how === 'ask' ? '<button data-a="install">Put it there</button>' : ''}</section>` : ''}
      <section><h3>Something wrong?</h3><p>Say what happened. The day you are on and the kind of phone or computer are filled in for you, and you see it all before it is sent. It is public, and needs a GitHub account.</p>
        <div class="row"><a class="button" href="${escape(`${y.issues}?title=${encodeURIComponent('Something went wrong')}&body=${encodeURIComponent(`What happened:\n\n\nWhat I was doing:\n\n\n---\n${y.details()}`)}`)}" target="_blank" rel="noopener">Report it</a><button data-a="details">Copy the details</button></div></section>
      <div class="row foot"><button class="main" data-a="close">Done</button></div>
    </div>`);
  const on = (a: string, f: (b: HTMLButtonElement) => void) => {
    const b = box.querySelector<HTMLButtonElement>(`[data-a=${a}]`);
    b?.addEventListener('click', () => {
      y.click();
      f(b);
    });
  };
  on('close', y.close);
  on('install', () => void install().then(y.close));
  on('card', async (b) => {
    b.textContent = 'A moment';
    b.textContent = await y.card!();
  });
  const copy = async (b: HTMLButtonElement, text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      b.textContent = done;
    } catch {
      // Nowhere to copy to: then it is there to be read, and marked.
      const field = document.createElement('textarea');
      field.readOnly = true;
      field.value = text;
      b.replaceWith(field);
      field.select();
    }
  };
  on('details', (b) => void copy(b, y.details(), 'Copied'));
  on('carry', async (b) => {
    if (matchMedia('(pointer: coarse)').matches && navigator.share) {
      try {
        await navigator.share({ title: 'My week in Skerrylight', url: y.link! });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    await copy(b, y.link!, 'Link copied');
  });
  box.querySelectorAll<HTMLButtonElement>('[data-day]').forEach((b) => b.addEventListener('click', () => {
    y.click();
    if (b.classList.contains('sure')) return y.goBack(b.dataset.day === 'on' ? undefined : Number(b.dataset.day));
    box.querySelectorAll('.sure').forEach((o) => o.classList.remove('sure'));
    b.classList.add('sure');
    b.querySelector('b')!.dataset.sure = 'Press again to go: ';
  }));
  box.scrollTop = 0;
  box.querySelector<HTMLButtonElement>('[data-a=close]')!.focus({ preventScroll: true });
}
