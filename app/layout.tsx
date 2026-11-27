import type { Metadata } from "next";
import "./globals.css";
import { Palette } from "./composants/Palette";

export const metadata: Metadata = { title: "Studio", description: "Studio vidéo d'Anis" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>
        {children}
        <Palette />
      </body>
    </html>
  );
}
