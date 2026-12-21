let supported: boolean | undefined;

/** True when the browser can create the WebGL 2 context three.js needs. */
export function supportsWebGL(): boolean {
  if (supported === undefined) {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      supported = gl !== null;
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      supported = false;
    }
  }
  return supported;
}
