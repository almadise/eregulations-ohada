"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Accueil" },
  { href: "/simulateur", label: "Forme juridique" },
  { href: "/procedures", label: "Procedures" },
];

export default function Nav() {
  const pathname = usePathname();

  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Link href="/" className="site-brand">
          <span className="site-brand-mark" aria-hidden="true" />
          <span>
            <strong>Almadise</strong>
            <small>OHADA et eRegulations Cameroun</small>
          </span>
        </Link>
        <nav className="site-nav" aria-label="Navigation principale">
          {LINKS.map((link) => {
            const active =
              link.href === "/"
                ? pathname === "/"
                : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={active ? "site-nav-link active" : "site-nav-link"}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
