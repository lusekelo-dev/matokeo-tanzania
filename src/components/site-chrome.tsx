import { Link } from "@tanstack/react-router";

const navLink =
  "shrink-0 whitespace-nowrap rounded-md px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground";
const navActive = { className: "bg-secondary text-secondary-foreground" };

export function SiteHeader() {
  return (
    <header className="border-b border-border bg-background">
      <div className="bg-primary text-primary-foreground">
        <div className="mx-auto max-w-6xl px-4 py-3">
          <Link to="/" className="block text-base font-semibold leading-snug sm:text-lg">
            Tanzania Exam Results &amp; School Rankings
          </Link>
        </div>
      </div>
      <nav aria-label="Main" className="mx-auto flex max-w-6xl items-center gap-0.5 overflow-x-auto px-2 py-1.5 sm:gap-1">
        <Link to="/" activeOptions={{ exact: true }} activeProps={navActive} className={navLink}>
          Rankings
        </Link>
        <Link to="/students" activeProps={navActive} className={navLink}>
          Top Students
        </Link>
        <Link to="/admin" activeProps={navActive} className={navLink}>
          Admin
        </Link>
        <a
          href="https://www.necta.go.tz/"
          target="_blank"
          rel="noreferrer"
          className={`${navLink} ml-auto`}
        >
          NECTA<span className="hidden sm:inline"> official site</span>
        </a>
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-background">
      <div className="mx-auto max-w-6xl px-4 py-6 text-sm leading-relaxed text-muted-foreground">
        <p>
          <strong className="font-semibold text-foreground">Disclaimer:</strong> These rankings are
          unofficial evaluations calculated from published results. They are not issued or endorsed
          by the National Examinations Council of Tanzania. For official results, visit{" "}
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
      </div>
    </footer>
  );
}
