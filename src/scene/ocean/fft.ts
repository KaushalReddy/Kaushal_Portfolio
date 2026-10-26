import {
  BufferGeometry,
  DataTexture,
  Float32BufferAttribute,
  FloatType,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  RawShaderMaterial,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from "three";
import { PROBES, probesInWorld, type Placement } from "../ship/buoyancy";
import { CASCADES, CHOPPINESS, FFT_CASCADES, FFT_SIZE } from "./spectrum";

/** Bound in place of a dropped cascade: zero displacement, foam, slope and slope². */
export const ZERO_TEXTURE = new DataTexture(new Float32Array(4), 1, 1, RGBAFormat, FloatType);
ZERO_TEXTURE.needsUpdate = true;

// GPU Tessendorf ocean (WebGL2). All cascades share one N × CN float atlas so a single draw does each FFT stage;
// each cascade then gets its own mipmapped half-float outputs (displacement + foam, slopes + slope²) for shading.

const FOAM_SECONDS = 3; // whitecap persistence (e-folding time)

const head = (N: number) => /* glsl */ `
  precision highp float;
  precision highp int;
  #define N ${N}
`;
const vertexShader = (N: number) => /* glsl */ `
  ${head(N)}
  in vec3 position;
  void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const spectrumShader = (N: number) => /* glsl */ `
  ${head(N)}
  uniform sampler2D uH0;
  uniform float uTime;
  uniform vec3 uSizes;
  layout(location = 0) out vec4 o0;
  layout(location = 1) out vec4 o1;
  vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
  vec2 times_i(vec2 a) { return vec2(-a.y, a.x); }
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    int c = p.y / N;
    ivec2 q = ivec2(p.x, p.y - c * N);
    float size = c == 0 ? uSizes.x : (c == 1 ? uSizes.y : uSizes.z);
    vec2 m = vec2(q.x < N / 2 ? q.x : q.x - N, q.y < N / 2 ? q.y : q.y - N);
    vec2 k = m * (6.28318530718 / size);
    float kl = length(k);
    vec4 h0 = texelFetch(uH0, p, 0);
    float w = sqrt(9.81 * kl) * uTime;
    vec2 e = vec2(cos(w), sin(w));
    vec2 h = cmul(h0.xy, e) + cmul(h0.zw, vec2(e.x, -e.y));
    vec2 kh = kl > 0.0 ? k / kl : vec2(0.0);
    float inv = kl > 0.0 ? 1.0 / kl : 0.0;
    vec2 ih = times_i(h);
    // Spectra of: h, Dx = i k̂x h, Dz, ∂h/∂x = i kx h, ∂h/∂z, ∂Dx/∂x = −kx²/k h, ∂Dz/∂z, ∂Dx/∂z. Two real fields per
    // complex channel (A + iB): the inverse FFT returns A in the real part and B in the imaginary part.
    vec2 dx = kh.x * ih, dz = kh.y * ih, hx = k.x * ih, hz = k.y * ih;
    vec2 dxdx = -k.x * k.x * inv * h, dzdz = -k.y * k.y * inv * h, dxdz = -k.x * k.y * inv * h;
    o0 = vec4(h + times_i(dx), dz + times_i(hx));
    o1 = vec4(hz + times_i(dxdx), dzdz + times_i(dxdz));
  }
`;

// One Stockham radix-2 inverse stage, index math identical to stockhamPass() in spectrum.ts (unit-tested).
const butterflyShader = (N: number) => /* glsl */ `
  ${head(N)}
  uniform sampler2D uIn0;
  uniform sampler2D uIn1;
  uniform int uSize;
  uniform bool uVertical;
  layout(location = 0) out vec4 o0;
  layout(location = 1) out vec4 o1;
  vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    int tile = (p.y / N) * N;
    int index = uVertical ? p.y - tile : p.x;
    int evenIndex = (index / uSize) * (uSize / 2) + index % (uSize / 2);
    ivec2 e = uVertical ? ivec2(p.x, tile + evenIndex) : ivec2(evenIndex, p.y);
    ivec2 o = uVertical ? ivec2(p.x, tile + evenIndex + N / 2) : ivec2(evenIndex + N / 2, p.y);
    float angle = 6.28318530718 * float(index) / float(uSize);
    vec2 t = vec2(cos(angle), sin(angle));
    vec4 a0 = texelFetch(uIn0, e, 0), b0 = texelFetch(uIn0, o, 0);
    vec4 a1 = texelFetch(uIn1, e, 0), b1 = texelFetch(uIn1, o, 0);
    o0 = vec4(a0.xy + cmul(t, b0.xy), a0.zw + cmul(t, b0.zw));
    o1 = vec4(a1.xy + cmul(t, b1.xy), a1.zw + cmul(t, b1.zw));
  }
`;

const finalShader = (N: number) => /* glsl */ `
  ${head(N)}
  uniform sampler2D uIn0;
  uniform sampler2D uIn1;
  uniform sampler2D uPrevDisp;
  uniform int uCascade;
  uniform float uLambda;
  uniform float uFoamKeep;
  uniform float uFoamGain;
  layout(location = 0) out vec4 oDisp;
  layout(location = 1) out vec4 oSlope;
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    ivec2 src = ivec2(p.x, p.y + uCascade * N);
    vec4 a = texelFetch(uIn0, src, 0), b = texelFetch(uIn1, src, 0);
    float h = a.x, dx = a.y, dz = a.z, hx = a.w, hz = b.x, dxdx = b.y, dzdz = b.z, dxdz = b.w;
    float jxx = 1.0 + uLambda * dxdx, jzz = 1.0 + uLambda * dzdz, jxz = uLambda * dxdz;
    float jacobian = jxx * jzz - jxz * jxz;
    // Slopes in displaced space (choppy compression steepens fronts); slope² so mipmaps yield the variance.
    vec2 s = vec2(hx / max(jxx, 0.2), hz / max(jzz, 0.2));
    // Whitecaps where the surface folds; persist and decay over a few seconds.
    float prev = texelFetch(uPrevDisp, p, 0).w;
    float foam = max(prev * uFoamKeep, clamp((0.8 - jacobian) * uFoamGain, 0.0, 1.0));
    oDisp = vec4(uLambda * dx, h, uLambda * dz, foam);
    oSlope = vec4(s, s * s);
  }
`;

// Water heights under the hull probes, packed into RGBA8 so the async readback works on every WebGL2 device.
const probeShader = (N: number) => /* glsl */ `
  ${head(N)}
  uniform sampler2D uDisp0;
  uniform sampler2D uDisp1;
  uniform sampler2D uDisp2;
  uniform vec3 uSizes;
  uniform vec2 uProbes[${PROBES.length}];
  out vec4 oColor;
  vec3 disp(vec2 p) {
    return textureLod(uDisp0, p / uSizes.x, 0.0).xyz + textureLod(uDisp1, p / uSizes.y, 0.0).xyz
      + textureLod(uDisp2, p / uSizes.z, 0.0).xyz;
  }
  void main() {
    vec2 target = uProbes[int(gl_FragCoord.x)];
    vec2 p0 = target;
    for (int i = 0; i < 3; i++) p0 = target - disp(p0).xz; // same inversion as fftHeightAt()
    float v = clamp((disp(p0).y + 8.0) / 16.0, 0.0, 0.9999999);
    vec4 enc = fract(vec4(1.0, 255.0, 65025.0, 16581375.0) * v);
    oColor = enc - enc.yzww * vec4(1.0 / 255.0, 1.0 / 255.0, 1.0 / 255.0, 0.0);
  }
`;

const decode = (b: Uint8Array, i: number) =>
  (b[i] / 255 + b[i + 1] / 65025 + b[i + 2] / 16581375 + b[i + 3] / 4228250625) * 16 - 8;

/** Cascade `c`'s h0 on an N×N grid: the |m| < N/2 wave indices of the 128² spectrum (identical waves). */
function spectrumSubset(c: number, N: number) {
  const full = FFT_CASCADES[c].h0;
  if (N === FFT_SIZE) return full;
  const out = new Float32Array(N * N * 4);
  const idx = (n: number, size: number) => (n < size / 2 ? n : n - size);
  const wrap = (m: number) => (m + FFT_SIZE) % FFT_SIZE;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      // The Nyquist row/column has no −k partner inside the smaller grid: leave it zero so fields stay real.
      if (y === N / 2 || x === N / 2) continue;
      const src = (wrap(idx(y, N)) * FFT_SIZE + wrap(idx(x, N))) * 4;
      out.set(full.subarray(src, src + 4), (y * N + x) * 4);
    }
  return out;
}

export class OceanFFT {
  /** Float colour buffers are required for the FFT; without them the ocean keeps the Gerstner path. */
  static supported(renderer: WebGLRenderer) {
    return renderer.extensions.has("EXT_color_buffer_float");
  }

  /** The probes follow the ship as it sails (buoyancy.ts probesInWorld); heights are read where it was ~2 frames ago. */
  placeProbes(place: Placement) {
    probesInWorld(place, this.probeWorld);
    (this.probe.uniforms.uProbes.value as Vector2[]).forEach((v, i) =>
      v.set(this.probeWorld[2 * i], this.probeWorld[2 * i + 1]),
    );
  }
  private probeWorld = new Float64Array(PROBES.length * 2);

  /** Latest water heights at PROBES (m), 1–2 frames old; `ready` once the first readback lands. */
  readonly heights = new Float32Array(PROBES.length);
  ready = false;

  private scene = new Scene();
  private camera = new OrthographicCamera();
  private quad: Mesh;
  private h0: DataTexture;
  private atlas: [WebGLRenderTarget, WebGLRenderTarget];
  private outputs: [WebGLRenderTarget, WebGLRenderTarget][];
  private current = 0;
  private probes: WebGLRenderTarget;
  private probeBuffer = new Uint8Array(PROBES.length * 4);
  private reading = false;
  private frame = 0;
  private disposed = false;
  private spectrum: RawShaderMaterial;
  private butterfly: RawShaderMaterial;
  private final: RawShaderMaterial;
  private probe: RawShaderMaterial;

  readonly size: number;
  readonly cascades: number;
  private stages: number;

  /**
   * @param size grid per cascade: 128 (the full spectrum) or 64 (same waves minus each tile's shortest, so stepping
   *   down changes the sea's detail, not its shape)
   * @param cascades 3, or 2 (the finest 6.9 m tile dropped)
   */
  constructor(anisotropy: number, size: number = FFT_SIZE, cascades: number = CASCADES.length) {
    const N = size;
    const C = cascades;
    this.size = N;
    this.cascades = C;
    this.stages = Math.log2(N);
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new Mesh(geo);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);

    const data = new Float32Array(N * N * C * 4);
    for (let c = 0; c < C; c++) data.set(spectrumSubset(c, N), c * N * N * 4);
    this.h0 = new DataTexture(data, N, N * C, RGBAFormat, FloatType);
    this.h0.needsUpdate = true;

    const atlas = () =>
      new WebGLRenderTarget(N, N * C, {
        count: 2,
        type: FloatType,
        minFilter: NearestFilter,
        magFilter: NearestFilter,
        depthBuffer: false,
        generateMipmaps: false,
      });
    this.atlas = [atlas(), atlas()];
    const output = () =>
      new WebGLRenderTarget(N, N, {
        count: 2,
        type: HalfFloatType,
        wrapS: RepeatWrapping,
        wrapT: RepeatWrapping,
        minFilter: LinearMipmapLinearFilter,
        magFilter: LinearFilter,
        generateMipmaps: true,
        anisotropy,
        depthBuffer: false,
      });
    this.outputs = Array.from({ length: C }, () => [output(), output()]);
    this.probes = new WebGLRenderTarget(PROBES.length, 1, { depthBuffer: false });

    const sizes = new Vector3(...CASCADES);
    const material = (fragmentShader: string, uniforms: Record<string, { value: unknown }>) =>
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: vertexShader(N),
        fragmentShader,
        uniforms,
        depthTest: false,
        depthWrite: false,
      });
    this.spectrum = material(spectrumShader(N), {
      uH0: { value: this.h0 },
      uTime: { value: 0 },
      uSizes: { value: sizes },
    });
    this.butterfly = material(butterflyShader(N), {
      uIn0: { value: null },
      uIn1: { value: null },
      uSize: { value: 2 },
      uVertical: { value: false },
    });
    this.final = material(finalShader(N), {
      uIn0: { value: null },
      uIn1: { value: null },
      uPrevDisp: { value: null },
      uCascade: { value: 0 },
      uLambda: { value: CHOPPINESS },
      uFoamKeep: { value: 1 },
      uFoamGain: { value: 3 },
    });
    this.probe = material(probeShader(N), {
      uDisp0: { value: null },
      uDisp1: { value: null },
      uDisp2: { value: null },
      uSizes: { value: sizes },
      uProbes: { value: PROBES.map(([x, z]) => new Vector2(x, z)) },
    });
  }

  /** Displacement (xyz) + foam (w) textures, one per cascade, for this frame. */
  get displacement(): Texture[] {
    return CASCADES.map((_, c) => this.outputs[c]?.[this.current].textures[0] ?? ZERO_TEXTURE);
  }
  /** Slope (xy) + slope² (zw) textures, one per cascade: mip filtering yields the slope variance for roughness. */
  get slopes(): Texture[] {
    return CASCADES.map((_, c) => this.outputs[c]?.[this.current].textures[1] ?? ZERO_TEXTURE);
  }

  private pass(renderer: WebGLRenderer, material: RawShaderMaterial, target: WebGLRenderTarget) {
    this.quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
  }

  update(renderer: WebGLRenderer, time: number, dt: number) {
    const previousTarget = renderer.getRenderTarget();
    // Every pass overwrites its whole target, so skip the clears (on tile GPUs each is a full load/store).
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    this.spectrum.uniforms.uTime.value = time;
    this.pass(renderer, this.spectrum, this.atlas[0]);
    let src = 0;
    for (const vertical of [false, true])
      for (let stage = 0; stage < this.stages; stage++) {
        const u = this.butterfly.uniforms;
        u.uIn0.value = this.atlas[src].textures[0];
        u.uIn1.value = this.atlas[src].textures[1];
        u.uSize.value = 2 << stage;
        u.uVertical.value = vertical;
        this.pass(renderer, this.butterfly, this.atlas[1 - src]);
        src = 1 - src;
      }
    const previous = this.current;
    this.current = 1 - this.current;
    const f = this.final.uniforms;
    f.uIn0.value = this.atlas[src].textures[0];
    f.uIn1.value = this.atlas[src].textures[1];
    f.uFoamKeep.value = Math.exp(-Math.min(dt, 0.1) / FOAM_SECONDS);
    this.outputs.forEach((o, c) => {
      f.uCascade.value = c;
      f.uPrevDisp.value = o[previous].textures[0];
      // The finest tile's folds are centimetre ripples, not breaking crests.
      f.uFoamGain.value = c === 2 ? 0 : 3;
      this.pass(renderer, this.final, o[this.current]);
    });
    const p = this.probe.uniforms;
    this.displacement.forEach((t, c) => (p[`uDisp${c}`].value = t));
    this.pass(renderer, this.probe, this.probes);
    renderer.setRenderTarget(previousTarget);
    renderer.autoClear = autoClear;

    // Buoyancy needs a handful of heights at ~15 Hz, and every readback adds a fence; the damping smooths the rest.
    if (!this.reading && ++this.frame % 4 === 0) {
      this.reading = true;
      renderer
        .readRenderTargetPixelsAsync(this.probes, 0, 0, PROBES.length, 1, this.probeBuffer)
        .then(() => {
          if (this.disposed) return;
          for (let i = 0; i < PROBES.length; i++) this.heights[i] = decode(this.probeBuffer, i * 4);
          this.ready = true;
        })
        .catch(() => {}) // a lost context or a failed read keeps the previous heights
        .finally(() => (this.reading = false));
    }
  }

  dispose() {
    this.disposed = true;
    this.h0.dispose();
    for (const t of [...this.atlas, ...this.outputs.flat(), this.probes]) t.dispose();
    for (const m of [this.spectrum, this.butterfly, this.final, this.probe]) m.dispose();
    this.quad.geometry.dispose();
  }
}

/** The active simulation (or null on the Gerstner path), read by the ship's buoyancy each frame. */
export const oceanSim: { current: OceanFFT | null } = { current: null };
