import { Config } from "@remotion/cli/config";
Config.setEntryPoint("engine/index.ts");
Config.setPublicDir("public");
Config.setVideoImageFormat("jpeg");
Config.setPreferredEffectBackend("webgl2"); // WebGPU absent du rendu sans carte graphique
Config.setChromiumOpenGlRenderer("angle"); // passe par la puce graphique : rendu deux fois plus rapide sous Windows
