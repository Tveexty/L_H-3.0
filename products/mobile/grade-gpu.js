// Reuse one off-screen WebGL context for both clip and master grades.
// The LUT has red as the innermost axis, as in the exported .cube file.
const vertex = `#version 300 es
void main() {
 vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
 gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
const fragment = `#version 300 es
precision highp float;
uniform highp sampler2D frame;
uniform highp sampler3D lut;
uniform vec4 effects;
out vec4 color;
vec3 grade(vec2 p) {
 float n = float(textureSize(lut,0).x);
 vec3 v = texture(frame,p).rgb;
 return texture(lut,(v*(n-1.)+.5)/n).rgb;
}
vec3 detail(vec2 p, vec3 src, vec2 stepSize) {
 vec2 x=vec2(stepSize.x,0), y=vec2(0,stepSize.y);
 return src - .25*(grade(p+x)+grade(p-x)+grade(p+y)+grade(p-y));
}
void main(){
 vec2 size=vec2(textureSize(frame,0));
 vec2 pos=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y);
 vec2 uv=pos/size, pixel=floor(pos);
 vec3 src=grade(uv), v=src;
 if(effects.x!=0.) v+=effects.x*detail(uv,src,1./size);
 if(effects.y!=0.) v+=effects.y*detail(uv,src,4./size);
 vec2 offset=2.*pixel/size-1.;
 float brightness=1.-effects.z*.4*dot(offset,offset);
 float noise=mod(pixel.x*37.+pixel.y*71.+pixel.x*pixel.y*3.,61.)-30.;
 color=vec4(v*brightness+effects.w*noise/255.,1.);
}`;

function create() {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", {
    antialias: false,
    alpha: false,
    depth: false,
  });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, code] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const effects = gl.getUniformLocation(program, "effects");
  gl.uniform1i(gl.getUniformLocation(program, "lut"), 1);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  function texture(type, filter) {
    const t = gl.createTexture();
    gl.bindTexture(type, t);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(type, k, gl.CLAMP_TO_EDGE);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(type, k, filter);
    return t;
  }
  texture(gl.TEXTURE_2D, gl.NEAREST);
  const tables = new WeakMap();
  let allocated = false;
  const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  return (ctx, table, params) => {
    const { width: w, height: h } = ctx.canvas;
    if (gl.isContextLost() || Math.max(w, h) > max) return false;
    gl.activeTexture(gl.TEXTURE0);
    if (canvas.width !== w || canvas.height !== h || !allocated) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        w,
        h,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null,
      );
      allocated = true;
    }
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      ctx.canvas,
    );
    gl.activeTexture(gl.TEXTURE1);
    if (!tables.has(table)) {
      const t = texture(gl.TEXTURE_3D, gl.LINEAR);
      const bytes = Uint8Array.from(table.values, (x) => Math.round(x * 255));
      const n = table.size;
      gl.texImage3D(
        gl.TEXTURE_3D,
        0,
        gl.RGB8,
        n,
        n,
        n,
        0,
        gl.RGB,
        gl.UNSIGNED_BYTE,
        bytes,
      );
      tables.set(table, t);
    } else gl.bindTexture(gl.TEXTURE_3D, tables.get(table));
    gl.uniform4fv(effects, params);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ctx.drawImage(canvas, 0, 0);
    return true;
  };
}
let render;
export function drawGrade(ctx, table, params) {
  if (typeof document === "undefined") return false;
  try {
    if (render === undefined) render = create();
    return !!render && render(ctx, table, params);
  } catch {
    render = null;
    return false;
  }
}
