/** The scene is drawn small, then every one of its pixels becomes a dot on the screen. */

export const MAX_LIGHTS = 14;

export const BOX_VERTEX = `#version 300 es
layout(location = 0) in vec3 corner;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec3 center;
layout(location = 3) in vec3 size;
layout(location = 4) in vec4 paint;
uniform vec3 target;
uniform vec3 right;
uniform vec3 up;
uniform vec3 toward;
uniform vec2 scale;
uniform vec2 shift;
out vec3 world;
out vec3 face;
out vec4 color;
void main() {
  world = center + corner * size;
  face = normal;
  color = paint;
  vec3 p = world - target;
  gl_Position = vec4(dot(p, right) * scale.x + shift.x, dot(p, up) * scale.y + shift.y, -dot(p, toward) / 600.0, 1.0);
}`;

export const BOX_FRAGMENT = `#version 300 es
precision highp float;
in vec3 world;
in vec3 face;
in vec4 color;
uniform vec3 target;
uniform vec3 ambient;
uniform vec3 moon;
uniform float reach;
uniform int lightCount;
uniform vec4 lights[${MAX_LIGHTS}];
uniform vec3 lightColors[${MAX_LIGHTS}];
out vec4 pixel;
void main() {
  vec3 light = ambient * (0.72 + 0.28 * face.y) + moon * max(0.0, dot(face, normalize(vec3(0.35, 0.8, 0.62))));
  for (int i = 0; i < lightCount; i++) {
    vec3 ray = lights[i].xyz - world;
    float far = length(ray) / lights[i].w;
    float facing = 0.3 + 0.7 * max(0.0, dot(face, normalize(ray)));
    light += lightColors[i] * facing * pow(max(0.0, 1.0 - far), 2.0);
  }
  vec3 lit = color.rgb * mix(light, vec3(1.0), clamp(color.a, 0.0, 1.0)) * (1.0 + max(0.0, color.a - 1.0));
  float away = length(world.xz - target.xz);
  pixel = vec4(lit, 1.0 - smoothstep(reach * 0.62, reach, away) * (1.0 - clamp(color.a, 0.0, 1.0) * 0.6));
}`;

export const SCREEN_VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const DITHER = `
float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
float bayer8(vec2 a) { return bayer4(0.5 * a) * 0.25 + bayer2(a); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float clouds(vec2 p) { return noise(p) * 0.6 + noise(p * 2.1 + 7.3) * 0.28 + noise(p * 4.3 + 1.9) * 0.12; }
vec3 spectrum(float x) {
  vec3 violet = vec3(0.60, 0.27, 1.0), blue = vec3(0.10, 0.66, 0.93), green = vec3(0.08, 0.88, 0.55);
  return x < 0.5 ? mix(violet, blue, smoothstep(0.12, 0.5, x)) : mix(blue, green, smoothstep(0.5, 0.88, x));
}`;

/** Turns the small picture into dots, over a field of drifting ones. */
export const SCREEN_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D scene;
uniform vec2 cells;
uniform float dot_;
uniform float time;
uniform float glow;
uniform float alarm;
uniform vec3 ground;
uniform vec3 darkest;
uniform float day;
out vec4 pixel;
${DITHER}
void main() {
  vec2 cell = floor(gl_FragCoord.xy / dot_);
  vec2 at = cell / cells;
  float threshold = bayer8(cell) + 1.0 / 128.0;
  float drift = clouds(vec2(at.x * 3.2 + time * 0.03, at.y * 2.2 - time * 0.02));
  float density = (drift * 1.25 - 0.28) * smoothstep(0.95, 0.0, at.y + (drift - 0.5) * 0.5) * glow;
  vec3 tint = mix(spectrum(at.x + (noise(cell * 0.31) - 0.5) * 0.16), vec3(0.92, 0.2, 0.26), alarm);
  vec3 behind = density > threshold ? mix(tint * 0.82, vec3(0.93, 0.97, 1.0), day) : ground;
  vec4 front = texelFetch(scene, ivec2(cell), 0);
  const float LEVELS = 6.0;
  vec3 stepped = floor(clamp(front.rgb, 0.0, 1.0) * LEVELS + threshold) / LEVELS;
  vec3 color = front.a > threshold ? max(stepped, darkest) : behind;
  vec2 inside = mod(gl_FragCoord.xy, dot_);
  float seam = step(dot_ - 1.0, max(inside.x, inside.y)) * step(3.0, dot_);
  pixel = vec4(mix(color, ground, seam * mix(0.34, 0.16, day)), 1.0);
}`;

/** Only the drifting dots, for bands of colour elsewhere on the site. */
export const GRADIENT_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 cells;
uniform float dot_;
uniform float time;
out vec4 pixel;
${DITHER}
void main() {
  vec2 cell = floor(gl_FragCoord.xy / dot_);
  vec2 at = cell / cells;
  float wide = cells.x / 420.0;
  float drift = clouds(vec2(at.x * 4.0 * wide + time * 0.035, at.y * 1.6 - time * 0.03));
  float density = smoothstep(1.0, 0.0, at.y * 1.08 + (0.5 - drift) * 1.15) * 1.12 - 0.04;
  vec2 inside = mod(gl_FragCoord.xy, dot_);
  float lit = step(bayer8(cell) + 1.0 / 128.0, density) * step(max(inside.x, inside.y), dot_ - dot_ * 0.3);
  pixel = vec4(spectrum(at.x + (noise(cell * 0.27) - 0.5) * 0.2), 1.0) * lit;
}`;
