import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { pageWindow } from "@/lib/pagination";

export function Pager({
  page,
  pageCount,
  onPage,
}: {
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
}) {
  if (pageCount <= 1) return null;
  const current = Math.min(page, pageCount);
  return (
    <nav aria-label="Kurasa" className="mt-4 space-y-2">
      <div className="flex items-center justify-center gap-1">
        <Button variant="outline" size="icon" aria-label="Ukurasa uliopita" disabled={current <= 1} onClick={() => onPage(current - 1)}>
          <ChevronLeft aria-hidden />
        </Button>
        <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
          {pageWindow(current, pageCount).map((item, i) => item === "gap" ? (
            <span key={`gap-${i}`} className="shrink-0 px-0.5 text-muted-foreground" aria-hidden>…</span>
          ) : (
            <Button key={item} variant={item === current ? "default" : "outline"}
              aria-label={`Ukurasa ${item}`} aria-current={item === current ? "page" : undefined}
              className="h-9 min-w-9 shrink-0 px-2 tabular-nums" onClick={() => onPage(item)}>{item}</Button>
          ))}
        </div>
        <Button variant="outline" size="icon" aria-label="Ukurasa unaofuata" disabled={current >= pageCount} onClick={() => onPage(current + 1)}>
          <ChevronRight aria-hidden />
        </Button>
      </div>
      <p className="text-center text-xs text-muted-foreground">Ukurasa {current.toLocaleString("en-US")} kati ya {pageCount.toLocaleString("en-US")}</p>
    </nav>
  );
}
