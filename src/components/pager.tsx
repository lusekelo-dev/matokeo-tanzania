import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";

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
    <nav aria-label="Kurasa" className="mt-4 flex items-center justify-between gap-3">
      <Button variant="outline" size="sm" disabled={current <= 1} onClick={() => onPage(current - 1)}>
        <ChevronLeft aria-hidden /> Nyuma
      </Button>
      <span className="text-sm text-muted-foreground">
        Ukurasa {current} kati ya {pageCount.toLocaleString("en-US")}
      </span>
      <Button
        variant="outline"
        size="sm"
        disabled={current >= pageCount}
        onClick={() => onPage(current + 1)}
      >
        Mbele <ChevronRight aria-hidden />
      </Button>
    </nav>
  );
}
