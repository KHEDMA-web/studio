declare module "gl-transitions" {
  const transitions: Array<{
    name: string;
    author: string;
    license: string;
    glsl: string;
    defaultParams: Record<string, unknown>;
    paramsTypes: Record<string, string>;
  }>;
  export default transitions;
}
