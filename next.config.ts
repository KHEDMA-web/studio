import type { NextConfig } from "next";

const config: NextConfig = {
  // le Studio tourne en local : Remotion et les outils Python restent côté serveur
  serverExternalPackages: ["@remotion/renderer", "@remotion/bundler"],
  // la pastille « N » du mode développement cachait le bas de la timeline
  devIndicators: false,
};
export default config;
