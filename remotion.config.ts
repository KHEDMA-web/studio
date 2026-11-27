import { Config } from "@remotion/cli/config";
Config.setEntryPoint("engine/index.ts");
Config.setPublicDir("public");
Config.setVideoImageFormat("jpeg");
Config.setPreferredEffectBackend("webgl2"); // WebGPU absent du rendu sans carte graphique
