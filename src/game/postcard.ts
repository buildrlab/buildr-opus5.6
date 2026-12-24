interface Downloads {
  save(file: { filename: string; data: Blob }): Promise<unknown>;
}

const PLACE = 'Inishfan';

/** Prints the current view as a postcard and hands it to the viewer. Returns what to tell them. */
export async function savePostcard(view: HTMLCanvasElement, seed: string, words = PLACE): Promise<string> {
  const w = 1800;
  const margin = 54;
  const inner = w - margin * 2;
  const h = Math.round((inner * view.height) / view.width);
  const card = document.createElement('canvas');
  card.width = w;
  card.height = h + margin * 2 + 84;
  const g = card.getContext('2d')!;
  g.fillStyle = '#efe6cf';
  g.fillRect(0, 0, card.width, card.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(view, margin, margin, inner, h);
  g.fillStyle = '#22302f';
  g.textBaseline = 'middle';
  g.font = "italic 50px 'Fell', Georgia, serif";
  const line = margin + h + 68;
  g.fillText(words, margin, line);
  g.textAlign = 'right';
  g.font = "34px 'Fell', Georgia, serif";
  g.fillText(`Skerrylight, chart ${seed}`, w - margin, line);
  const blob = await new Promise<Blob | null>((done) => card.toBlob(done, 'image/jpeg', 0.92));
  if (!blob) return 'That one did not come out. Try again.';

  return keep(blob, `skerrylight-${seed}.jpg`);
}

/** The chart as a picture to keep. */
export async function saveChart(chart: HTMLCanvasElement, seed: string): Promise<string> {
  const blob = await new Promise<Blob | null>((done) => chart.toBlob(done, 'image/jpeg', 0.92));
  return blob ? keep(blob, `skerrylight-chart-${seed}.jpg`) : 'That one did not come out. Try again.';
}

export async function keep(blob: Blob, name: string): Promise<string> {
  try {
    const host = (window as unknown as { claude?: { use(name: string): Promise<Downloads | null> } }).claude;
    if (host) {
      const downloads = await host.use('downloads');
      if (!downloads) return 'Photographs cannot be saved here. Use your own screenshot.';
      await downloads.save({ filename: name, data: blob });
      return 'Kept.';
    }
    // On a phone it goes to whoever she wants to send it to.
    const file = new File([blob], name, { type: blob.type });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return 'Sent.';
      } catch (e) {
        if ((e as Error).name === 'AbortError') return 'Not sent.';
      }
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 20000);
    return 'Kept, in your downloads.';
  } catch {
    return 'That one was not saved. Try again.';
  }
}
