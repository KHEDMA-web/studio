import { createEffect } from "remotion";
import GL_TRANSITIONS from "gl-transitions";
import { TAILLE_LUT } from "../etalonnage/grade";

// Effet « compositeur » : dessine le plan courant, ou deux plans reliés par une transition
// de la collection gl-transitions, avec la correction de raccord de chaque plan.
// Il est posé en premier dans la pile d'effets d'un <Solid> ; l'étalonnage du projet
// (LUT, grain, vignette, halo) vient juste après, donc il s'applique aussi pendant les transitions.

type TransitionDef = { name: string; glsl: string; defaultParams: Record<string, unknown>; paramsTypes: Record<string, string> };

const EXCLUES = new Set(["DisplacementMap", "GlitchDisplace", "LumaWipe"]); // ont besoin d'une texture externe
export const TRANSITIONS = (GL_TRANSITIONS as TransitionDef[]).filter((t) => !EXCLUES.has(t.name));
export const NOMS_TRANSITIONS = TRANSITIONS.map((t) => t.name);

export type Correction = { exposition?: number; contraste?: number; saturation?: number; temperature?: number };

/** LUT 3D cuite (étalonnage à la main), en texture : `cle` change quand les réglages changent. */
export type LutTexture = { cle: string; donnees: Uint8Array } | null;

export type CompositeurParams = {
  a: HTMLCanvasElement | null;
  b: HTMLCanvasElement | null;
  progres: number;
  transition: string | null;
  reglages?: Record<string, unknown>;
  correctionA?: Correction;
  correctionB?: Correction;
  version: number;
  ids?: string; // quels plans sont branchés (le cache des effets ne voit pas les canvas eux-mêmes)
  lutA?: LutTexture; // étalonnage du plan A
  lutB?: LutTexture; // étalonnage du plan B (pendant une transition)
  lutFilm?: LutTexture; // étalonnage de tout le film, après celui des plans
};

const VERTEX = `
attribute vec2 aPos;
attribute vec2 aUv;
varying vec2 vUv;
void main() { vUv = aUv; gl_Position = vec4(aPos, 0.0, 1.0); }`;

const entete = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uA;
uniform sampler2D uB;
uniform float progress;
uniform float ratio;
uniform vec4 uCorrA;
uniform vec4 uCorrB;
uniform sampler2D uLutA;
uniform sampler2D uLutB;
uniform sampler2D uLutFilm;
uniform vec3 uAvecLut; // A, B, film : 1 si la LUT est active
const float NL = ${TAILLE_LUT}.0;
// LUT 3D rangée en texture 2D (NL² × NL) : bilinéaire dans une tranche de bleu, puis mélange entre deux tranches
vec3 lut3(sampler2D t, vec3 c) {
  c = clamp(c, 0.0, 1.0) * (NL - 1.0);
  float b0 = floor(c.b);
  float b1 = min(b0 + 1.0, NL - 1.0);
  vec2 uv0 = vec2((b0 * NL + c.r + 0.5) / (NL * NL), (c.g + 0.5) / NL);
  vec2 uv1 = vec2((b1 * NL + c.r + 0.5) / (NL * NL), (c.g + 0.5) / NL);
  return mix(texture2D(t, uv0).rgb, texture2D(t, uv1).rgb, c.b - b0);
}
vec3 corriger(vec3 c, vec4 k) {
  c *= exp2(k.x);
  c = (c - 0.5) * k.y + 0.5;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, k.z);
  c += vec3(k.w * 0.06, 0.0, -k.w * 0.06);
  return clamp(c, 0.0, 1.0);
}
vec3 film(vec3 c) { return uAvecLut.z > 0.5 ? lut3(uLutFilm, c) : c; }
vec4 getFromColor(vec2 uv) { vec3 c = corriger(texture2D(uA, uv).rgb, uCorrA); if (uAvecLut.x > 0.5) c = lut3(uLutA, c); return vec4(film(c), 1.0); }
vec4 getToColor(vec2 uv) { vec3 c = corriger(texture2D(uB, uv).rgb, uCorrB); if (uAvecLut.y > 0.5) c = lut3(uLutB, c); return vec4(film(c), 1.0); }
`;

const SEUL = `vec4 transition(vec2 uv) { return getFromColor(uv); }`;

type Programme = { prog: WebGLProgram; uni: Record<string, WebGLUniformLocation | null>; def: TransitionDef | null };
type Etat = {
  gl: WebGL2RenderingContext;
  vao: WebGLVertexArrayObject;
  vbo: WebGLBuffer;
  texA: WebGLTexture;
  texB: WebGLTexture;
  luts: WebGLTexture[]; // A, B, film
  clesLuts: string[];
  programmes: Map<string, Programme>;
};

const compiler = (gl: WebGL2RenderingContext, type: number, src: string) => {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(`Transition : shader invalide (${log})`);
  }
  return s;
};

const programme = (etat: Etat, nom: string | null): Programme => {
  const cle = nom ?? "__seul";
  const deja = etat.programmes.get(cle);
  if (deja) return deja;
  const def = nom ? TRANSITIONS.find((t) => t.name === nom) ?? null : null;
  if (nom && !def) throw new Error(`Transition inconnue : ${nom}`);
  const { gl } = etat;
  const vs = compiler(gl, gl.VERTEX_SHADER, VERTEX);
  const fs = compiler(gl, gl.FRAGMENT_SHADER, `${entete}\n${def ? def.glsl : SEUL}\nvoid main() { gl_FragColor = transition(vUv); }`);
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.bindAttribLocation(prog, 0, "aPos");
  gl.bindAttribLocation(prog, 1, "aUv");
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`Transition ${nom} : ${gl.getProgramInfoLog(prog)}`);
  const noms = ["uA", "uB", "progress", "ratio", "uCorrA", "uCorrB", "uLutA", "uLutB", "uLutFilm", "uAvecLut", ...Object.keys(def?.paramsTypes ?? {})];
  const uni = Object.fromEntries(noms.map((n) => [n, gl.getUniformLocation(prog, n)]));
  const p = { prog, uni, def };
  etat.programmes.set(cle, p);
  return p;
};

const texture = (gl: WebGL2RenderingContext) => {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
};

const vecCorr = (c?: Correction): [number, number, number, number] => [
  c?.exposition ?? 0,
  c?.contraste ?? 1,
  c?.saturation ?? 1,
  c?.temperature ?? 0,
];

const poserUniforme = (gl: WebGL2RenderingContext, loc: WebGLUniformLocation | null, type: string, v: unknown) => {
  if (!loc) return;
  const arr = Array.isArray(v) ? (v as number[]) : [Number(v)];
  switch (type) {
    case "float": gl.uniform1f(loc, arr[0]); break;
    case "int": case "bool": gl.uniform1i(loc, Number(arr[0])); break;
    case "vec2": gl.uniform2fv(loc, arr); break;
    case "vec3": gl.uniform3fv(loc, arr); break;
    case "vec4": gl.uniform4fv(loc, arr); break;
    case "ivec2": gl.uniform2iv(loc, arr); break;
    case "ivec3": gl.uniform3iv(loc, arr); break;
    case "ivec4": gl.uniform4iv(loc, arr); break;
  }
};

export const compositeur = createEffect<CompositeurParams, Etat>({
  type: "studio/compositeur",
  label: "Compositeur du Studio",
  documentationLink: null,
  backend: "webgl2",
  schema: {},
  validateParams: () => {},
  calculateKey: (p) =>
    `${p.ids ?? ""}:${p.transition ?? "-"}:${p.progres.toFixed(5)}:${p.version}:${JSON.stringify([p.reglages ?? {}, p.correctionA ?? {}, p.correctionB ?? {}])}:${p.lutA?.cle ?? ""}|${p.lutB?.cle ?? ""}|${p.lutFilm?.cle ?? ""}`,
  setup: (target) => {
    const gl = target.getContext("webgl2", { premultipliedAlpha: true, alpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error("WebGL2 indisponible pour le compositeur");
    const vao = gl.createVertexArray()!;
    const vbo = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 0, 1, -1, 1, 0, -1, 1, 0, 1, 1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
    gl.bindVertexArray(null);
    return { gl, vao, vbo, texA: texture(gl), texB: texture(gl), luts: [texture(gl), texture(gl), texture(gl)], clesLuts: ["", "", ""], programmes: new Map() };
  },
  apply: ({ state, params, width, height }) => {
    const { gl } = state;
    const avecTransition = Boolean(params.transition && params.b);
    const p = programme(state, avecTransition ? params.transition : null);
    gl.viewport(0, 0, width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!params.a) return;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); // nos plans sont des canvas 2D (origine en haut)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state.texA);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, params.a);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, state.texB);
    // hors transition, le shader ne lit pas le second plan : inutile de renvoyer 8 Mo à la carte graphique
    if (avecTransition && params.b) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, params.b);
    // LUT d'étalonnage : envoyées à la carte graphique seulement quand les réglages changent
    const luts = [params.lutA ?? null, avecTransition ? params.lutB ?? null : null, params.lutFilm ?? null];
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    luts.forEach((l, k) => {
      gl.activeTexture(gl.TEXTURE2 + k);
      gl.bindTexture(gl.TEXTURE_2D, state.luts[k]);
      if (l && state.clesLuts[k] !== l.cle) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, TAILLE_LUT * TAILLE_LUT, TAILLE_LUT, 0, gl.RGBA, gl.UNSIGNED_BYTE, l.donnees);
        state.clesLuts[k] = l.cle;
      }
    });
    gl.useProgram(p.prog);
    gl.uniform1i(p.uni.uA, 0);
    gl.uniform1i(p.uni.uB, 1);
    gl.uniform1i(p.uni.uLutA, 2);
    gl.uniform1i(p.uni.uLutB, 3);
    gl.uniform1i(p.uni.uLutFilm, 4);
    gl.uniform3f(p.uni.uAvecLut, luts[0] ? 1 : 0, luts[1] ? 1 : 0, luts[2] ? 1 : 0);
    gl.uniform1f(p.uni.progress, params.progres);
    gl.uniform1f(p.uni.ratio, width / height);
    gl.uniform4fv(p.uni.uCorrA, vecCorr(params.correctionA));
    gl.uniform4fv(p.uni.uCorrB, vecCorr(params.correctionB));
    if (p.def) {
      for (const [nom, type] of Object.entries(p.def.paramsTypes)) {
        poserUniforme(gl, p.uni[nom], type, params.reglages?.[nom] ?? p.def.defaultParams[nom]);
      }
    }
    gl.bindVertexArray(state.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.useProgram(null);
  },
  cleanup: (s) => {
    s.programmes.forEach((p) => s.gl.deleteProgram(p.prog));
    s.gl.deleteTexture(s.texA);
    s.gl.deleteTexture(s.texB);
    s.luts.forEach((t) => s.gl.deleteTexture(t));
    s.gl.deleteBuffer(s.vbo);
    s.gl.deleteVertexArray(s.vao);
  },
});
