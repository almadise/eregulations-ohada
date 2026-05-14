import type { Metadata } from "next";
import { Fraunces, Source_Sans_3 } from "next/font/google";
import Nav from "./components/Nav";
import "./globals.css";

const display = Fraunces({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "700"],
});

const body = Source_Sans_3({
  variable: "--font-body",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Almadise | Creer son entreprise au Cameroun",
  description:
    "Simulateur OHADA et annuaire des procedures administratives eRegulations pour les entrepreneurs camerounais.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" className={`${display.variable} ${body.variable} h-full`}>
      <body className="site-body">
        <div className="site-grain" aria-hidden="true" />
        <Nav />
        <div className="site-main">{children}</div>
      </body>
    </html>
  );
}
