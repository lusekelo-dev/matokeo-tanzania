import { Link } from "@tanstack/react-router";

const navLink =
  "shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground";
const navActive = { className: "bg-secondary text-secondary-foreground" };

export function SiteHeader() {
  return (
    <header className="border-b border-border bg-background">
      <div className="bg-primary text-primary-foreground">
        <div className="mx-auto max-w-6xl px-4 py-3">
          <Link to="/" className="block text-lg font-bold leading-snug tracking-tight sm:text-xl">
            Matokeo Tanzania
          </Link>
          <p className="text-xs text-primary-foreground/80">Matokeo ya FTNA 2026 na ubora wa shule</p>
        </div>
      </div>
      <nav
        aria-label="Urambazaji mkuu"
        className="mx-auto flex max-w-6xl items-center gap-1 overflow-x-auto px-2 py-1.5"
      >
        <Link to="/" activeOptions={{ exact: true }} activeProps={navActive} className={navLink}>
          Shule Bora
        </Link>
        <Link to="/students" activeProps={navActive} className={navLink}>
          Wanafunzi Bora
        </Link>
        <Link to="/maoni" activeProps={navActive} className={navLink}>
          Toa Maoni
        </Link>
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-background">
      <div className="mx-auto max-w-6xl px-4 py-6 text-sm leading-relaxed text-muted-foreground">
        <p>
          <strong className="font-semibold text-foreground">Angalizo:</strong> Orodha hizi si rasmi.
          Zimekokotolewa kutoka kwenye matokeo yaliyotangazwa na hazijatolewa wala kuidhinishwa na
          Baraza la Mitihani la Tanzania (NECTA). Kwa matokeo rasmi, tembelea{" "}
          <a
            href="https://www.necta.go.tz/"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-primary underline underline-offset-2"
          >
            www.necta.go.tz
          </a>
          .
        </p>
        <p className="mt-3">
          Msaada / WhatsApp:{" "}
          <a href="https://wa.me/255725084145" className="font-medium text-primary underline underline-offset-2">
            0725084145
          </a>{" "}
          ·{" "}
          <Link to="/admin" className="underline underline-offset-2">
            Admin
          </Link>
        </p>
      </div>
    </footer>
  );
}
