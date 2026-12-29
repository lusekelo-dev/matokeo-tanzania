export type PageItem = number | "gap";

/**
 * The numbered buttons of a pager: always the first and last page, the pages next to the
 * current one, and a gap where pages are hidden. Page 10 of 150 gives 1 … 9 10 11 … 150.
 */
export function pageWindow(page: number, pageCount: number): PageItem[] {
  const last = Math.max(1, pageCount);
  const current = Math.min(Math.max(1, page), last);
  if (last <= 7) return Array.from({ length: last }, (_, i) => i + 1);
  // Near either end the window widens so the bar keeps the same number of buttons.
  let from = current - 1;
  let to = current + 1;
  if (current <= 3) {
    from = 2;
    to = 4;
  } else if (current >= last - 2) {
    from = last - 3;
    to = last - 1;
  }
  const items: PageItem[] = [1];
  if (from > 2) items.push("gap");
  for (let p = from; p <= to; p++) items.push(p);
  if (to < last - 1) items.push("gap");
  items.push(last);
  return items;
}
