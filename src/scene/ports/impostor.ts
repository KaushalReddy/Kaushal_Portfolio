import { Color, ShaderMaterial, UniformsLib, UniformsUtils, Vector3, type Texture } from "three";

/** What `assets-src/scripts/bake-impostor.py` writes beside an atlas: the model's bounding sphere and its view grid. */
export type ImpostorMeta = {
  centre: number[];
  radius: number;
  az: number;
  elevations: number[];
  frame: number;
};

/**
 * A tree drawn as an impostor (owner, 2026-11-01: real tree models, not a canopy of rounded shapes): one camera-facing
 * quad per instance at the model's bounding-sphere centre, showing the baked view nearest to the direction it is seen
 * from, in the tree's own frame (so each instance's turn shows another side), blended with the next views round and up
 * so turning the camera never pops. Lit by the scene's sun from the baked normals (foliage wraps the light a little) and
 * a sky ambient matched to the scene's HDRI, then fogged and tone-mapped like every other material. `tint` shifts a
 * species' baked colour (several share one leaf texture).
 *
 * The instance matrix carries the tree's place on the ground, its turn and a uniform scale (model units to metres).
 */
export function impostorMaterial(color: Texture, normal: Texture, meta: ImpostorMeta, tint = new Color(1, 1, 1)) {
  const [el0, el1] = meta.elevations;
  const m = new ShaderMaterial({
    lights: true,
    fog: true,
    alphaToCoverage: true,
    uniforms: UniformsUtils.merge([
      UniformsLib.lights,
      UniformsLib.fog,
      {
        uCentre: { value: new Vector3().fromArray(meta.centre) },
        uRadius: { value: meta.radius },
        uGrid: { value: [meta.az, meta.elevations.length, el0, el1 - el0] },
        uAmbient: { value: new Color(0.42, 0.47, 0.55) },
        uTint: { value: tint },
      },
    ]),
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      uniform vec3 uCentre;
      uniform float uRadius;
      uniform vec4 uGrid; // azimuth columns, elevation rows, first elevation (deg), elevation step (deg)
      varying vec2 vUv;
      varying vec4 vFrames; // two columns, two rows
      varying vec2 vBlend; // between the columns, between the rows
      varying vec3 vRight, vUp, vToCam; // the quad's axes in the world: the baked normals are in the view's frame
      varying float vTone;
      void main() {
        mat4 tree = modelMatrix * instanceMatrix;
        float scale = length(tree[0].xyz);
        vec3 centre = (tree * vec4(uCentre, 1.0)).xyz;
        float radius = uRadius * scale;
        vec3 toCam = normalize(cameraPosition - centre);
        // The view direction in the tree's own frame picks the baked views.
        vec3 local = normalize(transpose(mat3(tree)) * toCam);
        float az = atan(local.x, local.z);
        float fa = (az < 0.0 ? az + PI2 : az) / PI2 * uGrid.x;
        float c0 = floor(fa);
        float el = degrees(asin(clamp(local.y, -1.0, 1.0)));
        float fr = clamp((el - uGrid.z) / uGrid.w, 0.0, uGrid.y - 1.0);
        float r0 = floor(fr);
        vFrames = vec4(mod(c0, uGrid.x), mod(c0 + 1.0, uGrid.x), r0, min(r0 + 1.0, uGrid.y - 1.0));
        vBlend = vec2(fa - c0, fr - r0);
        // Facing the camera, upright as the views were baked (camera up towards the world's up).
        vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
        vec3 up = cross(toCam, right);
        // Drawn half a radius towards the camera, so a slope behind the tree never cuts its lower half off.
        vec3 world = centre + (right * position.x + up * position.y) * 2.0 * radius + toCam * radius * 0.5;
        vUv = uv;
        vRight = right;
        vUp = up;
        vToCam = toCam;
        vTone = fract(sin(dot(centre.xz, vec2(12.9898, 78.233))) * 43758.5453);
        vec4 mvPosition = viewMatrix * vec4(world, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <lights_pars_begin>
      #include <fog_pars_fragment>
      uniform sampler2D tColor, tNormal;
      uniform vec4 uGrid;
      uniform vec3 uAmbient, uTint;
      varying vec2 vUv;
      varying vec4 vFrames;
      varying vec2 vBlend;
      varying vec3 vRight, vUp, vToCam;
      varying float vTone;
      vec2 frameUv(float col, float row) {
        return vec2((col + vUv.x) / uGrid.x, (row + 1.0 - vUv.y) / uGrid.y); // KTX2: top row first, not flipped
      }
      void main() {
        // Most of a quad is empty: one look at the nearest view first, and out before the blend's other three.
        vec2 near = frameUv(vBlend.x < 0.5 ? vFrames.x : vFrames.y, vBlend.y < 0.5 ? vFrames.z : vFrames.w);
        if (texture2D(tColor, near).a < 0.05) discard;
        vec2 a = frameUv(vFrames.x, vFrames.z), b = frameUv(vFrames.y, vFrames.z);
        vec2 c = frameUv(vFrames.x, vFrames.w), d = frameUv(vFrames.y, vFrames.w);
        vec4 col = mix(mix(texture2D(tColor, a), texture2D(tColor, b), vBlend.x),
                       mix(texture2D(tColor, c), texture2D(tColor, d), vBlend.x), vBlend.y);
        if (col.a < 0.35) discard;
        // Two-channel normals (KTX2 normal mode: x in RGB, y in alpha), z rebuilt facing the viewer; the nearest
        // view's alone (the light barely differs between neighbouring views).
        vec2 nxy = texture2D(tNormal, near).ga * 2.0 - 1.0;
        vec3 nl = vec3(nxy, sqrt(max(1.0 - dot(nxy, nxy), 0.0)));
        vec3 n = normalize(mat3(viewMatrix) * (vRight * nl.x + vUp * nl.y + vToCam * nl.z));
        vec3 albedo = col.rgb * uTint * mix(0.82, 1.12, vTone);
        vec3 light = uAmbient;
        #if NUM_DIR_LIGHTS > 0
          for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
            // Leaves pass and scatter some light: a wrapped Lambert, never quite black on the shaded side.
            float wrap = max(dot(n, directionalLights[i].direction) * 0.7 + 0.3, 0.0);
            light += directionalLights[i].color * wrap * RECIPROCAL_PI;
          }
        #endif
        gl_FragColor = vec4(albedo * light, smoothstep(0.35, 0.6, col.a));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  // Textures after the merge (it clones uniform values).
  m.uniforms.tColor = { value: color };
  m.uniforms.tNormal = { value: normal };
  return m;
}
