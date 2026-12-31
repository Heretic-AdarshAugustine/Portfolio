const msg = document.getElementById('msg');
const unpacking = window.deskFile;
let THREE;
try { THREE = await window.threeFile; }
catch (e) { msg.textContent = 'Three.js could not load. Check your connection and reload.'; throw e; }
const say = () => new Promise(r => setTimeout(r, 0));       // let the page breathe between steps

/* ───────────── helpers ───────────── */
const V = (x, y, z) => new THREE.Vector3(x, y, z), col = h => new THREE.Color(h);
const { lerp, clamp, degToRad: rad } = THREE.MathUtils;
const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const g2 = (x, sx, y, sy) => Math.exp(-((x / sx) ** 2) - ((y / sy) ** 2)), bell = (x, y, cx, cy, sx, sy) => g2(x - cx, sx, y - cy, sy);
/* ───────────── ready-made shapes ─────────────
   His face, hair, arms, clothes and chair were carved once, ahead of time, and packed into desk.json. Here they are only unpacked, which takes a moment instead of many seconds. */
let seed = 7;
const PACK = await unpacking.then(b => { const n = new Uint32Array(b, 0, 1)[0]; return { ...JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), bytes: new Uint8Array(b, 4 + n) }; });
/* corners of triangles, stored as edges shared with the last few triangles (the open meshoptimizer index format) */
const corners = (count, src) => { const dst = new Uint32Array(count), T = count / 3, aux = src.length - 16, E = new Uint32Array(32), F = new Uint32Array(16); let eo = 0, fo = 0, code = 1, data = 1 + T, next = 0, last = 0, d = 0;
  const e = n => E[(eo - 1 - n) & 31], f = n => F[(fo - 1 - n) & 15], pe = v => { E[eo] = v; eo = (eo + 1) & 31; }, pf = v => { F[fo] = v; fo = (fo + 1) & 15; }, far = () => { let n = 0; for (let i = 0; ; i += 7) { const b = src[data++]; n |= (b & 127) << i; if (b < 128) break; } return last += (n >>> 1) ^ -(n & 1); };
  for (let i = 0; i < T; i++) { const k = src[code++], b0 = k >>> 4, b1 = k & 15; let a, b, c;
    if (b0 < 15) { a = e(b0 << 1); b = e((b0 << 1) + 1); if (b1 === 0) pf(c = next++); else if (b1 < 13) c = f(b1); else pf(c = b1 === 13 ? --last : b1 === 14 ? ++last : far()); pe(b); pe(c); pe(c); pe(a); }
    else { const own = b1 >= 14, q = own ? src[data++] : src[aux + b1], z = q >>> 4, w = q & 15; if (own && q === 0) next = 0; a = own && b1 === 15 ? far() : next++; b = z === 0 ? next++ : own && z === 15 ? far() : f(z - 1); c = w === 0 ? next++ : own && w === 15 ? far() : f(w - 1); pf(a); if (z === 0 || own && z === 15) pf(b); if (w === 0 || own && w === 15) pf(c); pe(a); pe(b); pe(b); pe(c); pe(c); pe(a); }
    dst[d++] = a; dst[d++] = b; dst[d++] = c; }
  return dst; };
const made = name => { const G = PACK.geo[name], g = new THREE.BufferGeometry(), B = PACK.bytes, n = G?.v || 3; if (!G) return g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)).setIndex([0, 1, 2]);
  const motion = []; for (const k in G.a) { const { s, lo, sc, at, sq, int } = G.a[k], out = int ? new Uint16Array(n * s) : new Float32Array(n * s);
    for (let c = 0; c < s; c++) { const o = at[c], a = lo[c], m = sc[c]; let p = 0; for (let i = 0, j = c; i < n; i++, j += s) { let v = a; if (o >= 0) { const d = B[o + i] | B[o + n + i] << 8; p = (p + ((d >>> 1) ^ -(d & 1))) & 65535; v += p * m; } out[j] = sq ? v * v : v; } }
    const q = new THREE.BufferAttribute(out, s); if (k.startsWith('morph')) motion.push(q); else g.setAttribute(k, q); }
  if (motion.length) { g.morphAttributes.position = motion; g.morphTargetsRelative = true; } g.setIndex(new THREE.BufferAttribute(corners(G.t, B.subarray(G.i, G.i + G.il)), 1)); seed = PACK.notes['seed:' + name]; return g; }, noted = name => PACK.notes[name];
const rnd = (a = -1, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647; };

/* ───────────── sculpting with distance fields ───────────── */
/* Skin and cloth are described as fields and melted together with smooth unions, so nothing is simply pushed into something else. */
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const smax = (a, b, k) => -smin(-a, -b, k);
const ell = (x, y, z, a, b, c) => { const k0 = Math.hypot(x / a, y / b, z / c), k1 = Math.hypot(x / (a * a), y / (b * b), z / (c * c)); return k1 < 1e-6 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1; };
const cone = (x, y, z, ax, ay, az, bx, by, bz, ra, rb) => {
  const dx = bx - ax, dy = by - ay, dz = bz - az, t = clamp(((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
  return Math.hypot(x - ax - dx * t, y - ay - dy * t, z - az - dz * t) - lerp(ra, rb, t);
};
/* a chain of cones through [x, y, z, radius] stops */
const chain = (x, y, z, p, k) => { let d = 9; for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i]; d = smin(d, cone(x, y, z, a[0], a[1], a[2], b[0], b[1], b[2], a[3], b[3]), k); } return d; };

let shapeNo = 0; const sculptMesh = () => made('form' + shapeNo++);
const mirrored = geo => {
  const g = geo.clone(), p = g.attributes.position, n = g.attributes.normal, ix = g.index.array;
  for (let i = 0; i < p.count; i++) { p.setX(i, -p.getX(i)); n.setX(i, -n.getX(i)); }
  for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
  return g;
};

/* ───────────── late sun through a window and its leaves ─────────────
   The room's main light is broken into slanting bars and soft leaf shadows, worked out where it lands. It fades out above the desk, so anything held up is lit evenly. */
THREE.ShaderChunk.common += `
#if defined( USE_SUNLIT )
float sH(vec2 p){ p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.3); }
float sN(vec2 x){ vec2 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(sH(i), sH(i + vec2(1, 0)), f.x), mix(sH(i + vec2(0, 1)), sH(i + vec2(1, 1)), f.x), f.y); }
float sunBars(vec2 p){ float c = dot(p, vec2(-.80, .60)), a = dot(p, vec2(.60, .80)), s = 0.;
  s = max(s, smoothstep(1.55, .75, abs(c - .7))); s = max(s, smoothstep(1.5, .7, abs(c + 2.75))); s = max(s, smoothstep(1.9, 1., abs(c + 6.7))); s = max(s, smoothstep(1.9, 1., abs(c - 4.9))); s = max(s, smoothstep(4.2, 3.2, abs(c - 11.4))); s = max(s, smoothstep(2.4, 1.4, abs(c + 11.6)));
  float leaf = smoothstep(.56, .80, sN(vec2(a * .5 + 3.1, c * .95 - a * .35)) * .72 + sN(vec2(a * 1.1, c * 1.9) + 9.) * .28); return s * (1. - .5 * leaf); }
vec3 sunlit(vec3 w){ float s = sunBars(w.xz + (w.y - 5.15) * vec2(.385, .569)); return mix(mix(vec3(.70, .67, .66), vec3(1.24, 1.15, 1.0), s), vec3(1.), smoothstep(6.6, 7.6, w.y)); }
#endif`;
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight );
		#if defined( USE_SUNLIT ) && ( UNROLLED_LOOP_INDEX == 0 )
		{ vec3 vw = - vViewPosition - viewMatrix[ 3 ].xyz; directLight.color *= sunlit( transpose( mat3( viewMatrix ) ) * vw ); }
		#endif`);
THREE.ShaderChunk.common = THREE.ShaderChunk.common.replace('#if defined( USE_SUNLIT )', '#if defined( STANDARD )\n#define USE_SUNLIT\n#endif\n#if defined( USE_SUNLIT )');

/* ───────────── studio ───────────── */
const canvas = document.getElementById('c'), stage = document.getElementById('stage');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); }
catch (e) { msg.textContent = 'This page needs WebGL, which is turned off in this browser.'; throw e; }
renderer.setClearColor(0, 0);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
/* Soft shadows from a light with a real size. First look for what stands in the way, then blur by how far away it is: crisp where a thing touches, wide and soft where it hovers. */
{ const few = matchMedia('(pointer: coarse)').matches, c = THREE.ShaderChunk, k = c.shadowmap_pars_fragment, a = k.indexOf('float getShadow( sampler2D'), b = k.indexOf('vec2 cubeToUV');
  c.shadowmap_pars_fragment = k.slice(0, a) + `
#define SEEK ${few ? 10 : 16}
#define TAPS ${few ? 18 : 40}
vec2 spiral(int i, float n, float spin) { float r = sqrt((float(i) + .5) / n), t = float(i) * 2.39996323 + spin; return r * vec2(cos(t), sin(t)); }
float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
  vec3 q = shadowCoord.xyz / shadowCoord.w; vec3 dx = dFdx(q), dy = dFdy(q); q.z += shadowBias;
  if (q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1. || q.z > 1.) return 1.;
  float det = dx.x * dy.y - dx.y * dy.x; vec2 tiltz = abs(det) > 1e-12 ? vec2(dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z) / det : vec2(0.); float steep = length(tiltz); tiltz *= min(1., 1.1 / max(steep, 1e-5));
  float spin = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), px = 1. / shadowMapSize.x, lit = 0., wide;
  if (shadowRadius > 3.) wide = shadowRadius * px;
  else { float reach = clamp(shadowRadius * .17, 3. * px, .055), sum = 0., n = 0.;
    for (int i = 0; i < SEEK; i++) { vec2 o = spiral(i, float(SEEK), spin) * reach; float d = unpackRGBAToDepth(texture2D(shadowMap, q.xy + o)); if (d < q.z + dot(o, tiltz) - .0015) { sum += d; n++; } }
    if (n < .5) return 1.; if (n > float(SEEK) - .5) return 1. - shadowIntensity; wide = clamp((q.z - sum / n) * shadowRadius, 2. * px, reach); }
  for (int i = 0; i < TAPS; i++) { vec2 o = spiral(i, float(TAPS), spin) * wide; lit += step(q.z + dot(o, tiltz) - .0013, unpackRGBAToDepth(texture2D(shadowMap, q.xy + o))); }
  return mix(1., lit / float(TAPS), shadowIntensity); }
` + k.slice(b); }
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .94;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 1, 160);

{ // softboxes, seen only as soft ambient light and as reflections in the eyes and hair
  const room = new THREE.Scene(), box = (c, k, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: col(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }', fragmentShader: 'varying float h; void main(){ gl_FragColor = vec4(mix(vec3(.34,.25,.20), vec3(.62,.64,.70), smoothstep(-.6,.8,h)), 1.); }' }));
  room.add(sky); box('#fff1de', 9, 7, 7, -8, 8, 9); box('#ffd9b8', 2.4, 5, 9, 11, 2, 6); box('#cfe0ff', 5, 6, 8, 8, 6, -10); box('#dfe9ff', 3, 5, 8, -11, 4, -8);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(room, .03).texture; scene.environmentIntensity = .5; pm.dispose();
}
const key = new THREE.DirectionalLight('#ffe3c6', 3.35); key.castShadow = true; key.shadow.mapSize.set(matchMedia('(pointer: coarse)').matches ? 2048 : 4096, matchMedia('(pointer: coarse)').matches ? 2048 : 4096);
key.shadow.radius = .4; key.shadow.blurSamples = 16; key.shadow.bias = -.0006; key.shadow.normalBias = .03;
const fill = new THREE.DirectionalLight('#ffcfae', .5); fill.position.set(8, 0, 8);
const rimR = new THREE.DirectionalLight('#d6e4ff', 1.6); rimR.position.set(7, 6, -8);
const rimL = new THREE.DirectionalLight('#ffd8b4', 1.2); rimL.position.set(-8, 3, -7);
const studio = new THREE.Group(); studio.add(key, key.target, fill, rimR, rimL); scene.add(studio);      // the lights travel with the camera

/* He sits: `rig` stands on the floor and turns; `body` is his upper body's own upright frame, leaned back with it. */
const RECLINE = 0.4363, HIP = V(0, 2.72, -2.15), GROUND = 0, rig = new THREE.Group(), body = new THREE.Group(); scene.add(rig); rig.add(body);
body.rotation.x = -RECLINE; body.position.set(0, HIP.y + 5.3 * Math.cos(RECLINE), HIP.z - 5.3 * Math.sin(RECLINE));
const CHAIR_IN = 1.0, KEYS_Z = .2, WORK = .2, sit = g => { const a = lerp(WORK, .11, g); body.rotation.x = a; body.position.set(0, HIP.y + 5.3 * Math.cos(a), HIP.z + 5.3 * Math.sin(a)); };
const add = (geo, mat, parent = body, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
const DROP = .37, LEAN = .27, NECK = V(0, -1.0, -.15), root = new THREE.Bone(), headBone = new THREE.Bone(); headBone.position.copy(NECK); root.add(headBone); body.add(root);
const skull = new THREE.Group(); skull.position.copy(NECK).negate(); headBone.add(skull);
/* the face is modelled around its own eye line, then set into the head */
const FS = .95, FY = -.08, face = new THREE.Group(); face.scale.setScalar(FS); face.position.y = FY; skull.add(face);

/* ───────────── materials ───────────── */
const KEYDIR = 'normalize(vec3(-.42, .5, .76))';
const skinMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .66, sheen: .22, sheenRoughness: .55, sheenColor: col('#ffb59a'), envMapIntensity: .85 });
skinMat.onBeforeCompile = p => {      // light bleeding through skin: a warm band where light turns to shadow
  p.fragmentShader = p.fragmentShader.replace('#include <opaque_fragment>', `
    float nl = dot(normal, ${KEYDIR}); float bleed = smoothstep(-.45, .05, nl) * (1. - smoothstep(.1, .62, nl));
    outgoingLight += diffuseColor.rgb * vec3(.10, .032, .022) * bleed;
    #include <opaque_fragment>`);
};
/* Cloth: fuzzy sheen plus a fine knit you only notice up close. */
const cloth = (o, scale, depth) => {
  const drift = { uDrift: { value: V() }, uNow: { value: 0 } }, m = new THREE.MeshPhysicalMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .92, sheen: .7, sheenRoughness: .55, ...o });
  m.userData.drift = drift;
  m.onBeforeCompile = p => {
    Object.assign(p.uniforms, drift);
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uDrift; uniform float uNow; varying vec3 vObj; varying mat3 vNM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position; vNM = normalMatrix; { float f = smoothstep(-2.9, -6.1, position.y); }');
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vObj; varying mat3 vNM;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float px = length(fwidth(vObj)) * ${scale.toFixed(1)}, seen = 1. - smoothstep(.3, 1.15, px);
        vec3 q = vObj * ${scale.toFixed(1)}; float row = q.y * 1.3, A = q.x + q.z + .9 * sin(row), cA = .6 * cos(A), cR = cos(row);
        vec3 slope = normalize(vNM * vec3(1., 0., 0.)) * cA + normalize(vNM * vec3(0., 0., 1.)) * cA + normalize(vNM * vec3(0., 1., 0.)) * (cA * 1.17 * cR + .52 * cR);
        normal = normalize(normal - (slope - normal * dot(slope, normal)) * ${depth.toFixed(3)} * seen); }`);
  };
  m.customProgramCacheKey = () => 'cloth' + scale + depth; return m;
};
const TEE = col('#efe6d8'), PANTS = col('#26345a'), WHITE = col('#d3cdc4');
const teeMat = cloth({ sheenColor: col('#ffffff'), sheen: .18, roughness: .94 }, 175, .09), pantsMat = cloth({ sheenColor: col('#7f94c4'), sheen: .25 }, 165, .13), shoeMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .55, clearcoat: .12, clearcoatRoughness: .5 });
const clothTone = base => (c, x, y, z, ao) => { c.copy(base).multiplyScalar(lerp(base === TEE ? .6 : .42, 1, ao)); c.r *= lerp(1.06, 1, ao); };

/* ───────────── build: the shape under the shirt ───────────── */
const table = (rows, y) => { let i = 1; while (i < rows.length - 1 && rows[i][0] > y) i++; const a = rows[i - 1], b = rows[i], t = ss(0, 1, clamp((y - a[0]) / (b[0] - a[0]), 0, 1)); return a.map((v, k) => lerp(v, b[k], t)); };
const TORSO = [[-2.1, .92, .52, -.1], [-2.55, 1.09, .65, -.08], [-2.95, 1.11, .67, -.05], [-3.5, 1.04, .62, -.01], [-4.1, .975, .585, .01], [-4.7, .985, .63, -.01], [-5.55, 1.05, .71, 0]];      // height, half-width, half-depth, centre: an easy S from the side
function torsoField(px, y, z) {
  const x = Math.abs(px), xs = Math.sqrt(px * px + .035), [, rx, rz, cz] = table(TORSO, y), k = (Math.abs(x / rx) ** 2.3 + Math.abs((z - cz) / rz) ** 2.3) ** (1 / 2.3);
  let d = smax((k - 1) * Math.min(rx, rz) * .92, y + 2.35, .35);
  d = smin(d, ell(x, y + 2.78, z + .07, 1.07, .95, .7), .25);                   // ribcage
  d = smin(d, ell(xs - .43, y + 2.68, z - .285, .46, .42, .27), .38);              // chest muscles, softened by the cloth
  d = smin(d, ell(xs - .48, y + 2.62, z + .47, .44, .52, .22), .36);                  // shoulder blades
  return smin(d, cone(x, y, z, 0, -1.95, -.25, 1.05, -2.25, -.12, .41, .335), .26);   // trapezius and shoulders, sloping from the neck
}

/* ───────────── head, face, ears and neck ───────────── */
await say('Sculpting the face…');
const EYE = { x: .352, y: -.01, w: .204, h: .158, iris: .139 }, EAR = { x: .872, y: -.12, z: -.27, open: rad(44) }, eSin = Math.sin(EAR.open), eCos = Math.cos(EAR.open);
/* The mouth is modelled in the face: where on the lips is this point? Returns the height above the parting line, and how far up the upper lip / down the lower lip it lies (0 to 1). */
const MOUTH = { y: -.735, w: .285 };
const lips = (x, y) => {
  const u = Math.min(1, x / MOUTH.w), w = Math.sqrt(1 - u * u), e = y - MOUTH.y - .056 * (Math.min(x, MOUTH.w * 1.15) / MOUTH.w) ** 2.2 + .003 * Math.exp(-((x / .06) ** 2));      // a gentle, even smile: flat in the middle, lifting toward the corners
  const top = .05 * w ** 1.3 * (1 - .14 * Math.exp(-((x / .035) ** 2))) + .002, low = .064 * w ** 1.3 + .002;
  return [e, e / top, -e / low, w];
};
/* How far out from the middle of the eye is this point? 1 is the rim of the lids. */
const eyeRim = (x, y) => { const c = (x - EYE.x) / EYE.w, v = (y - EYE.y) / EYE.h - .12 * c, q = Math.abs(v) / (v > 0 ? .74 : .8); let k = Math.max(Math.hypot(c, q), .02); if (k < .3) return k; for (let i = 0; i < 4; i++) k *= ((c / k) ** 2 + (q / k) ** 1.64) ** .55; return k; };
let eyeCut = true, eyePass = 0;
function headField(px, y, z) {
  const x = Math.abs(px);
  let d = ell(x, y - .28, z + .12, .81, 1.0, 1.02);                             // cranium
  const jaw = 1 - .16 * ss(-.18, -1.08, y); d = smin(d, ell(x / jaw, y + .24, z - .01, .765, .89, .82) * jaw, .2);      // a broad face
  d = smin(d, ell(x - .29, y + .66, z + .02, .235, .23, .4), .3);                 // the corner of the jaw, under the ear
  d = smin(d, ell(x, y + .965, z - .42, .235, .19, .315), .4);                     // chin
  if (z > .2) {                                                                 // the profile: brow, root of the nose, mouth, the dip under the lip, chin
    const f = ss(.2, .6, z);
    d -= f * (.022 * g2(x, .45, y - .22, .15) - .036 * g2(x, .2, y - .01, .13) + .019 * g2(x, .34, y + .7, .13) - .002 * g2(x, .28, y + .87, .07) + .009 * g2(x, .24, y + .985, .085));
    if (x > .05 && x < .72 && y > -.36 && y < .4) {                                // the eye socket: a soft hollow under the brow, the round of the eyeball under the lids
      d += f * (.013 * g2(x - .33, .17, y - .175, .06) + .006 * g2(x - .2, .06, y - .06, .1));
      const k = eyeRim(x, y); d -= f * .012 * Math.exp(-.62 * k * k);
      if (eyeCut && k < 1.1) d += f * .019 * (1 - ss(.9, 1.03, k));                      // the opening itself
    }
    d -= f * .003 * g2(x - .42, .2, y + .45, .18);                              // cheeks lifted by the smile
    if (x < .44 && y < -.5 && y > -.95) {                                       // lips, the crease where they meet, and the tucked corners
      const [e, up, lo, w] = lips(x, y);
      const swell = t => t > 0 && t < 2 ? (.55 + .45 * ss(0, .6, t)) * (1 - ss(.35, 2, t)) : 0, soft = ss(.1, 1, w);      // the lips meet instead of parting, and fade out toward the corners
      d -= f * soft * (.0048 * swell(up) + .0054 * swell(lo));
      d += f * (.0024 * Math.exp(-((e / .008) ** 2)) * ss(1.08, .4, x / MOUTH.w) + .0018 * g2(x - MOUTH.w - .012, .06, y - MOUTH.y - .056, .06));
    }
    d -= f * (.006 * g2(x - .54, .24, y + .27, .18) - .022 * g2(x - .54, .27, y + .66, .27));      // cheekbone, and the plane falling away below it
  }
  const under = (y + .87) * -.93 + (Math.max(z, -.4) + .12) * -.367;           // the underside of the jaw, rising from the chin to a corner below the ear
  d = smax(d, under, lerp(.075, .3, ss(-.12, -.5, z)));               // crisp along the cheek, fading out behind the ear
  if (z > .3 && x < .6) {                                                       // a big, simple nose whose bridge flows down from the brow
    d = smin(d, smin(ell(x, y + .385, z - .92, .115, .1, .175), cone(x, y, z, 0, .13, .77, 0, -.33, .965, .052, .08), .1), .1);
    d = smin(d, ell(x - .088, y + .405, z - .87, .058, .052, .085), .06);         // the wings of the nose, barely there
  }
  if (x > .4 && y < .55 && y > -.75) {                                          // ears: upper eye to base of nose, just behind the middle of the head, top leaning back
    const lx = x - EAR.x, lz = z - EAR.z, q0 = y - EAR.y, a0 = lx * eSin - lz * eCos, n = lx * eCos + lz * eSin;
    const a = (a0 * .975 - q0 * .22) / .87, q = (q0 * .975 + a0 * .22) / .87, m = n / .87, wide = 1 - .2 * ss(.05, -.3, q);
    let e = ell(a / wide, q, m + .02, .262, .3, .06);
    const ring = Math.hypot(a / wide / .215, q / .252);
    e = smin(e, Math.hypot((ring - 1) * .225, m - .025) - .046, .05);
    e = smax(e, -ell(a + .01, q - .035, m - .085, .165, .2, .112), .045);
    e = smin(e, ell(a + .125, q + .115, m - .01, .105, .115, .065), .04);
    d = smin(d, e * .87, .085);
  }
  if (y < -.5) {
    d = smin(d, cone(x, y, z, 0, -.55, -.33, 0, -1.65, -.5, .38, .375), lerp(.1, .3, ss(-.12, -.5, z) * ss(-1.4, -1.0, y)));     // neck
    d = smin(d, (torsoField(x * FS, y * FS + FY - DROP, z * FS + LEAN) + .05) / FS, .12);     // chest and shoulders, just inside the shirt
  }
  return d;
}
/* sideburns run from the temple to the middle of the ear, narrowing as they go: [height, depth, half-width] */
const BURN = [[.4, .16, .15], [.1, .1, .12], [-.12, .06, .1], [-.3, .03, .085], [-.46, .015, .075]];
const burnAt = y => { let i = 1; while (i < BURN.length - 1 && BURN[i][0] > y) i++; const a = BURN[i - 1], b = BURN[i], t = clamp((y - a[0]) / (b[0] - a[0]), 0, 1); return [lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; };
const side = (y, z) => { let x = 1.3; for (let i = 0; i < 80; i++) { const d = headField(x, y, z); if (d < .001) break; x -= d * .6; } return x; };
let head, tongue, throat, lowerTeeth;
const mouthOpen = { value: 0 }, SLIT = .005, gape = (u, round) => Math.max(0, 1 - u ** 2.2) ** round, sideAt = (ax, y) => g2(ax - .28, .13, y - MOUTH.y - .04, .13);
/* Mouth poses, after an animator's lip-sync chart. jaw: how far it drops; up / low: how far each lip lifts off the teeth; wide / lift: where the corners go; round: how full the ends of the opening are. */
const POSES = [
  { jaw: .1, up: .026, low: .002, wide: -.03, lift: -.026, push: .004, round: .5 },         // ah: jaw down, corners at ease
  { jaw: .096, up: .04, low: .006, wide: -.006, lift: .006, push: 0, round: .5 },             // ai: upper lip lifts off the teeth, corners rise
  { jaw: .02, up: .03, low: .016, wide: .022, lift: .006, push: -.004, round: .42 }];        // ee: teeth nearly together, mouth drawn wide
/* The word on a timeline: [seconds, ah, ai, ee]. A breath for the h, the jaw falls for the a, then glides up into the i. */
const HAI = [[0, 0, 0, 0], [.07, .22, 0, 0], [.21, .92, .06, 0], [.29, .78, .24, 0], [.41, .06, .96, 0], [.5, 0, .7, .3], [.62, 0, .08, .92], [.76, 0, 0, .9], [1.02, 0, 0, 0]];
const speak = t => { if (t < 0 || t >= HAI[HAI.length - 1][0]) return [0, 0, 0]; let i = 1; while (HAI[i][0] < t) i++; const a = HAI[i - 1], b = HAI[i], k = ss(a[0], b[0], t); return [1, 2, 3].map(j => lerp(a[j], b[j], k)); };
const SKIN = col('#c8987c'), WARM = col('#d2705a'), HAIR = col('#352a25'), LIP = col('#b5604e');
const front = (x, y, lift = 0) => { let z = 1.5; for (let i = 0; i < 60; i++) { const d = headField(x, y, z); if (d < .0008) break; z -= d * .7; if (z < -.5) break; } return V(x, y, z + lift); };
{
  const geo = made('head');
  const headMat = skinMat.clone(); headMat.side = THREE.DoubleSide; headMat.shadowSide = THREE.FrontSide; headMat.customProgramCacheKey = () => 'head'; headMat.onBeforeCompile = q => { skinMat.onBeforeCompile(q); q.uniforms.uOpen = mouthOpen; q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 part; varying vec2 vPart;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = part;');
    q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPart; uniform float uOpen;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (uOpen > .01 && abs(vPart.x) < 1.5 * smoothstep(0., .12, uOpen) * smoothstep(1.02, .92, vPart.y)) discard;').replace('#include <color_fragment>', `#include <color_fragment>
      { float a = abs(vPart.x), k = min(uOpen * 1.6, 1.) * smoothstep(1.12, .8, vPart.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.50, .155, .115), k * .46 * smoothstep(vPart.x > 0. ? 9.5 : 12., 3.5, a)); diffuseColor.rgb *= mix(1., .6, k * (1. - smoothstep(1.4, 3., a))); }`); };
  const m = new THREE.SkinnedMesh(geo, headMat); head = m; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; body.add(m); body.updateMatrixWorld(true); m.bind(new THREE.Skeleton([root, headBone]));
}

/* ───────────── tapered tubes and merging ───────────── */
function tube(curve, seg, radial, radius, up) {
  const geo = new THREE.TubeGeometry(curve, seg, 1, radial), p = geo.attributes.position, n = geo.attributes.normal, along = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, c = curve.getPointAt(t), T = curve.getTangentAt(t), u = up(c, t), O = u.clone().addScaledVector(T, -u.dot(T)).normalize(), B = V().crossVectors(T, O), [w, h] = radius(t);
    for (let j = 0; j <= radial; j++) {
      const a = (j % radial) / radial * Math.PI * 2, k = i * (radial + 1) + j, q = c.clone().addScaledVector(B, Math.cos(a) * w).addScaledVector(O, Math.sin(a) * h), m = B.clone().multiplyScalar(Math.cos(a) * h).addScaledVector(O, Math.sin(a) * w).normalize();
      p.setXYZ(k, q.x, q.y, q.z); n.setXYZ(k, m.x, m.y, m.z); along.push(T.x, T.y, T.z);
    }
  }
  geo.setAttribute('along', new THREE.Float32BufferAttribute(along, 3)); return geo;
}
function merge(list) {
  const names = ['position', 'normal', 'uv', 'along', 'look'], out = new THREE.BufferGeometry(); let nv = 0, ni = 0;
  for (const g of list) { nv += g.attributes.position.count; ni += g.index.count; }
  for (const k of names) { const size = k === 'uv' || k === 'look' ? 2 : 3, a = new Float32Array(nv * size); let o = 0; for (const g of list) { if (g.attributes[k]) a.set(g.attributes[k].array, o); o += g.attributes.position.count * size; } out.setAttribute(k, new THREE.BufferAttribute(a, size)); }
  const I = new Uint32Array(ni); let v = 0, q = 0; for (const g of list) { const ix = g.index.array; for (let i = 0; i < ix.length; i++) I[q + i] = ix[i] + v; v += g.attributes.position.count; q += ix.length; }
  out.setIndex(new THREE.BufferAttribute(I, 1)); return out;
}
const line = (pts, r, mat, parent, up = () => V(0, .2, 1), seg = 40, closed = false) => add(tube(new THREE.CatmullRomCurve3(pts, closed), seg, 10, typeof r === 'function' ? r : () => [r, r], up), mat, parent);

/* ───────────── eyes ───────────── */
await say('Painting the eyes…');
const irisMap = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), M = 256;
  const base = g.createRadialGradient(M, M, 60, M, M, 250); base.addColorStop(0, '#3f2415'); base.addColorStop(.45, '#573119'); base.addColorStop(.8, '#331b0f'); base.addColorStop(1, '#1c0f0a'); g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 420; i++) { const a = rnd(0, Math.PI * 2), r0 = rnd(108, 138), r1 = rnd(150, 238), w = rnd(-.05, .05); g.strokeStyle = i % 3 ? `rgba(170,104,56,${rnd(.06, .26)})` : `rgba(28,14,8,${rnd(.12, .4)})`; g.lineWidth = rnd(.8, 2.6); g.beginPath(); g.moveTo(M + Math.cos(a) * r0, M + Math.sin(a) * r0); g.quadraticCurveTo(M + Math.cos(a + w) * (r0 + r1) / 2, M + Math.sin(a + w) * (r0 + r1) / 2, M + Math.cos(a) * r1, M + Math.sin(a) * r1); g.stroke(); }
  const glow = g.createRadialGradient(M, 400, 10, M, 380, 190); glow.addColorStop(0, 'rgba(214,138,74,.42)'); glow.addColorStop(1, 'rgba(236,166,96,0)'); g.fillStyle = glow; g.fillRect(0, 0, 512, 512);      // light pooling at the bottom
  const lid = g.createLinearGradient(0, 0, 0, 260); lid.addColorStop(0, 'rgba(10,5,3,.75)'); lid.addColorStop(1, 'rgba(10,5,3,0)'); g.fillStyle = lid; g.fillRect(0, 0, 512, 260);
  const ring = g.createRadialGradient(M, M, 205, M, M, 256); ring.addColorStop(0, 'rgba(14,7,5,0)'); ring.addColorStop(.75, 'rgba(14,7,5,.9)'); ring.addColorStop(1, '#0e0705'); g.fillStyle = ring; g.fillRect(0, 0, 512, 512);
  const pupil = g.createRadialGradient(M, M, 112, M, M, 132); pupil.addColorStop(0, '#050303'); pupil.addColorStop(1, 'rgba(5,3,3,0)'); g.fillStyle = pupil; g.beginPath(); g.arc(M, M, 132, 0, 7); g.fill(); g.fillStyle = '#050303'; g.beginPath(); g.arc(M, M, 114, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
})();
/* Each eye lies in the surface of the face, so it never sticks out. A slim upper lid rests on its edge and closes over it. */
const almond = (s, a, k) => { const sn = Math.sin(a), cs = Math.cos(a); return [cs * k * EYE.w, k * EYE.h * (Math.sign(sn) * Math.abs(sn) ** 1.22 * (sn > 0 ? .74 : .8) + s * cs * .12)]; };
const shutLine = su => EYE.y + EYE.h * (.12 * su - .66 * Math.max(0, 1 - su * su) ** .6);      // closed, the lid meets the lower rim
const surfaceNormal = p => { const e = .01, x = p.x, y = p.y, z = p.z; return V(headField(x + e, y, z) - headField(x - e, y, z), headField(x, y + e, z) - headField(x, y - e, z), headField(x, y, z + e) - headField(x, y, z - e)).normalize(); };
eyeCut = false;
const eyes = [-1, 1].map(s => {
  const RINGS = 14, SEG = 72, pos = [], nor = [], flat = [], rims = [], fold = [], idx = [];
  for (let i = 0; i <= RINGS; i++) for (let j = 0; j <= SEG; j++) {
    const k = i / RINGS, a = j / SEG * Math.PI * 2, [dx, dy] = almond(s, a, k), x = s * EYE.x + dx;
    const p = front(x, EYE.y + dy, -.0085 + .014 * (1 - k * k)), n = surfaceNormal(p).add(V(dx * .7, dy * .7, 0)).normalize();
    const u = dx / EYE.w, q = front(x, shutLine(u * s) + Math.sin(a) * k * .0095 * (1 - .5 * u * u), .005);
    pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); flat.push(dx, dy); rims.push(k); fold.push(q.x, q.y, q.z);
    if (i < RINGS && j < SEG) { const b = i * (SEG + 1) + j, c = b + SEG + 1; idx.push(b, c, c + 1, b, c + 1, b + 1); }
  }
  const geo = new THREE.BufferGeometry(); geo.setIndex(idx);
  for (const [name, a, size] of [['position', pos, 3], ['normal', nor, 3], ['flatPos', flat, 2], ['rimPos', rims, 1], ['fold', fold, 3]]) geo.setAttribute(name, new THREE.Float32BufferAttribute(a, size));
  const u = { uLook: { value: new THREE.Vector2() }, uShut: { value: 0 }, uJoy: { value: 0 }, uIris: { value: irisMap } };
  const mat = new THREE.MeshPhysicalMaterial({ roughness: .5, clearcoat: .18, clearcoatRoughness: .1, envMapIntensity: .7 });
  mat.onBeforeCompile = p => {
    Object.assign(p.uniforms, u);
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 flatPos; attribute float rimPos; attribute vec3 fold; uniform float uShut; varying vec2 vE; varying float vRim;')
      .replace('#include <begin_vertex>', 'vec3 transformed = mix(position, fold, uShut); transformed.z += .05 * uShut * (1. - uShut); vE = flatPos; vRim = rimPos;');
    p.fragmentShader = p.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 uLook; uniform float uShut, uJoy; uniform sampler2D uIris; varying vec2 vE; varying float vRim;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float px = fwidth(vE.x) + fwidth(vE.y), rim = vRim;
        vec3 white = vec3(1., .94, .88) * mix(1., .9, smoothstep(.8, 1., rim)) * mix(vec3(1.), vec3(.66, .56, .52), smoothstep(.05, .16, vE.y) * .5);
        vec2 q = (vE - uLook) / ${EYE.iris}; float qr = length(q); q *= mix(1., .8, uJoy * (1. - smoothstep(.45, .95, qr)));
        vec3 eyeCol = mix(white, texture2D(uIris, q * .5 + .5).rgb * vec3(.6, .52, .5), 1. - smoothstep(1. - px * 5., 1., length(q)));
        float closed = smoothstep(.6, .95, uShut);
        diffuseColor.rgb = mix(eyeCol, vec3(.035, .015, .01), closed);`)
      .replace('#include <opaque_fragment>', `
        float g1 = 1. - smoothstep(.031 + .007 * uJoy - px, .031 + .007 * uJoy + px * .4, length(vE - uLook * .7 - vec2(-.046, .046))), g2 = 1. - smoothstep(.014 + .006 * uJoy - px, .014 + .006 * uJoy + px * .4, length(vE - uLook * .7 - vec2(.05, -.06)));
        outgoingLight = mix(outgoingLight, vec3(1.5, 1.45, 1.38), (g1 * .96 + g2 * .4) * (1. - closed));
        #include <opaque_fragment>`);
  };
  add(geo, mat, face, false);
  // the lid: a narrow soft fold; its lower edge travels down to the closed line
  const OFF = [-.002, -.006, .004, .018, .032, .046, .06], UP = [-.012, -.009, -.008, -.008, -.008, -.008, -.009], N = 48, R = OFF.length, rest = [], down = [], tri = [], tone = [], c = SKIN.clone().lerp(WARM, .02).multiplyScalar(.985);
  for (let i = 0; i < R; i++) for (let j = 0; j <= N; j++) {
    const a = lerp(-.04, Math.PI + .04, j / N), [dx, dy] = almond(s, a, 1), g = .12 + .88 * Math.max(0, Math.sin(a)) ** .6, x = s * EYE.x + dx * (1 + .1 * i / R), f = i / (R - 1), u = dx / EYE.w;
    const p = front(x, EYE.y + dy + OFF[i] * g, UP[i] * (.35 + .65 * g)), q = front(x, lerp(shutLine(u * s) + .003, EYE.y + dy + OFF[i] * g, f), i === 0 ? .003 : i === R - 1 ? -.005 : .0035 + .003 * Math.sin(Math.PI * f));
    rest.push(p.x, p.y, p.z); down.push(q.x, q.y, q.z); tone.push(c.r, c.g, c.b);
    if (i < R - 1 && j < N) { const b = i * (N + 1) + j, d = b + N + 1; tri.push(b, b + 1, d + 1, b, d + 1, d); }
  }
  const lidGeo = new THREE.BufferGeometry(); lidGeo.setIndex(tri); lidGeo.setAttribute('position', new THREE.Float32BufferAttribute(rest, 3)); lidGeo.setAttribute('color', new THREE.Float32BufferAttribute(tone, 3)); lidGeo.computeVertexNormals();
  let mz = 0; for (let i = 2; i < lidGeo.attributes.normal.array.length; i += 3) mz += lidGeo.attributes.normal.array[i];
  if (mz < 0) { for (let i = 0; i < tri.length; i += 3) [tri[i + 1], tri[i + 2]] = [tri[i + 2], tri[i + 1]]; lidGeo.setIndex(tri); lidGeo.computeVertexNormals(); }
  add(lidGeo, skinMat, face, false).frustumCulled = false;
  let was = 0; const close = k => { if (k === was) return; was = k; const p = lidGeo.attributes.position.array, z = .05 * k * (1 - k); for (let i = 0; i < p.length; i++) p[i] = lerp(rest[i], down[i], k) + (i % 3 === 2 ? z : 0); lidGeo.attributes.position.needsUpdate = true; lidGeo.computeVertexNormals(); };
  return { s, u, close };
});
eyeCut = true;

/* ───────────── inside the mouth ───────────── */
{
  const line = x => { const u = Math.abs(x) / MOUTH.w; return MOUTH.y + .056 * u ** 2.2; }, F = a => new THREE.Float32BufferAttribute(a, 3);
  { // the hollow behind the lips; it takes each pose with them
    const NQ = 44, NT = 14, at = [], move = POSES.map(() => []), tint = [], tri = [], c = new THREE.Color();
    for (let i = 0; i <= NQ; i++) for (let j = 0; j <= NT; j++) {
      const q = (i / NQ * 2 - 1) * 1.05, t = j / NT, x = q * MOUTH.w, ax = Math.abs(x), y0 = line(x), rim = Math.sin(Math.PI * t), side = sideAt(ax, y0), sg = Math.sign(x), D = rim ** .7 * gape(Math.min(1, Math.abs(q)), .5);
      at.push(x, lerp(y0 - .026, y0 + .024, t), front(x, y0).z - .007 - .03 * rim); c.set('#7d3a34').lerp(col('#220a0b'), Math.min(1, D * 1.3)); tint.push(c.r, c.g, c.b);
      POSES.forEach((k, m) => { const A = gape(Math.min(1, Math.abs(q)), k.round); move[m].push(sg * k.wide * side, lerp(-(k.jaw + k.low) * A, k.up * A, t) + k.lift * side, -.025 * A * (1 - rim) - .27 * rim ** .7 * A); });
      if (i < NQ && j < NT) { const a = i * (NT + 1) + j, k = a + NT + 1; tri.push(a, k, k + 1, a, k + 1, a + 1); }
    }
    const h = new THREE.BufferGeometry(); h.setAttribute('position', F(at)); h.setAttribute('color', F(tint)); h.setIndex(tri); h.computeVertexNormals(); h.morphAttributes.position = move.map(F); h.morphTargetsRelative = true;
    throat = add(h, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), face, false); throat.receiveShadow = false; throat.frustumCulled = false;
  }
  /* Two rows of teeth on a gentle arch: small rounded shapes with soft gaps, widest in the middle. */
  const enamel = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .38, clearcoat: .25, clearcoatRoughness: .3, side: THREE.DoubleSide }), bite = MOUTH.y + .006, reach = MOUTH.w * .84;
  const row = (upper, sizes) => {
    const edges = [0]; for (const w of sizes) edges.push(edges[edges.length - 1] + w); const total = edges[edges.length - 1], NX = 160, NY = 14, pos = [], tone = [], idx = [];
    for (let i = 0; i <= NX; i++) for (let j = 0; j <= NY; j++) {
      const q = i / NX * 2 - 1, d = Math.abs(q) * total; let k = 0; while (k < sizes.length - 1 && d > edges[k + 1]) k++; const g = clamp((d - edges[k]) / sizes[k], 0, 1), belly = Math.sin(Math.PI * g) ** .45, t = j / NY, x = q * reach, tip = (upper ? 1 : -1) * ((1 - belly) * .005 + .012 * q * q), rootward = upper ? 1 : -1, cheek = .016 * Math.abs(q) ** 2.2;
      pos.push(x, bite + cheek + tip + rootward * (.0015 + t * .082), front(x, line(x) + .02).z - .046 - .075 * q ** 4 - .004 * (1 - belly) - (t < .22 ? .016 * (1 - Math.sqrt(1 - ((.22 - t) / .22) ** 2 * .96)) : 0) - (upper ? 0 : .012));
      const s = lerp(.86, 1, belly) * lerp(1, .74, q * q) * lerp(1, .82, t); const v = upper ? 1 : .56; tone.push(.80 * s * v, .745 * s * v, .67 * s * v);
      if (i < NX && j < NY) { const a = i * (NY + 1) + j, b = a + NY + 1; idx.push(a, a + 1, b + 1, a, b + 1, b); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', F(pos)); g.setAttribute('color', F(tone)); g.setIndex(idx); g.computeVertexNormals(); return add(g, enamel, face, false);
  };
  row(true, [1.25, 1.0, 1.05, .95, .9]); lowerTeeth = row(false, [.85, .9, 1, .95, .9]);
  tongue = add(new THREE.SphereGeometry(1, 36, 20), new THREE.MeshStandardMaterial({ color: '#9c4d47', roughness: .6 }), face, false); tongue.scale.set(.125, .034, .1); tongue.position.set(0, MOUTH.y, front(0, MOUTH.y - .02).z - .19);
}

/* ───────────── eyebrows: one smooth, tapered shape each ───────────── */
const browMat = new THREE.MeshStandardMaterial({ color: '#1d1613', roughness: .8 });
const brows = [-1, 1].map(s => {
  const ln = new THREE.CatmullRomCurve3([[.12, .306], [.25, .352], [.39, .37], [.52, .336], [.63, .258]].map(([x, y]) => front(s * x, y, .002)));
  const geo = tube(ln, 56, 20, t => { const k = Math.sqrt(clamp(1 - ((.09 - Math.min(t, .09)) / .09) ** 2, 0, 1)) * (1 - .9 * ss(.35, 1, t)) * Math.sqrt(clamp((1 - t) / .03, 0, 1)); return [.054 * k + .0004, .022 * k + .0004]; }, c => V(c.x * .35, .05, 1).normalize());
  const b = new THREE.Group(); face.add(b); add(geo, browMat, b, false); return { s, b };
});

/* ───────────── hair ───────────── */
await say('Combing the hair…');
const hairMat = new THREE.MeshStandardMaterial({ color: '#352e2b', roughness: .62, envMapIntensity: .45, side: THREE.DoubleSide });
const sway = { uSway: { value: V() }, uTime: { value: 0 } };
hairMat.onBeforeCompile = p => {
  Object.assign(p.uniforms, sway);
  p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 along; attribute vec2 look; uniform vec3 uSway; uniform float uTime; varying vec3 vT; varying vec2 vH, vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT = normalMatrix * along; vH = uv; vL = look; { float f = uv.x * uv.x; transformed += (uSway * (.75 + .25 * sin(look.x)) + vec3(.007, .004, .004) * sin(uTime * 1.3 + look.x)) * f; }');
  p.fragmentShader = p.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vT; varying vec2 vH, vL; float hTuck, hGroove;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      { float a = vH.y * 6.28318, soft = 1. - smoothstep(.012, .06, fwidth(sin(a)));
        vec3 ph = vec3(4., 11., 37.) * a + vL.x * vec3(1., 2.3, 4.1) + vec3(.9, 1.5, 2.2) * sin(vH.x * 5. + vL.x);
        hGroove = dot(vec3(.4, .36, .2) * vec3(1., soft, soft * soft), sin(ph));
        hTuck = smoothstep(-.35, .8, sin(a)) * smoothstep(-.03, .22, vH.x);
        diffuseColor.rgb *= mix(.4, 1., hTuck) * mix(.84, 1.05, smoothstep(-.7, .6, hGroove)) * vL.y; }`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float a = vH.y * 6.28318, soft = 1. - smoothstep(.012, .06, fwidth(sin(a)));
        vec3 ph = vec3(4., 11., 37.) * a + vL.x * vec3(1., 2.3, 4.1) + vec3(.9, 1.5, 2.2) * sin(vH.x * 5. + vL.x);
        vec3 bb = normalize(cross(normal, normalize(vT)));
        normal = normalize(normal + bb * dot(vec3(.26, .22, .1) * vec3(1., soft, soft * soft), cos(ph)) * .42); }`)
    .replace('#include <opaque_fragment>', `
      { vec3 T = normalize(normalize(vT) + normal * hGroove * .12), E = normalize(vViewPosition);          // bands of light running across the strands
        vec3 H1 = normalize(${KEYDIR} + E), H2 = normalize(vec3(.62, .5, -.35) + E);
        float t1 = dot(T, H1), t2 = dot(T, H2), s1 = pow(max(0., 1. - t1 * t1), 22.), s2 = pow(max(0., 1. - t2 * t2), 14.);
        float lit = smoothstep(-.1, .6, dot(normal, ${KEYDIR})), glow = hTuck * (.45 + .55 * smoothstep(-.3, .7, hGroove)) * vL.y;
        outgoingLight += (vec3(.105, .084, .072) * s1 * lit + vec3(.05, .062, .085) * s2 * pow(1. - max(dot(normal, E), 0.), 1.5)) * glow; }
      #include <opaque_fragment>`);
};
const scalpMat = new THREE.MeshStandardMaterial({ color: '#1d1817', roughness: .95 }), hairList = [];
const weld = geo => { // smooth normals across the tube seam
  geo.computeVertexNormals(); const p = geo.attributes.position, n = geo.attributes.normal, map = new Map(), key = i => Math.round(p.getX(i) * 8e3) + ',' + Math.round(p.getY(i) * 8e3) + ',' + Math.round(p.getZ(i) * 8e3);
  for (let i = 0; i < p.count; i++) { const k = key(i); if (!map.has(k)) map.set(k, V()); map.get(k).add(V().fromBufferAttribute(n, i)); }
  for (const s of map.values()) s.normalize(); for (let i = 0; i < p.count; i++) { const s = map.get(key(i)); n.setXYZ(i, s.x, s.y, s.z); } return geo;
};
const dir = (az, el) => V(Math.sin(rad(az)) * Math.cos(rad(el)), Math.sin(rad(el)), Math.cos(rad(az)) * Math.cos(rad(el)));
/* the skull the hair grows from */
const scalp = d => { const r = 1 / Math.hypot(d.x / .83, d.y / 1.0, d.z / 1.0); return V(d.x * r, .17 + d.y * r * (d.y > 0 ? .98 : 1.12), -.09 + d.z * r); };
{
  const ln = [[0, 38], [30, 35], [50, 24], [66, 2], [78, -14], [92, 3], [106, 0], [120, -34], [150, -52], [180, -56]];
  const hairline = az => { let i = 1; while (i < ln.length - 1 && ln[i][0] < az) i++; const [a, b] = [ln[i - 1], ln[i]]; return lerp(a[1], b[1], ss(a[0], b[0], az)); };
  const geo = new THREE.SphereGeometry(1, 120, 90), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const d = V().fromBufferAttribute(p, i).normalize(), el = Math.asin(clamp(d.y, -1, 1)) * 57.2958, q = scalp(d).addScaledVector(d, lerp(-.14, .045, ss(-3, 6, el - hairline(Math.abs(Math.atan2(d.x, d.z)) * 57.2958)))); p.setXYZ(i, q.x, q.y, q.z); }
  geo.computeVertexNormals(); add(geo, scalpMat, skull);
}
let lockNo = 0;
const finish = (geo, dirs, shade = 1) => { const n = geo.attributes.position.count, look = new Float32Array(n * 2), s = (lockNo++ * 2.399) % 6.283, k = shade * rnd(.86, 1.12); for (let i = 0; i < n; i++) { look[i * 2] = s; look[i * 2 + 1] = k; } geo.setAttribute('along', new THREE.BufferAttribute(dirs, 3)); geo.setAttribute('look', new THREE.BufferAttribute(look, 2)); hairList.push(geo); };
function lock(stops, { w = .2, th = .12, base = .17, bulge = .1, flick = 0 } = {}) {
  const path = new THREE.CatmullRomCurve3(stops.map(([a, e]) => dir(a, e))), pts = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10, d = path.getPoint(t).normalize(); pts.push(scalp(d).addScaledVector(d, base + bulge * Math.sin(Math.PI * t ** .8) + flick * t ** 3)); }
  const g = tube(new THREE.CatmullRomCurve3(pts), 30, 18, t => { const k = lerp(.35, 1, ss(0, .35, t)) * Math.max(1 - t ** 2.2, 0) ** .85 + .004; return [w * k, th * k ** .85]; }, c => V(c.x, c.y - .1, c.z).normalize());
  finish(g, g.attributes.along.array);
}
/* The overall hair shape: a smooth, full dome that tucks in toward the nape. */
function hull(d) {
  const r = 1 / Math.hypot(d.x / .95, d.y / (d.y > 0 ? 1.27 : 1.13), d.z / (d.z > 0 ? 1.035 : 1.11)), p = d.clone().multiplyScalar(r);
  const k = 1 - .22 * ss(.05, -.95, p.y) * ss(.2, -.4, p.z); p.x *= k; p.z *= k; return p;
}
/* A wide lock laid on that dome. It bends with the shape in both directions, so neighbours overlap into one smooth mass.
   w is the half-width as an angle, th the thickness, base how high it rides, flick how far the tip lifts off. */
function wideLock(stops, { w = .25, th = .135, base = 0, flick = 0, ease = 4, tip = 2.2, root = .45, wave = .05, curl = .06, sink = 0 } = {}) { return;
  const rough = new THREE.CatmullRomCurve3(stops.map(([a, e]) => dir(a, e))), at = t => rough.getPoint(t).normalize(), turnUp = rnd(.5, 1.25), phase = rnd(-.5, .5), pts = [];
  for (let i = 0; i <= 14; i++) {                          // a loose S along its length, ending in a soft hook that turns up and out
    const t = i / 14, d = at(t), T = at(Math.min(1, t + .02)).sub(at(Math.max(0, t - .02))).normalize(), B = V().crossVectors(T, d).normalize(), up = clamp(B.y * 2.5, -1, 1);
    pts.push(d.addScaledVector(B, up * (-wave * Math.sin(t * 4.4 + phase) * ss(0, .35, t) + curl * turnUp * t ** 3.2)).normalize());
  }
  const path = new THREE.CatmullRomCurve3(pts), SEG = 40, RAD = 26;
  const mid = t => path.getPoint(t).normalize(), geo = new THREE.TubeGeometry(path, SEG, 1, RAD), p = geo.attributes.position, n = p.count, dirs = new Float32Array(n * 3);
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG, d = mid(t), T = mid(Math.min(1, t + .01)).sub(mid(Math.max(0, t - .01))).normalize(), B = V().crossVectors(T, d).normalize();
    const k = lerp(root, 1, ss(0, .38, t)) * Math.max(1 - t ** (tip + .25), 0) ** .74 * (1 + .1 * Math.sin(Math.PI * t)) + .003, h = .82 * th * lerp(.35, 1, ss(0, .3, t)) * Math.sqrt(ss(-.002, .07, t)) * Math.max(1 - t ** 3, 0) ** .6 + .003, lift = base * .65 + flick * .8 * t ** ease - sink * .75 * (1 - ss(0, .42, t));
    const along = hull(mid(Math.min(1, t + .02))).sub(hull(mid(Math.max(0, t - .02)))).normalize();
    for (let j = 0; j <= RAD; j++) {
      const a = (j % RAD) / RAD * Math.PI * 2, q = d.clone().addScaledVector(B, Math.cos(a) * w * k).normalize(), o = hull(q).addScaledVector(q, lift + h * Math.sin(a)), m = i * (RAD + 1) + j;
      p.setXYZ(m, o.x, o.y, o.z); along.toArray(dirs, m * 3);
    }
  }
  weld(geo); finish(geo, dirs);
}
const PARTING = -7;                                        // just off centre, on his right
/* nape: pointed locks closing to a V, tucked behind the ears */
for (const s of [-1, 1]) {
  wideLock([[s * 112, 26], [s * 117, 4], [s * 121, -16], [s * 127, -33]], { w: .15, base: -.05, tip: 1.7 });
  wideLock([[s * 124, 28], [s * 129, 0], [s * 133, -21], [s * 139, -39]], { w: .17, base: -.01, tip: 1.7 });
  wideLock([[s * 140, 28], [s * 144, -4], [s * 147, -26], [s * 152, -44]], { w: .17, base: .02, tip: 1.7 });
  wideLock([[s * 156, 28], [s * 159, -6], [s * 162, -29], [s * 166, -48]], { w: .16, base: .04, tip: 1.7 });
}
wideLock([[180, 26], [180, -6], [180, -30], [180, -50]], { w: .17, base: .06, tip: 1.5 });
/* back: long smooth locks from the crown, their points stepping down to the middle */
for (const s of [-1, 1]) {
  wideLock([[s * 96, 84], [s * 114, 60], [s * 120, 28], [s * 130, 2], [s * 143, -17]], { w: .21, base: .035, tip: 1.6 });
  wideLock([[s * 112, 84], [s * 131, 58], [s * 136, 24], [s * 145, -5], [s * 158, -27]], { w: .21, base: .07, tip: 1.6 });
  wideLock([[s * 134, 84], [s * 149, 57], [s * 153, 21], [s * 161, -8], [s * 172, -33]], { w: .2, base: .055, tip: 1.6 });
  wideLock([[s * 156, 84], [s * 165, 56], [s * 167, 22], [s * 171, -4], [s * 178, -24]], { w: .19, base: .08, tip: 1.6 });
}
wideLock([[180, 86], [180, 58], [180, 26], [181, -1], [184, -17]], { w: .19, base: .1, tip: 1.6 });
/* a soft ridge under the parting, so no gap shows from above */
wideLock([[PARTING, 60], [PARTING, 80], [180 + PARTING, 78], [180, 60]], { w: .15, th: .06, base: .045, root: .6 });
/* sides: long locks combed back over the ear to points behind it, with small flicks breaking the outline */
for (const s of [-1, 1]) {
  const P = a => PARTING + s * a;
  wideLock([[s * 88, 30], [s * 100, 14], [s * 112, 3], [s * 125, -10]], { w: .15, base: .0, tip: 1.6 });
  wideLock([[P(24), 86], [P(90), 68], [s * 105, 42], [s * 119, 16], [s * 136, -6]], { w: .22, base: .05, tip: 1.6 });
  wideLock([[s * 72, 28], [s * 86, 15], [s * 98, 5], [s * 110, -3 + s * 2]], { w: .13, base: .02, flick: s > 0 ? .13 : .08, tip: 1.6, curl: .04 });
  wideLock([[s * 62, 20], [s * 74, 9], [s * 84, 1], [s * 93, -4 - s * 2]], { w: .11, base: .02, flick: s > 0 ? .09 : .15, tip: 1.6, curl: .03 });
  wideLock([[P(12), 82], [P(72), 69], [s * 92, 46], [s * 107, 23], [s * 125, 5]], { w: .22, base: .075, flick: .04, tip: 1.6 });
}
/* fringe, his right: falls in a clean curve to the temple */
wideLock([[-8, 53], [-22, 41], [-42, 21], [-57, 3], [-66, -9]], { w: .16, base: .0, curl: -.04 });
wideLock([[-8, 58], [-27, 48], [-51, 28], [-66, 8], [-78, -3]], { w: .18, base: .04, curl: -.04, flick: .05, tip: 1.7 });
wideLock([[-8, 66], [-38, 57], [-64, 36], [-79, 14], [-93, 1]], { w: .2, base: .03, curl: -.04, flick: .12, tip: 1.7 });
wideLock([[-8, 75], [-52, 66], [-79, 44], [-94, 21], [-111, 7]], { w: .21, base: .07, flick: .06, tip: 1.7 });
/* fringe, his left: the big sweep across the forehead */
wideLock([[-6, 53], [2, 38], [13, 24], [26, 14], [35, 6]], { w: .125, base: -.01, tip: 1.5, curl: -.05 });
wideLock([[-6, 57], [6, 43], [24, 26], [41, 12], [52, 0]], { w: .16, base: .025, tip: 1.5, curl: -.05 });
wideLock([[-6, 62], [15, 51], [38, 33], [57, 14], [69, -3]], { w: .18, base: .05, tip: 1.5, flick: .04, curl: -.04 });
wideLock([[-6, 70], [28, 61], [56, 41], [75, 19], [88, 0]], { w: .2, base: .07, tip: 1.5, flick: .08, curl: .02 });
wideLock([[-6, 79], [48, 69], [74, 48], [91, 25], [107, 7]], { w: .21, base: .06, flick: .07, tip: 1.6, curl: .05 });

/* tousle: a few loose locks lifting off the smooth cut, uneven from side to side */
const loose = (stops, w, flick, base = .09, curl = .1) => wideLock(stops, { w: w * 1.12, th: .1, base, flick: flick * .8, ease: 2.6, tip: 1.7, wave: .06, curl, sink: .13 });
// strays breaking up the fringe
loose([[-6, 60], [7, 45], [20, 28], [28, 13]], .075, .06, .1, -.07);
loose([[-6, 68], [20, 55], [42, 34], [54, 11]], .1, .08, .13, -.06);
loose([[-6, 72], [32, 60], [60, 38], [76, 13]], .11, .1, .14, .06);
loose([[-8, 62], [-24, 49], [-40, 28], [-47, 10]], .085, .07, .1, -.06);
loose([[-8, 70], [-40, 58], [-62, 35], [-72, 12]], .1, .1, .13, .05);
// crown: soft locks that rise a little, then fall with the rest
loose([[-14, 66], [-46, 70], [-78, 56], [-92, 38]], .16, .16);
loose([[8, 68], [44, 69], [74, 54], [88, 35]], .16, .15, .1);
loose([[30, 80], [92, 76], [112, 56], [122, 36]], .17, .13);
loose([[-40, 80], [-100, 74], [-122, 52], [-131, 30]], .17, .13);
loose([[-120, 84], [-50, 76], [-40, 62], [-46, 46]], .12, .07, .085, -.03);
loose([[120, 84], [44, 74], [36, 60], [48, 42]], .12, .08, .085, .03);
wideLock([[24, 62], [44, 42], [60, 24], [72, 5]], { w: .17, base: -.05, tip: 1.6, curl: 0 });      // fills in behind the fringe
// sides, at different heights left and right
loose([[-46, 50], [-72, 38], [-92, 22], [-106, 8]], .15, .16, .09);
loose([[44, 48], [70, 37], [90, 22], [104, 10]], .15, .17, .09);
loose([[70, 58], [94, 44], [110, 25], [122, 8]], .16, .13, .11);
loose([[-78, 56], [-102, 40], [-117, 18], [-128, 0]], .16, .13, .11);
// back: everything falls from the crown toward the nape, in two staggered layers
loose([[150, 80], [150, 56], [153, 30], [158, 10]], .18, .1, .11);
loose([[-160, 78], [-166, 52], [-169, 26], [-172, 4]], .18, .1, .12);
loose([[132, 58], [138, 32], [144, 8], [152, -12]], .17, .11, .11);
loose([[-134, 56], [-140, 30], [-147, 6], [-155, -14]], .17, .11, .11);
loose([[172, 48], [173, 22], [175, 0], [178, -20]], .16, .1, .13);
loose([[-112, 40], [-122, 16], [-131, -5], [-140, -22]], .15, .1, .1);
loose([[112, 38], [122, 14], [131, -7], [140, -24]], .15, .1, .1);
// nape: soft points that flip out
for (const [a, b, e] of [[122, 116, -33], [-126, -120, -35], [146, 141, -46], [-150, -146, -45], [170, 168, -50], [-170, -174, -49]]) loose([[a, e + 36], [(a + b) / 2, e + 15], [b, e]], .09, .13, .03);

// hair that would pass through an ear is tucked behind it
for (const g of hairList) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) {
  const sx = p.getX(i) < 0 ? -1 : 1, lx = Math.abs(p.getX(i)) / FS - EAR.x, q0 = (p.getY(i) - FY) / FS - EAR.y, lz = p.getZ(i) / FS - EAR.z, a0 = lx * eSin - lz * eCos, n = lx * eCos + lz * eSin;
  const a = a0 * .975 - q0 * .22, q = q0 * .975 + a0 * .22, r = Math.hypot((a - .02) / .23, q / .27); if (r > 1.12 || n < -.075 || n > .1) continue;
  const back = (-.075 - n) * ss(1.12, .92, r); p.setXYZ(i, p.getX(i) + sx * back * eCos * FS, p.getY(i), p.getZ(i) + back * eSin * FS);
} }
add(made('hair'), hairMat, skull);

/* ───────────── t-shirt ───────────── */
await say('Pulling on the t-shirt…');
const ridge = v => 1 - Math.abs(Math.sin(v));                                                     // soft-topped, sharp-valleyed folds
/* Distance to a truly smooth, tapering curve: find the nearest stretch on a coarse polyline, then slide along the curve itself. */
const cord = stops => {
  const c = [0, 1, 2, 3].map(k => new THREE.CatmullRomCurve3(stops.map(q => V(q[k], 0, 0)), false, 'catmullrom', .5)), M = 160, T = []; for (let i = 0; i <= M; i++) T.push(c.map(q => q.getPoint(i / M).x));
  const at = (u, k) => { const f = clamp(u, 0, 1) * M, i = Math.min(M - 1, f | 0); return lerp(T[i][k], T[i + 1][k], f - i); }, C = 10, P = []; for (let i = 0; i <= C; i++) P.push([at(i / C, 0), at(i / C, 1), at(i / C, 2)]);
  return (x, y, z) => {
    let best = 1e9, u = 0;
    for (let i = 0; i < C; i++) { const a = P[i], b = P[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz), 0, 1), e = (x - a[0] - dx * t) ** 2 + (y - a[1] - dy * t) ** 2 + (z - a[2] - dz * t) ** 2; if (e < best) { best = e; u = (i + t) / C; } }
    if (best < .5) for (let n = 0; n < 3; n++) { const e = .02, dx = at(u + e, 0) - at(u - e, 0), dy = at(u + e, 1) - at(u - e, 1), dz = at(u + e, 2) - at(u - e, 2), w = (Math.min(1, u + e) - Math.max(0, u - e)); u = clamp(u + ((x - at(u, 0)) * dx + (y - at(u, 1)) * dy + (z - at(u, 2)) * dz) / (dx * dx + dy * dy + dz * dz) * w, 0, 1); }
    return Math.hypot(x - at(u, 0), y - at(u, 1), z - at(u, 2)) - at(u, 3);
  };
};
/* Both garments were cut as flat, oversized patterns and dropped onto this body in a cloth simulation, so every fold comes from weight and support. Here the settled fabric is unpacked. */
const GARMENTS = {"tee":{"n":26397,"t":52273,"lo":[-1.84375,-5.893239974975586,-1.1744400262832642],"sc":[6.555743e-05,6.461347e-05,3.793164e-05],"hems":[{"neck":0,"p":[[-0.2021,-5.6527,-0.806],[-0.2922,-5.6515,-0.7964],[-0.3828,-5.6531,-0.7956],[-0.4722,-5.6551,-0.7821],[-0.5602,-5.6575,-0.7605],[-0.65,-5.6612,-0.7488],[-0.7399,-5.6673,-0.7392],[-0.83,-5.6764,-0.736],[-0.9193,-5.6855,-0.7254],[-1.0016,-5.7001,-0.691],[-1.0767,-5.7222,-0.6455],[-1.1263,-5.7586,-0.58],[-1.1596,-5.7975,-0.5052],[-1.1928,-5.8326,-0.4285],[-1.2273,-5.8619,-0.35],[-1.2654,-5.8824,-0.2704],[-1.31,-5.8905,-0.1921],[-1.3537,-5.8841,-0.1131],[-1.3857,-5.8617,-0.0315],[-1.4062,-5.8294,0.0506],[-1.4218,-5.7935,0.1324],[-1.4346,-5.7552,0.2135],[-1.4451,-5.7145,0.2938],[-1.4537,-5.6708,0.3728],[-1.4586,-5.624,0.4502],[-1.4546,-5.5767,0.5274],[-1.4397,-5.5321,0.6049],[-1.4214,-5.4872,0.6815],[-1.4031,-5.4402,0.7568],[-1.3858,-5.3909,0.8309],[-1.3693,-5.3387,0.9032],[-1.3531,-5.2826,0.9724],[-1.3361,-5.2215,1.0372],[-1.3126,-5.1577,1.097],[-1.2691,-5.0986,1.1496],[-1.2007,-5.0574,1.1912],[-1.1176,-5.0376,1.2207],[-1.0305,-5.0265,1.2431],[-0.9427,-5.0158,1.2627],[-0.8545,-5.0012,1.278],[-0.7666,-4.9825,1.2893],[-0.6789,-4.9611,1.2984],[-0.5917,-4.9372,1.305],[-0.5045,-4.9128,1.3081],[-0.4164,-4.8919,1.3063],[-0.3271,-4.8782,1.299],[-0.2373,-4.8728,1.2879],[-0.1476,-4.8748,1.2751],[-0.0585,-4.8839,1.2615],[0.0296,-4.8994,1.2469],[0.1169,-4.9179,1.2308],[0.2038,-4.9361,1.2126],[0.2905,-4.9527,1.1918],[0.3769,-4.9673,1.1689],[0.4632,-4.9795,1.1439],[0.5494,-4.9899,1.1176],[0.6352,-5.0,1.0902],[0.7205,-5.0099,1.0612],[0.8053,-5.0218,1.0313],[0.8884,-5.0391,0.9996],[0.9688,-5.0619,0.9645],[1.0482,-5.086,0.928],[1.1262,-5.111,0.8893],[1.2001,-5.1405,0.8459],[1.2702,-5.1725,0.7982],[1.3393,-5.2035,0.7483],[1.4037,-5.238,0.6948],[1.4486,-5.2842,0.6317],[1.4655,-5.3377,0.5611],[1.4601,-5.3918,0.4886],[1.4481,-5.444,0.4155],[1.4354,-5.4937,0.3408],[1.4235,-5.5406,0.2641],[1.4127,-5.5841,0.1853],[1.4029,-5.6238,0.1044],[1.3935,-5.6579,0.021],[1.3811,-5.6857,-0.0644],[1.3598,-5.7068,-0.1499],[1.3304,-5.7218,-0.2342],[1.293,-5.7314,-0.3162],[1.2474,-5.735,-0.3944],[1.1971,-5.7328,-0.4698],[1.1467,-5.725,-0.5447],[1.0971,-5.7123,-0.6195],[1.0419,-5.6975,-0.6896],[0.9672,-5.686,-0.7381],[0.8784,-5.683,-0.7529],[0.7881,-5.6862,-0.7468],[0.6979,-5.6898,-0.7387],[0.6074,-5.6891,-0.7404],[0.518,-5.683,-0.7538],[0.4297,-5.6735,-0.7723],[0.3405,-5.6649,-0.7855],[0.2503,-5.6601,-0.7934],[0.1598,-5.6596,-0.7972],[0.0692,-5.6588,-0.8018],[-0.0212,-5.6567,-0.8083],[-0.1117,-5.6546,-0.8115]]},{"neck":0,"p":[[-1.4994,-3.947,-0.9618],[-1.5164,-3.8811,-1.0226],[-1.5424,-3.8148,-1.0794],[-1.5845,-3.7502,-1.1278],[-1.6431,-3.6903,-1.1627],[-1.7206,-3.6475,-1.1571],[-1.7579,-3.6484,-1.0823],[-1.6955,-3.6642,-1.0204],[-1.6412,-3.6817,-0.9518],[-1.6533,-3.6982,-0.8662],[-1.7186,-3.6998,-0.8031],[-1.7829,-3.7029,-0.7388],[-1.8271,-3.7154,-0.6606],[-1.8413,-3.738,-0.5737],[-1.8415,-3.7641,-0.4863],[-1.8291,-3.7902,-0.3998],[-1.8066,-3.8129,-0.3144],[-1.7841,-3.8318,-0.228],[-1.7613,-3.8487,-0.1413],[-1.7314,-3.8657,-0.0568],[-1.6931,-3.8859,0.0235],[-1.6459,-3.9118,0.097],[-1.5912,-3.9461,0.1614],[-1.5308,-3.9897,0.2137],[-1.4609,-4.0409,0.2399],[-1.3899,-4.084,0.2082],[-1.346,-4.1112,0.1341],[-1.3268,-4.133,0.0478],[-1.325,-4.1513,-0.0414],[-1.3298,-4.1627,-0.1318],[-1.335,-4.1693,-0.2227],[-1.3413,-4.1713,-0.3137],[-1.3486,-4.1684,-0.4046],[-1.3578,-4.1596,-0.495],[-1.3704,-4.145,-0.5841],[-1.3874,-4.125,-0.6715],[-1.4117,-4.0981,-0.7551],[-1.4437,-4.0614,-0.8321],[-1.4767,-4.0093,-0.8992]]},{"neck":0,"p":[[2.4269,-2.8125,-0.1497],[2.4352,-2.9033,-0.1629],[2.4423,-2.9942,-0.1753],[2.4479,-3.0855,-0.1862],[2.4512,-3.1771,-0.1944],[2.4513,-3.269,-0.1989],[2.4463,-3.3609,-0.1968],[2.4325,-3.4482,-0.1739],[2.4113,-3.5097,-0.1113],[2.3963,-3.5162,-0.0232],[2.3976,-3.4648,0.0517],[2.4089,-3.3876,0.1001],[2.4201,-3.3063,0.1419],[2.4301,-3.2247,0.1832],[2.4379,-3.1426,0.2242],[2.4429,-3.06,0.2645],[2.4465,-2.9772,0.3047],[2.4485,-2.8943,0.3447],[2.4482,-2.8111,0.3842],[2.4465,-2.7277,0.423],[2.4439,-2.643,0.4589],[2.4412,-2.5543,0.4828],[2.4392,-2.4627,0.4825],[2.4328,-2.3739,0.4598],[2.4158,-2.2883,0.4308],[2.3853,-2.2071,0.4002],[2.3402,-2.1346,0.3662],[2.2874,-2.0718,0.3247],[2.2309,-2.0272,0.2679],[2.1793,-2.0087,0.1952],[2.152,-2.031,0.1125],[2.1644,-2.0858,0.0407],[2.2003,-2.1491,-0.0152],[2.2491,-2.2156,-0.0555],[2.3019,-2.2872,-0.0788],[2.3481,-2.3657,-0.0908],[2.3811,-2.4511,-0.0994],[2.3991,-2.5406,-0.1099],[2.4095,-2.6312,-0.1226],[2.4183,-2.7219,-0.1361]]},{"neck":1,"p":[[-0.1419,-1.7628,-0.6113],[-0.0516,-1.7648,-0.6305],[0.0407,-1.7647,-0.6325],[0.1312,-1.7615,-0.6147],[0.2169,-1.7518,-0.5817],[0.2956,-1.734,-0.5368],[0.3613,-1.7098,-0.4766],[0.4164,-1.6868,-0.406],[0.4597,-1.6695,-0.3262],[0.485,-1.6625,-0.2378],[0.4941,-1.6665,-0.146],[0.4871,-1.6833,-0.0555],[0.4618,-1.7108,0.0289],[0.423,-1.7449,0.1055],[0.3698,-1.7829,0.1707],[0.3028,-1.818,0.2238],[0.2255,-1.8469,0.2654],[0.14,-1.8676,0.2938],[0.0498,-1.8794,0.3094],[-0.0426,-1.8787,0.3082],[-0.1335,-1.8689,0.2952],[-0.2199,-1.8498,0.2685],[-0.2968,-1.8205,0.2266],[-0.364,-1.7852,0.1739],[-0.4202,-1.7478,0.1109],[-0.4615,-1.7136,0.0357],[-0.4866,-1.6857,-0.0487],[-0.4977,-1.6656,-0.138],[-0.4874,-1.6613,-0.2297],[-0.4641,-1.6672,-0.3189],[-0.4249,-1.6842,-0.4008],[-0.3719,-1.7073,-0.4728],[-0.3049,-1.7311,-0.5317],[-0.2268,-1.7519,-0.5766]]}],"data":0},"pants":{"n":25864,"t":51225,"lo":[-1.5557299852371216,-9.208279609680176,-0.7960500121116638],"sc":[4.978621e-05,6.709743e-05,5.588307e-05],"hems":[{"neck":0,"p":[[-1.1393,-8.7335,1.1198],[-1.2148,-8.7281,1.1683],[-1.2736,-8.7196,1.2357],[-1.3166,-8.7094,1.3141],[-1.3512,-8.6984,1.3966],[-1.3825,-8.6868,1.4804],[-1.4116,-8.6744,1.5648],[-1.4382,-8.6613,1.6499],[-1.4605,-8.6475,1.7362],[-1.4739,-8.6335,1.8242],[-1.4805,-8.6178,1.9127],[-1.5083,-8.5731,1.9765],[-1.5292,-8.4986,1.9374],[-1.502,-8.4386,1.8768],[-1.4665,-8.3834,1.8151],[-1.4452,-8.3247,1.7502],[-1.4341,-8.2642,1.6846],[-1.4745,-8.2031,1.6415],[-1.5367,-8.1973,1.6946],[-1.5295,-8.2263,1.7783],[-1.5218,-8.2569,1.8622],[-1.5363,-8.2857,1.9463],[-1.5336,-8.317,2.0297],[-1.488,-8.3491,2.0992],[-1.4185,-8.3769,2.1486],[-1.3374,-8.3995,2.1804],[-1.2507,-8.4171,2.1973],[-1.1616,-8.4295,2.2025],[-1.0719,-8.4348,2.1969],[-0.9837,-8.4366,2.1787],[-0.9003,-8.4406,2.1452],[-0.8243,-8.4475,2.0973],[-0.7553,-8.4576,2.0403],[-0.68,-8.4771,1.9985],[-0.6262,-8.5305,2.0352],[-0.5967,-8.594,2.0903],[-0.5336,-8.6287,2.0564],[-0.51,-8.6387,1.9709],[-0.5101,-8.6469,1.8812],[-0.5153,-8.6547,1.7916],[-0.5159,-8.6618,1.7017],[-0.5115,-8.668,1.6119],[-0.5039,-8.6738,1.5222],[-0.4918,-8.6798,1.4331],[-0.4851,-8.6866,1.3436],[-0.5072,-8.6947,1.2573],[-0.5567,-8.7039,1.1828],[-0.6217,-8.7134,1.1214],[-0.7006,-8.7221,1.0792],[-0.7879,-8.7289,1.0591],[-0.8778,-8.7334,1.0576],[-0.9672,-8.7357,1.068],[-1.055,-8.7358,1.0882]]},{"neck":0,"p":[[0.6414,-9.1637,1.7458],[0.5624,-9.14,1.7828],[0.5031,-9.1115,1.8445],[0.4766,-9.0806,1.9247],[0.4837,-9.0497,2.0095],[0.494,-9.0182,2.0939],[0.4733,-8.9811,2.173],[0.4165,-8.9263,2.2117],[0.3767,-8.8573,2.1765],[0.3788,-8.7949,2.1112],[0.3928,-8.7358,2.0437],[0.3924,-8.674,1.9776],[0.3552,-8.6102,1.928],[0.2898,-8.5681,1.9529],[0.2938,-8.5742,2.0414],[0.3206,-8.5872,2.1272],[0.3512,-8.6,2.2118],[0.3964,-8.6121,2.2892],[0.4637,-8.6231,2.3488],[0.538,-8.6332,2.4],[0.6105,-8.6426,2.4539],[0.6796,-8.6508,2.5123],[0.7482,-8.6568,2.5716],[0.8216,-8.658,2.625],[0.9028,-8.6528,2.6646],[0.991,-8.6424,2.6825],[1.0809,-8.6327,2.6768],[1.1679,-8.629,2.6518],[1.2463,-8.6332,2.6069],[1.3106,-8.6426,2.5437],[1.3595,-8.6563,2.4686],[1.3942,-8.6751,2.3869],[1.4171,-8.6979,2.302],[1.4406,-8.7205,2.2173],[1.4931,-8.7443,2.1499],[1.5379,-8.798,2.1892],[1.5549,-8.8542,2.2574],[1.6275,-8.8937,2.2638],[1.6884,-8.9119,2.2012],[1.7016,-8.9278,2.1138],[1.6814,-8.9491,2.0282],[1.6347,-8.9797,1.9578],[1.5664,-9.0208,1.9153],[1.4918,-9.0669,1.892],[1.4159,-9.1133,1.8734],[1.3384,-9.153,1.8479],[1.2584,-9.1801,1.8147],[1.1749,-9.1965,1.783],[1.088,-9.2045,1.7578],[0.9991,-9.2061,1.7395],[0.909,-9.2023,1.7286],[0.8187,-9.194,1.7248],[0.7289,-9.1813,1.7295]]}],"data":0}};
let clothNo = 0; const wear = (g, base, mat) => { const c = new THREE.Color(), paint = clothTone(base), geo = made('cloth' + clothNo++);
  const m = add(geo, mat);
  for (const { neck, p: loop } of g.hems) {                                                // turned hems and the ribbed collar give the cloth its thickness
    const pts = loop.map(p => V(...p)), mid = pts.reduce((a, p) => a.add(p), V()).multiplyScalar(1 / pts.length);
    const h = tube(new THREE.CatmullRomCurve3(pts, true), pts.length * 3, 12, () => neck ? [.07, .03] : [.05, .021], p => neck ? V(p.x - mid.x, .35, p.z - mid.z).normalize() : p.clone().sub(mid).normalize()), t = new Float32Array(h.attributes.position.count * 3); paint(c, 0, 0, 0, .9); for (let i = 0; i < t.length; i += 3) t.set([c.r, c.g, c.b], i); h.setAttribute('color', new THREE.BufferAttribute(t, 3)); add(h, mat, m);
  }
  return m;
};
const shirt = wear(GARMENTS.tee, TEE, teeMat);
shirt.geometry = made('shirt'); for (const h of [...shirt.children]) { h.geometry.computeBoundingBox(); const b = h.geometry.boundingBox; if (b.max.x < 0) shirt.remove(h); else if (b.min.x > 0) shirt.remove(h); }

/* ───────────── arms and hands ───────────── */
const upper = new THREE.Bone(), upper2 = new THREE.Bone(), elbow2 = new THREE.Bone(), wrist2 = new THREE.Bone(), elbow = new THREE.Bone(), wrist = new THREE.Bone(), ELBOW_AXIS = V(...[-0.1628, 0.2432, 0.9562]).normalize(), WRIST_AXIS = V(...[0, 0.342, 0.9397]).normalize();
await say('Shaping the arms…');
{
  /* A left hand. Everything is measured from the wrist, with wrist to middle fingertip = 1: +x is the back of the hand, -y runs to the fingertips, +z is the thumb side. */
  const FINGERS = [      // knuckle [y, z], tip [y, z] with the finger straight, half-width
    [[-.392, .148], [-.80, .232], .0565], [[-.412, .026], [-.868, .044], .0585], [[-.396, -.094], [-.812, -.155], .056], [[-.346, -.196], [-.648, -.312], .05]];
  const makeHand = ({ fan = 1, curl, thumb = 0, cuff = .1, slim = .11 }) => {
    /* One finger is a single soft arc: it leaves the knuckle at angle `lift` and bends evenly by `bend` over its length, so nothing kinks. */
    const digit = (a, dir, up, len, w, lift, bend, sunk) => {
      const n0 = up.clone().addScaledVector(dir, -up.dot(dir)).normalize(), s = V().crossVectors(dir, n0), d = dir.clone().multiplyScalar(Math.cos(lift)).addScaledVector(n0, -Math.sin(lift)), n = n0.clone().multiplyScalar(Math.cos(lift)).addScaledVector(dir, Math.sin(lift));
      return { a, d, n, s, len, w, sunk, R: len / bend, bend };
    };
    const O = [0, 0, 0], unbend = (f, x, y, z) => {                              // position along, above and across the finger, as if it were straight
      const X = x - f.a.x, Y = y - f.a.y, Z = z - f.a.z, t = X * f.d.x + Y * f.d.y + Z * f.d.z, u = X * f.n.x + Y * f.n.y + Z * f.n.z; O[2] = X * f.s.x + Y * f.s.y + Z * f.s.z;
      if (t <= 0) { O[0] = t; O[1] = u; } else { O[0] = Math.atan2(t, Math.max(u + f.R, .02)) * f.R; O[1] = Math.hypot(t, u + f.R) - f.R; } return O;
    };
    const flesh = (f, x, y, z) => {
      const [t, u, s] = unbend(f, x, y, z), k = clamp(t / f.len, 0, 1), e = ss(.62, 1, k), w = f.w * lerp(.98, .91, k), r = w * lerp(1, .76, e), W = w - r, U = Math.max(w * lerp(1, .82, e) - r, 0), g = t < -f.sunk ? t + f.sunk : Math.max(t - f.len + r, 0);      // round at the base, broad and softly squared at the tip
      return Math.hypot(Math.max(Math.abs(s) - W, 0), Math.max(Math.abs(u) / .9 - U, 0), g) - r;
    };
    const digits = FINGERS.map(([k, t, w], i) => { const dir = V(0, t[0] - k[0], (t[1] - k[1]) * fan), len = dir.length(); return digit(V(.002 - .009 * Math.abs(i - 1), k[0], k[1]), dir.normalize(), V(1, 0, 0), len, w, curl[i][0], curl[i][1], .1); });
    const T0 = V(-.02, -.07, .07), T1 = V(-.04, -.2, .232), T2 = V(-.075, -.425, .405), way = T2.clone().sub(T1), long = way.length() + .02; way.normalize();
    digits.push(digit(T1, way, V(.62, 0, .78), long, .056, -.1, .24, .02));
    /* signed distance to the edge of the nearest nail, measured on the nail's own plane */
    const nail = (x, y, z) => { let m = 9; for (const f of digits) { const [t, u, s] = unbend(f, x, y, z); if (u < f.w * .3 || t < f.len - .12 || Math.abs(s) > .09) continue; const H = f.w * .6, L = f.w * .64, r = f.w * .52; m = Math.min(m, Math.hypot(Math.max(Math.abs(s) - H + r, 0), Math.max(Math.abs(t - f.len + L * 1.04) - L + r, 0)) - r); } return m; };
    const field = (x, y, z) => {
      let d = 9;
      if (y > -.67) {                                                                 // no palm this far down the fingers
        d = (Math.hypot(x / .8, y - clamp(y, -.07, cuff), z) - slim) * .9;               // the wrist, wider than it is deep
        for (let i = 0; i < 4; i++) { const k = digits[i].a; d = smin(d, cone(x, y, z, 0, -.05, .05 - .035 * i, k.x - .008, k.y + .05, k.z * .97, .094, FINGERS[i][2] * 1.02), .09); } d = smin(d, ell(x + .008, y + .235, z + .012, .088, .19, .205), .07);      // the wedge of the palm
        d = smin(d, cone(x, y, z, T0.x, T0.y, T0.z, T1.x, T1.y, T1.z, .078, .05), .1);                                        // base of the thumb
        d = smin(d, ell(x + .06, y + .19, z - .125, .062, .13, .09), .08); d = smin(d, ell(x + .045, y + .22, z + .13, .055, .15, .07), .08);      // the two pads of the palm
        d = smin(d, cone(x, y, z, -.028, -.19, .17, -.032, -.31, .165, .036, .03), .1);                                    // the web between thumb and palm
      }
      if (y > .02) return d;
      let f = 9; for (let i = 0; i < 4; i++) f = smin(f, flesh(digits[i], x, y, z), .03);
      d = smin(d, f, .045); d = smin(d, flesh(digits[4], x, y, z), .06);
      const m = y < -.42 ? nail(x, y, z) : 9; if (m < .05) d += .0036 * Math.exp(-((m / .0058) ** 2));                          // a fine step around each nail
      return d;
    };
    field.nail = nail; field.tips = digits.map(f => { const q = (f.len - f.w * .62) / f.R; return f.a.clone().addScaledVector(f.d, Math.sin(q) * (f.R + f.w * .8)).addScaledVector(f.n, Math.cos(q) * (f.R + f.w * .8) - f.R); }); return field;
  };
  // both at ease: each finger a little more curled than the one before [at the knuckle, along the finger]
  const restingHand = makeHand({ fan: .75, curl: [[.1, .5], [.12, .56], [.15, .64], [.18, .72]], thumb: .03 }), wavingHand = makeHand({ fan: .56, curl: [[.17, .72], [.18, .8], [.2, .9], [.24, 1.0]], thumb: .06, slim: .122 });
  const HAND = 1.62;                                                             // wrist to fingertip is about as long as his face
  const shape = (stops, palm, frame, melt = .1) => {
    const arm = cord(stops), m = frame.clone().scale(V(HAND, HAND, HAND)).invert().elements;
    return (x, y, z) => { const X = m[0] * x + m[4] * y + m[8] * z + m[12], Y = m[1] * x + m[5] * y + m[9] * z + m[13], Z = m[2] * x + m[6] * y + m[10] * z + m[14], a = arm(x, y, z); return Y > .45 || Y < -1.3 || Math.abs(X) > .5 || Math.abs(Z) > .75 ? Math.min(a, Math.max(Math.hypot(X, Y + .5, Z) - .72, .05) * HAND) : smin(a, palm(X, Y, Z) * HAND, melt); };
  };
  const inHand = (frame, fn) => { const m = frame.clone().scale(V(HAND, HAND, HAND)).invert(), v = V(); return (x, y, z) => { v.set(x, y, z).applyMatrix4(m); return fn(v.x, v.y, v.z); }; };
  const nailTips = (frame, palm) => { const f = frame.clone().scale(V(HAND, HAND, HAND)), c = palm.tips.map(t => t.clone().applyMatrix4(f)); const near = (x, y, z) => c.some(q => (q.x - x) ** 2 + (q.y - y) ** 2 + (q.z - z) ** 2 < .0098); near.passes = 2; return near; };      // the only places that need a finer surface
  const skinTone = (wr, tip, nail) => (c, x, y, z, ao) => { c.copy(SKIN).lerp(WARM, .05 + .11 * ss(.9, 1.55, (x - wr.x) * tip.x + (y - wr.y) * tip.y + (z - wr.z) * tip.z)); const k = nail(x, y, z); if (k < .02) { c.lerp(NAIL, .5 * ss(.003, -.006, k)); c.multiplyScalar(1 - .16 * Math.exp(-((k / .005) ** 2))); } c.r *= ao ** .5; c.g *= ao ** .78; c.b *= ao ** .84; };
  const NAIL = col('#dcae98'), box = (pts, pad) => [[0, 1, 2].map(k => Math.min(...pts.map(p => p[k])) - pad), [0, 1, 2].map(k => Math.max(...pts.map(p => p[k])) + pad)];
  // his left arm is raised; the elbow and wrist bend when he waves
  {
    const frame = new THREE.Matrix4().makeBasis(V(...[-0, -0.342, -0.9397]), V(...[-0.1302, -0.9317, 0.3391]), V(...[-0.9915, 0.1223, -0.0445])).setPosition(V(...[2.6822, -1.069, -0.1077])), sh = V(...[1.1, -2.4, -0.1]), el = V(...[2.487, -2.518, 0.2276]), wr = V(...[2.6822, -1.069, -0.1077]), tip = V(...[0.1302, 0.9317, -0.3391]), [lo, hi] = box([sh.toArray(), el.toArray(), wr.toArray(), wr.clone().addScaledVector(tip, 1.55).toArray()], .7);
    const geo = made('arm');
    const still = new THREE.Bone(); upper.position.copy(sh); elbow.position.copy(el).sub(sh); wrist.position.copy(wr).sub(el); still.add(upper); upper.add(elbow); elbow.add(wrist); body.add(still);
    const m = new THREE.SkinnedMesh(geo, skinMat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; body.add(m); scene.updateMatrixWorld(true); m.bind(new THREE.Skeleton([upper, elbow, wrist]));
    const half = new THREE.Group(); half.scale.x = -1; body.add(half); upper2.position.copy(sh); elbow2.position.copy(elbow.position); wrist2.position.copy(wrist.position); upper2.add(elbow2); elbow2.add(wrist2); half.add(upper2);
    const m2 = new THREE.SkinnedMesh(geo, skinMat); m2.castShadow = m2.receiveShadow = true; m2.frustumCulled = false; half.add(m2); scene.updateMatrixWorld(true); m2.bind(new THREE.Skeleton([upper2, elbow2, wrist2]));
  }
}

/* ───────────── headphones, worn round his neck: the band lies across his upper back and shoulders, the cups turn in and rest on his collarbones ───────────── */
await say('Finding his headphones…');
{
  const matte = new THREE.MeshPhysicalMaterial({ color: col('#35363b'), roughness: .46, clearcoat: .22, clearcoatRoughness: .5, side: THREE.DoubleSide }), soft2 = new THREE.MeshPhysicalMaterial({ color: col('#1f1f22'), roughness: .72, sheen: .5, sheenRoughness: .5, sheenColor: col('#77777f'), side: THREE.DoubleSide }), steel2 = new THREE.MeshPhysicalMaterial({ color: col('#93a0b0'), roughness: .28, metalness: .72, clearcoat: .3, clearcoatRoughness: .3, side: THREE.DoubleSide });
  const phones = new THREE.Group(); phones.name = 'headphones'; shirt.add(phones);
  const put = (g, m, p = phones) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  /* the shirt itself decides where they lie: the nearest patch of cloth gives a resting place and the way it faces */
  const cp = shirt.geometry.attributes.position, cn = shirt.geometry.attributes.normal, cloth3 = []; for (let i = 0; i < cp.count; i++) if (cp.getY(i) > -3.4 && Math.abs(cp.getX(i)) < 1.3) cloth3.push([V().fromBufferAttribute(cp, i), V().fromBufferAttribute(cn, i)]);
  const restOn = (q, out, near3 = .16, hint) => { const at4 = V(), n = V(); let w = 0; for (const [p, m] of cloth3) { for (const f of [1, -1]) { const d = Math.hypot(p.x * f - q.x, p.y - q.y, p.z - q.z), k = Math.exp(-d * d / (near3 * near3 * .5)); if (k < 1e-4) continue; const mx = m.x * f; if (hint && mx * hint.x + m.y * hint.y + m.z * hint.z < .1) continue; at4.x += p.x * f * k; at4.y += p.y * k; at4.z += p.z * k; n.x += mx * k; n.y += m.y * k; n.z += m.z * k; w += k; } } at4.multiplyScalar(1 / w); n.normalize(); const off = q.clone().sub(at4); off.addScaledVector(n, -off.dot(n)); return { p: at4.add(off).addScaledVector(n, out), n }; };
  /* the band stands on the collar and hugs the back and sides of his neck */
  const way3 = [[0, -1.66, -.78, 0, .35, -1], [.3, -1.645, -.715, .4, .38, -.9], [.55, -1.61, -.52, .78, .42, -.6], [.69, -1.58, -.24, 1, .48, -.15], [.725, -1.6, .02, 1, .55, .15], [.71, -1.67, .19, .9, .6, .35]].map(([x, y, z, a, b, c]) => ({ p: V(x, y, z), n: V(a, b, c).normalize() }));
  /* a cup lies at the base of the neck and tips outwards; it is lowered until its cushion just presses into the shirt */
  const RY = .43, RZ = .385, seat = (([p, n]) => ({ p: V(...p), n: V(...n) }))(noted('seat', () => { const q = restOn(V(.55, -2.06, .48), 0, .3, V(.1, .5, 1).normalize()); return [q.p.toArray(), q.n.toArray()]; })), n4 = seat.n.clone().add(V(.27, 0, 0)).normalize(), neckEnd = way3[way3.length - 1].p, up4 = neckEnd.clone().sub(seat.p); up4.addScaledVector(n4, -up4.dot(n4)).normalize(); const side4 = V().crossVectors(n4, up4);
  const lift4 = noted('lift', () => { let lift4 = -1; for (let i = 0; i < 40; i++) for (const r of [.6, .95]) { const a = i / 40 * Math.PI * 2, q = seat.p.clone().addScaledVector(up4, Math.sin(a) * RY * r).addScaledVector(side4, Math.cos(a) * RZ * r), c = restOn(q, 0, .1, V(.1, .5, 1).normalize()); lift4 = Math.max(lift4, c.p.clone().sub(q).dot(c.n) / Math.max(.4, n4.dot(c.n))); } return lift4; });
  const cup4 = { p: seat.p.clone().addScaledVector(n4, lift4 + .03), n: n4 }; 
  const mirror = v => V(-v.x, v.y, v.z), all4 = [...way3.slice(1).reverse().map(({ p, n }) => ({ p: mirror(p), n: mirror(n) })), ...way3];
  const arc = new THREE.CatmullRomCurve3(all4.map(a => a.p), false, 'centripetal'), faces = new THREE.CatmullRomCurve3(all4.map(a => a.n.clone()), false, 'centripetal');
  const ribbon = (curve, normalAt, from, to, wideAt, thickAt, out, seg = 160, M = 24) => { const P = [], I = [], c = V(), t = V(), w = V(); for (let i = 0; i <= seg; i++) { const e = i / seg, u = lerp(from, to, e), end = Math.sqrt(Math.max(.0002, 1 - Math.pow(Math.abs(e * 2 - 1), 40))), n = normalAt(u); curve.getPoint(u, c); curve.getTangent(u, t); w.crossVectors(t, n).normalize(); n.crossVectors(w, t).normalize(); for (let j = 0; j < M; j++) { const a = j / M * Math.PI * 2, X = Math.cos(a), Y = Math.sin(a), x = Math.sign(X) * Math.pow(Math.abs(X), .6) * wideAt(e) * end, y = Math.sign(Y) * Math.pow(Math.abs(Y), .8) * thickAt(e) * end + out; P.push(c.x + w.x * x + n.x * y, c.y + w.y * x + n.y * y, c.z + w.z * x + n.z * y); } } for (let i = 0; i < seg; i++) for (let j = 0; j < M; j++) { const a = i * M + j, b = i * M + (j + 1) % M; I.push(a, a + M, b, b, a + M, b + M); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g; };
  const facing = u => faces.getPoint(u).normalize(), slim = e => lerp(1, .8, ss(.5, 1, Math.abs(e * 2 - 1)));
  put(ribbon(arc, facing, .05, .95, e => .135 * slim(e), e => .06 * slim(e), -.035), soft2); put(ribbon(arc, facing, .0, 1, e => .145 * slim(e), e => .062 * slim(e), .03), matte);
  /* one side is made and the other is its mirror. The outer face sits a little higher than the cushion, so the whole cup leans */
  const lean = x => .2 * Math.max(0, x - .1), oval = (q, m, p) => { const g = new THREE.LatheGeometry(q.map(([a, b]) => new THREE.Vector2(a, b)), 96); g.rotateZ(-Math.PI / 2); g.scale(1, RY, RZ); const P = g.attributes.position; for (let i = 0; i < P.count; i++) P.setY(i, P.getY(i) + lean(P.getX(i))); g.computeVertexNormals(); return put(g, m, p); };
  for (const s of [1, -1]) { const half = new THREE.Group(); half.scale.x = s; phones.add(half); const cup = new THREE.Group(); cup.matrixAutoUpdate = false; cup.matrix.makeBasis(n4, up4, side4).setPosition(cup4.p); half.add(cup);
    oval([[.4, .03], [.6, -.02], [.8, -.035], [.93, -.012], [.985, .035], [.985, .085], [.94, .118], [.8, .125], [0, .125]], soft2, cup);
    oval([[.86, .11], [.955, .113], [.995, .135], [1, .17], [.985, .215], [.95, .262], [.9, .305], [.85, .335], [.8, .345], [0, .345]], matte, cup);
    oval([[.8, .335], [.835, .34], [.842, .355], [.828, .385], [.8, .402], [.77, .402], [.76, .39]], steel2, cup);
    oval([[.775, .385], [.77, .402], [.75, .412], [.6, .42], [.57, .4235], [.3, .43], [0, .432]], matte, cup);
    /* two small buttons on the lower side */
    for (const a of [-1.75, -2.1]) { const g = new THREE.CapsuleGeometry(.014, .045, 6, 14), o = put(g, soft2, cup), x = .25; o.position.set(x, Math.sin(a) * RY * .965 + lean(x), Math.cos(a) * RZ * .965); o.rotation.x = Math.PI / 2 - a + Math.PI / 2; }
    /* a short steel stem slides out of the end of the band, straight into the top of the cup */
    const back4 = cup.matrix.clone().invert(), nE = facing(1), P = [arc.getPoint(.955).addScaledVector(nE, .02).applyMatrix4(back4), arc.getPoint(1).addScaledVector(nE, .01).applyMatrix4(back4), V(.215, RY * .93, 0), V(.2, RY * .7, 0)];
    put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P, false, 'centripetal'), 60, .056, 22), steel2, cup); }
}

/* ───────────── pendant: a small rectangular tag on a fine chain ───────────── */
{
  scene.updateMatrixWorld(true);
  const rest = (x, y, lift) => { ray.set(body.localToWorld(V(x, y, 3)), V(0, 0, -1).transformDirection(body.matrixWorld)); const hit = ray.intersectObject(shirt, false)[0]; return V(x, y, (hit ? body.worldToLocal(hit.point.clone()).z : .5) + lift); }, ray = new THREE.Raycaster();
  const steel = new THREE.MeshStandardMaterial({ color: '#b9bcc2', metalness: .75, roughness: .38, envMapIntensity: 1.1 });
  const half = [[.41, -1.8], [.39, -1.88], [.35, -2.0], [.25, -2.25], [.13, -2.5], [.03, -2.66]], pts = [...half.map(([x, y]) => [-x, y]), ...half.slice().reverse()].map(([x, y], i, all) => rest(x, y, i === 0 || i === all.length - 1 ? -.035 : .012));
  add(tube(new THREE.CatmullRomCurve3(pts), 120, 10, () => [.0115, .0115], () => V(0, .3, 1).normalize()), steel, shirt);
  const w = .068, h = .15, q = .02, o = new THREE.Shape(); o.moveTo(-w + q, -h); o.lineTo(w - q, -h); o.quadraticCurveTo(w, -h, w, -h + q); o.lineTo(w, h - q); o.quadraticCurveTo(w, h, w - q, h); o.lineTo(-w + q, h); o.quadraticCurveTo(-w, h, -w, h - q); o.lineTo(-w, -h + q); o.quadraticCurveTo(-w, -h, -w + q, -h);
  const tag = add(new THREE.ExtrudeGeometry(o, { depth: .018, bevelEnabled: true, bevelThickness: .008, bevelSize: .008, bevelSegments: 4, curveSegments: 8 }), steel, shirt), a = rest(0, -2.72, 0), b = rest(0, -3.0, 0);
  const ring = add(new THREE.TorusGeometry(.03, .009, 10, 28), steel, shirt); ring.position.copy(rest(0, -2.69, .028));
  tag.position.copy(a).lerp(b, .5); tag.position.z += .03; tag.rotation.x = Math.atan2(b.z - a.z, a.y - b.y) * -1;
}

/* ───────────── trousers ───────────── */
await say('Fitting the trousers…');
wear(GARMENTS.pants, PANTS, pantsMat);

/* ───────────── sneakers ───────────── */
await say('Lacing the shoes…');
{
  const foot = (x, y, z) => {
    let d = smin(ell(x, y - .27, z - 1.02, .455, .29, .52), ell(x, y - .36, z - .5, .42, .40, .72), .2);
    d = smin(d, ell(x, y - .52, z + .12, .385, .56, .46), .2); d = smax(d, .12 - y, .03);
    const cap = Math.abs(z - 1.0 - .28 * (1 - (x / .5) ** 2) * .5) ; d += .013 * Math.exp(-((cap / .013) ** 2)) * ss(.2, .3, y);         // toe-cap seam
    d += .011 * Math.exp(-(((Math.abs(x) - .2 - .1 * ss(.2, 1, z)) / .012) ** 2)) * ss(.95, .85, z) * ss(.1, .3, z) * ss(.4, .55, y);   // lace panel
    d += .01 * Math.exp(-(((z - .02 + .25 * y) / .012) ** 2)) * ss(.2, .3, y);
    const t = clamp((z + .22) / 1.32, 0, 1), side = Math.hypot(x, z - clamp(z, -.12, 1.03)) - lerp(.425, .505, t);
    let sole = Math.hypot(Math.max(side + .05, 0), Math.max(Math.abs(y - .115) - .065, 0)) - .05; sole += .008 * Math.exp(-(((y - .165) / .009) ** 2)) + .006 * Math.exp(-(((y - .06) / .008) ** 2));
    return smin(d, sole, .012);
  };
  const g = sculptMesh(foot, [-.62, -.04, -.66], [.62, 1.18, 1.66], .0215, { shade: (c, x, y, z, ao) => { c.copy(WHITE); if (y < .2) c.lerp(col('#b9ad9c'), .35); if (y > .148 && y < .176) c.copy(PANTS); if (z < -.36 && y > .26 && y < .78) c.lerp(PANTS, ss(.0, .02, Math.min(-.36 - z, y - .26, .78 - y) )); if (z > 1.0 + .14 * (1 - (x / .5) ** 2) && y > .19) c.lerp(col('#efeae2'), .6); c.multiplyScalar(lerp(.4, 1, ao)); } });
  const lace = new THREE.MeshStandardMaterial({ color: '#f7f4ef', roughness: .85 }), hole = new THREE.MeshStandardMaterial({ color: '#8f97a8', roughness: .4, metalness: .6 }), top = (x, z, lift) => { let y = 1.5; for (let i = 0; i < 50; i++) { const d = foot(x, y, z); if (d < .002) break; y -= d * .7; } return V(x, y + lift, z); };
  for (const [s, ax, az, toe] of [[-1, -0.970, 2.702, .2], [1, 0.950, 3.306, .3]]) {
    const shoe = new THREE.Group(); shoe.position.set(ax, GROUND, az + HIP.z - .1); shoe.rotation.y = s * toe; rig.add(shoe); add(g, shoeMat, shoe);
    for (let r = 0; r < 4; r++) {
      const z = .46 + r * .125, w = .2 + r * .012, pts = []; for (let i = 0; i <= 8; i++) { const u = i / 4 - 1; pts.push(top(u * w, z + u * .03 * (r % 2 ? 1 : -1), .012)); }
      line(pts, () => [.044, .02], lace, shoe, () => V(0, 1, 0), 24);
      for (const u of [-1, 1]) { const q = top(u * (w + .015), z, .004), m = add(new THREE.TorusGeometry(.024, .008, 8, 18), hole, shoe, false); m.position.copy(q); m.lookAt(shoe.localToWorld(q.clone().add(V(u * .5, 1, 0)))); }
    }
  }
}

/* ───────────── the chair ───────────── */
await say('Pulling up a chair…');
{
  const slab = (x, y, z, a, b, c, r) => { x = Math.abs(x) - a + r; y = Math.abs(y) - b + r; z = Math.abs(z) - c + r; return Math.hypot(Math.max(x, 0), Math.max(y, 0), Math.max(z, 0)) + Math.min(Math.max(x, y, z), 0) - r; };
  const FABRIC = col('#6d625b'), WOOD = col('#4d3a31'), fabricMat = cloth({ sheenColor: col('#ffd9a0'), sheen: .3, roughness: .9 }, 90, .12), woodMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .5, clearcoat: .15, clearcoatRoughness: .4 });
  const tone = base => (c, x, y, z, ao) => c.copy(base).multiplyScalar(lerp(.4, 1, ao));
  // plump cushions: gently domed, with a piped seam around the edge
  const cushion = (a, b, c) => (x, y, z) => { const puff = .05 * Math.max(0, 1 - (x / a) ** 2) * Math.max(0, 1 - (z / c) ** 2), e = slab(x, y, z, a, b + puff, c, .2), rim = Math.abs(slab(x, 0, z, a, 1, c, .2)); return smin(e, Math.hypot(y, rim) - .035, .02) ; };
  const seat = add(sculptMesh(cushion(1.42, .3, 1.55), [-1.6, -.5, -1.75], [1.6, .5, 1.75], .04, { mirror: true, shade: tone(FABRIC) }), fabricMat, rig); seat.position.set(0, HIP.y - 1.03, HIP.z + .45);
  const back = add(sculptMesh(cushion(1.34, .3, 1.9), [-1.5, -.5, -2.1], [1.5, .5, 2.1], .04, { mirror: true, shade: tone(FABRIC) }), fabricMat); back.rotation.x = Math.PI / 2; back.position.set(0, -4.55, -1.25); rig.attach(back); back.position.z += CHAIR_IN;
  // the frame: two arms, four splayed legs and a rail
  const H = HIP.y, frame = (px, y, z) => {
    const x = Math.abs(px); let d = slab(x - 1.72, y - H - 1.25 - .03 * Math.cos(z * 1.1 + .6), z + .55, .27, .075, 1.5, .07);
    d = smin(d, cone(x, y, z, 1.72, H + 1.14, .62, 1.78, .1, 1.05, .095, .07), .05); d = smin(d, cone(x, y, z, 1.72, H + 1.14, -1.65, 1.8, .1, -2.35, .095, .07), .05);
    d = smin(d, cone(x, y, z, 1.72, H - 1.3, .85, 1.74, H - 1.3, -1.95, .085, .085), .06);
    return Math.min(d, slab(px, y - H + 1.42, z - .45, 1.74, .07, .1, .05), slab(px, y - H + 1.42, z + 1.0, 1.74, .07, .1, .05));
  };
  const wood = add(sculptMesh(frame, [-2.15, .0, -2.6], [2.15, H + 1.55, 1.35], .034, { mirror: true, shade: (c, x, y, z, ao) => c.copy(WOOD).multiplyScalar(lerp(.45, 1, ao) * (1 + .09 * Math.sin(x * 38 + 3 * Math.sin(z * 1.3)))) }), woodMat, rig); wood.position.z = HIP.z;
}

/* ───────────── floor ───────────── */
{
const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(52,36,30,.62)'); g.addColorStop(.4, 'rgba(52,36,30,.26)'); g.addColorStop(1, 'rgba(52,36,30,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false });
  for (const [px, pz, w, d, r] of [[-0.97, 2.40, 1.7, 2.9, -.2], [0.95, 3.01, 1.7, 2.9, .3], [0, -.5, 6.4, 6.6, 0]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.set(-Math.PI / 2, 0, r); m.position.set(px, GROUND + .006, pz); rig.add(m); }
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), new THREE.ShadowMaterial({ color: '#4a342b', opacity: .22 })); catcher.rotation.x = -Math.PI / 2; catcher.receiveShadow = true; scene.add(catcher); catcher.material.color.set('#5f4a3c'); catcher.material.opacity = .4;

}

await say('Moving the desk in…');
const room = rig, DESK_EDGE = -.86;
{
/* ───────────── his desk: it stands over his legs, drawers on his right ───────────── */
const TOP = 5.15, WIDE = 10.2, DEEP = 4.9, rig = new THREE.Group(); room.add(rig); rig.rotation.y = Math.PI; rig.position.set(-.6, 0, DESK_EDGE + DEEP / 2);
const add = (geo, mat, parent = rig, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
/* a box with softly rounded edges */
function soft(w, h, d, r = .08, seg = 5) {
  const n = seg * 2 + 1, g = new THREE.BoxGeometry(1, 1, 1, n, n, n).toNonIndexed(), p = g.attributes.position, m = g.attributes.normal, bx = w / 2 - r, by = h / 2 - r, bz = d / 2 - r, half = .5 / n, q = V(), s = Math.sign;
  for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i); q.set(X - s(X) * half, Y - s(Y) * half, Z - s(Z) * half).normalize(); p.setXYZ(i, bx * s(X) + q.x * r, by * s(Y) + q.y * r, bz * s(Z) + q.z * r); m.setXYZ(i, q.x, q.y, q.z); }
  return g;
}
const block = (w, h, d, x, y, z, mat, r, parent) => { const m = add(soft(w, h, d, r), mat, parent); m.position.set(x, y, z); return m; };
/* a turned form: radius and height stops, smoothed */
const turned = (stops, seg = 56, smooth = true) => { let pts = stops.map(([r, y]) => new THREE.Vector2(r, y)); if (smooth) pts = new THREE.SplineCurve(pts).getPoints(stops.length * 8).map(q => q.setX(Math.max(q.x, 0))); return new THREE.LatheGeometry(pts, seg); };
/* a rod between two points, thicker at one end, with rounded ends */
const rod = (a, b, ra, rb, mat, parent) => { const L = a.distanceTo(b), k = [[0, -rb * .5]]; for (let i = 1; i <= 6; i++) { const t = i / 6 * Math.PI / 2; k.push([Math.sin(t) * rb, -Math.cos(t) * rb * .5]); } for (let i = 0; i <= 6; i++) { const t = i / 6 * Math.PI / 2; k.push([Math.cos(t) * ra, L + Math.sin(t) * ra * .5]); }
  const m = add(turned(k, 32, false), mat, parent); m.position.copy(b); m.quaternion.setFromUnitVectors(V(0, 1, 0), a.clone().sub(b).normalize()); return m; };

/* ───────────── materials ───────────── */
/* Wood: long, quiet grain running along one axis, drawn from the object's own position so it never stretches. */
const wood = (base, axis = 'x', o = {}) => {
  const m = new THREE.MeshPhysicalMaterial({ color: col(base), roughness: .52, clearcoat: .16, clearcoatRoughness: .42, ...o });
  m.onBeforeCompile = p => {
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = (modelMatrix * vec4(position, 1.)).xyz * 0. + position + vec3(modelMatrix[3][0] * 1.7, modelMatrix[3][1] * 2.3, modelMatrix[3][2]);');
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vG;
      float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 g = ${axis === 'x' ? 'vG' : axis === 'y' ? 'vG.yzx' : 'vG.zxy'}; float warp = n3(g * vec3(.35, .9, .9)) * 2.4, ring = .5 + .5 * sin((g.y * 2.2 + g.z * 3.4 + warp) * 4.2), fine = n3(g * vec3(1.1, 26., 26.)), broad = n3(g * vec3(.22, 1.6, 1.6) + 7.);
        diffuseColor.rgb *= mix(.8, 1.1, broad) * mix(.9, 1.04, smoothstep(.1, .9, ring)) * mix(.93, 1.04, fine); }`);
  };
  m.customProgramCacheKey = () => 'wood' + axis; return m;
};
/* The top's own wood: each board is a different cut of the same tree, with a fine seam between. */
const boards = new THREE.MeshPhysicalMaterial({ color: col('#bd9a74'), roughness: .56, clearcoat: .12, clearcoatRoughness: .4 });
boards.onBeforeCompile = p => {
  p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position;');
  p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 vG; float gRough;
    float h2(vec2 p){ p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.3); }
    float n2(vec2 x){ vec2 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
    float fbm(vec2 p){ return n2(p) * .55 + n2(p * 2.1 + 3.7) * .28 + n2(p * 4.3 + 9.1) * .17; }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
    { float B = ${(DEEP / 4).toFixed(4)}, t = (vG.z + ${(DEEP / 2).toFixed(3)}) / B, id = clamp(floor(t), 0., 3.), f = t - id, px = fwidth(t);
      vec2 q = vec2(vG.x + id * 17.3, vG.z + id * 5.1);
      float heart = (f - .5 - .22 * sin(id * 2.4 + 1.)) * 2.1, sway = (fbm(vec2(q.x * .13, id * 9.)) - .5) * 1.3, arch = sqrt(pow(heart + sway, 2.) + .02 + .10 * pow(sin(q.x * .19 + id * 2.), 2.)) * 2.4;       // rings run long and close up toward the board's edge
      float ring = arch * 2.5 + fbm(vec2(q.x * .16, q.y * 1.7)) * .9, saw = fract(ring), line = smoothstep(.25, .93, saw) * (1. - smoothstep(.93, 1., saw)), pore = n2(vec2(q.x * 1.1, q.y * 46.)) * .6 + n2(vec2(q.x * 2.6, q.y * 95.)) * .4, broad = fbm(vec2(q.x * .16, q.y * 1.3));
      float tone = .94 + .09 * fract(id * .618 + .2), seam = 1. - smoothstep(px * .6, px * .6 + .012, min(f, 1. - f)) * 1.; if (id < .5 && f < .5) seam = 0.; if (id > 2.5 && f > .5) seam = 0.;
      diffuseColor.rgb *= tone * mix(.95, 1.05, broad) * mix(1.02, .915, line) * mix(.93, 1.05, pore) * mix(1., .68, seam); diffuseColor.rgb *= mix(vec3(1.), vec3(1.03, .99, .95), broad); gRough = line; }`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor += gRough * .12;');
};
const plain = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: col(c), roughness: .6, sheen: .15, sheenRoughness: .6, ...o });
const WALNUT = '#c8a48a', walnut = wood(WALNUT, 'x'), walnutZ = wood(WALNUT, 'z'), walnutY = wood('#b78d63', 'y'), inside = wood('#a37c55', 'x');
const cream = plain('#e2d6c4', { roughness: .55, clearcoat: .12, clearcoatRoughness: .5 }), mustard = plain('#c4812c', { roughness: .48, clearcoat: .22, clearcoatRoughness: .4 }), navy = plain('#26345a'), charcoal = plain('#2f3036', { roughness: .5 }), brass = new THREE.MeshStandardMaterial({ color: '#c9a25c', metalness: .85, roughness: .34 }), clay = plain('#b5653f', { roughness: .75 }), paper = plain('#efe8da', { roughness: .85 }), leafMat = plain('#5f7d4c', { roughness: .55, side: THREE.DoubleSide }), leafDark = plain('#4a6840', { roughness: .55, side: THREE.DoubleSide });

/* ───────────── the desk itself ───────────── */
{
  { // the top: four boards joined side by side, rounded at the corners and along the edge
    const b = .13, w = WIDE / 2 - b, d = DEEP / 2 - b, q = .42, o = new THREE.Shape(); o.moveTo(-w + q, -d); o.lineTo(w - q, -d); o.absarc(w - q, -d + q, q, -Math.PI / 2, 0); o.lineTo(w, d - q); o.absarc(w - q, d - q, q, 0, Math.PI / 2); o.lineTo(-w + q, d); o.absarc(-w + q, d - q, q, Math.PI / 2, Math.PI); o.lineTo(-w, -d + q); o.absarc(-w + q, -d + q, q, Math.PI, Math.PI * 1.5);
    const g = new THREE.ExtrudeGeometry(o, { depth: .1, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 10, curveSegments: 20 }); g.rotateX(-Math.PI / 2); g.translate(0, -.05, 0); add(g, boards).position.y = TOP - .18;
    // a cable port at the back, with a brass rim

  }
  block(6.84, .3, .16, -1.07, TOP - .48, DEEP / 2 - .5, walnut, .05); block(WIDE - .9, 1.55, .14, 0, TOP - 1.06, -DEEP / 2 + .5, inside, .05);      // front rail, and a panel across the back
  for (const s of [-1, 1]) {
    block(.16, .34, DEEP - .95, s * (WIDE / 2 - .52), TOP - .46, 0, walnutZ, .05);
    for (const z of [1, -1]) {                                                     // splayed, tapered legs, like his chair
      const head = V(s * (WIDE / 2 - .62), TOP - .34, z * (DEEP / 2 - .62)), foot = V(s * (WIDE / 2 - .2), .13, z * (DEEP / 2 - .22)); rod(head, foot, .2, .115, walnutY);
      add(turned([[0, 0], [.118, 0], [.128, .1], [.13, .24], [0, .24]], 32, false), brass).position.set(foot.x + s * .008, 0, foot.z + z * .008);
    }
    const t = .68, at = z => V(s * lerp(WIDE / 2 - .62, WIDE / 2 - .2, t), lerp(TOP - .34, .13, t), z * lerp(DEEP / 2 - .62, DEEP / 2 - .22, t)); rod(at(1), at(-1), .085, .085, walnutY);
  }
  // three drawers hang under the right-hand side
  const X = 3.32, W = 2.22, H = 2.66, D = 3.72, y0 = TOP - .34 - H / 2; block(W, H, D, X, y0, -.12, walnutZ, .09);
  for (let i = 0; i < 3; i++) {
    const h = [.62, .76, .98][i], y = TOP - .34 - [.14, .83, 1.66][i] - h / 2; block(W - .24, h, .16, X, y, D / 2 - .09, i ? cream : mustard, .055);
    const knob = add(turned([[0, 0], [.05, 0], [.05, .06], [.1, .1], [.115, .16], [.08, .205], [0, .215]], 32), brass); knob.rotation.x = Math.PI / 2; knob.position.set(X, y, D / 2 - .015);
  }
}

/* ───────────── floor and contact shadows ───────────── */
{
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(48,32,26,.6)'); g.addColorStop(.45, 'rgba(48,32,26,.24)'); g.addColorStop(1, 'rgba(48,32,26,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const map = new THREE.CanvasTexture(c), blot = (w, d, px, y, pz, o = 1) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map, transparent: true, opacity: o, depthWrite: false, toneMapped: false })); m.rotation.x = -Math.PI / 2; m.position.set(px, y, pz); rig.add(m); };
  blot(13, 7.6, 0, .006, 0, .5); for (const s of [-1, 1]) for (const z of [-1, 1]) blot(1.1, 1.1, s * (WIDE / 2 - .2), .01, z * (DEEP / 2 - .22));
}

}


/* the one way anything here moves: it starts gently, ends gently, and if you change your mind half way it bends into the new direction without a jolt (least-jerk motion, planned afresh each step) */
const glide = (o, to, dt, time, x = 't', v = 'v') => { if (o.goal !== to) { o.goal = to; o.left = time * lerp(.6, 1, Math.min(1, Math.abs(to - o[x]))); o.acc ||= 0; } if (o.left === undefined || (o[x] === to && !o[v])) return; for (let n = 0; n < 4 && o.left > 0; n++) { const h = dt / 4, T = o.left; if (T < h * 6) { const k = Math.min(1, h / T); o[x] += (to - o[x]) * k; o.left -= h; if (o.left <= h * .5) { o[x] = to; o[v] = o.acc = 0; o.left = 0; } continue; } o.acc += (60 * (to - o[x]) - 36 * o[v] * T - 9 * o.acc * T * T) / (T * T * T) * h; o[v] += o.acc * h; o[x] += o[v] * h; o.left = T - h; } if (!o.left) { o[x] = to; o[v] = o.acc = 0; } };

/* ═════════════ laptop ═════════════ */
const make_laptop = async env => {
const { canvas, addEventListener, camera, scene, document, canvas: stage } = env; let seed = 7; const rnd = (a = -1, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647; };
/* ───────────── the desk, in the character's own units: 1 unit is about 14 cm, he stands 12.3 tall ───────────── */
const TOP = 5.15, WIDE = 10.2, DEEP = 4.9, rig = new THREE.Group(); scene.add(rig);
const add = (geo, mat, parent = rig, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
/* a box with softly rounded edges */
function soft(w, h, d, r = .08, seg = 5) {
  const n = seg * 2 + 1, g = new THREE.BoxGeometry(1, 1, 1, n, n, n).toNonIndexed(), p = g.attributes.position, m = g.attributes.normal, bx = w / 2 - r, by = h / 2 - r, bz = d / 2 - r, half = .5 / n, q = V(), s = Math.sign;
  for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i); q.set(X - s(X) * half, Y - s(Y) * half, Z - s(Z) * half).normalize(); p.setXYZ(i, bx * s(X) + q.x * r, by * s(Y) + q.y * r, bz * s(Z) + q.z * r); m.setXYZ(i, q.x, q.y, q.z); }
  return g;
}
const block = (w, h, d, x, y, z, mat, r, parent) => { const m = add(soft(w, h, d, r), mat, parent); m.position.set(x, y, z); return m; };
/* a turned form: radius and height stops, smoothed */
const turned = (stops, seg = 56, smooth = true) => { let pts = stops.map(([r, y]) => new THREE.Vector2(r, y)); if (smooth) pts = new THREE.SplineCurve(pts).getPoints(stops.length * 8).map(q => q.setX(Math.max(q.x, 0))); return new THREE.LatheGeometry(pts, seg); };
/* a rod between two points, thicker at one end, with rounded ends */
const rod = (a, b, ra, rb, mat, parent) => { const L = a.distanceTo(b), k = [[0, -rb * .5]]; for (let i = 1; i <= 6; i++) { const t = i / 6 * Math.PI / 2; k.push([Math.sin(t) * rb, -Math.cos(t) * rb * .5]); } for (let i = 0; i <= 6; i++) { const t = i / 6 * Math.PI / 2; k.push([Math.cos(t) * ra, L + Math.sin(t) * ra * .5]); }
  const m = add(turned(k, 32, false), mat, parent); m.position.copy(b); m.quaternion.setFromUnitVectors(V(0, 1, 0), a.clone().sub(b).normalize()); return m; };

/* ───────────── materials ───────────── */
/* Wood: long, quiet grain running along one axis, drawn from the object's own position so it never stretches. */
const wood = (base, axis = 'x', o = {}) => {
  const m = new THREE.MeshPhysicalMaterial({ color: col(base), roughness: .52, clearcoat: .16, clearcoatRoughness: .42, ...o });
  m.onBeforeCompile = p => {
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = (modelMatrix * vec4(position, 1.)).xyz * 0. + position + vec3(modelMatrix[3][0] * 1.7, modelMatrix[3][1] * 2.3, modelMatrix[3][2]);');
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vG;
      float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 g = ${axis === 'x' ? 'vG' : axis === 'y' ? 'vG.yzx' : 'vG.zxy'}; float warp = n3(g * vec3(.35, .9, .9)) * 2.4, ring = .5 + .5 * sin((g.y * 2.2 + g.z * 3.4 + warp) * 4.2), fine = n3(g * vec3(1.1, 26., 26.)), broad = n3(g * vec3(.22, 1.6, 1.6) + 7.);
        diffuseColor.rgb *= mix(.8, 1.1, broad) * mix(.9, 1.04, smoothstep(.1, .9, ring)) * mix(.93, 1.04, fine); }`);
  };
  m.customProgramCacheKey = () => 'wood' + axis; return m;
};
/* The top's own wood: each board is a different cut of the same tree, with a fine seam between. */
const boards = new THREE.MeshPhysicalMaterial({ color: col('#bd9a74'), roughness: .56, clearcoat: .12, clearcoatRoughness: .4 });
boards.onBeforeCompile = p => {
  p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position;');
  p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 vG; float gRough;
    float h2(vec2 p){ p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.3); }
    float n2(vec2 x){ vec2 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
    float fbm(vec2 p){ return n2(p) * .55 + n2(p * 2.1 + 3.7) * .28 + n2(p * 4.3 + 9.1) * .17; }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
    { float B = ${(DEEP / 4).toFixed(4)}, t = (vG.z + ${(DEEP / 2).toFixed(3)}) / B, id = clamp(floor(t), 0., 3.), f = t - id, px = fwidth(t);
      vec2 q = vec2(vG.x + id * 17.3, vG.z + id * 5.1);
      float heart = (f - .5 - .22 * sin(id * 2.4 + 1.)) * 2.1, sway = (fbm(vec2(q.x * .13, id * 9.)) - .5) * 1.3, arch = sqrt(pow(heart + sway, 2.) + .02 + .10 * pow(sin(q.x * .19 + id * 2.), 2.)) * 2.4;       // rings run long and close up toward the board's edge
      float ring = arch * 2.5 + fbm(vec2(q.x * .16, q.y * 1.7)) * .9, saw = fract(ring), line = smoothstep(.25, .93, saw) * (1. - smoothstep(.93, 1., saw)), pore = n2(vec2(q.x * 1.1, q.y * 46.)) * .6 + n2(vec2(q.x * 2.6, q.y * 95.)) * .4, broad = fbm(vec2(q.x * .16, q.y * 1.3));
      float tone = .94 + .09 * fract(id * .618 + .2), seam = 1. - smoothstep(px * .6, px * .6 + .012, min(f, 1. - f)) * 1.; if (id < .5 && f < .5) seam = 0.; if (id > 2.5 && f > .5) seam = 0.;
      diffuseColor.rgb *= tone * mix(.95, 1.05, broad) * mix(1.02, .915, line) * mix(.93, 1.05, pore) * mix(1., .68, seam); diffuseColor.rgb *= mix(vec3(1.), vec3(1.03, .99, .95), broad); gRough = line; }`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor += gRough * .12;');
};
const plain = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: col(c), roughness: .6, sheen: .15, sheenRoughness: .6, ...o });
const WALNUT = '#c8a48a', walnut = wood(WALNUT, 'x'), walnutZ = wood(WALNUT, 'z'), walnutY = wood('#b78d63', 'y'), inside = wood('#a37c55', 'x');
const cream = plain('#e2d6c4', { roughness: .55, clearcoat: .12, clearcoatRoughness: .5 }), mustard = plain('#c4812c', { roughness: .48, clearcoat: .22, clearcoatRoughness: .4 }), navy = plain('#26345a'), charcoal = plain('#2f3036', { roughness: .5 }), brass = new THREE.MeshStandardMaterial({ color: '#c9a25c', metalness: .85, roughness: .34 }), clay = plain('#b5653f', { roughness: .75 }), paper = plain('#efe8da', { roughness: .85 }), leafMat = plain('#5f7d4c', { roughness: .55, side: THREE.DoubleSide }), leafDark = plain('#4a6840', { roughness: .55, side: THREE.DoubleSide });


/* ───────────── the laptop ───────────── */
const LW = 5.7, LD = 3.85, LH = .2, LIDH = .11, HZ = -LD / 2 + .06, lap = new THREE.Group(); rig.add(lap);
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const texOf = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

/* ── what is on the pages: quiet paper, handwriting as loops, a few pencil sketches ── */
const PW = 720, PH = 1008, INK = '#33405f', LEAD = '#5d544d', OCHRE = '#c98a35', CLAY = '#b8674a', SAGE = '#7d8f69';
const line = (x, pts, c = LEAD, w = 4, close = false) => {        // a hand-drawn stroke through points, slightly unsteady
  const q = pts.map(([a, b]) => [a + rnd() * 1.6, b + rnd() * 1.6]); x.strokeStyle = c; x.lineWidth = w; x.lineCap = x.lineJoin = 'round'; x.beginPath(); const n = q.length, at = i => close ? q[(i + n) % n] : q[clamp(i, 0, n - 1)];
  x.moveTo(...q[0]); for (let i = 0; i < (close ? n : n - 1); i++) { const a = at(i - 1), b = at(i), d = at(i + 1), e = at(i + 2); x.bezierCurveTo(b[0] + (d[0] - a[0]) / 6, b[1] + (d[1] - a[1]) / 6, d[0] - (e[0] - b[0]) / 6, d[1] - (e[1] - b[1]) / 6, d[0], d[1]); } x.stroke();
};
const ring = (x, cx, cy, rx, ry, c, w) => line(x, Array.from({ length: 10 }, (_, i) => [cx + Math.cos(i * .628) * rx, cy + Math.sin(i * .628) * ry]), c, w, true);
const wash = (x, cx, cy, rx, ry, c, o = .3) => { x.save(); x.globalAlpha = o; x.fillStyle = c; x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.fill(); x.restore(); };
const writing = (x, x0, y, len, c = INK) => { let p = x0; const end = x0 + len; while (p < end - 26) { const word = Math.min(rnd(38, 118), end - p), pts = []; let big = 0, a = 0; x.strokeStyle = c; x.lineWidth = 3; x.lineCap = x.lineJoin = 'round'; x.beginPath(); for (let i = 0; i <= word * 1.1; i++) { a += .42; if (i % 15 === 0) big = rnd(0, 1) > .74 ? rnd(8, 15) : rnd(-2, 1.5); const up = 7 + big * Math.max(0, Math.sin(a * 1)) , X = p + i / 1.1 + Math.cos(a) * 4.2 + (Math.sin(a) > 0 ? up * .22 : 0), Y = y - 6 - Math.sin(a) * up; i ? x.lineTo(X, Y) : x.moveTo(X, Y); } x.stroke(); p += word + 18; } };
const ruled = x => { x.strokeStyle = 'rgba(88,112,140,.26)'; x.lineWidth = 2; for (let y = 190; y < PH - 70; y += 50) { x.beginPath(); x.moveTo(62, y); x.lineTo(PW - 62, y); x.stroke(); } };
const dots = x => { x.fillStyle = 'rgba(98,92,86,.3)'; for (let y = 90; y < PH - 60; y += 40) for (let a = 80; a < PW - 60; a += 40) { x.beginPath(); x.arc(a, y, 2.4, 0, 7); x.fill(); } };
const heading = (x, w = 210, c = CLAY) => { writing(x, 66, 132, w, INK); line(x, [[64, 152], [64 + w * .5, 156], [64 + w, 151]], c, 5); };
const entry = (x, rows, from = 240, w = PW - 130) => { for (let i = 0; i < rows; i++) writing(x, 66, from + i * 50 - 5, i === rows - 1 ? w * rnd(.35, .7) : w * rnd(.9, 1)); };
const SK = {
  sun: (x, a, b, r) => { wash(x, a, b, r, r, OCHRE, .45); ring(x, a, b, r, r, OCHRE, 5); for (let i = 0; i < 10; i++) { const t = i * .628; line(x, [[a + Math.cos(t) * r * 1.35, b + Math.sin(t) * r * 1.35], [a + Math.cos(t) * r * 1.75, b + Math.sin(t) * r * 1.75]], OCHRE, 5); } },
  mug: (x, a, b) => { wash(x, a, b + 6, 92, 84, CLAY, .28); line(x, [[a - 95, b - 80], [a - 90, b + 20], [a - 62, b + 88], [a + 62, b + 88], [a + 90, b + 20], [a + 95, b - 80]], LEAD, 5); ring(x, a, b - 80, 95, 22, LEAD, 5); wash(x, a, b - 76, 80, 15, '#5b3526', .7); line(x, [[a + 94, b - 46], [a + 150, b - 40], [a + 146, b + 22], [a + 86, b + 32]], LEAD, 5); for (const k of [-34, 4, 42]) line(x, [[a + k, b - 122], [a + k + 13, b - 146], [a + k - 7, b - 172], [a + k + 8, b - 198]], LEAD, 4); },
  plant: (x, a, b) => { wash(x, a, b + 74, 72, 52, OCHRE, .4); line(x, [[a - 78, b + 20], [a - 58, b + 126], [a + 58, b + 126], [a + 78, b + 20]], LEAD, 5); line(x, [[a - 88, b + 20], [a, b + 23], [a + 88, b + 19]], LEAD, 6); for (const [dx, dy, s] of [[-105, -92, 1], [-52, -170, 1], [10, -215, 1], [66, -160, -1], [112, -84, -1]]) { const mx = a + dx * .45 - s * 14, my = b + dy * .55; line(x, [[a, b + 16], [mx, my], [a + dx, b + dy]], SAGE, 5); x.save(); x.translate(a + dx, b + dy); x.rotate(Math.atan2(dy, dx) + Math.PI / 2); wash(x, 0, 0, 21, 44, SAGE, .5); line(x, [[0, 46], [-22, 4], [0, -46], [22, 4]], '#5f7150', 4, true); line(x, [[0, 40], [0, -30]], '#5f7150', 3); x.restore(); } },
  hills: (x, a, b) => { SK.sun(x, a + 118, b - 168, 38); wash(x, a - 60, b + 6, 190, 62, SAGE, .3); wash(x, a + 130, b + 20, 160, 46, SAGE, .24); line(x, [[a - 262, b + 50], [a - 176, b - 44], [a - 92, b - 128], [a - 18, b - 38], [a + 40, b + 20]], LEAD, 5); line(x, [[a - 30, b - 48], [a + 62, b - 92], [a + 150, b - 20], [a + 262, b + 48]], LEAD, 5); line(x, [[a - 122, b - 96], [a - 100, b - 78], [a - 82, b - 98], [a - 62, b - 80]], LEAD, 4); line(x, [[a - 270, b + 62], [a - 90, b + 70], [a + 90, b + 60], [a + 270, b + 66]], LEAD, 5); },
  boat: (x, a, b) => { wash(x, a, b + 34, 118, 32, CLAY, .35); line(x, [[a - 142, b + 8], [a - 96, b + 66], [a + 92, b + 66], [a + 142, b + 8]], LEAD, 5); line(x, [[a - 142, b + 8], [a, b + 14], [a + 142, b + 8]], LEAD, 5); line(x, [[a, b + 10], [a, b - 186]], LEAD, 5); line(x, [[a + 10, b - 172], [a + 60, b - 100], [a + 104, b - 18], [a + 10, b - 12]], LEAD, 5); line(x, [[a - 10, b - 140], [a - 52, b - 70], [a - 74, b - 18], [a - 10, b - 14]], LEAD, 5); for (const r of [98, 126]) line(x, Array.from({ length: 11 }, (_, i) => [a - 200 + i * 40, b + r + (i % 2 ? 8 : -4)]), '#6d8ba4', 4); },
  moon: (x, a, b) => { for (let i = 0; i < 5; i++) { const c = a - 208 + i * 104; ring(x, c, b, 36, 36, INK, 4); if (i < 4) wash(x, c, b, 33 * (1 - i * .22), 33, INK, .5); } for (const [p, q] of [[-150, -92], [40, -118], [170, -84], [-60, 96], [120, 92]]) for (const t of [0, .785, 1.57, 2.356]) line(x, [[a + p + Math.cos(t) * 13, b + q + Math.sin(t) * 13], [a + p - Math.cos(t) * 13, b + q - Math.sin(t) * 13]], OCHRE, 3.5); },
};

const shell = new THREE.MeshPhysicalMaterial({ color: '#74747d', roughness: .46, metalness: .3, clearcoat: .18, clearcoatRoughness: .45 }), trim = new THREE.MeshPhysicalMaterial({ color: '#5f5b5f', roughness: .5 }), gloss = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: .5, clearcoat: .2, clearcoatRoughness: .5, ...o });
const rounded = (w, h, r) => { const o = new THREE.Shape(), a = w / 2, b = h / 2; o.moveTo(-a + r, -b); o.absarc(a - r, -b + r, r, -Math.PI / 2, 0); o.absarc(a - r, b - r, r, 0, Math.PI / 2); o.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI); o.absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5); return o; };
const slab = (w, d, h, r, b) => { const g = new THREE.ExtrudeGeometry(rounded(w - b * 2, d - b * 2, r - b), { depth: h - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 7, curveSegments: 20 }); g.translate(0, 0, b); g.rotateX(-Math.PI / 2); return g; };
add(slab(LW, LD, LH, .3, .07), shell, lap).position.y = .04; for (const a of [-1, 1]) for (const b of [-1, 1]) add(new THREE.CylinderGeometry(.13, .12, .05, 24), trim, lap).position.set(a * 2.4, .025, b * 1.5);
const DECK = .04 + LH;
{ const w = add(new THREE.ShapeGeometry(rounded(5.28, 1.86, .12), 12), gloss('#48484e', { roughness: .8, clearcoat: 0 }), lap, false); w.rotation.x = -Math.PI / 2; w.position.set(0, DECK + .002, -.68); const p = add(new THREE.ShapeGeometry(rounded(1.9, 1.16, .12), 12), gloss('#80808a', { roughness: .35 }), lap, false); p.rotation.x = -Math.PI / 2; p.position.set(0, DECK + .003, 1.07); const l = add(new THREE.ShapeGeometry(rounded(1.94, 1.2, .13), 12), trim, lap, false); l.rotation.x = -Math.PI / 2; l.position.set(0, DECK + .0018, 1.07); }
/* ── keyboard: every key is its own piece and can be pressed ── */
const U = .346, K = (l, w = 1, code, out2) => ({ l, w, code, out2 }), letters = t => [...t].map(c => K(c, 1, 'Key' + c, c.toLowerCase()));
const ROWS = [
  [K('Esc', 1, 'Escape'), ...'1234567890'.split('').map(c => K(c, 1, 'Digit' + c, c)), K('-', 1, 'Minus', '-'), K('=', 1, 'Equal', '='), K('Del', 2, 'Backspace')],
  [K('Tab', 1.5, 'Tab'), ...letters('QWERTYUIOP'), K('[', 1, 'BracketLeft', '['), K(']', 1, 'BracketRight', ']'), K('/', 1.5, 'Backslash', '/')],
  [K('Caps', 1.75, 'CapsLock'), ...letters('ASDFGHJKL'), K(';', 1, 'Semicolon', ';'), K("'", 1, 'Quote', "'"), K('Enter', 2.25, 'Enter')],
  [K('Shift', 2.25, 'ShiftLeft'), ...letters('ZXCVBNM'), K(',', 1, 'Comma', ','), K('.', 1, 'Period', '.'), K('?', 1, 'Slash', '?'), K('Shift', 2.75, 'ShiftRight')],
  [K('Ctrl', 1, 'ControlLeft'), K('Fn', 1, 'Fn'), K('Alt', 1.25, 'AltLeft'), K('', 5.75, 'Space', ' '), K('Alt', 1, 'AltRight'), K('Ctrl', 1, 'ControlRight'), K('‹', 1, 'ArrowLeft'), K('ˆ', 1, 'ArrowUp'), K('ˇ', 1, 'ArrowDown'), K('›', 1, 'ArrowRight')]];
const [sheet3, pen3] = canvasOf(2048, 700), keys = [], keyGeo = {}, dark = gloss('#1f1e21'), coral = gloss('#1f1e21'), gold = gloss('#1f1e21'), legends = [];
ROWS.forEach((row, r) => { let u = 0; const total = row.reduce((s, k) => s + k.w, 0); row.forEach(k => { const w = k.w * U - .035, x0 = (u + k.w / 2 - total / 2) * U, z0 = -.68 + (r - 2) * U, g = new THREE.Group(); u += k.w; g.position.set(x0, DECK + .045, z0); lap.add(g); keyGeo[k.w] ||= soft(w, .09, U - .035, .035, 3); add(keyGeo[k.w], k.code === 'Enter' ? coral : k.code === 'Escape' ? gold : dark, g); keys.push({ ...k, g, down: 0, press: 0, w2: w, x0, z0 });
  if (k.l) { const px = x0 / 5.3 + .5, py = (z0 + .68) / 1.86 + .5; pen3.fillStyle = k.code === 'Escape' ? '#efeae4' : '#efeae4'; pen3.font = `600 ${k.l.length > 1 ? 30 : 50}px "Nunito",ui-rounded,Roboto,system-ui,sans-serif`; pen3.textAlign = 'center'; pen3.textBaseline = 'middle'; pen3.fillText(k.l, px * 2048, py * 700); legends.push([keys.length - 1, px, py, w]); } }); });
const legendMat = new THREE.MeshBasicMaterial({ map: texOf(sheet3), transparent: true, depthWrite: false, toneMapped: false, opacity: .92 }); for (const [i, px, py, w] of legends) { const h = U - .05, g = new THREE.PlaneGeometry(w - .02, h), uv = g.attributes.uv, a = (w - .02) / 5.3, b = h / 1.86; for (let j = 0; j < 4; j++) uv.setXY(j, px + (uv.getX(j) - .5) * a, 1 - py + (uv.getY(j) - .5) * b); g.rotateX(-Math.PI / 2); add(g, legendMat, keys[i].g, false).position.y = .047; }
/* ── lid ── */
const lid = new THREE.Group(); lid.position.set(0, DECK + .03, HZ); lap.add(lid); { const m = add(slab(LW, LD, LIDH, .3, .05), shell, lid); m.position.set(0, .012, LD / 2 - .06); const c = add(new THREE.RingGeometry(.2, .25, 56), trim, lid, false); c.rotation.x = -Math.PI / 2; c.position.set(0, LIDH + .0135, LD / 2 - .06); const b = add(new THREE.ShapeGeometry(rounded(LW - .16, LD - .16, .24), 16), gloss('#11131a', { roughness: .3 }), lid, false); b.rotation.x = Math.PI / 2; b.position.set(0, .0105, LD / 2 - .06); for (const s of [-1, 1]) { const h = add(new THREE.CylinderGeometry(.06, .06, 1.0, 24), trim, lap); h.rotation.z = Math.PI / 2; h.position.set(s * 1.75, DECK + .02, HZ); } }
const SW = 5.32, SH = 3.325, UW = 1280, UH = 800, RES = 1.3, [face, x] = canvasOf(UW * RES, UH * RES), screenMap = texOf(face), INKY = '#22283a', PAPER = '#f7f1e6', SOFT = '#ebe1d0', MUTE = '#847b72', CORAL = '#c4604a', GOLD = '#d79a35', TEAL = '#4f7f8c', PLUM = '#6a5a8c', LEAF = '#7f9670', NIGHT = '#2b3c66';
const glass = (() => { const g = new THREE.ShapeGeometry(rounded(SW, SH, .1), 12), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / SW + .5, uv.getY(i) / SH + .5); g.rotateX(Math.PI / 2); const m = add(g, new THREE.MeshBasicMaterial({ map: screenMap, toneMapped: false }), lid, false); m.receiveShadow = false; m.position.set(0, .0085, LD / 2 - .06 + .06); return m; })();
const spill = new THREE.PointLight('#cfd9ff', 0, 5, 2); spill.position.set(0, -1.1, 1.9); spill.visible = false; lid.add(spill);
/* small drawing kit */
const F = (size, w = 600, c) => { x.font = `${w} ${size}px "Nunito",ui-rounded,"SF Pro Rounded",Roboto,system-ui,sans-serif`; if (c) x.fillStyle = c; };
const say2 = (t, a, b, size, c = INKY, w = 600, al = 'left', max) => { F(size, w, c); x.textAlign = al; x.textBaseline = 'middle'; max ? x.fillText(t, a, b, max) : x.fillText(t, a, b); };
const box = (a, b, w, h, r, c, line2, lw = 3) => { x.beginPath(); x.roundRect(a, b, w, h, r); if (c) { x.fillStyle = c; x.fill(); } if (line2) { x.strokeStyle = line2; x.lineWidth = lw; x.stroke(); } };
const dot = (a, b, r, c) => { x.beginPath(); x.arc(a, b, r, 0, 7); x.fillStyle = c; x.fill(); };
const pen = (c, w, f) => { x.strokeStyle = c; x.lineWidth = w; x.lineCap = x.lineJoin = 'round'; x.beginPath(); f(); x.stroke(); };
const wrap = (t, a, b, w, size, step, c = INKY, weight = 500) => { F(size, weight, c); x.textAlign = 'left'; x.textBaseline = 'middle'; let l = ''; for (const k of t.split(' ')) { if (x.measureText(l + k).width > w) { x.fillText(l.trim(), a, b); b += step; l = ''; } l += k + ' '; } x.fillText(l.trim(), a, b); return b + step; };
const magnifier = (a, b, r, c, w = 6) => pen(c, w, () => { x.arc(a, b, r, 0, 7); x.moveTo(a + r * .72, b + r * .72); x.lineTo(a + r * 1.6, b + r * 1.6); });
const arrowBack = (a, b, c) => pen(c, 6, () => { x.moveTo(a + 13, b - 17); x.lineTo(a - 5, b); x.lineTo(a + 13, b + 17); });
const heart = (a, b, r, c, full) => { x.beginPath(); x.moveTo(a, b + r); x.bezierCurveTo(a - r * 2.1, b - r * .5, a - r * .9, b - r * 1.6, a, b - r * .5); x.bezierCurveTo(a + r * .9, b - r * 1.6, a + r * 2.1, b - r * .5, a, b + r); if (full) { x.fillStyle = c; x.fill(); } x.strokeStyle = c; x.lineWidth = 5; x.lineJoin = 'round'; x.stroke(); };
/* pictures are sketched once and kept */
const pics = {}; const picture = (name, bg, draw) => { const [c, g] = canvasOf(640, 640); g.fillStyle = bg; g.fillRect(0, 0, 640, 640); draw(g); pics[name] = c; };
picture('hills', '#f0dcc0', g => SK.hills(g, 320, 390)); picture('boat', '#d3e1e2', g => SK.boat(g, 320, 360)); picture('plant', '#e4e8d4', g => SK.plant(g, 320, 400)); picture('mug', '#f1d6c8', g => SK.mug(g, 300, 390)); picture('moon', '#dcd6e6', g => SK.moon(g, 320, 320)); picture('sun', '#f5e1b4', g => SK.sun(g, 320, 320, 100));
picture('desk', '#8a5a42', g => { for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? 'rgba(60,30,20,.10)' : 'rgba(255,220,190,.06)'; g.fillRect(0, i * 74, 640, 38); } g.fillStyle = '#f3ead8'; g.beginPath(); g.roundRect(60, 120, 300, 400, 14); g.fill(); g.translate(0, 0); SK.plant(g, 500, 230); g.save(); g.translate(60, 120); g.scale(.55, .55); SK.mug(g, 270, 420); g.restore(); });
const shot = (name, a, b, w, h, r = 0) => { x.save(); x.beginPath(); x.roundRect(a, b, w, h, r); x.clip(); const k = Math.max(w, h) / 640; x.drawImage(pics[name], a + w / 2 - 320 * k, b + h / 2 - 320 * k, 640 * k, 640 * k); x.restore(); };
const now2 = () => { const d = new Date(); return { d, hm: d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M/i, ''), day: d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) }; };

const wall = (() => { const [c, g] = canvasOf(UW, UH), s = g.createLinearGradient(0, 0, 0, UH); s.addColorStop(0, '#2c4467'); s.addColorStop(.5, '#7f8fa8'); s.addColorStop(.78, '#e6b48e'); s.addColorStop(1, '#f2cf97'); g.fillStyle = s; g.fillRect(0, 0, UW, UH); g.fillStyle = '#f9e2b0'; g.beginPath(); g.arc(900, 430, 66, 0, 7); g.fill(); for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,244,222,${rnd(.12, .5)})`; g.beginPath(); g.arc(rnd(0, UW), rnd(0, 300), rnd(1, 2.6), 0, 7); g.fill(); } for (const [y, a, c2, f] of [[490, 50, '#9a7d92', .005], [580, 56, '#5e6488', .0062], [680, 44, '#34416a', .0074]]) { g.fillStyle = c2; g.beginPath(); g.moveTo(0, UH); for (let i = 0; i <= UW; i += 12) g.lineTo(i, y + Math.sin(i * f + y) * a + Math.sin(i * f * 2.3 + y) * a * .3); g.lineTo(UW, UH); g.fill(); } return c; })();
const [art, brush] = canvasOf(1120, 520); brush.fillStyle = '#fffaf0'; brush.fillRect(0, 0, 1120, 520); brush.lineCap = brush.lineJoin = 'round';
/* ── the screen ── */
const ui = { open: 0, openTo: 0, vel: 0, glow: 0, locked: 1, app: null, win: 0, winTo: 0, from: [0, 0, 1, 1], item: -1, text: 'Hello!\nThis is a real notepad. Type on your own keyboard, or press the keys on the laptop.\n', shift: 0, color: 0, liked: {}, mouse: null, lift: 1, liftTo: 1 }, COLORS = [INKY, CORAL, GOLD, TEAL, PLUM];
let hits = [], hot = true, dirty = true, stroke = null; const touch = () => { dirty = true; }, hit2 = (a, b, w, h, fn) => { if (hot) hits.push([a, b, w, h, fn]); };
const APPICONS = { Projects: [PLUM, (a, b) => { box(a - 28, b - 22, 56, 44, 9, '#fbf3e4'); box(a - 28, b - 28, 26, 14, 6, '#fbf3e4'); box(a - 20, b - 4, 40, 6, 3, PLUM); box(a - 20, b + 7, 26, 6, 3, PLUM); }], Notes: [GOLD, (a, b) => { box(a - 22, b - 28, 44, 56, 8, '#fbf3e4'); for (let i = 0; i < 3; i++) box(a - 13, b - 14 + i * 13, i === 2 ? 16 : 26, 5, 2, GOLD); }], Sketch: [CORAL, (a, b) => { pen('#fbf3e4', 9, () => { x.moveTo(a - 24, b + 14); x.bezierCurveTo(a - 14, b - 34, a + 2, b + 34, a + 24, b - 16); }); dot(a + 24, b - 16, 7, '#f8dda6'); }] };
const icon = (n, a, b) => { const [c, f] = APPICONS[n]; box(a - 44, b - 44, 88, 88, 28, c); f(a, b); if (ui.app === n && ui.winTo) dot(a, b + 56, 5, '#fff8ec'); hit2(a - 48, b - 48, 96, 100, () => { if (ui.app === n && ui.winTo) { ui.winTo = 0; return; } ui.app = n; ui.item = -1; ui.from = [a - 44, b - 44, 88, 88]; ui.win = Math.max(ui.win * .3, .001); ui.winTo = 1; }); };
const topbar = () => { x.fillStyle = 'rgba(24,30,48,.42)'; x.fillRect(0, 0, UW, 46); say2(ui.winTo ? ui.app : 'Desktop', 28, 24, 21, '#fff8ec', 700); say2(now2().d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) + '   ' + now2().d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), UW - 96, 24, 21, '#fff8ec', 600, 'right'); pen('#fff8ec', 3.5, () => { x.arc(UW - 46, 24, 10, -.9, Math.PI + .9); x.moveTo(UW - 46, 11); x.lineTo(UW - 46, 23); }); hit2(UW - 110, 0, 110, 62, () => close3()); };
const desktop = () => { x.drawImage(wall, 0, 0); topbar(); const n = now2(); say2(n.hm, UW / 2, 210, 128, '#fff8ec', 700, 'center'); say2(n.day, UW / 2, 300, 30, '#fff3df', 600, 'center'); box(UW / 2 - 190, 668, 380, 118, 38, 'rgba(255,248,236,.24)'); Object.keys(APPICONS).forEach((k, i) => icon(k, UW / 2 - 118 + i * 118, 722)); };
const lockView = () => {      // a drawing program with an unfinished layout in it
  x.fillStyle = '#2f2e2f'; x.fillRect(0, 0, UW, UH); x.fillStyle = '#3b393a'; x.fillRect(0, 0, UW, 54); x.fillStyle = '#373536'; x.fillRect(0, 54, 92, UH); x.fillRect(UW - 236, 54, 236, UH); for (let i = 0; i < 3; i++) dot(28 + i * 26, 27, 8, ['#b8695c', '#c49a55', '#7f9a63'][i]); say2('Portfolio layout', UW / 2, 28, 21, '#cfc9c0', 600, 'center');
  for (let i = 0; i < 9; i++) { if (i === 1) box(16, 78 + i * 62, 60, 50, 10, '#4c5636'); pen('#bdb6ac', 4, () => { const b = 103 + i * 62; if (i % 3 === 0) { x.moveTo(34, b + 12); x.lineTo(58, b - 12); } else if (i % 3 === 1) x.rect(34, b - 11, 24, 22); else x.arc(46, b, 12, 0, 7); }); }
  for (let i = 0; i < 4; i++) { const b = 84 + i * 156; box(UW - 214, b, 90 + i * 17, 13, 5, '#8f8980'); for (let k = 0; k < 3; k++) box(UW - 214, b + 34 + k * 30, 190 - k * 34, 10, 5, '#5a5756'); }
  const X = 236, Y = 168, W3 = 662, H3 = 430; x.fillStyle = '#56603d'; x.fillRect(X, Y, W3, H3); x.fillStyle = '#d9d2bd'; x.beginPath(); x.roundRect(X, Y, 340, H3, [0, 90, 0, 0]); x.fill(); x.fillStyle = '#434c2f'; x.fillRect(X + 340, Y, 130, H3); x.fillStyle = '#e3dcc8'; x.beginPath(); x.roundRect(X + 440, Y + 116, 188, H3 - 116, [94, 94, 0, 0]); x.fill(); x.fillStyle = '#6f7a50'; x.beginPath(); x.roundRect(X + 528, Y + 260, 100, H3 - 260, [50, 50, 0, 0]); x.fill(); pen('#c9b37c', 3, () => x.rect(X + 432, Y + 108, 204, H3 - 100)); for (const [a, b] of [[432, 108], [636, 108], [432, 438], [636, 438]]) box(X + a - 6, Y + b - 6, 12, 12, 2, '#f3ead2');
  box(UW / 2 - 250, UH - 76, 500, 52, 20, 'rgba(226,218,204,.16)'); ['#8a9464', '#c9b37c', '#d9d2bd', '#6f7a50', '#a88a63', '#b7bba0', '#5f6b52', '#cbbfa6', '#93876f'].forEach((c, i) => box(UW / 2 - 232 + i * 53, UH - 68, 38, 36, 11, c)); };
const WX = 80, WY = 66, WW = 1120, WH = 590, P6 = [['desk', 'Project 1'], ['boat', 'Project 2'], ['plant', 'Project 3'], ['moon', 'Project 4'], ['mug', 'Project 5'], ['hills', 'Project 6']];
const frame3 = (t, c) => { x.save(); x.shadowColor = 'rgba(16,16,32,.4)'; x.shadowBlur = 30 * RES; x.shadowOffsetY = 10 * RES; box(WX, WY, WW, WH, 24, PAPER); x.restore(); say2(t, WX + 32, WY + 36, 27, c, 800); dot(WX + WW - 38, WY + 35, 18, SOFT); pen(INKY, 4, () => { const a = WX + WW - 38, b = WY + 35; x.moveTo(a - 6, b - 6); x.lineTo(a + 6, b + 6); x.moveTo(a + 6, b - 6); x.lineTo(a - 6, b + 6); }); hit2(WX + WW - 70, WY, 70, 70, () => { ui.winTo = 0; }); };
const WINDOWS = {
  Projects() { frame3(ui.item < 0 ? 'Projects' : P6[ui.item][1], PLUM); if (ui.item < 0) P6.forEach(([p, n], i) => { const a = WX + 32 + (i % 3) * 356, b = WY + 74 + (i / 3 | 0) * 252; shot(p, a, b, 336, 196, 20); say2(n, a + 6, b + 219, 23, INKY, 700); if (ui.liked[i]) heart(a + 316, b + 216, 8, CORAL, true); hit2(a, b, 336, 240, () => { ui.item = i; }); });
    else { const i = ui.item, on = ui.liked[i]; shot(P6[i][0], WX + 32, WY + 74, 560, 484, 22); say2(P6[i][1], WX + 630, WY + 120, 44, INKY, 800); wrap('A sample project page. Your own project can go here, with its pictures, your role and what you learned.', WX + 630, WY + 186, 430, 25, 38, MUTE); box(WX + 630, WY + 430, 190, 66, 33, SOFT); say2('All projects', WX + 725, WY + 464, 24, INKY, 700, 'center'); hit2(WX + 630, WY + 424, 190, 78, () => { ui.item = -1; }); box(WX + 840, WY + 430, 140, 66, 33, on ? CORAL : SOFT); say2(on ? 'Liked' : 'Like', WX + 910, WY + 464, 24, on ? '#fff8ec' : INKY, 700, 'center'); hit2(WX + 840, WY + 424, 140, 78, () => { ui.liked[i] = !on; }); } },
  Notes() { frame3('Notes', '#a86f17'); x.fillStyle = '#fffaf0'; x.fillRect(WX, WY + 72, WW, WH - 130); x.strokeStyle = 'rgba(88,112,140,.22)'; x.lineWidth = 2; for (let i = 1; i < 11; i++) { x.beginPath(); x.moveTo(WX + 32, WY + 86 + i * 42); x.lineTo(WX + WW - 32, WY + 86 + i * 42); x.stroke(); } F(29, 500, INKY); const lines = []; for (const para2 of ui.text.split('\n')) { let l = ''; for (const c of para2) { if (x.measureText(l + c).width > WW - 80) { const cutAt = l.lastIndexOf(' '); if (cutAt > 20 && c !== ' ') { lines.push(l.slice(0, cutAt)); l = l.slice(cutAt + 1); } else { lines.push(l); l = ''; } } l += c; } lines.push(l); } const view3 = lines.slice(-10); view3.forEach((l, i) => say2(l, WX + 40, WY + 109 + i * 42, 29, INKY, 500)); if (Date.now() % 1000 < 560) { F(29, 500); const w = x.measureText(view3.at(-1)).width; box(WX + 42 + w, WY + 92 + (view3.length - 1) * 42, 3, 32, 1, CORAL); } say2(`${ui.text.trim() ? ui.text.trim().split(/\s+/).length : 0} words`, WX + 32, WY + WH - 28, 20, MUTE, 600); box(WX + WW - 150, WY + WH - 50, 118, 42, 21, SOFT); say2('Clear', WX + WW - 91, WY + WH - 28, 21, INKY, 700, 'center'); hit2(WX + WW - 160, WY + WH - 58, 140, 58, () => { ui.text = ''; }); },
  Sketch() { frame3('Sketch', CORAL); x.save(); x.beginPath(); x.roundRect(WX, WY + 70, WW, 520, [0, 0, 24, 24]); x.clip(); x.drawImage(art, WX, WY + 70); x.restore(); COLORS.forEach((c, i) => { const a = WX + 390 + i * 62; if (ui.color === i) dot(a, WY + 36, 23, SOFT); dot(a, WY + 36, 16, c); hit2(a - 30, WY + 4, 60, 62, () => { ui.color = i; }); }); box(WX + 730, WY + 14, 110, 44, 22, SOFT); say2('Clear', WX + 785, WY + 37, 22, INKY, 700, 'center'); hit2(WX + 720, WY + 6, 130, 60, () => { brush.fillStyle = '#fffaf0'; brush.fillRect(0, 0, 1120, 520); ui.drawn = 0; }); if (!ui.drawn) say2('Draw here', WX + WW / 2, WY + 330, 30, '#c9beb0', 600, 'center'); },
};
const paint = () => { hits = []; x.setTransform(RES, 0, 0, RES, 0, 0); x.globalAlpha = 1; hot = true; if (ui.locked) lockView(); else { desktop(); if (ui.win > .002 && ui.app) { const keep = hits.length; hot = ui.winTo; const e = ss(0, 1, ui.win), [a, b, w, h] = ui.from, k = lerp(w / WW, 1, e), X = lerp(a, WX, e), Y = lerp(b, WY, e); x.save(); x.globalAlpha = ss(0, .5, ui.win); x.translate(X, Y); x.scale(k, lerp(h / WH, 1, e)); x.translate(-WX, -WY); if (hot) hit2(WX, WY, WW, WH, () => {}); WINDOWS[ui.app](); x.restore(); if (e < .97) hits.length = keep; hot = true; } if (ui.mouse) { x.save(); x.translate(ui.mouse.x, ui.mouse.y); x.beginPath(); x.moveTo(0, 0); x.lineTo(0, 25); x.lineTo(6.5, 19); x.lineTo(11, 29); x.lineTo(15.5, 27); x.lineTo(11, 17.5); x.lineTo(19, 17); x.closePath(); x.fillStyle = '#fffaf0'; x.fill(); x.strokeStyle = INKY; x.lineWidth = 2.4; x.lineJoin = 'round'; x.stroke(); x.restore(); } }
  if (ui.glow < 1) { x.fillStyle = `rgba(9,10,15,${1 - ui.glow})`; x.fillRect(0, 0, UW, UH); } screenMap.needsUpdate = true; };
/* ── typing ── */
const typeKey = (code, char) => { if (ui.locked) { ui.locked = 0; touch(); return; } if (code === 'Escape') { if (ui.item >= 0 && ui.app === 'Projects') ui.item = -1; else ui.winTo = 0; } else if (ui.app === 'Notes' && ui.winTo) { if (code === 'Backspace') ui.text = ui.text.slice(0, -1); else if (code === 'Enter') ui.text += '\n'; else if (char && ui.text.length < 900) ui.text += char; } touch(); };
const open3 = () => { ui.openTo = 1; tell(); }, close3 = () => { for (let i = 0; i < 11; i++) setTimeout(() => { const k = keys[14 + Math.floor(Math.random() * 38)]; k.press = .13; if (k.out2) typeKey(k.code, k.out2); typing.at = performance.now(); }, i * 105); };
const tell = () => canvas.setAttribute('aria-label', ui.openTo ? 'Open laptop with Projects, Notes and Sketch apps. Click the screen or press any key to start, press Escape to close a window, and click the edge of the lid to close the laptop.' : 'Closed laptop seen from above. Click it, or press Enter, to open it.'); canvas.tabIndex = 0;
let tick = -1; const ANGLE = rad(116);
function live(dt) {
  glide(ui, ui.openTo, dt, 1.25, 'open', 'vel'); if (ui.open < 0) { ui.open = 0; ui.vel = 0; } if (Math.abs(ui.openTo - ui.open) < .0004 && Math.abs(ui.vel) < .002) { ui.open = ui.openTo; ui.vel = 0; }
  lid.rotation.x = -ANGLE * ui.open; const lit = ui.open > .32 ? 1 : 0; if (ui.glow !== lit) { ui.glow = damp(ui.glow, lit, 6, dt); if (Math.abs(ui.glow - lit) < .004) ui.glow = lit; touch(); } if (ui.open === 0 && !ui.locked) Object.assign(ui, { locked: 1, win: 0, winTo: 0 });
  if (ui.win !== ui.winTo) { ui.win = damp(ui.win, ui.winTo, 12, dt); if (Math.abs(ui.win - ui.winTo) < .003) ui.win = ui.winTo; touch(); } spill.intensity = ui.glow * 1.1; lap.position.z = 0 ; lapZ = damp(lapZ, lap.position.z, 7, dt); lap.position.z = lapZ;
  for (const k of keys) { k.press = Math.max(0, k.press - dt); const d = k.press > 0 || (k.l === 'Shift' && ui.shift) ? 1 : 0; if (k.down !== d) { k.down = damp(k.down, d, 34, dt); if (Math.abs(k.down - d) < .01) k.down = d; k.g.position.y = DECK + .045 - k.down * .04; } }
  const s = Math.floor(Date.now() / 500); if (s !== tick) { tick = s; touch(); } if (dirty && ui.open > 0) { dirty = false; paint(); }
}
let lapZ = 0;
/* ───────────── view & input ───────────── */
const UP = Math.PI / 2 - .001, LOW = .62, VIEWS = { full: { h: 8.2, w: 6.9 }, close: { h: 4.5, w: 6.9 } }, cam = { ...VIEWS.full }, damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
let view = 'full', turn = 0, turnTo = 0, tilt = UP, tiltTo = UP, drag = null, held = null;
const zoom = document.getElementById('zoom'), angle = document.getElementById('angle'), deg = document.getElementById('deg');
zoom.onclick = () => { view = view === 'full' ? 'close' : 'full'; zoom.setAttribute('aria-pressed', view === 'close'); };
const showAngle = () => { const a = Math.round(Math.atan2(Math.sin(turnTo), Math.cos(turnTo)) * 180 / Math.PI); angle.value = a; deg.value = a + '°'; };
angle.oninput = () => { const T = Math.PI * 2, a = Math.abs(angle.value) < 4 ? 0 : +angle.value; turnTo = rad(a) + Math.round((turnTo - rad(a)) / T) * T; deg.value = a + '°'; };
const ray = new THREE.Raycaster(), flat = new THREE.Plane(V(0, 1, 0), -.4), hit = V(), nib = new THREE.Vector2();

const lidBox = new THREE.Mesh(new THREE.BoxGeometry(LW, .2, LD)); lidBox.position.set(0, .05, LD / 2 - .06); lidBox.visible = false; lid.add(lidBox); const baseBox = new THREE.Mesh(new THREE.BoxGeometry(LW, LH, LD)); baseBox.position.y = .14; baseBox.visible = false; lap.add(baseBox);
const aimAt = e => { const r = canvas.getBoundingClientRect(); nib.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(nib, camera); const L = ray.intersectObject(lidBox, false)[0], Bx = ray.intersectObject(baseBox, false)[0], G = ui.open > .9 && ray.intersectObject(glass, false)[0]; if (G) return { part: 'glass', p: { x: G.uv.x * UW, y: (1 - G.uv.y) * UH } }; if (L && (!Bx || L.distance < Bx.distance)) return { part: 'lid' }; if (Bx) { const q = lap.worldToLocal(Bx.point.clone()), k = keys.find(k => Math.abs(q.x - k.x0) < k.w * U / 2 && Math.abs(q.z - k.z0) < U / 2); return k ? { part: 'key', k } : { part: 'base' }; } return { part: null }; };
const strokeTo = p => { const a = p.x - WX, b = p.y - WY - 70; if (stroke) { brush.strokeStyle = COLORS[ui.color]; brush.lineWidth = 7; brush.beginPath(); brush.moveTo(stroke[0], stroke[1]); brush.lineTo(a + .01, b); brush.stroke(); } stroke = [a, b]; ui.drawn = 1; touch(); };
const tap = q => { if (q.part === 'glass') { for (let i = hits.length - 1; i >= 0; i--) { const [a, b, w, h, fn] = hits[i]; if (q.p.x >= a && q.p.x <= a + w && q.p.y >= b && q.p.y <= b + h) { fn(); break; } } touch(); } else if (q.part === 'lid') ui.openTo ? close3() : open3(); else if (!ui.openTo) open3(); };
const hitKey = k => { k.press = .13; if (k.l === 'Shift') { ui.shift ^= 1; return; } typeKey(k.code, k.out2 && (ui.shift ? k.out2.toUpperCase() : k.out2)); if (k.out2) ui.shift = 0; };
canvas.addEventListener('pointerdown', e => { const q = aimAt(e); drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, q }; canvas.setPointerCapture?.(e.pointerId); if (q.part === 'key' && ui.open > .9) { hitKey(q.k); drag.done = true; } else if (q.part === 'glass' && ui.app === 'Sketch' && ui.winTo && !ui.locked && ui.win > .95 && q.p.y > WY + 72 && q.p.y < WY + WH && q.p.x > WX && q.p.x < WX + WW) { drag.draw = true; stroke = null; strokeTo(q.p); strokeTo(q.p); } });
canvas.addEventListener('pointermove', e => { const q = aimAt(e); if (e.pointerType === 'mouse') { const m = q.part === 'glass' ? q.p : null; if (m || ui.mouse) { ui.mouse = m; touch(); } } if (!drag) { canvas.style.cursor = q.part === 'glass' && !ui.locked ? 'none' : q.part ? 'pointer' : 'grab'; return; }
  if (drag.draw) { if (q.part === 'glass') strokeTo(q.p); else stroke = null; return; } if (drag.done) return; if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 7) drag.moved = true; if (drag.moved && drag.q.part !== 'glass') { turnTo += (e.clientX - drag.x) * .009; tiltTo = clamp(tiltTo + (e.clientY - drag.y) * .006, LOW, UP); showAngle(); } drag.x = e.clientX; drag.y = e.clientY; });
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { if (drag && t === 'pointerup' && !drag.moved && !drag.done && !drag.draw) tap(drag.q); drag = null; stroke = null; }); canvas.addEventListener('pointerleave', () => { if (ui.mouse) { ui.mouse = null; touch(); } });
addEventListener('keydown', e => { if (e.target === angle || e.ctrlKey || e.metaKey || e.altKey || e.key === 'Tab') return; if (e.target === zoom && (e.key === 'Enter' || e.key === ' ')) return; if (!ui.openTo) { if (e.key === 'Enter') { open3(); e.preventDefault(); } return; } if (ui.open < .9) return; const k = keys.find(k => k.code === e.code); if (k && k.l !== 'Shift') k.press = .13; if (e.key.length === 1 || ['Enter', 'Backspace', 'Escape'].includes(e.key)) { typeKey(e.code, e.key.length === 1 ? e.key : ''); e.preventDefault(); } });
zoom.addEventListener('click', () => zoom.blur()); tell();


return { rig, VIEWS, step(dt) { for (const k in cam) cam[k] = damp(cam[k], VIEWS[view][k], 5, dt); turn = damp(turn, turnTo, 7, dt); tilt = damp(tilt, tiltTo, 7, dt); rig.rotation.y = turn; live(dt); }, get cam() { return cam; }, get turn() { return turn; }, get tilt() { return tilt; }, aim(a, b) { if (a !== null) turnTo = a; if (b !== null) tiltTo = b; }, get turnTo() { return turnTo; }, look(v) { view = v; }, busy() { return !!drag; }, put() { ui.winTo = 0; }, wide() { return cam.w; }, open: open3, poke() { ui.openTo ? close3() : open3(); }, inside() { return ui.winTo || ui.item >= 0; }, lite(on) { for (const k of keys) k.g.children.forEach(m => { m.castShadow = on; }); } };
};

/* ═════════════ journal ═════════════ */
const make_journal = async env => {
const { canvas, addEventListener, camera, scene, document, canvas: stage } = env; let seed = 7; const rnd = (a = -1, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647; };
/* ───────────── the desk, in the character's own units: 1 unit is about 14 cm, he stands 12.3 tall ───────────── */
const TOP = 5.15, WIDE = 10.2, DEEP = 4.9, rig = new THREE.Group(); scene.add(rig);
const add = (geo, mat, parent = rig, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
/* a box with softly rounded edges */
function soft(w, h, d, r = .08, seg = 5) {
  const n = seg * 2 + 1, g = new THREE.BoxGeometry(1, 1, 1, n, n, n).toNonIndexed(), p = g.attributes.position, m = g.attributes.normal, bx = w / 2 - r, by = h / 2 - r, bz = d / 2 - r, half = .5 / n, q = V(), s = Math.sign;
  for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i); q.set(X - s(X) * half, Y - s(Y) * half, Z - s(Z) * half).normalize(); p.setXYZ(i, bx * s(X) + q.x * r, by * s(Y) + q.y * r, bz * s(Z) + q.z * r); m.setXYZ(i, q.x, q.y, q.z); }
  return g;
}
const block = (w, h, d, x, y, z, mat, r, parent) => { const m = add(soft(w, h, d, r), mat, parent); m.position.set(x, y, z); return m; };
/* a turned form: radius and height stops, smoothed */
const turned = (stops, seg = 56, smooth = true) => { let pts = stops.map(([r, y]) => new THREE.Vector2(r, y)); if (smooth) pts = new THREE.SplineCurve(pts).getPoints(stops.length * 8).map(q => q.setX(Math.max(q.x, 0))); return new THREE.LatheGeometry(pts, seg); };
/* a rod between two points, thicker at one end, with rounded ends */
const rod = (a, b, ra, rb, mat, parent) => { const L = a.distanceTo(b), k = [[0, -rb * .5]]; for (let i = 1; i <= 6; i++) { const t = i / 6 * Math.PI / 2; k.push([Math.sin(t) * rb, -Math.cos(t) * rb * .5]); } for (let i = 0; i <= 6; i++) { const t = i / 6 * Math.PI / 2; k.push([Math.cos(t) * ra, L + Math.sin(t) * ra * .5]); }
  const m = add(turned(k, 32, false), mat, parent); m.position.copy(b); m.quaternion.setFromUnitVectors(V(0, 1, 0), a.clone().sub(b).normalize()); return m; };

/* ───────────── materials ───────────── */
/* Wood: long, quiet grain running along one axis, drawn from the object's own position so it never stretches. */
const wood = (base, axis = 'x', o = {}) => {
  const m = new THREE.MeshPhysicalMaterial({ color: col(base), roughness: .52, clearcoat: .16, clearcoatRoughness: .42, ...o });
  m.onBeforeCompile = p => {
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = (modelMatrix * vec4(position, 1.)).xyz * 0. + position + vec3(modelMatrix[3][0] * 1.7, modelMatrix[3][1] * 2.3, modelMatrix[3][2]);');
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vG;
      float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 g = ${axis === 'x' ? 'vG' : axis === 'y' ? 'vG.yzx' : 'vG.zxy'}; float warp = n3(g * vec3(.35, .9, .9)) * 2.4, ring = .5 + .5 * sin((g.y * 2.2 + g.z * 3.4 + warp) * 4.2), fine = n3(g * vec3(1.1, 26., 26.)), broad = n3(g * vec3(.22, 1.6, 1.6) + 7.);
        diffuseColor.rgb *= mix(.8, 1.1, broad) * mix(.9, 1.04, smoothstep(.1, .9, ring)) * mix(.93, 1.04, fine); }`);
  };
  m.customProgramCacheKey = () => 'wood' + axis; return m;
};
/* The top's own wood: each board is a different cut of the same tree, with a fine seam between. */
const boards = new THREE.MeshPhysicalMaterial({ color: col('#bd9a74'), roughness: .56, clearcoat: .12, clearcoatRoughness: .4 });
boards.onBeforeCompile = p => {
  p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position;');
  p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 vG; float gRough;
    float h2(vec2 p){ p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.3); }
    float n2(vec2 x){ vec2 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
    float fbm(vec2 p){ return n2(p) * .55 + n2(p * 2.1 + 3.7) * .28 + n2(p * 4.3 + 9.1) * .17; }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
    { float B = ${(DEEP / 4).toFixed(4)}, t = (vG.z + ${(DEEP / 2).toFixed(3)}) / B, id = clamp(floor(t), 0., 3.), f = t - id, px = fwidth(t);
      vec2 q = vec2(vG.x + id * 17.3, vG.z + id * 5.1);
      float heart = (f - .5 - .22 * sin(id * 2.4 + 1.)) * 2.1, sway = (fbm(vec2(q.x * .13, id * 9.)) - .5) * 1.3, arch = sqrt(pow(heart + sway, 2.) + .02 + .10 * pow(sin(q.x * .19 + id * 2.), 2.)) * 2.4;       // rings run long and close up toward the board's edge
      float ring = arch * 2.5 + fbm(vec2(q.x * .16, q.y * 1.7)) * .9, saw = fract(ring), line = smoothstep(.25, .93, saw) * (1. - smoothstep(.93, 1., saw)), pore = n2(vec2(q.x * 1.1, q.y * 46.)) * .6 + n2(vec2(q.x * 2.6, q.y * 95.)) * .4, broad = fbm(vec2(q.x * .16, q.y * 1.3));
      float tone = .94 + .09 * fract(id * .618 + .2), seam = 1. - smoothstep(px * .6, px * .6 + .012, min(f, 1. - f)) * 1.; if (id < .5 && f < .5) seam = 0.; if (id > 2.5 && f > .5) seam = 0.;
      diffuseColor.rgb *= tone * mix(.95, 1.05, broad) * mix(1.02, .915, line) * mix(.93, 1.05, pore) * mix(1., .68, seam); diffuseColor.rgb *= mix(vec3(1.), vec3(1.03, .99, .95), broad); gRough = line; }`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor += gRough * .12;');
};
const plain = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: col(c), roughness: .6, sheen: .15, sheenRoughness: .6, ...o });
const WALNUT = '#c8a48a', walnut = wood(WALNUT, 'x'), walnutZ = wood(WALNUT, 'z'), walnutY = wood('#b78d63', 'y'), inside = wood('#a37c55', 'x');
const cream = plain('#e2d6c4', { roughness: .55, clearcoat: .12, clearcoatRoughness: .5 }), mustard = plain('#c4812c', { roughness: .48, clearcoat: .22, clearcoatRoughness: .4 }), navy = plain('#26345a'), charcoal = plain('#2f3036', { roughness: .5 }), brass = new THREE.MeshStandardMaterial({ color: '#c9a25c', metalness: .85, roughness: .34 }), clay = plain('#b5653f', { roughness: .75 }), paper = plain('#efe8da', { roughness: .85 }), leafMat = plain('#5f7d4c', { roughness: .55, side: THREE.DoubleSide }), leafDark = plain('#4a6840', { roughness: .55, side: THREE.DoubleSide });


/* ───────────── the journal. Page 3 × 4.2, lying on the desk with its spine along z ───────────── */
const W0 = 3, H0 = 4.2, THICK = .64, TH = .14, S = THICK + TH, N = 12, CW = W0 + .17, CH = H0 + .24, book = new THREE.Group(), lift = .03; rig.add(book);
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const texOf = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

/* ── what is on the pages: quiet paper, handwriting as loops, a few pencil sketches ── */
const PW = 720, PH = 1008, INK = '#33405f', LEAD = '#5d544d', OCHRE = '#c98a35', CLAY = '#b8674a', SAGE = '#7d8f69';
const line = (x, pts, c = LEAD, w = 4, close = false) => {        // a hand-drawn stroke through points, slightly unsteady
  const q = pts.map(([a, b]) => [a + rnd() * 1.6, b + rnd() * 1.6]); x.strokeStyle = c; x.lineWidth = w; x.lineCap = x.lineJoin = 'round'; x.beginPath(); const n = q.length, at = i => close ? q[(i + n) % n] : q[clamp(i, 0, n - 1)];
  x.moveTo(...q[0]); for (let i = 0; i < (close ? n : n - 1); i++) { const a = at(i - 1), b = at(i), d = at(i + 1), e = at(i + 2); x.bezierCurveTo(b[0] + (d[0] - a[0]) / 6, b[1] + (d[1] - a[1]) / 6, d[0] - (e[0] - b[0]) / 6, d[1] - (e[1] - b[1]) / 6, d[0], d[1]); } x.stroke();
};
const ring = (x, cx, cy, rx, ry, c, w) => line(x, Array.from({ length: 10 }, (_, i) => [cx + Math.cos(i * .628) * rx, cy + Math.sin(i * .628) * ry]), c, w, true);
const wash = (x, cx, cy, rx, ry, c, o = .3) => { x.save(); x.globalAlpha = o; x.fillStyle = c; x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.fill(); x.restore(); };
const writing = (x, x0, y, len, c = INK) => { let p = x0; const end = x0 + len; while (p < end - 26) { const word = Math.min(rnd(38, 118), end - p), pts = []; let big = 0, a = 0; x.strokeStyle = c; x.lineWidth = 3; x.lineCap = x.lineJoin = 'round'; x.beginPath(); for (let i = 0; i <= word * 1.1; i++) { a += .42; if (i % 15 === 0) big = rnd(0, 1) > .74 ? rnd(8, 15) : rnd(-2, 1.5); const up = 7 + big * Math.max(0, Math.sin(a * 1)) , X = p + i / 1.1 + Math.cos(a) * 4.2 + (Math.sin(a) > 0 ? up * .22 : 0), Y = y - 6 - Math.sin(a) * up; i ? x.lineTo(X, Y) : x.moveTo(X, Y); } x.stroke(); p += word + 18; } };
const ruled = x => { x.strokeStyle = 'rgba(88,112,140,.26)'; x.lineWidth = 2; for (let y = 190; y < PH - 70; y += 50) { x.beginPath(); x.moveTo(62, y); x.lineTo(PW - 62, y); x.stroke(); } };
const dots = x => { x.fillStyle = 'rgba(98,92,86,.3)'; for (let y = 90; y < PH - 60; y += 40) for (let a = 80; a < PW - 60; a += 40) { x.beginPath(); x.arc(a, y, 2.4, 0, 7); x.fill(); } };
const heading = (x, w = 210, c = CLAY) => { writing(x, 66, 132, w, INK); line(x, [[64, 152], [64 + w * .5, 156], [64 + w, 151]], c, 5); };
const entry = (x, rows, from = 240, w = PW - 130) => { for (let i = 0; i < rows; i++) writing(x, 66, from + i * 50 - 5, i === rows - 1 ? w * rnd(.35, .7) : w * rnd(.9, 1)); };
const SK = {
  sun: (x, a, b, r) => { wash(x, a, b, r, r, OCHRE, .45); ring(x, a, b, r, r, OCHRE, 5); for (let i = 0; i < 10; i++) { const t = i * .628; line(x, [[a + Math.cos(t) * r * 1.35, b + Math.sin(t) * r * 1.35], [a + Math.cos(t) * r * 1.75, b + Math.sin(t) * r * 1.75]], OCHRE, 5); } },
  mug: (x, a, b) => { wash(x, a, b + 6, 92, 84, CLAY, .28); line(x, [[a - 95, b - 80], [a - 90, b + 20], [a - 62, b + 88], [a + 62, b + 88], [a + 90, b + 20], [a + 95, b - 80]], LEAD, 5); ring(x, a, b - 80, 95, 22, LEAD, 5); wash(x, a, b - 76, 80, 15, '#5b3526', .7); line(x, [[a + 94, b - 46], [a + 150, b - 40], [a + 146, b + 22], [a + 86, b + 32]], LEAD, 5); for (const k of [-34, 4, 42]) line(x, [[a + k, b - 122], [a + k + 13, b - 146], [a + k - 7, b - 172], [a + k + 8, b - 198]], LEAD, 4); },
  plant: (x, a, b) => { wash(x, a, b + 74, 72, 52, OCHRE, .4); line(x, [[a - 78, b + 20], [a - 58, b + 126], [a + 58, b + 126], [a + 78, b + 20]], LEAD, 5); line(x, [[a - 88, b + 20], [a, b + 23], [a + 88, b + 19]], LEAD, 6); for (const [dx, dy, s] of [[-105, -92, 1], [-52, -170, 1], [10, -215, 1], [66, -160, -1], [112, -84, -1]]) { const mx = a + dx * .45 - s * 14, my = b + dy * .55; line(x, [[a, b + 16], [mx, my], [a + dx, b + dy]], SAGE, 5); x.save(); x.translate(a + dx, b + dy); x.rotate(Math.atan2(dy, dx) + Math.PI / 2); wash(x, 0, 0, 21, 44, SAGE, .5); line(x, [[0, 46], [-22, 4], [0, -46], [22, 4]], '#5f7150', 4, true); line(x, [[0, 40], [0, -30]], '#5f7150', 3); x.restore(); } },
  hills: (x, a, b) => { SK.sun(x, a + 118, b - 168, 38); wash(x, a - 60, b + 6, 190, 62, SAGE, .3); wash(x, a + 130, b + 20, 160, 46, SAGE, .24); line(x, [[a - 262, b + 50], [a - 176, b - 44], [a - 92, b - 128], [a - 18, b - 38], [a + 40, b + 20]], LEAD, 5); line(x, [[a - 30, b - 48], [a + 62, b - 92], [a + 150, b - 20], [a + 262, b + 48]], LEAD, 5); line(x, [[a - 122, b - 96], [a - 100, b - 78], [a - 82, b - 98], [a - 62, b - 80]], LEAD, 4); line(x, [[a - 270, b + 62], [a - 90, b + 70], [a + 90, b + 60], [a + 270, b + 66]], LEAD, 5); },
  boat: (x, a, b) => { wash(x, a, b + 34, 118, 32, CLAY, .35); line(x, [[a - 142, b + 8], [a - 96, b + 66], [a + 92, b + 66], [a + 142, b + 8]], LEAD, 5); line(x, [[a - 142, b + 8], [a, b + 14], [a + 142, b + 8]], LEAD, 5); line(x, [[a, b + 10], [a, b - 186]], LEAD, 5); line(x, [[a + 10, b - 172], [a + 60, b - 100], [a + 104, b - 18], [a + 10, b - 12]], LEAD, 5); line(x, [[a - 10, b - 140], [a - 52, b - 70], [a - 74, b - 18], [a - 10, b - 14]], LEAD, 5); for (const r of [98, 126]) line(x, Array.from({ length: 11 }, (_, i) => [a - 200 + i * 40, b + r + (i % 2 ? 8 : -4)]), '#6d8ba4', 4); },
  moon: (x, a, b) => { for (let i = 0; i < 5; i++) { const c = a - 208 + i * 104; ring(x, c, b, 36, 36, INK, 4); if (i < 4) wash(x, c, b, 33 * (1 - i * .22), 33, INK, .5); } for (const [p, q] of [[-150, -92], [40, -118], [170, -84], [-60, 96], [120, 92]]) for (const t of [0, .785, 1.57, 2.356]) line(x, [[a + p + Math.cos(t) * 13, b + q + Math.sin(t) * 13], [a + p - Math.cos(t) * 13, b + q - Math.sin(t) * 13]], OCHRE, 3.5); },
};
const LAYOUT = [
  x => { SK.sun(x, 360, 360, 66); writing(x, 214, 590, 300); line(x, [[190, 624], [360, 630], [530, 622]], CLAY, 5); },                                   // first page
  x => dots(x),
  x => { ruled(x); heading(x); entry(x, 13); },
  x => { dots(x); SK.mug(x, 350, 470); writing(x, 250, 640, 210); },
  x => { ruled(x); heading(x, 260, OCHRE); entry(x, 7); entry(x, 5, 640); },
  x => { heading(x, 170, SAGE); for (let i = 0; i < 9; i++) { const y = 250 + i * 74; line(x, [[74, y - 32], [108, y - 33], [109, y], [75, y + 1]], LEAD, 4, true); if (i < 5) line(x, [[80, y - 18], [92, y - 5], [120, y - 44]], CLAY, 6); writing(x, 140, y - 4, rnd(230, 480)); } },
  x => { SK.hills(x, 360, 470); writing(x, 130, 640, 440); writing(x, 130, 690, 300); },
  x => { ruled(x); heading(x, 230); entry(x, 14); },
  x => { dots(x); SK.plant(x, 360, 500); },
  x => { heading(x, 200, OCHRE); x.strokeStyle = 'rgba(93,84,77,.5)'; x.lineWidth = 3; for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) x.strokeRect(66 + j * 298, 196 + i * 124, 290, 116); for (let i = 0; i < 9; i++) { const j = i % 2, r = i >> 1; writing(x, 84 + j * 298, 246 + r * 124, rnd(120, 240)); if (i % 3) writing(x, 84 + j * 298, 290 + r * 124, rnd(90, 200), LEAD); } },
  x => { ruled(x); heading(x); entry(x, 9); SK.sun(x, 560, 850, 34); },
  x => { SK.boat(x, 360, 500); writing(x, 200, 720, 330); },
  x => { dots(x); SK.moon(x, 360, 430); writing(x, 150, 620, 420); writing(x, 150, 670, 280); },
  x => { ruled(x); heading(x, 180, SAGE); entry(x, 6); },
];
const paperMap = k => { const [c, x] = canvasOf(PW, PH); x.fillStyle = '#efe4d0'; x.fillRect(0, 0, PW, PH); for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(${rnd() > 0 ? '120,96,66' : '255,252,244'},.016)`; x.beginPath(); x.ellipse(rnd(0, PW), rnd(0, PH), rnd(4, 60), rnd(2, 26), rnd(0, 3), 0, 7); x.fill(); } (LAYOUT[k] || (k % 2 ? dots : ruled))(x); return texOf(c); };

/* ── the shape of paper: every sheet and both page blocks are the same bendable curve, rising out of the gutter ── */
const NS = 40, NZ = 12, R0 = .2, along = Array.from({ length: NS + 1 }, (_, i) => { const u = i / NS; return W0 * (u < .5 ? 2 * u * u * .9 + u * .1 : 1 - (2 * (1 - u) * (1 - u) * .9 + (1 - u) * .1)); });
const half = s => { const d = s - (W0 - R0); return H0 / 2 - R0 + (d > 0 ? Math.sqrt(Math.max(0, R0 * R0 - d * d)) : R0); };
const rise = (x, h, g) => h * (1 - g * Math.exp(-x / (.1 + h * .42))) + g * (.03 + h * .13) * Math.exp(-(((x - .72) / .5) ** 2)), slope = (x, h, g) => (rise(x + .004, h, g) - rise(Math.max(0, x - .004), h, g)) / (x < .004 ? x + .004 : .008);
const curveX = new Float32Array(NS + 1), curveY = new Float32Array(NS + 1);
const rest = (h, g, side, gut) => { let x = 0; curveX[0] = side * gut; curveY[0] = rise(0, h, g); for (let i = 1; i <= NS; i++) { const ds = along[i] - along[i - 1], a = Math.atan(slope(x + ds / 2, h, g)); x += Math.cos(a) * ds; curveX[i] = side * (gut + x); curveY[i] = rise(x, h, g); } };

const sheetMat = map => new THREE.MeshPhysicalMaterial({ map, roughness: .86, sheen: .12, sheenRoughness: .7, vertexColors: true });
class Leaf {
  constructor(i) {
    this.t = this.v = this.to = 0; this.i = i; this.key = '';
    const n = (NS + 1) * (NZ + 1), pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3), nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3), tone = new Float32Array(n * 3), uv = [new Float32Array(n * 2), new Float32Array(n * 2)], ix = [];
    for (let a = 0; a <= NS; a++) for (let b = 0; b <= NZ; b++) { const k = a * (NZ + 1) + b, z = lerp(-1, 1, b / NZ) * half(along[a]), u = along[a] / W0, d = lerp(.62, 1, ss(-.02, .2, u)); uv[0].set([u, .5 - z / H0], k * 2); uv[1].set([1 - u, .5 - z / H0], k * 2); tone.set([d, d * lerp(.97, 1, d), d * lerp(.93, 1, d)], k * 3); if (a < NS && b < NZ) ix.push(k, k + 1, k + NZ + 1, k + 1, k + NZ + 2, k + NZ + 1); }
    this.pos = pos; this.nor = nor; this.group = new THREE.Group(); book.add(this.group);
    this.faces = [0, 1].map(f => { const g = new THREE.BufferGeometry(); g.setIndex(ix); g.setAttribute('position', pos); g.setAttribute('normal', nor); g.setAttribute('uv', new THREE.BufferAttribute(uv[f], 2)); g.setAttribute('color', new THREE.BufferAttribute(tone, 3)); const m = add(g, sheetMat(paperMap((i - 1) * 2 + f)), this.group); m.material.side = f ? THREE.BackSide : THREE.FrontSide; m.material.shadowSide = THREE.DoubleSide; m.frustumCulled = false; m.castShadow = !f; return m; });
  }
  /* t: 0 lying on the right, 1 lying on the left. In between the free edge leads, then trails as it falls. */
  shape(hR, hL, g, gut, peel) {
    const t = this.t, key = [t, hR, hL, g, gut, peel].map(v => v.toFixed(4)).join(); if (key === this.key) return; this.key = key;
    const p = this.pos.array, air = Math.sin(Math.PI * t), ep = .006;
    for (let b = 0; b <= NZ; b++) {
      const w = b / NZ * 2 - 1, tt = clamp(t + air * .035 * w, 0, 1), bend = air * lerp(1.15, -1.25, ss(.1, .95, t)); let x = 0, y = lerp(rise(0, hR, g), rise(0, hL, g), tt) + ep, xr = 0, xl = 0;
      for (let a = 0; a <= NS; a++) {
        if (a) { const ds = along[a] - along[a - 1], u = (along[a] + along[a - 1]) / 2 / W0, A = Math.atan(slope(xr + ds / 2, hR, g)), B = Math.PI - Math.atan(slope(xl + ds / 2, hL, g)); xr += Math.cos(A) * ds; xl -= Math.cos(B) * ds;
          const curl = peel * ss(.45, 1, u) * ss(-.6, 1, w) * (t < .5 ? 1 : -1), th = lerp(A, B, tt) + bend * (u - .42) * ss(0, .25, u) + curl; x += Math.cos(th) * ds; y += Math.sin(th) * ds; }
        const floor = (x >= 0 ? rise(x, hR, g) : rise(-x, hL, g)) + ep, k = (a * (NZ + 1) + b) * 3; y = Math.max(y, floor);
        p[k] = x + gut * lerp(1, -1, tt) * (1 - g) + gut * g * 0; p[k + 1] = y; p[k + 2] = w * half(along[a]);
      }
    }
    this.pos.needsUpdate = true; const G = this.faces[0].geometry; G.computeVertexNormals(); this.nor.needsUpdate = true;
  }
}
/* A block of closed pages: only its edges show, so it is a wall that follows the same curve. */
const edgeMap = (() => { const [c, x] = canvasOf(8, 256); x.fillStyle = '#e6d8bf'; x.fillRect(0, 0, 8, 256); for (let y = 0; y < 256; y += 8) { x.fillStyle = `rgba(122,92,60,${rnd(.16, .42)})`; x.fillRect(0, y + rnd(0, 3), 8, 2.4); } return texOf(c); })();
class Block {
  constructor(side) { this.side = side; const n = NS * 2 + 3, m = n + 1; this.n = m; this.pos = new THREE.BufferAttribute(new Float32Array(m * 6), 3); this.uv = new THREE.BufferAttribute(new Float32Array(m * 4), 2); const ix = []; for (let i = 0; i < m - 1; i++) side > 0 ? ix.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3) : ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const g = new THREE.BufferGeometry(); g.setIndex(ix); g.setAttribute('position', this.pos); g.setAttribute('uv', this.uv); this.mesh = add(g, new THREE.MeshPhysicalMaterial({ map: edgeMap, roughness: .85, side: THREE.DoubleSide }), book); this.mesh.frustumCulled = false; }
  shape(h, g, gut) { this.mesh.visible = h > .004; const key = h.toFixed(4) + g.toFixed(4) + gut.toFixed(4); if (key === this.key) return; this.key = key; rest(h, g, this.side, gut * (1 - g)); const p = this.pos.array, q = this.uv.array;
    for (let i = 0; i < this.n; i++) { const a = i <= NS ? i : i <= NS + 1 ? NS : Math.max(0, 2 * NS + 1 - i), z = (i <= NS ? 1 : -1) * half(along[a]), k = i * 6; p[k] = p[k + 3] = curveX[a]; p[k + 1] = 0; p[k + 4] = curveY[a]; p[k + 2] = p[k + 5] = z; q.set([i * .1, 0, i * .1, curveY[a] / THICK], i * 4); }
    this.pos.needsUpdate = this.uv.needsUpdate = true; this.mesh.geometry.computeVertexNormals(); }
}

/* ── covers, spine, band and ribbon ── */
const NAVY = '#46573a', hide = o => { const m = new THREE.MeshPhysicalMaterial({ color: col(NAVY), roughness: .6, clearcoat: .14, clearcoatRoughness: .5, sheen: .25, sheenRoughness: .6, ...o });
  m.onBeforeCompile = p => { p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position;');
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vG; float gh(vec2 p){ p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.3); }
      float gn(vec2 x){ vec2 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n{ float a = gn(vG.xz * 1.6), b = gn(vG.xz * 34. + 5.); diffuseColor.rgb *= mix(.92, 1.08, a) * mix(.95, 1.04, b); }'); };
  m.customProgramCacheKey = () => 'hide'; return m; }, leather = hide({});
const board = (w, h, th, r, inner) => { const b = .055, o = new THREE.Shape(), y = h / 2 - b, x0 = b, x1 = w - b; o.moveTo(x0, -y); o.lineTo(x1 - r, -y); o.absarc(x1 - r, -y + r, r, -Math.PI / 2, 0); o.lineTo(x1, y - r); o.absarc(x1 - r, y - r, r, 0, Math.PI / 2); o.lineTo(x0, y); o.closePath(); const g = new THREE.ExtrudeGeometry(o, { depth: th - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 8, curveSegments: 20 }); g.translate(0, 0, -(th - b * 2) / 2); g.rotateX(-Math.PI / 2); return g; };
const lining = (() => { const [c, x] = canvasOf(PW, PH); x.fillStyle = '#5a6140'; x.fillRect(0, 0, PW, PH); x.strokeStyle = 'rgba(226,222,190,.28)'; x.lineWidth = 5; x.lineCap = 'round'; for (let r = 0; r < 13; r++) for (let q = 0; q < 9; q++) { const a = q * 90 + (r % 2 ? 45 : 0), b = r * 84 + 20; x.save(); x.translate(a, b); x.rotate((r + q) % 2 ? .7 : -.7); x.beginPath(); x.ellipse(0, 0, 9, 24, 0, 0, 7); x.moveTo(0, 24); x.lineTo(0, -8); x.stroke(); x.restore(); } return texOf(c); })();
function cover(front) {
  const G = new THREE.Group(); book.add(G); add(board(CW, CH, TH, .24), leather, G);
  const o = new THREE.Shape(), w = W0 + .02, h = H0 / 2, r = R0; o.moveTo(0, -h); o.lineTo(w - r, -h); o.absarc(w - r, -h + r, r, -Math.PI / 2, 0); o.lineTo(w, h - r); o.absarc(w - r, h - r, r, 0, Math.PI / 2); o.lineTo(0, h); const g = new THREE.ShapeGeometry(o, 16), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / w, uv.getY(i) / H0 + .5);
  g.rotateX(front ? Math.PI / 2 : -Math.PI / 2); const m = add(g, new THREE.MeshPhysicalMaterial({ map: lining, roughness: .8 }), G, false); m.position.set(.03, (front ? -1 : 1) * (TH / 2 + .002), 0);
  for (const s of [-1, 1]) { // brass corners, wrapped over the board
    const c = new THREE.Shape(), e = .024, R = .25, L = .52; c.moveTo(-L, 0); c.lineTo(-R, 0); c.absarc(-R, -R, R, Math.PI / 2, 0, true); c.lineTo(0, -L); c.quadraticCurveTo(-.2, -.2, -L, 0); const cg = new THREE.ExtrudeGeometry(c, { depth: TH - .03, bevelEnabled: true, bevelThickness: .03, bevelSize: e, bevelSegments: 6, curveSegments: 14 }); cg.translate(0, 0, -(TH - .03) / 2); cg.rotateX(-Math.PI / 2); if (s > 0) cg.scale(1, 1, -1); if (s > 0) { const id = cg.index; if (id) { for (let i = 0; i < id.count; i += 3) { const a = id.getX(i); id.setX(i, id.getX(i + 2)); id.setX(i + 2, a); } } else { const P = cg.attributes.position; for (let i = 0; i < P.count; i += 3) for (let k = 0; k < 3; k++) { const a = P.getComponent(i, k); P.setComponent(i, k, P.getComponent(i + 2, k)); P.setComponent(i + 2, k, a); } cg.computeVertexNormals(); } }
    add(cg, leather, G).position.set(CW + .001, 0, s * CH / 2);
  }
  return G;
}
const back = cover(false), front = cover(true), spine = add(soft(S + TH, TH, CH, .065), leather, book); back.position.set(S / 2, TH / 2, 0);
{ // a cream label pressed into the front cover
  const [c, x] = canvasOf(768, 400); x.clearRect(0, 0, 768, 400); x.fillStyle = '#cfae6e'; x.letterSpacing = '10px'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '500 120px Georgia,"Times New Roman",serif'; x.fillText('JOURNAL', 384, 208);
  const w = 1.62, h = .84, r = .12, o = new THREE.Shape(); o.moveTo(-w / 2 + r, -h / 2); o.lineTo(w / 2 - r, -h / 2); o.absarc(w / 2 - r, -h / 2 + r, r, -Math.PI / 2, 0); o.lineTo(w / 2, h / 2 - r); o.absarc(w / 2 - r, h / 2 - r, r, 0, Math.PI / 2); o.lineTo(-w / 2 + r, h / 2); o.absarc(-w / 2 + r, h / 2 - r, r, Math.PI / 2, Math.PI); o.lineTo(-w / 2, -h / 2 + r); o.absarc(-w / 2 + r, -h / 2 + r, r, Math.PI, Math.PI * 1.5);
  const g = new THREE.ExtrudeGeometry(o, { depth: .008, bevelEnabled: true, bevelThickness: .012, bevelSize: .012, bevelSegments: 3 }), uv = g.attributes.uv, P = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, P.getX(i) / (w + .03) + .5, P.getY(i) / (h + .03) + .5); g.rotateX(-Math.PI / 2); add(g, new THREE.MeshPhysicalMaterial({ map: texOf(c), roughness: .4, metalness: .35, transparent: true, depthWrite: false }), front, false).position.set(1.36, TH / 2 - .006, -.62);
}
const fabric = plain('#454b26', { roughness: .8, sheen: .5, side: THREE.DoubleSide });
const band = (() => { // elastic, looped round the whole closed book
  const a = CH / 2 + .035, b = S + TH + .03, r = .09, pts = []; for (const [cz, cy, t0] of [[a - r, b - r, 0], [-a + r, b - r, 1], [-a + r, -.0 + r, 2], [a - r, r, 3]]) for (let i = 0; i <= 6; i++) { const t = (t0 + i / 6) * Math.PI / 2; pts.push([cz + Math.cos(t) * r, cy + Math.sin(t) * r]); }
  const w = .1, P = [], ix = [], n = pts.length; pts.forEach(([z, y]) => P.push(-w, y, z, -w * .8, y, z, w * .8, y, z, w, y, z)); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const p = i * 4 + k, q = ((i + 1) % n) * 4 + k; ix.push(p, p + 1, q, p + 1, q + 1, q); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(ix); g.computeVertexNormals(); return add(g, fabric, book); })();
{ // the ribbon's tail, slipping out from under the pages onto the desk
  const mid = new THREE.CatmullRomCurve3([V(.55, TH + .012, H0 / 2 - .5), V(.55, TH + .012, H0 / 2), V(.56, TH + .02, CH / 2 + .02), V(.6, .03, CH / 2 + .26), V(.7, .0, CH / 2 + .55), V(.72, .012, CH / 2 + .8)]), n = 48, w = .085, P = [], ix = [];
  for (let i = 0; i <= n; i++) { const c = mid.getPoint(i / n), d = mid.getTangent(i / n), sx = d.z, sz = -d.x, l = Math.hypot(sx, sz) || 1, e = i === n ? .1 : 0; P.push(c.x - sx / l * w, c.y, c.z - sz / l * w + e, c.x, c.y + .006, c.z, c.x + sx / l * w, c.y, c.z + sz / l * w + e); if (i < n) for (const k of [0, 1]) { const p = i * 3 + k; ix.push(p, p + 3, p + 1, p + 1, p + 3, p + 4); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(ix); g.computeVertexNormals(); add(g, fabric, book);
}
await say('Filling the pages…');
const leaves = []; for (let i = 1; i <= N; i++) { leaves.push(new Leaf(i)); if (i % 3 === 0) await say('Filling the pages…'); }
const blockR = new Block(1), blockL = new Block(-1), lid = { t: 0, v: 0, to: 0, i: 0 }, turners = [lid, ...leaves];
let peelR = 0, peelL = 0, hover = 0;
function pose(dt) {
  for (const k of turners) { if (held && held.k === k) { const was = k.t; k.t = lerp(k.t, k.to, 1 - Math.exp(-16 * dt)); k.v = clamp((k.t - was) / Math.max(dt, .001), -4, 4); k.goal = null; k.acc = 0; } else if (k.t !== k.to || k.v) { glide(k, k.to, dt, k === lid ? 1.25 : 1.05); k.t = clamp(k.t, 0, 1); } }
  const c = lid.t, a = ss(.1, 1, c) * .35 + clamp((c - .1) / .9, 0, 1) * .65, g = ss(.15, .85, a), P = leaves.reduce((s, l) => s + l.t, 0) / N, hR = THICK * (1 - P), hL = THICK * P, gut = S / 2 + .03;
  const sa = Math.PI / 2 * (1 + a), fa = Math.PI * a, sp = S * lerp(1, .42, ss(.45, 1, a)), sx = sp / 2, sy = TH / 2; back.position.x = sx; spine.scale.x = (sp + TH) / (S + TH); spine.position.set(sx + Math.cos(sa) * sp / 2, sy + Math.sin(sa) * sp / 2, 0); spine.rotation.z = sa; front.position.set(sx + Math.cos(sa) * sp, sy + Math.sin(sa) * sp, 0); front.rotation.z = fa;
  peelR = damp(peelR, hover > 0 && !held && a > .9 ? .9 : 0, 7, dt); peelL = damp(peelL, hover < 0 && !held && a > .9 ? .5 : 0, 7, dt);
  let topR = null, topL = null; for (const l of leaves) { const still = l.t < .0005 || l.t > .9995; if (still && l.t < .5 && !topR) topR = l; if (still && l.t > .5) topL = l; }
  for (const l of leaves) { const moving = l.t >= .0005 && l.t <= .9995, on = moving || l === topR || l === topL; l.group.visible = on; if (on) { l.group.position.y = TH + (moving ? .004 : 0); l.shape(hR, hL, g, gut, l === topR ? peelR : l === topL ? peelL : 0); } }
  blockR.shape(hR, g, gut); blockL.shape(hL, g, gut); blockR.mesh.position.y = blockL.mesh.position.y = TH;
  const off = ss(0, .1, c), under = ss(.1, .2, c); band.visible = c < .2; band.position.set(S / 2 + CW - .62 + off * .9, lerp(-.012, -.05, under), 0); band.scale.set(1, lerp(1, .06, under), 1 + off * .02 * (1 - under));
  book.position.set(-(S / 2 + CW / 2) * (1 - g), lift, 0);
}
/* ───────────── view & input ───────────── */
const UP = Math.PI / 2 - .001, LOW = .62, VIEWS = { full: { h: 6.5, w: 7.5 }, close: { h: 4.7, w: 6.75 } }, cam = { ...VIEWS.full }, damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
let view = 'full', turn = 0, turnTo = 0, tilt = UP, tiltTo = UP, drag = null, held = null;
const zoom = document.getElementById('zoom'), angle = document.getElementById('angle'), deg = document.getElementById('deg');
zoom.onclick = () => { view = view === 'full' ? 'close' : 'full'; zoom.setAttribute('aria-pressed', view === 'close'); };
const showAngle = () => { const a = Math.round(Math.atan2(Math.sin(turnTo), Math.cos(turnTo)) * 180 / Math.PI); angle.value = a; deg.value = a + '°'; };
angle.oninput = () => { const T = Math.PI * 2, a = Math.abs(angle.value) < 4 ? 0 : +angle.value; turnTo = rad(a) + Math.round((turnTo - rad(a)) / T) * T; deg.value = a + '°'; };
const ray = new THREE.Raycaster(), flat = new THREE.Plane(V(0, 1, 0), -.4), hit = V(), nib = new THREE.Vector2();
const spot = e => { const r = canvas.getBoundingClientRect(); nib.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(nib, camera); if (!ray.ray.intersectPlane(flat, hit)) return null; const x = hit.x, z = hit.z, c = Math.cos(turn), s = Math.sin(turn); return { x: x * c - z * s, z: x * s + z * c }; };
const inBook = q => q && Math.abs(q.z) < CH / 2 + .1 && (lid.to ? Math.abs(q.x) < CW + S / 2 : Math.abs(q.x) < CW / 2 + .15);
/* the sheet that a touch on this side would turn: the top one on the right goes left, and the other way round */
const pick = side => { if (!lid.to) return side ? { k: lid, to: 1 } : null; if (side > 0) { const k = leaves.find(l => !l.to); return k && { k, to: 1 }; } for (let i = N - 1; i >= 0; i--) if (leaves[i].to) return { k: leaves[i], to: 0 }; return { k: lid, to: 0 }; };
const tell = () => { const n = leaves.filter(l => l.to).length; canvas.setAttribute('aria-label', !lid.to ? 'Closed journal seen from above. Tap it, drag the cover, or press the right arrow key to open it.' : `Open journal, ${n === N ? 'last page' : n ? `pages ${n * 2} and ${n * 2 + 1}` : 'first page'}. Tap or drag a page, or use the arrow keys, to turn it.`); };
const flip = side => { const p = pick(side); if (p) { p.k.to = p.to; tell(); } };
canvas.addEventListener('pointerdown', e => { const q = spot(e); drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, q: inBook(q) ? q : null, side: q && q.x < 0 && lid.to ? -1 : 1, mode: '' }; canvas.setPointerCapture?.(e.pointerId); });
canvas.addEventListener('pointermove', e => {
  if (!drag) { const q = spot(e); hover = e.pointerType === 'mouse' && inBook(q) ? Math.sign(q.x) || 1 : 0; canvas.style.cursor = hover ? 'pointer' : 'grab'; return; }
  const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
  if (!drag.mode && Math.hypot(dx, dy) > 7) { drag.mode = 'look'; if (drag.q) { const q = spot(e), mx = Math.abs(q ? q.x - drag.q.x : 0), mz = Math.abs(q ? q.z - drag.q.z : 0), p = pick(drag.side); if (p && mx > mz * .7) { drag.mode = 'page'; held = { k: p.k, from: p.k.to, x0: Math.max(lid.to && p.k !== lid ? Math.abs(drag.q.x) : CW * .8, 1.1) }; } } }
  if (drag.mode === 'look') { turnTo += (e.clientX - drag.x) * .009; tiltTo = clamp(tiltTo + (e.clientY - drag.y) * .006, LOW, UP); showAngle(); }
  if (held) { const q = spot(e); if (q) { const way = held.from ? 1 : -1, go = clamp((q.x - drag.q.x) * way, 0, 2 * held.x0), f = Math.acos(clamp(1 - go / held.x0, -1, 1)) / Math.PI; held.k.to = held.from ? 1 - f : f; } }
  drag.x = e.clientX; drag.y = e.clientY;
});
const letGo = e => { if (held) { const k = held.k, p = k.t + k.v * .16; held = null; k.to = p > .5 ? 1 : 0; tell(); } else if (drag && !drag.mode && drag.q && e.type === 'pointerup') flip(drag.side); drag = null; if (e.pointerType !== 'mouse') hover = 0; };
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, letGo); canvas.addEventListener('pointerleave', () => { if (!drag) hover = 0; });
addEventListener('keydown', e => { if (e.target === angle) return; if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { flip(e.key === 'ArrowRight' ? 1 : -1); e.preventDefault(); } });


return { rig, VIEWS, step(dt) { for (const k in cam) cam[k] = damp(cam[k], VIEWS[view][k], 5, dt); turn = damp(turn, turnTo, 7, dt); tilt = damp(tilt, tiltTo, 7, dt); rig.rotation.y = turn; pose(dt); }, get cam() { return cam; }, get turn() { return turn; }, get tilt() { return tilt; }, aim(a, b) { if (a !== null) turnTo = a; if (b !== null) tiltTo = b; }, get turnTo() { return turnTo; }, look(v) { view = v; }, busy() { return !!drag; }, put() { lid.to = 0; leaves.forEach(l => { l.to = 0; }); }, wide() { return lerp(5.4, cam.w, ss(0, 1, lid.t)); }, leaves, lid };
};

/* ═════════════ folder ═════════════ */
const make_folder = async env => {
const { canvas, addEventListener, camera, scene, document, canvas: stage } = env; let seed = 7; const rnd = (a = -1, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647; };
/* ───────────── the desk, in the character's own units: 1 unit is about 14 cm, he stands 12.3 tall ───────────── */
const TOP = 5.15, WIDE = 10.2, DEEP = 4.9, rig = new THREE.Group(); scene.add(rig);
const add = (geo, mat, parent = rig, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
/* a box with softly rounded edges */
function soft(w, h, d, r = .08, seg = 5) {
  const n = seg * 2 + 1, g = new THREE.BoxGeometry(1, 1, 1, n, n, n).toNonIndexed(), p = g.attributes.position, m = g.attributes.normal, bx = w / 2 - r, by = h / 2 - r, bz = d / 2 - r, half = .5 / n, q = V(), s = Math.sign;
  for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i); q.set(X - s(X) * half, Y - s(Y) * half, Z - s(Z) * half).normalize(); p.setXYZ(i, bx * s(X) + q.x * r, by * s(Y) + q.y * r, bz * s(Z) + q.z * r); m.setXYZ(i, q.x, q.y, q.z); }
  return g;
}
const block = (w, h, d, x, y, z, mat, r, parent) => { const m = add(soft(w, h, d, r), mat, parent); m.position.set(x, y, z); return m; };
/* a turned form: radius and height stops, smoothed */
const turned = (stops, seg = 56, smooth = true) => { let pts = stops.map(([r, y]) => new THREE.Vector2(r, y)); if (smooth) pts = new THREE.SplineCurve(pts).getPoints(stops.length * 8).map(q => q.setX(Math.max(q.x, 0))); return new THREE.LatheGeometry(pts, seg); };
/* a rod between two points, thicker at one end, with rounded ends */
const rod = (a, b, ra, rb, mat, parent) => { const L = a.distanceTo(b), k = [[0, -rb * .5]]; for (let i = 1; i <= 6; i++) { const t = i / 6 * Math.PI / 2; k.push([Math.sin(t) * rb, -Math.cos(t) * rb * .5]); } for (let i = 0; i <= 6; i++) { const t = i / 6 * Math.PI / 2; k.push([Math.cos(t) * ra, L + Math.sin(t) * ra * .5]); }
  const m = add(turned(k, 32, false), mat, parent); m.position.copy(b); m.quaternion.setFromUnitVectors(V(0, 1, 0), a.clone().sub(b).normalize()); return m; };

/* ───────────── materials ───────────── */
/* Wood: long, quiet grain running along one axis, drawn from the object's own position so it never stretches. */
const wood = (base, axis = 'x', o = {}) => {
  const m = new THREE.MeshPhysicalMaterial({ color: col(base), roughness: .52, clearcoat: .16, clearcoatRoughness: .42, ...o });
  m.onBeforeCompile = p => {
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = (modelMatrix * vec4(position, 1.)).xyz * 0. + position + vec3(modelMatrix[3][0] * 1.7, modelMatrix[3][1] * 2.3, modelMatrix[3][2]);');
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vG;
      float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 g = ${axis === 'x' ? 'vG' : axis === 'y' ? 'vG.yzx' : 'vG.zxy'}; float warp = n3(g * vec3(.35, .9, .9)) * 2.4, ring = .5 + .5 * sin((g.y * 2.2 + g.z * 3.4 + warp) * 4.2), fine = n3(g * vec3(1.1, 26., 26.)), broad = n3(g * vec3(.22, 1.6, 1.6) + 7.);
        diffuseColor.rgb *= mix(.8, 1.1, broad) * mix(.9, 1.04, smoothstep(.1, .9, ring)) * mix(.93, 1.04, fine); }`);
  };
  m.customProgramCacheKey = () => 'wood' + axis; return m;
};
/* The top's own wood: each board is a different cut of the same tree, with a fine seam between. */
const boards = new THREE.MeshPhysicalMaterial({ color: col('#bd9a74'), roughness: .56, clearcoat: .12, clearcoatRoughness: .4 });
boards.onBeforeCompile = p => {
  p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position;');
  p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 vG; float gRough;
    float h2(vec2 p){ p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.3); }
    float n2(vec2 x){ vec2 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
    float fbm(vec2 p){ return n2(p) * .55 + n2(p * 2.1 + 3.7) * .28 + n2(p * 4.3 + 9.1) * .17; }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
    { float B = ${(DEEP / 4).toFixed(4)}, t = (vG.z + ${(DEEP / 2).toFixed(3)}) / B, id = clamp(floor(t), 0., 3.), f = t - id, px = fwidth(t);
      vec2 q = vec2(vG.x + id * 17.3, vG.z + id * 5.1);
      float heart = (f - .5 - .22 * sin(id * 2.4 + 1.)) * 2.1, sway = (fbm(vec2(q.x * .13, id * 9.)) - .5) * 1.3, arch = sqrt(pow(heart + sway, 2.) + .02 + .10 * pow(sin(q.x * .19 + id * 2.), 2.)) * 2.4;       // rings run long and close up toward the board's edge
      float ring = arch * 2.5 + fbm(vec2(q.x * .16, q.y * 1.7)) * .9, saw = fract(ring), line = smoothstep(.25, .93, saw) * (1. - smoothstep(.93, 1., saw)), pore = n2(vec2(q.x * 1.1, q.y * 46.)) * .6 + n2(vec2(q.x * 2.6, q.y * 95.)) * .4, broad = fbm(vec2(q.x * .16, q.y * 1.3));
      float tone = .94 + .09 * fract(id * .618 + .2), seam = 1. - smoothstep(px * .6, px * .6 + .012, min(f, 1. - f)) * 1.; if (id < .5 && f < .5) seam = 0.; if (id > 2.5 && f > .5) seam = 0.;
      diffuseColor.rgb *= tone * mix(.95, 1.05, broad) * mix(1.02, .915, line) * mix(.93, 1.05, pore) * mix(1., .68, seam); diffuseColor.rgb *= mix(vec3(1.), vec3(1.03, .99, .95), broad); gRough = line; }`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor += gRough * .12;');
};
const plain = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: col(c), roughness: .6, sheen: .15, sheenRoughness: .6, ...o });
const WALNUT = '#c8a48a', walnut = wood(WALNUT, 'x'), walnutZ = wood(WALNUT, 'z'), walnutY = wood('#b78d63', 'y'), inside = wood('#a37c55', 'x');
const cream = plain('#e2d6c4', { roughness: .55, clearcoat: .12, clearcoatRoughness: .5 }), mustard = plain('#c4812c', { roughness: .48, clearcoat: .22, clearcoatRoughness: .4 }), navy = plain('#26345a'), charcoal = plain('#2f3036', { roughness: .5 }), brass = new THREE.MeshStandardMaterial({ color: '#c9a25c', metalness: .85, roughness: .34 }), clay = plain('#b5653f', { roughness: .75 }), paper = plain('#efe8da', { roughness: .85 }), leafMat = plain('#5f7d4c', { roughness: .55, side: THREE.DoubleSide }), leafDark = plain('#4a6840', { roughness: .55, side: THREE.DoubleSide });


/* ───────────── the project file: a card folder holding loose papers, sorted by tabbed dividers ───────────── */
const PW3 = 3, PH3 = 4.2, GAP = .03, TH = .06, CW = 3.7, CH = 4.56, EX = .055, TABZ = p => -1.5 + p * .75, file = new THREE.Group(); rig.add(file);
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const texOf = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

/* ── what is on the pages: quiet paper, handwriting as loops, a few pencil sketches ── */
const PW = 720, PH = 1008, INK = '#33405f', LEAD = '#5d544d', OCHRE = '#c98a35', CLAY = '#b8674a', SAGE = '#7d8f69';
const line = (x, pts, c = LEAD, w = 4, close = false) => {        // a hand-drawn stroke through points, slightly unsteady
  const q = pts.map(([a, b]) => [a + rnd() * 1.6, b + rnd() * 1.6]); x.strokeStyle = c; x.lineWidth = w; x.lineCap = x.lineJoin = 'round'; x.beginPath(); const n = q.length, at = i => close ? q[(i + n) % n] : q[clamp(i, 0, n - 1)];
  x.moveTo(...q[0]); for (let i = 0; i < (close ? n : n - 1); i++) { const a = at(i - 1), b = at(i), d = at(i + 1), e = at(i + 2); x.bezierCurveTo(b[0] + (d[0] - a[0]) / 6, b[1] + (d[1] - a[1]) / 6, d[0] - (e[0] - b[0]) / 6, d[1] - (e[1] - b[1]) / 6, d[0], d[1]); } x.stroke();
};
const ring = (x, cx, cy, rx, ry, c, w) => line(x, Array.from({ length: 10 }, (_, i) => [cx + Math.cos(i * .628) * rx, cy + Math.sin(i * .628) * ry]), c, w, true);
const wash = (x, cx, cy, rx, ry, c, o = .3) => { x.save(); x.globalAlpha = o; x.fillStyle = c; x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.fill(); x.restore(); };
const writing = (x, x0, y, len, c = INK) => { let p = x0; const end = x0 + len; while (p < end - 26) { const word = Math.min(rnd(38, 118), end - p), pts = []; let big = 0, a = 0; x.strokeStyle = c; x.lineWidth = 3; x.lineCap = x.lineJoin = 'round'; x.beginPath(); for (let i = 0; i <= word * 1.1; i++) { a += .42; if (i % 15 === 0) big = rnd(0, 1) > .74 ? rnd(8, 15) : rnd(-2, 1.5); const up = 7 + big * Math.max(0, Math.sin(a * 1)) , X = p + i / 1.1 + Math.cos(a) * 4.2 + (Math.sin(a) > 0 ? up * .22 : 0), Y = y - 6 - Math.sin(a) * up; i ? x.lineTo(X, Y) : x.moveTo(X, Y); } x.stroke(); p += word + 18; } };
const ruled = x => { x.strokeStyle = 'rgba(88,112,140,.26)'; x.lineWidth = 2; for (let y = 190; y < PH - 70; y += 50) { x.beginPath(); x.moveTo(62, y); x.lineTo(PW - 62, y); x.stroke(); } };
const dots = x => { x.fillStyle = 'rgba(98,92,86,.3)'; for (let y = 90; y < PH - 60; y += 40) for (let a = 80; a < PW - 60; a += 40) { x.beginPath(); x.arc(a, y, 2.4, 0, 7); x.fill(); } };
const heading = (x, w = 210, c = CLAY) => { writing(x, 66, 132, w, INK); line(x, [[64, 152], [64 + w * .5, 156], [64 + w, 151]], c, 5); };
const entry = (x, rows, from = 240, w = PW - 130) => { for (let i = 0; i < rows; i++) writing(x, 66, from + i * 50 - 5, i === rows - 1 ? w * rnd(.35, .7) : w * rnd(.9, 1)); };
const SK = {
  sun: (x, a, b, r) => { wash(x, a, b, r, r, OCHRE, .45); ring(x, a, b, r, r, OCHRE, 5); for (let i = 0; i < 10; i++) { const t = i * .628; line(x, [[a + Math.cos(t) * r * 1.35, b + Math.sin(t) * r * 1.35], [a + Math.cos(t) * r * 1.75, b + Math.sin(t) * r * 1.75]], OCHRE, 5); } },
  mug: (x, a, b) => { wash(x, a, b + 6, 92, 84, CLAY, .28); line(x, [[a - 95, b - 80], [a - 90, b + 20], [a - 62, b + 88], [a + 62, b + 88], [a + 90, b + 20], [a + 95, b - 80]], LEAD, 5); ring(x, a, b - 80, 95, 22, LEAD, 5); wash(x, a, b - 76, 80, 15, '#5b3526', .7); line(x, [[a + 94, b - 46], [a + 150, b - 40], [a + 146, b + 22], [a + 86, b + 32]], LEAD, 5); for (const k of [-34, 4, 42]) line(x, [[a + k, b - 122], [a + k + 13, b - 146], [a + k - 7, b - 172], [a + k + 8, b - 198]], LEAD, 4); },
  plant: (x, a, b) => { wash(x, a, b + 74, 72, 52, OCHRE, .4); line(x, [[a - 78, b + 20], [a - 58, b + 126], [a + 58, b + 126], [a + 78, b + 20]], LEAD, 5); line(x, [[a - 88, b + 20], [a, b + 23], [a + 88, b + 19]], LEAD, 6); for (const [dx, dy, s] of [[-105, -92, 1], [-52, -170, 1], [10, -215, 1], [66, -160, -1], [112, -84, -1]]) { const mx = a + dx * .45 - s * 14, my = b + dy * .55; line(x, [[a, b + 16], [mx, my], [a + dx, b + dy]], SAGE, 5); x.save(); x.translate(a + dx, b + dy); x.rotate(Math.atan2(dy, dx) + Math.PI / 2); wash(x, 0, 0, 21, 44, SAGE, .5); line(x, [[0, 46], [-22, 4], [0, -46], [22, 4]], '#5f7150', 4, true); line(x, [[0, 40], [0, -30]], '#5f7150', 3); x.restore(); } },
  hills: (x, a, b) => { SK.sun(x, a + 118, b - 168, 38); wash(x, a - 60, b + 6, 190, 62, SAGE, .3); wash(x, a + 130, b + 20, 160, 46, SAGE, .24); line(x, [[a - 262, b + 50], [a - 176, b - 44], [a - 92, b - 128], [a - 18, b - 38], [a + 40, b + 20]], LEAD, 5); line(x, [[a - 30, b - 48], [a + 62, b - 92], [a + 150, b - 20], [a + 262, b + 48]], LEAD, 5); line(x, [[a - 122, b - 96], [a - 100, b - 78], [a - 82, b - 98], [a - 62, b - 80]], LEAD, 4); line(x, [[a - 270, b + 62], [a - 90, b + 70], [a + 90, b + 60], [a + 270, b + 66]], LEAD, 5); },
  boat: (x, a, b) => { wash(x, a, b + 34, 118, 32, CLAY, .35); line(x, [[a - 142, b + 8], [a - 96, b + 66], [a + 92, b + 66], [a + 142, b + 8]], LEAD, 5); line(x, [[a - 142, b + 8], [a, b + 14], [a + 142, b + 8]], LEAD, 5); line(x, [[a, b + 10], [a, b - 186]], LEAD, 5); line(x, [[a + 10, b - 172], [a + 60, b - 100], [a + 104, b - 18], [a + 10, b - 12]], LEAD, 5); line(x, [[a - 10, b - 140], [a - 52, b - 70], [a - 74, b - 18], [a - 10, b - 14]], LEAD, 5); for (const r of [98, 126]) line(x, Array.from({ length: 11 }, (_, i) => [a - 200 + i * 40, b + r + (i % 2 ? 8 : -4)]), '#6d8ba4', 4); },
  moon: (x, a, b) => { for (let i = 0; i < 5; i++) { const c = a - 208 + i * 104; ring(x, c, b, 36, 36, INK, 4); if (i < 4) wash(x, c, b, 33 * (1 - i * .22), 33, INK, .5); } for (const [p, q] of [[-150, -92], [40, -118], [170, -84], [-60, 96], [120, 92]]) for (const t of [0, .785, 1.57, 2.356]) line(x, [[a + p + Math.cos(t) * 13, b + q + Math.sin(t) * 13], [a + p - Math.cos(t) * 13, b + q - Math.sin(t) * 13]], OCHRE, 3.5); },
};

const HUES = [['#c4604a', '#efccbd'], ['#d79a35', '#f3d9a4'], ['#7f9670', '#d0dbbd'], ['#4f7f8c', '#bdd5da'], ['#6a5a8c', '#cfc6e2']], P = HUES.length;
const font = (x, size, weight = 700) => { x.font = `${weight} ${size}px "Nunito",ui-rounded,"SF Pro Rounded","Arial Rounded MT Bold",system-ui,sans-serif`; };
const rr = (x, a, b, w, h, r, fill, stroke, lw = 4) => { x.beginPath(); x.roundRect(a, b, w, h, r); if (fill) { x.fillStyle = fill; x.fill(); } if (stroke) { x.strokeStyle = stroke; x.lineWidth = lw; x.stroke(); } };
const bar = (x, a, b, w, h = 13, c = '#bfb2a0') => rr(x, a, b, w, h, h / 2, c);
const para = (x, a, b, w, rows, step = 32) => { for (let i = 0; i < rows; i++) bar(x, a, b + i * step, w * (i === rows - 1 ? rnd(.4, .7) : rnd(.88, 1))); };
const topper = (x, hue, w = 250) => { bar(x, 64, 74, 60, 20, hue); bar(x, 138, 74, w, 20, '#5d544d'); };
const phone = (x, a, b, hue, pale, kind) => { rr(x, a, b, 172, 330, 26, '#fffdf8', '#5d544d', 5); if (kind === 0) { rr(x, a + 18, b + 34, 136, 110, 12, pale); bar(x, a + 18, b + 164, 100, 12, '#8d8378'); para(x, a + 18, b + 190, 136, 2, 22); rr(x, a + 18, b + 264, 136, 36, 18, hue); } if (kind === 1) for (let i = 0; i < 4; i++) { rr(x, a + 18, b + 34 + i * 68, 48, 48, 12, i ? pale : hue); bar(x, a + 78, b + 44 + i * 68, 74, 10, '#8d8378'); bar(x, a + 78, b + 64 + i * 68, 52, 9); } if (kind === 2) { x.fillStyle = pale; x.beginPath(); x.arc(a + 86, b + 110, 54, 0, 7); x.fill(); line(x, [[a + 62, b + 112], [a + 80, b + 130], [a + 114, b + 90]], hue, 9); bar(x, a + 36, b + 190, 100, 13, '#8d8378'); bar(x, a + 50, b + 216, 72); rr(x, a + 18, b + 264, 136, 36, 18, null, hue, 4); } };
const SHEETS = {
  screens: (x, h, p) => { topper(x, h); phone(x, 64, 150, h, p, 0); phone(x, 274, 150, h, p, 1); phone(x, 484, 150, h, p, 2); for (const a of [240, 450]) { line(x, [[a, 316], [a + 26, 316]], h, 5); line(x, [[a + 17, 307], [a + 28, 316], [a + 17, 325]], h, 5); } bar(x, 64, 540, 210, 17, '#8d8378'); para(x, 64, 586, 592, 4); rr(x, 64, 744, 592, 190, 18, p); writing(x, 96, 806, 440); writing(x, 96, 858, 330); },
  chart: (x, h, p) => { topper(x, h, 210); para(x, 64, 140, 592, 3); rr(x, 64, 262, 592, 340, 18, '#fbf6ec', '#ddd1bf', 3); [120, 190, 150, 236, 205, 262].forEach((v, i) => rr(x, 104 + i * 88, 570 - v, 54, v, 9, i === 5 ? h : p)); x.fillStyle = '#8d8378'; x.fillRect(92, 570, 540, 4); x.lineWidth = 46; x.strokeStyle = p; x.beginPath(); x.arc(180, 790, 86, 0, 7); x.stroke(); x.strokeStyle = h; x.beginPath(); x.arc(180, 790, 86, -1.57, 2.5); x.stroke(); for (let i = 0; i < 4; i++) { rr(x, 330, 700 + i * 56, 26, 26, 7, i ? p : h); bar(x, 374, 706 + i * 56, rnd(170, 270), 14); } },
  notes: (x, h, p) => { topper(x, h, 180); const c = [p, '#f3d9a4', '#d0dbbd', p, '#efccbd', p, '#f3d9a4', p, '#bdd5da']; for (let i = 0; i < 9; i++) { x.save(); x.translate(156 + (i % 3) * 204, 250 + (i / 3 | 0) * 214); x.rotate(rnd() * .06); x.fillStyle = 'rgba(80,60,40,.12)'; x.fillRect(-82, -80, 172, 172); x.fillStyle = c[i]; x.fillRect(-86, -86, 172, 172); writing(x, -66, -28, rnd(96, 136)); writing(x, -66, 12, rnd(80, 136)); if (i % 2) writing(x, -66, 52, rnd(50, 110)); x.restore(); } line(x, [[70, 372], [66, 158], [360, 146], [466, 160], [464, 366], [260, 376], [72, 366]], h, 5); bar(x, 64, 846, 230, 17, '#8d8378'); para(x, 64, 886, 592, 2); },
  flow: (x, h, p) => { topper(x, h, 230); const box = (a, b, w, on) => { rr(x, a, b, w, 84, 20, on ? h : '#fffdf8', on ? null : '#5d544d', 5); bar(x, a + w * .22, b + 36, w * .56, 13, on ? '#fff6ea' : '#8d8378'); }; box(250, 150, 220, true); line(x, [[360, 238], [360, 292]], '#5d544d', 5); x.fillStyle = p; x.strokeStyle = '#5d544d'; x.lineWidth = 5; x.beginPath(); x.moveTo(360, 296); x.lineTo(468, 368); x.lineTo(360, 440); x.lineTo(252, 368); x.closePath(); x.fill(); x.stroke(); bar(x, 316, 362, 88, 13, '#8d8378'); line(x, [[250, 368], [164, 370], [162, 500]], '#5d544d', 5); line(x, [[470, 368], [556, 370], [558, 500]], '#5d544d', 5); box(64, 506, 200); box(456, 506, 200); line(x, [[164, 592], [166, 690], [246, 700]], '#5d544d', 5); line(x, [[556, 592], [554, 690], [474, 700]], '#5d544d', 5); box(250, 660, 220, true); para(x, 64, 822, 592, 4); },
  words: (x, h, p) => { topper(x, h, 300); bar(x, 64, 150, 420, 30, '#5d544d'); para(x, 64, 214, 592, 5); rr(x, 64, 402, 280, 210, 18, p); bar(x, 372, 410, 170, 17, '#8d8378'); para(x, 372, 450, 284, 5); line(x, [[100, 570], [160, 490], [206, 536], [258, 464], [310, 560]], h, 7); bar(x, 64, 660, 200, 17, '#8d8378'); para(x, 64, 700, 592, 4); for (let i = 0; i < 3; i++) { x.fillStyle = h; x.beginPath(); x.arc(74, 868 + i * 38, 7, 0, 7); x.fill(); bar(x, 98, 861 + i * 38, rnd(280, 500)); } },
  path: (x, h, p) => { topper(x, h, 250); ['', '', '', ''].forEach((_, i) => { rr(x, 64 + i * 150, 140, 140, 62, 14, i === 2 ? h : p); bar(x, 86 + i * 150, 165, 94, 12, i === 2 ? '#fff6ea' : '#8d8378'); }); x.strokeStyle = '#ddd1bf'; x.lineWidth = 3; for (let i = 0; i < 3; i++) { x.beginPath(); x.moveTo(64, 290 + i * 90); x.lineTo(656, 290 + i * 90); x.stroke(); } const q = [[94, 400], [190, 306], [290, 350], [400, 450], [500, 370], [628, 286]]; line(x, q, h, 8); for (const [a, b] of q) { x.fillStyle = '#fffdf8'; x.strokeStyle = h; x.lineWidth = 6; x.beginPath(); x.arc(a, b, 13, 0, 7); x.fill(); x.stroke(); } for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { rr(x, 64 + i * 150, 540 + j * 128, 140, 116, 12, j === 1 ? p : '#fbf6ec', '#ddd1bf', 3); para(x, 80 + i * 150, 566 + j * 128, 106, 3, 24); } },
  sketch: (x, h, p) => { dots(x); SK.mug(x, 210, 330); SK.plant(x, 510, 330); writing(x, 90, 540, 230); writing(x, 420, 540, 190); rr(x, 90, 620, 250, 160, 18, p, '#5d544d', 5); line(x, [[110, 760], [170, 690], [220, 730], [262, 670], [320, 760]], '#5d544d', 5); line(x, [[360, 700], [420, 690], [462, 720]], h, 6); line(x, [[446, 702], [464, 721], [440, 732]], h, 6); rr(x, 480, 620, 150, 240, 24, '#fffdf8', '#5d544d', 5); rr(x, 500, 650, 110, 80, 10, p); writing(x, 500, 790, 100); writing(x, 90, 860, 300); },
};
/* the four papers in each project, in reading order */
const ORDER = [['words', 'screens', 'notes', 'chart'], ['chart', 'path', 'words', 'sketch'], ['flow', 'sketch', 'words', 'screens'], ['path', 'notes', 'screens', 'chart'], ['words', 'flow', 'chart', 'path']];
const blank = (c = '#efe7d8') => { const [k, x] = canvasOf(PW, PH); x.fillStyle = c; x.fillRect(0, 0, PW, PH); return [k, x]; };

/* ── a loose sheet: flat on a pile, or bowed in the air while it is carried across. One closed form gives shape and normals. ── */
const NX = 56, NR = 26, geoOf = (corner, tab) => { // [x, z, outward x, outward z, layer]  layer 0 top, 1 wall top, 2 wall bottom
  const pts = [], ix = [], uv = [], w = PW3 / 2, h = PH3 / 2, reach = x => { const d = Math.abs(x) - (w - corner); return h - corner + (d > 0 ? Math.sqrt(Math.max(0, corner * corner - d * d)) : corner); }, xs = Array.from({ length: NX + 1 }, (_, i) => { const e = Math.min(i, NX - i); if (e <= 6) { const v = w - corner + Math.cos(e / 6 * Math.PI / 2) * corner; return i <= 6 ? -v : v; } return i <= 28 ? lerp(-w + corner, -w + .62, (i - 6) / 22) : lerp(-w + .62, w - corner, (i - 28) / (NX - 34)); })      /* finest where the fold runs */, put = (x, z, a = 0, b = 0, l = 0) => { pts.push([x, z, a, b, l]); uv.push(x / PW3 + .5, .5 - z / PH3); return pts.length - 1; };
  for (const x of xs) for (let j = 0; j <= NR; j++) put(x, (j / NR * 2 - 1) * reach(x));
  for (let i = 0; i < NX; i++) for (let j = 0; j < NR; j++) { const a = i * (NR + 1) + j, b = a + NR + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); }
  const under = pts.length; for (let i = 0; i < under; i++) { const [x, z] = pts[i]; put(x, z, 0, 0, 3); uv[uv.length - 2] = .5 - x / PW3; } const face = ix.length; for (let i = 0; i < face; i += 3) ix.push(ix[i] + under, ix[i + 2] + under, ix[i + 1] + under);
  const wall = loop => { const n = loop.length, s = pts.length; loop.forEach(([x, z], i) => { const p = loop[(i + n - 1) % n], q = loop[(i + 1) % n], a = q[1] - p[1], b = p[0] - q[0], l = Math.hypot(a, b) || 1; put(x, z, -a / l, -b / l, 1); put(x, z, -a / l, -b / l, 2); }); for (let i = 0; i < n; i++) { const a = s + i * 2, b = s + ((i + 1) % n) * 2; ix.push(a, a + 1, b, a + 1, b + 1, b, a, b, a + 1, a + 1, b, b + 1); } };
  const side = Array.from({ length: NR - 1 }, (_, j) => ((j + 1) / NR * 2 - 1) * reach(w)); wall([...xs.map(x => [x, -reach(x)]), ...side.map(z => [w, z]), ...xs.slice().reverse().map(x => [x, reach(x)]), ...side.slice().reverse().map(z => [-w, z])]);
  const split = face * 2;
  if (tab !== undefined) { const c = TABZ(tab), out = .4, s = pts.length, round = Array.from({ length: 9 }, (_, i) => { const t = i / 8 * Math.PI / 2; return [.31 - .13 + Math.cos(t) * .13, 1 - .13 / out + Math.sin(t) * .13 / out]; }), prof = [[-.31, 0], ...round.map(([a, b]) => [-a, b]), ...round.slice().reverse(), [.31, 0]]; prof.forEach(([a, b]) => { put(w - .03, c + a); put(w + out * b, c + a); const k = pts.length; uv.splice((k - 2) * 2, 4, 0, .5 - a / .62, b, .5 - a / .62); }); for (let i = 0; i < prof.length - 1; i++) { const a = s + i * 2; ix.push(a + 1, a, a + 3, a, a + 2, a + 3); } const m = pts.length; for (let i = s; i < m; i++) { const [x, z] = pts[i]; put(x, z, 0, 0, 3); uv[uv.length - 2] = 1.25 - uv[i * 2]; uv[uv.length - 1] = uv[i * 2 + 1]; } for (let i = 0; i < prof.length - 1; i++) { const a = m + i * 2; ix.push(a + 1, a + 3, a, a, a + 3, a + 2); } wall(prof.map(([a, b]) => [w + out * b, c + a])); }
  return { pts, ix, uv, split, face };
};
class Sheet {
  constructor(i, proj, n, face, rear) {
    this.i = i; this.proj = proj; this.n = n; this.divider = n === 0; this.t = this.v = this.to = this.wait = 0; this.peel = 0; this.key = ''; const [hue, pale] = HUES[proj]; this.jig = { x: n ? rnd() * .02 : 0, z: .03 + (n ? rnd(0, .035) : 0), r: rnd() * .004 };
    const page = (kind, left) => { const [k, x] = blank(); x.translate(left ? 4 : 82, 62); x.scale(.88, .91); if (kind) SHEETS[kind](x, hue, pale); return texOf(k); }; let title;
    if (this.divider) { const [k, x] = blank(hue); rr(x, 64, 250, 592, 420, 40, '#fbf3e4'); x.fillStyle = hue; x.textAlign = 'center'; x.textBaseline = 'middle'; font(x, 178, 800); x.fillText('0' + (proj + 1), 360, 392); x.fillStyle = '#4b423c'; font(x, 66); x.fillText('Project ' + (proj + 1), 360, 540); title = texOf(k); }
    const G = geoOf(this.divider ? .14 : .05, this.divider ? proj : undefined), c = G.pts.length, g = this.geo = new THREE.BufferGeometry(); this.pts = G.pts; g.setAttribute('position', this.pos = new THREE.BufferAttribute(new Float32Array(c * 3), 3)); g.setAttribute('normal', this.nor = new THREE.BufferAttribute(new Float32Array(c * 3), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(G.uv, 2)); g.setIndex(G.ix); g.addGroup(0, G.face, 0); g.addGroup(G.face, G.face, 1); g.addGroup(G.split, G.ix.length - G.split, 2);
    let tabMap = null; if (this.divider) { const [k, y] = canvasOf(136, 248); y.fillStyle = hue; y.fillRect(0, 0, 136, 248); y.fillStyle = '#fff6ea'; y.textAlign = 'center'; y.textBaseline = 'middle'; font(y, 66, 800); y.fillText('0' + (proj + 1), 89, 128); tabMap = texOf(k); }
    const mat = (map, card) => new THREE.MeshPhysicalMaterial({ map, color: map ? '#ffffff' : '#efe7d8', roughness: card ? .7 : .86, sheen: .12, sheenRoughness: .7, shadowSide: THREE.DoubleSide }); this.mesh = add(g, [mat(title || page(face), this.divider), mat(page(rear, true)), mat(tabMap, this.divider)], file); this.mesh.frustumCulled = false;
  }
  /* The clip grips the top left corner, so a page cannot swing on its whole edge. It rolls over a slanted line that just clears the clip:
     what lies inside the line stays flat and gripped, the rest goes over and comes to rest a little askew, as clipped papers do.
     t turns the page. a carries the whole clipped project across; any turned pages fold shut on the way. */
  shape(a, xr, xl) {
    const te = this.t * (1 - (this.n ? ss(0, .6, a) : ss(.12, .76, a))), key = [te, a, xr, xl, this.peel].map(v => v.toFixed(4)).join(); if (key === this.key) return; this.key = key;
    const j = this.jig, { hx, hy: by, cz, C, Q } = carry(this.proj, a, xr, xl), hy = by + (2 - this.n) * GAP, low = TH + GAP + this.proj * SET + this.n * GAP, drop = hy - low, air = Math.sin(Math.PI * te), p = this.pos.array, n = this.nor.array, thick = GAP * .82;
    const b = air * lerp(1.1, -1.2, ss(.1, .95, te)) + 1e-4, k = b / PW3, lay = ss(.5, 1, te), roll = .05 + .025 * this.n, L = Math.PI * roll, wide = drop < 0 ? .13 : .5;
    this.pts.forEach(([x0, z0, ox, oz, layer], i) => { const x = x0 + j.x, z = z0 + j.z, rx = x + PW3 / 2 - FOLD.x, rz = z + PH3 / 2, v = rx * FOLD.mx + rz * FOLD.mz, e = rx * FOLD.ux + rz * FOLD.uz; let D = v, Y = 0, th = 0, sl = 0;
      if (v > 0) { const A = Math.PI * clamp(te + air * .035 * (e / 2.1 - 1), 0, 1) - .42 * b, q = A / L + k, w = Math.min(v, L); th = q * w; if (Math.abs(q) > 1e-6) { D = Math.sin(th) / q; Y = (1 - Math.cos(th)) / q; } if (v > L) { const t0 = th; th = t0 + k * (v - L); D += (Math.sin(th) - Math.sin(t0)) / k; Y += (Math.cos(t0) - Math.cos(th)) / k; }
        if (te > 0) { const d = Math.max(0, -D - (drop < 0 ? 0 : Math.max(0, FOLD.x * (1 - e / FOLD.free)) + .05)), g = Math.exp(-((d / wide) ** 2)), fall = drop + 2 * roll; Y -= fall * (1 - g) * lay; if (D < 0) Y = Math.max(Y, -drop * (1 - g)); sl = fall * g * 2 * d / (wide * wide) * lay; } }
      if (this.peel) Y += this.peel * ss(.45, 1, x0 / PW3 + .5) * ss(-.4, 1, z0 / 2.1);
      const sn = Math.sin(th), c = Math.cos(th); let um = -sn + sl * (te > .5 ? 1 : 0), uy = c; const l = Math.hypot(um, uy); um /= l; uy /= l; if (layer === 2 || layer === 3) { D -= um * thick; Y -= uy * thick; }
      const X = FOLD.x + FOLD.ux * e + FOLD.mx * D, Z = -PH3 / 2 + FOLD.uz * e + FOLD.mz * D; p[i * 3] = hx + X * C + Z * Q; p[i * 3 + 1] = hy + Y; p[i * 3 + 2] = cz - X * Q + Z * C;
      let nm = um, ny = uy, ne = 0; if (layer === 3) { nm = -um; ny = -uy; } else if (layer) { const om = ox * FOLD.mx + oz * FOLD.mz; ne = ox * FOLD.ux + oz * FOLD.uz; nm = om * c; ny = om * sn; } const nx = FOLD.mx * nm + FOLD.ux * ne, nz = FOLD.mz * nm + FOLD.uz * ne; n[i * 3] = nx * C + nz * Q; n[i * 3 + 1] = ny; n[i * 3 + 2] = -nx * Q + nz * C; });
    this.pos.needsUpdate = this.nor.needsUpdate = true;
  }
}
/* only the clip holds the papers: the fold runs from just past it and off the left edge, so the lower part of that edge is free */
const FOLD = (() => { const x = .33, free = 1.75, ux = -x, uz = free, l = Math.hypot(ux, uz); return { x, free, ux: ux / l, uz: uz / l, mx: uz / l, mz: -ux / l }; })();
/* where a project's left edge is while it lies on a pile or is carried between them */
const carry = (i, a, xr, xl) => { const fly = Math.sin(Math.PI * a), r = .0 - fly * .09; return { hx: lerp(xr, xl, ss(0, 1, a)) - PW3 / 2, hy: TH + GAP + lerp((P - 1 - i) * SET, i * SET, a) + fly * .95, cz: fly * .12, C: Math.cos(r), Q: Math.sin(r), r }; };
const N = P * 3, SET = 3 * GAP + EX, S = P * SET + GAP + TH + .05, level = (s, left) => (left ? s.proj : P - 1 - s.proj) * SET + (2 - s.n) * GAP;

/* ── the folder itself: buff card with a thumb notch, a pressed score line and a label ── */
const card = c => { const m = new THREE.MeshPhysicalMaterial({ color: col(c), roughness: .78, sheen: .2, sheenRoughness: .7 }); m.onBeforeCompile = p => { p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position;');
  p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 vG; float gh(vec2 p){ p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.3); }
    float gn(vec2 x){ vec2 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y); }`)
    .replace('#include <color_fragment>', '#include <color_fragment>\n{ float a = gn(vG.xz * 1.3), f = gn(vG.xz * vec2(9., 46.)), g = gn(vG.zx * vec2(12., 60.) + 9.); diffuseColor.rgb *= mix(.95, 1.05, a) * mix(.95, 1.03, f) * mix(.96, 1.03, g); }'); }; m.customProgramCacheKey = () => 'card'; return m; }, buff = card('#dcc193');
const panel = notch => { const b = .022, r = .2, w = CW - b, h = CH / 2 - b, o = new THREE.Shape(); o.moveTo(0, -h); o.lineTo(w - r, -h); o.absarc(w - r, -h + r, r, -Math.PI / 2, 0); if (notch) { o.lineTo(w, -.52); o.bezierCurveTo(w, -.4, w - .3, -.38, w - .3, 0); o.bezierCurveTo(w - .3, .38, w, .4, w, .52); } o.lineTo(w, h - r); o.absarc(w - r, h - r, r, 0, Math.PI / 2); o.lineTo(0, h); o.closePath(); const g = new THREE.ExtrudeGeometry(o, { depth: TH - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 4, curveSegments: 18 }); g.translate(0, 0, -(TH - b * 2) / 2); g.rotateX(-Math.PI / 2); return g; };
const back = add(panel(false), buff, file), front = new THREE.Group(), spine = add(soft(S + TH, TH, CH, .028), buff, file); file.add(front); add(panel(true), buff, front);
/* one plain sheet of card inside, with no seams showing where the folder bends */
const liner = add(new THREE.BoxGeometry(1, .004, CH - .05), buff, spine, false); liner.position.y = -TH / 2 - .0015;
{ // label
  const [c, x] = canvasOf(768, 400); x.fillStyle = '#f1e6d2'; x.fillRect(0, 0, 768, 400); rr(x, 30, 30, 708, 340, 34, null, '#c4604a', 7); x.fillStyle = '#4b423c'; x.textAlign = 'center'; x.textBaseline = 'middle'; font(x, 124); x.fillText('Projects', 384, 176); HUES.forEach(([h], i) => { x.fillStyle = h; x.beginPath(); x.arc(264 + i * 60, 288, 17, 0, 7); x.fill(); });
  const w = 1.62, h = .84, r = .1, o = new THREE.Shape(); o.moveTo(-w / 2 + r, -h / 2); o.absarc(w / 2 - r, -h / 2 + r, r, -Math.PI / 2, 0); o.absarc(w / 2 - r, h / 2 - r, r, 0, Math.PI / 2); o.absarc(-w / 2 + r, h / 2 - r, r, Math.PI / 2, Math.PI); o.absarc(-w / 2 + r, -h / 2 + r, r, Math.PI, Math.PI * 1.5); const g = new THREE.ExtrudeGeometry(o, { depth: .004, bevelEnabled: true, bevelThickness: .008, bevelSize: .008, bevelSegments: 3 }), uv = g.attributes.uv, q = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, q.getX(i) / (w + .02) + .5, q.getY(i) / (h + .02) + .5); g.rotateX(-Math.PI / 2); add(g, new THREE.MeshPhysicalMaterial({ map: texOf(c), roughness: .75 }), front).position.set(1.62, TH / 2 + .004, -.95);
}
await say('Sorting the papers…');
const sheets = [], projects = []; for (let p = 0; p < P; p++) { const [a, b, c, d] = ORDER[p], set = [[null, a], [b, c], [d, null]].map(([f, g], n) => new Sheet(p * 3 + n, p, n, f, g)); sheets.push(...set); projects.push({ i: p, set, t: 0, v: 0, to: 0, wait: 0 }); await say('Sorting the papers…'); }
const piles = sx => [sx + .1 + PW3 / 2, -sx - CW + .17 + PW3 / 2];
/* ── paper clips: one per project. The big loop lies on top, the small one grips from behind. ── */
const steel = new THREE.MeshPhysicalMaterial({ color: '#c3c9d2', metalness: .75, roughness: .28, clearcoat: .3 });
const wire = (() => { const q = [], arc = (cx, cz, r, a, b, y0, y1) => { for (let i = 0; i <= 10; i++) { const t = lerp(a, b, i / 10); q.push(V(cx + Math.cos(t) * r, lerp(y0, y1, ss(0, 1, i / 10)), cz + Math.sin(t) * r)); } }, up = .022, dn = -.1, pi = Math.PI;
  q.push(V(-.13, up, .2), V(-.13, up, .34)); arc(0, .52, .13, pi, 0, up, up); q.push(V(.13, up, .3), V(.13, up, .12)); arc(.03, -.02, .1, 0, -pi, up, dn); q.push(V(-.07, dn, .14), V(-.07, dn, .28)); arc(0, .4, .07, pi, 0, dn, dn); q.push(V(.07, dn, .28), V(.07, dn, .16)); return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q.map(v => V(v.x * .82, v.y, v.z * .82)), false, 'centripetal'), 150, .02, 10); })();
const clips = projects.map(k => ({ k, m: add(wire, steel, file), x: .148 + rnd() * .01, lean: rnd() * .03 }));
/* the clip never leaves its papers: it travels with them, and gives a little as a page pulls against it */
const clipping = (xr, xl) => { for (const { k, m, x, lean } of clips) { const { hx, hy, cz, C, Q, r } = carry(k.i, k.t, xr, xl), z = -PH3 / 2 - .035, pull = Math.max(...k.set.map(s => Math.sin(Math.PI * s.t))) * (1 - k.t); m.position.set(hx + x * C + z * Q, hy + 2 * GAP + pull * .012, cz - x * Q + z * C); m.rotation.set(0, r + lean, pull * .1); } };
const lid = { t: 0, v: 0, to: 0, wait: 0 }, movers = [lid, ...projects, ...sheets];
let hover = 0;
function pose(dt) {
  for (const k of movers) { if (held && held.k === k) { const was = k.t; k.t = lerp(k.t, k.to, 1 - Math.exp(-16 * dt)); k.v = clamp((k.t - was) / Math.max(dt, .001), -4, 4); k.goal = null; k.acc = 0; continue; } if (k.wait > 0) { k.wait -= dt; continue; } if (k === lid && !k.to && movers.some(s => s !== lid && s.t > .12)) continue;
    if (k.t !== k.to || k.v) { glide(k, k.to, dt, k === lid ? 1.25 : 1.05); k.t = clamp(k.t, 0, 1); } }
  const a = lid.t, sp = S * lerp(1, .3, ss(.45, 1, a)), g = ss(.15, .85, a), sa = Math.PI / 2 * (1 + a), sx = sp / 2, sy = TH / 2; back.position.set(sx, sy, 0); spine.position.set(sx + Math.cos(sa) * sp / 2, sy + Math.sin(sa) * sp / 2, 0); spine.rotation.z = sa; spine.scale.x = (sp + TH) / (S + TH); liner.scale.x = (sp + TH + lerp(-.08, .16, ss(.88, 1, a))) / spine.scale.x; front.position.set(sx + Math.cos(sa) * sp, sy + Math.sin(sa) * sp, 0); front.rotation.z = Math.PI * a;
  for (const k of projects) if (k.t === 1 && k.to) for (const s of k.set) s.t = s.to = s.v = 0;                  // folded shut once it is set aside
  const [xr, xl] = piles(sx), cur = projects.find(k => !k.to), topR = cur && cur.set.find(s => !s.to);
  for (const s of sheets) { s.peel = damp(s.peel, a > .9 && !held && s === topR && s.t < .001 && hover > 0 ? .3 : 0, 7, dt); if (s.peel < .0005) s.peel = 0; s.shape(projects[s.proj].t, xr, xl); }
  clipping(xr, xl); file.position.set(-(S / 2 + CW / 2) * (1 - g), .012, 0);
}
/* ───────────── view & input ───────────── */
const UP = Math.PI / 2 - .001, LOW = .62, VIEWS = { full: { h: 6.9, w: 8.3 }, close: { h: 4.7, w: 7.7 } }, cam = { ...VIEWS.full }, damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
let view = 'full', turn = 0, turnTo = 0, tilt = UP, tiltTo = UP, drag = null, held = null;
const zoom = document.getElementById('zoom'), angle = document.getElementById('angle'), deg = document.getElementById('deg');
zoom.onclick = () => { view = view === 'full' ? 'close' : 'full'; zoom.setAttribute('aria-pressed', view === 'close'); };
const showAngle = () => { const a = Math.round(Math.atan2(Math.sin(turnTo), Math.cos(turnTo)) * 180 / Math.PI); angle.value = a; deg.value = a + '°'; };
angle.oninput = () => { const T = Math.PI * 2, a = Math.abs(angle.value) < 4 ? 0 : +angle.value; turnTo = rad(a) + Math.round((turnTo - rad(a)) / T) * T; deg.value = a + '°'; };
const ray = new THREE.Raycaster(), flat = new THREE.Plane(V(0, 1, 0), -.4), hit = V(), nib = new THREE.Vector2();
const spot = e => { const r = canvas.getBoundingClientRect(); nib.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(nib, camera); if (!ray.ray.intersectPlane(flat, hit)) return null; const x = hit.x, z = hit.z, c = Math.cos(turn), s = Math.sin(turn); return { x: x * c - z * s, z: x * s + z * c }; };
const inBook = q => q && q.z < CH / 2 + .1 && q.z > -CH / 2 - .1 && (lid.to ? Math.abs(q.x) < CW + S / 2 : Math.abs(q.x) < CW / 2 + .15);

const reading = () => projects.find(k => !k.to && k.set[0].to);
const tabAt = q => { if (!q || !lid.to) return null; const xs = piles(S * .15), open = reading(); return projects.find(k => k !== open && !(k.to && open) && Math.abs(q.x - xs[k.to ? 1 : 0] - PW3 / 2 - .2) < .26 && Math.abs(q.z - TABZ(k.i)) < .36) || null; };
/* bring a project to the top: papers move over one after another */
const jump = d => { let n = 0; for (const k of projects) if (k.i < d.i && !k.to) { k.to = 1; k.wait = n++ * .13; } for (const k of [...projects].reverse()) if (k.i >= d.i) { if (k.to) { k.to = 0; k.wait = n++ * .13; } for (const s of [...k.set].reverse()) if (s.to) { s.to = 0; s.wait = n++ * .07; } } tell(); };
/* forward: turn the project's next page, or set the finished project aside. back: turn a page back, fetch the last project, or close the flap */
const pick = side => { if (!lid.to) return side > 0 ? { k: lid, to: 1 } : null; const c = projects.find(k => !k.to), n = c ? c.set.filter(s => s.to).length : 0; if (side > 0) return !c ? null : n < 2 ? { k: c.set[n], to: 1 } : { k: c, to: 1 }; if (n) return { k: c.set[n - 1], to: 0 }; const k = projects.findLast(k => k.to); return k ? { k, to: 0 } : { k: lid, to: 0 }; };
const tell = () => { const c = projects.find(k => !k.to), n = c ? c.set.filter(s => s.to).length : 0; canvas.setAttribute('aria-label', !lid.to ? 'Closed project folder seen from above. Tap it, drag the flap, or press the right arrow key to open it.' : `Open project folder, ${c ? `project ${c.i + 1}, ${n ? `pages ${n * 2 - 1} and ${n * 2}` : 'title page'}` : 'all projects set aside'}. Tap or drag a page, or use the arrow keys, to turn it. After the last page the project is set aside. Tap a tab or press 1 to ${P} to go to a project.`); };
const flip = side => { const p = pick(side); if (p) { p.k.to = p.to; p.k.wait = 0; tell(); } };
canvas.addEventListener('pointerdown', e => { const q = spot(e); drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, q: inBook(q) ? q : null, side: q && q.x < 0 && lid.to ? -1 : 1, tab: tabAt(q), mode: '' }; canvas.setPointerCapture?.(e.pointerId); });
canvas.addEventListener('pointermove', e => {
  if (!drag) { const q = spot(e); hover = tabAt(q) ? 0 : e.pointerType === 'mouse' && inBook(q) ? Math.sign(q.x) || 1 : 0; canvas.style.cursor = hover || tabAt(q) ? 'pointer' : 'grab'; return; }
  const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
  if (!drag.mode && Math.hypot(dx, dy) > 7) { drag.mode = 'look'; if (drag.q) { const q = spot(e), mx = Math.abs(q ? q.x - drag.q.x : 0), mz = Math.abs(q ? q.z - drag.q.z : 0), p = pick(drag.side); if (p && mx > mz * .7) { drag.mode = 'page'; held = { k: p.k, from: p.k.to, x0: p.k === lid ? CW * .8 : p.k.set ? (xw => (xw[0] - xw[1]) / 2)(piles(S * .15)) : Math.max(1.1, Math.abs(drag.q.x)) }; } } }
  if (drag.mode === 'look') { turnTo += (e.clientX - drag.x) * .009; tiltTo = clamp(tiltTo + (e.clientY - drag.y) * .006, LOW, UP); showAngle(); }
  if (held) { const q = spot(e); if (q) { const way = held.from ? 1 : -1, go = clamp((q.x - drag.q.x) * way, 0, 2 * held.x0), f = !held.k.set ? Math.acos(clamp(1 - go / held.x0, -1, 1)) / Math.PI : go / held.x0 / 2; held.k.to = held.from ? 1 - f : f; } }
  drag.x = e.clientX; drag.y = e.clientY;
});
const letGo = e => { if (held) { const k = held.k, p = k.t + k.v * .16; held = null; k.to = p > .5 ? 1 : 0; tell(); } else if (drag && !drag.mode && drag.q && e.type === 'pointerup') drag.tab ? jump(drag.tab) : flip(drag.side); drag = null; if (e.pointerType !== 'mouse') hover = 0; };
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, letGo); canvas.addEventListener('pointerleave', () => { if (!drag) hover = 0; });
addEventListener('keydown', e => { if (e.target === angle) return; if (+e.key >= 1 && +e.key <= P) { if (!lid.to) flip(1); jump(projects[+e.key - 1]); return; } if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { flip(e.key === 'ArrowRight' ? 1 : -1); e.preventDefault(); } });


return { rig, VIEWS, step(dt) { for (const k in cam) cam[k] = damp(cam[k], VIEWS[view][k], 5, dt); turn = damp(turn, turnTo, 7, dt); tilt = damp(tilt, tiltTo, 7, dt); rig.rotation.y = turn; pose(dt); }, get cam() { return cam; }, get turn() { return turn; }, get tilt() { return tilt; }, aim(a, b) { if (a !== null) turnTo = a; if (b !== null) tiltTo = b; }, get turnTo() { return turnTo; }, look(v) { view = v; }, busy() { return !!drag; }, put() { for (const m of movers) { m.to = 0; m.wait = 0; } }, wide() { return lerp(5.7, cam.w, ss(0, 1, lid.t)); } };
};

/* ═════════════ phone ═════════════ */
const make_phone = async env => {
const { canvas, addEventListener, camera, scene, document, canvas: stage } = env; let seed = 7; const rnd = (a = -1, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647; };
/* ───────────── the desk, in the character's own units: 1 unit is about 14 cm, he stands 12.3 tall ───────────── */
const TOP = 5.15, WIDE = 10.2, DEEP = 4.9, rig = new THREE.Group(); scene.add(rig);
const add = (geo, mat, parent = rig, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
/* a box with softly rounded edges */
function soft(w, h, d, r = .08, seg = 5) {
  const n = seg * 2 + 1, g = new THREE.BoxGeometry(1, 1, 1, n, n, n).toNonIndexed(), p = g.attributes.position, m = g.attributes.normal, bx = w / 2 - r, by = h / 2 - r, bz = d / 2 - r, half = .5 / n, q = V(), s = Math.sign;
  for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i); q.set(X - s(X) * half, Y - s(Y) * half, Z - s(Z) * half).normalize(); p.setXYZ(i, bx * s(X) + q.x * r, by * s(Y) + q.y * r, bz * s(Z) + q.z * r); m.setXYZ(i, q.x, q.y, q.z); }
  return g;
}
const block = (w, h, d, x, y, z, mat, r, parent) => { const m = add(soft(w, h, d, r), mat, parent); m.position.set(x, y, z); return m; };
/* a turned form: radius and height stops, smoothed */
const turned = (stops, seg = 56, smooth = true) => { let pts = stops.map(([r, y]) => new THREE.Vector2(r, y)); if (smooth) pts = new THREE.SplineCurve(pts).getPoints(stops.length * 8).map(q => q.setX(Math.max(q.x, 0))); return new THREE.LatheGeometry(pts, seg); };
/* a rod between two points, thicker at one end, with rounded ends */
const rod = (a, b, ra, rb, mat, parent) => { const L = a.distanceTo(b), k = [[0, -rb * .5]]; for (let i = 1; i <= 6; i++) { const t = i / 6 * Math.PI / 2; k.push([Math.sin(t) * rb, -Math.cos(t) * rb * .5]); } for (let i = 0; i <= 6; i++) { const t = i / 6 * Math.PI / 2; k.push([Math.cos(t) * ra, L + Math.sin(t) * ra * .5]); }
  const m = add(turned(k, 32, false), mat, parent); m.position.copy(b); m.quaternion.setFromUnitVectors(V(0, 1, 0), a.clone().sub(b).normalize()); return m; };

/* ───────────── materials ───────────── */
/* Wood: long, quiet grain running along one axis, drawn from the object's own position so it never stretches. */
const wood = (base, axis = 'x', o = {}) => {
  const m = new THREE.MeshPhysicalMaterial({ color: col(base), roughness: .52, clearcoat: .16, clearcoatRoughness: .42, ...o });
  m.onBeforeCompile = p => {
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = (modelMatrix * vec4(position, 1.)).xyz * 0. + position + vec3(modelMatrix[3][0] * 1.7, modelMatrix[3][1] * 2.3, modelMatrix[3][2]);');
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vG;
      float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 g = ${axis === 'x' ? 'vG' : axis === 'y' ? 'vG.yzx' : 'vG.zxy'}; float warp = n3(g * vec3(.35, .9, .9)) * 2.4, ring = .5 + .5 * sin((g.y * 2.2 + g.z * 3.4 + warp) * 4.2), fine = n3(g * vec3(1.1, 26., 26.)), broad = n3(g * vec3(.22, 1.6, 1.6) + 7.);
        diffuseColor.rgb *= mix(.8, 1.1, broad) * mix(.9, 1.04, smoothstep(.1, .9, ring)) * mix(.93, 1.04, fine); }`);
  };
  m.customProgramCacheKey = () => 'wood' + axis; return m;
};
/* The top's own wood: each board is a different cut of the same tree, with a fine seam between. */
const boards = new THREE.MeshPhysicalMaterial({ color: col('#bd9a74'), roughness: .56, clearcoat: .12, clearcoatRoughness: .4 });
boards.onBeforeCompile = p => {
  p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position;');
  p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 vG; float gRough;
    float h2(vec2 p){ p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.3); }
    float n2(vec2 x){ vec2 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
    float fbm(vec2 p){ return n2(p) * .55 + n2(p * 2.1 + 3.7) * .28 + n2(p * 4.3 + 9.1) * .17; }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
    { float B = ${(DEEP / 4).toFixed(4)}, t = (vG.z + ${(DEEP / 2).toFixed(3)}) / B, id = clamp(floor(t), 0., 3.), f = t - id, px = fwidth(t);
      vec2 q = vec2(vG.x + id * 17.3, vG.z + id * 5.1);
      float heart = (f - .5 - .22 * sin(id * 2.4 + 1.)) * 2.1, sway = (fbm(vec2(q.x * .13, id * 9.)) - .5) * 1.3, arch = sqrt(pow(heart + sway, 2.) + .02 + .10 * pow(sin(q.x * .19 + id * 2.), 2.)) * 2.4;       // rings run long and close up toward the board's edge
      float ring = arch * 2.5 + fbm(vec2(q.x * .16, q.y * 1.7)) * .9, saw = fract(ring), line = smoothstep(.25, .93, saw) * (1. - smoothstep(.93, 1., saw)), pore = n2(vec2(q.x * 1.1, q.y * 46.)) * .6 + n2(vec2(q.x * 2.6, q.y * 95.)) * .4, broad = fbm(vec2(q.x * .16, q.y * 1.3));
      float tone = .94 + .09 * fract(id * .618 + .2), seam = 1. - smoothstep(px * .6, px * .6 + .012, min(f, 1. - f)) * 1.; if (id < .5 && f < .5) seam = 0.; if (id > 2.5 && f > .5) seam = 0.;
      diffuseColor.rgb *= tone * mix(.95, 1.05, broad) * mix(1.02, .915, line) * mix(.93, 1.05, pore) * mix(1., .68, seam); diffuseColor.rgb *= mix(vec3(1.), vec3(1.03, .99, .95), broad); gRough = line; }`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor += gRough * .12;');
};
const plain = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: col(c), roughness: .6, sheen: .15, sheenRoughness: .6, ...o });
const WALNUT = '#c8a48a', walnut = wood(WALNUT, 'x'), walnutZ = wood(WALNUT, 'z'), walnutY = wood('#b78d63', 'y'), inside = wood('#a37c55', 'x');
const cream = plain('#e2d6c4', { roughness: .55, clearcoat: .12, clearcoatRoughness: .5 }), mustard = plain('#c4812c', { roughness: .48, clearcoat: .22, clearcoatRoughness: .4 }), navy = plain('#26345a'), charcoal = plain('#2f3036', { roughness: .5 }), brass = new THREE.MeshStandardMaterial({ color: '#c9a25c', metalness: .85, roughness: .34 }), clay = plain('#b5653f', { roughness: .75 }), paper = plain('#efe8da', { roughness: .85 }), leafMat = plain('#5f7d4c', { roughness: .55, side: THREE.DoubleSide }), leafDark = plain('#4a6840', { roughness: .55, side: THREE.DoubleSide });


/* ───────────── the phone: a rounded slab lying on the desk ───────────── */
const BW = 2.96, BH = 6.1, BD = .36, SW = 2.7, SH = 5.85, phone = new THREE.Group(); rig.add(phone); phone.position.y = BD / 2 + .015;
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const texOf = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

/* ── what is on the pages: quiet paper, handwriting as loops, a few pencil sketches ── */
const PW = 720, PH = 1008, INK = '#33405f', LEAD = '#5d544d', OCHRE = '#c98a35', CLAY = '#b8674a', SAGE = '#7d8f69';
const line = (x, pts, c = LEAD, w = 4, close = false) => {        // a hand-drawn stroke through points, slightly unsteady
  const q = pts.map(([a, b]) => [a + rnd() * 1.6, b + rnd() * 1.6]); x.strokeStyle = c; x.lineWidth = w; x.lineCap = x.lineJoin = 'round'; x.beginPath(); const n = q.length, at = i => close ? q[(i + n) % n] : q[clamp(i, 0, n - 1)];
  x.moveTo(...q[0]); for (let i = 0; i < (close ? n : n - 1); i++) { const a = at(i - 1), b = at(i), d = at(i + 1), e = at(i + 2); x.bezierCurveTo(b[0] + (d[0] - a[0]) / 6, b[1] + (d[1] - a[1]) / 6, d[0] - (e[0] - b[0]) / 6, d[1] - (e[1] - b[1]) / 6, d[0], d[1]); } x.stroke();
};
const ring = (x, cx, cy, rx, ry, c, w) => line(x, Array.from({ length: 10 }, (_, i) => [cx + Math.cos(i * .628) * rx, cy + Math.sin(i * .628) * ry]), c, w, true);
const wash = (x, cx, cy, rx, ry, c, o = .3) => { x.save(); x.globalAlpha = o; x.fillStyle = c; x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.fill(); x.restore(); };
const writing = (x, x0, y, len, c = INK) => { let p = x0; const end = x0 + len; while (p < end - 26) { const word = Math.min(rnd(38, 118), end - p), pts = []; let big = 0, a = 0; x.strokeStyle = c; x.lineWidth = 3; x.lineCap = x.lineJoin = 'round'; x.beginPath(); for (let i = 0; i <= word * 1.1; i++) { a += .42; if (i % 15 === 0) big = rnd(0, 1) > .74 ? rnd(8, 15) : rnd(-2, 1.5); const up = 7 + big * Math.max(0, Math.sin(a * 1)) , X = p + i / 1.1 + Math.cos(a) * 4.2 + (Math.sin(a) > 0 ? up * .22 : 0), Y = y - 6 - Math.sin(a) * up; i ? x.lineTo(X, Y) : x.moveTo(X, Y); } x.stroke(); p += word + 18; } };
const ruled = x => { x.strokeStyle = 'rgba(88,112,140,.26)'; x.lineWidth = 2; for (let y = 190; y < PH - 70; y += 50) { x.beginPath(); x.moveTo(62, y); x.lineTo(PW - 62, y); x.stroke(); } };
const dots = x => { x.fillStyle = 'rgba(98,92,86,.3)'; for (let y = 90; y < PH - 60; y += 40) for (let a = 80; a < PW - 60; a += 40) { x.beginPath(); x.arc(a, y, 2.4, 0, 7); x.fill(); } };
const heading = (x, w = 210, c = CLAY) => { writing(x, 66, 132, w, INK); line(x, [[64, 152], [64 + w * .5, 156], [64 + w, 151]], c, 5); };
const entry = (x, rows, from = 240, w = PW - 130) => { for (let i = 0; i < rows; i++) writing(x, 66, from + i * 50 - 5, i === rows - 1 ? w * rnd(.35, .7) : w * rnd(.9, 1)); };
const SK = {
  sun: (x, a, b, r) => { wash(x, a, b, r, r, OCHRE, .45); ring(x, a, b, r, r, OCHRE, 5); for (let i = 0; i < 10; i++) { const t = i * .628; line(x, [[a + Math.cos(t) * r * 1.35, b + Math.sin(t) * r * 1.35], [a + Math.cos(t) * r * 1.75, b + Math.sin(t) * r * 1.75]], OCHRE, 5); } },
  mug: (x, a, b) => { wash(x, a, b + 6, 92, 84, CLAY, .28); line(x, [[a - 95, b - 80], [a - 90, b + 20], [a - 62, b + 88], [a + 62, b + 88], [a + 90, b + 20], [a + 95, b - 80]], LEAD, 5); ring(x, a, b - 80, 95, 22, LEAD, 5); wash(x, a, b - 76, 80, 15, '#5b3526', .7); line(x, [[a + 94, b - 46], [a + 150, b - 40], [a + 146, b + 22], [a + 86, b + 32]], LEAD, 5); for (const k of [-34, 4, 42]) line(x, [[a + k, b - 122], [a + k + 13, b - 146], [a + k - 7, b - 172], [a + k + 8, b - 198]], LEAD, 4); },
  plant: (x, a, b) => { wash(x, a, b + 74, 72, 52, OCHRE, .4); line(x, [[a - 78, b + 20], [a - 58, b + 126], [a + 58, b + 126], [a + 78, b + 20]], LEAD, 5); line(x, [[a - 88, b + 20], [a, b + 23], [a + 88, b + 19]], LEAD, 6); for (const [dx, dy, s] of [[-105, -92, 1], [-52, -170, 1], [10, -215, 1], [66, -160, -1], [112, -84, -1]]) { const mx = a + dx * .45 - s * 14, my = b + dy * .55; line(x, [[a, b + 16], [mx, my], [a + dx, b + dy]], SAGE, 5); x.save(); x.translate(a + dx, b + dy); x.rotate(Math.atan2(dy, dx) + Math.PI / 2); wash(x, 0, 0, 21, 44, SAGE, .5); line(x, [[0, 46], [-22, 4], [0, -46], [22, 4]], '#5f7150', 4, true); line(x, [[0, 40], [0, -30]], '#5f7150', 3); x.restore(); } },
  hills: (x, a, b) => { SK.sun(x, a + 118, b - 168, 38); wash(x, a - 60, b + 6, 190, 62, SAGE, .3); wash(x, a + 130, b + 20, 160, 46, SAGE, .24); line(x, [[a - 262, b + 50], [a - 176, b - 44], [a - 92, b - 128], [a - 18, b - 38], [a + 40, b + 20]], LEAD, 5); line(x, [[a - 30, b - 48], [a + 62, b - 92], [a + 150, b - 20], [a + 262, b + 48]], LEAD, 5); line(x, [[a - 122, b - 96], [a - 100, b - 78], [a - 82, b - 98], [a - 62, b - 80]], LEAD, 4); line(x, [[a - 270, b + 62], [a - 90, b + 70], [a + 90, b + 60], [a + 270, b + 66]], LEAD, 5); },
  boat: (x, a, b) => { wash(x, a, b + 34, 118, 32, CLAY, .35); line(x, [[a - 142, b + 8], [a - 96, b + 66], [a + 92, b + 66], [a + 142, b + 8]], LEAD, 5); line(x, [[a - 142, b + 8], [a, b + 14], [a + 142, b + 8]], LEAD, 5); line(x, [[a, b + 10], [a, b - 186]], LEAD, 5); line(x, [[a + 10, b - 172], [a + 60, b - 100], [a + 104, b - 18], [a + 10, b - 12]], LEAD, 5); line(x, [[a - 10, b - 140], [a - 52, b - 70], [a - 74, b - 18], [a - 10, b - 14]], LEAD, 5); for (const r of [98, 126]) line(x, Array.from({ length: 11 }, (_, i) => [a - 200 + i * 40, b + r + (i % 2 ? 8 : -4)]), '#6d8ba4', 4); },
  moon: (x, a, b) => { for (let i = 0; i < 5; i++) { const c = a - 208 + i * 104; ring(x, c, b, 36, 36, INK, 4); if (i < 4) wash(x, c, b, 33 * (1 - i * .22), 33, INK, .5); } for (const [p, q] of [[-150, -92], [40, -118], [170, -84], [-60, 96], [120, 92]]) for (const t of [0, .785, 1.57, 2.356]) line(x, [[a + p + Math.cos(t) * 13, b + q + Math.sin(t) * 13], [a + p - Math.cos(t) * 13, b + q - Math.sin(t) * 13]], OCHRE, 3.5); },
};

const rounded = (w, h, r) => { const o = new THREE.Shape(), a = w / 2, b = h / 2; o.moveTo(-a + r, -b); o.lineTo(a - r, -b); o.absarc(a - r, -b + r, r, -Math.PI / 2, 0); o.lineTo(a, b - r); o.absarc(a - r, b - r, r, 0, Math.PI / 2); o.lineTo(-a + r, b); o.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI); o.lineTo(-a, -b + r); o.absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5); return o; };
const slab = (w, h, d, r, b, seg = 10) => { const g = new THREE.ExtrudeGeometry(rounded(w - b * 2, h - b * 2, r - b), { depth: d - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: seg, curveSegments: 24 }); g.translate(0, 0, -(d - b * 2) / 2); g.rotateX(-Math.PI / 2); return g; };
add(slab(BW, BH, BD, .46, .13), new THREE.MeshPhysicalMaterial({ color: '#1c1d1b', roughness: .42, metalness: .15, clearcoat: .5, clearcoatRoughness: .35 }), phone);
{ const g = new THREE.ShapeGeometry(rounded(BW - .2, BH - .2, .37), 24); g.rotateX(-Math.PI / 2); add(g, new THREE.MeshPhysicalMaterial({ color: '#0c0d12', roughness: .25, clearcoat: .6 }), phone, false).position.y = BD / 2 + .002; }
const key3 = (z, h, c) => { const m = add(slab(.12, h, .13, .05, .035, 5), new THREE.MeshPhysicalMaterial({ color: c, roughness: .4, clearcoat: .4 }), phone); m.position.set(BW / 2 + .015, 0, z); return m; };
const power = key3(-.75, .62, '#2b2c29'), volume = key3(-1.75, 1.05, '#2a3866');

/* ───────────── the screen: drawn live on a canvas, 720 × 1560 ───────────── */
const UW = 720, UH = 1560, RES = 1.4, [face, x] = canvasOf(UW * RES, UH * RES), screenMap = texOf(face), INKY = '#22283a', PAPER = '#f7f1e6', SOFT = '#ebe1d0', MUTE = '#847b72', CORAL = '#c4604a', GOLD = '#d79a35', TEAL = '#4f7f8c', PLUM = '#6a5a8c', LEAF = '#7f9670', NIGHT = '#2b3c66';
const glass = (() => { const g = new THREE.ShapeGeometry(rounded(SW, SH, .3), 24), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / SW + .5, uv.getY(i) / SH + .5); g.rotateX(-Math.PI / 2); const m = add(g, new THREE.MeshBasicMaterial({ map: screenMap, toneMapped: false }), phone, false); m.receiveShadow = false; m.position.y = BD / 2 + .005; return m; })();
{ const g = new THREE.ShapeGeometry(rounded(SW, SH, .3), 24); g.rotateX(-Math.PI / 2); const m = add(g, new THREE.MeshPhysicalMaterial({ color: '#000000', roughness: .12, clearcoat: 1, clearcoatRoughness: .08, transparent: true, opacity: .07, depthWrite: false }), phone, false); m.position.y = BD / 2 + .009; }

/* small drawing kit */
const F = (size, w = 600, c) => { x.font = `${w} ${size}px "Nunito",ui-rounded,"SF Pro Rounded",Roboto,system-ui,sans-serif`; if (c) x.fillStyle = c; };
const say2 = (t, a, b, size, c = INKY, w = 600, al = 'left', max) => { F(size, w, c); x.textAlign = al; x.textBaseline = 'middle'; max ? x.fillText(t, a, b, max) : x.fillText(t, a, b); };
const box = (a, b, w, h, r, c, line2, lw = 3) => { x.beginPath(); x.roundRect(a, b, w, h, r); if (c) { x.fillStyle = c; x.fill(); } if (line2) { x.strokeStyle = line2; x.lineWidth = lw; x.stroke(); } };
const dot = (a, b, r, c) => { x.beginPath(); x.arc(a, b, r, 0, 7); x.fillStyle = c; x.fill(); };
const pen = (c, w, f) => { x.strokeStyle = c; x.lineWidth = w; x.lineCap = x.lineJoin = 'round'; x.beginPath(); f(); x.stroke(); };
const wrap = (t, a, b, w, size, step, c = INKY, weight = 500) => { F(size, weight, c); x.textAlign = 'left'; x.textBaseline = 'middle'; let l = ''; for (const k of t.split(' ')) { if (x.measureText(l + k).width > w) { x.fillText(l.trim(), a, b); b += step; l = ''; } l += k + ' '; } x.fillText(l.trim(), a, b); return b + step; };
const magnifier = (a, b, r, c, w = 6) => pen(c, w, () => { x.arc(a, b, r, 0, 7); x.moveTo(a + r * .72, b + r * .72); x.lineTo(a + r * 1.6, b + r * 1.6); });
const arrowBack = (a, b, c) => pen(c, 6, () => { x.moveTo(a + 13, b - 17); x.lineTo(a - 5, b); x.lineTo(a + 13, b + 17); });
const heart = (a, b, r, c, full) => { x.beginPath(); x.moveTo(a, b + r); x.bezierCurveTo(a - r * 2.1, b - r * .5, a - r * .9, b - r * 1.6, a, b - r * .5); x.bezierCurveTo(a + r * .9, b - r * 1.6, a + r * 2.1, b - r * .5, a, b + r); if (full) { x.fillStyle = c; x.fill(); } x.strokeStyle = c; x.lineWidth = 5; x.lineJoin = 'round'; x.stroke(); };
/* pictures are sketched once and kept */
const pics = {}; const picture = (name, bg, draw) => { const [c, g] = canvasOf(640, 640); g.fillStyle = bg; g.fillRect(0, 0, 640, 640); draw(g); pics[name] = c; };
picture('hills', '#f0dcc0', g => SK.hills(g, 320, 390)); picture('boat', '#d3e1e2', g => SK.boat(g, 320, 360)); picture('plant', '#e4e8d4', g => SK.plant(g, 320, 400)); picture('mug', '#f1d6c8', g => SK.mug(g, 300, 390)); picture('moon', '#dcd6e6', g => SK.moon(g, 320, 320)); picture('sun', '#f5e1b4', g => SK.sun(g, 320, 320, 100));
picture('desk', '#8a5a42', g => { for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? 'rgba(60,30,20,.10)' : 'rgba(255,220,190,.06)'; g.fillRect(0, i * 74, 640, 38); } g.fillStyle = '#f3ead8'; g.beginPath(); g.roundRect(60, 120, 300, 400, 14); g.fill(); g.translate(0, 0); SK.plant(g, 500, 230); g.save(); g.translate(60, 120); g.scale(.55, .55); SK.mug(g, 270, 420); g.restore(); });
const shot = (name, a, b, w, h, r = 0) => { x.save(); x.beginPath(); x.roundRect(a, b, w, h, r); x.clip(); const k = Math.max(w, h) / 640; x.drawImage(pics[name], a + w / 2 - 320 * k, b + h / 2 - 320 * k, 640 * k, 640 * k); x.restore(); };
const wall = (() => { const [c, g] = canvasOf(UW, UH), s = g.createLinearGradient(0, 0, 0, UH); s.addColorStop(0, '#1d2218'); s.addColorStop(.42, '#232a1c'); s.addColorStop(.68, '#2b3422'); s.addColorStop(1, '#323c27'); g.fillStyle = s; g.fillRect(0, 0, UW, UH); for (let i = 0; i < 46; i++) { g.fillStyle = `rgba(255,244,222,${rnd(.15, .6)})`; g.beginPath(); g.arc(rnd(0, UW), rnd(0, 620), rnd(1.2, 3), 0, 7); g.fill(); } g.fillStyle = '#f8dda6'; g.beginPath(); g.arc(500, 960, 92, 0, 7); g.fill();
  for (const [y, a, c2, f] of [[1040, 60, '#a5677a', .008], [1160, 74, '#6c4f73', .0066], [1300, 60, '#3f3d66', .0085]]) { g.fillStyle = c2; g.beginPath(); g.moveTo(0, UH); for (let i = 0; i <= UW; i += 12) g.lineTo(i, y + Math.sin(i * f + y) * a + Math.sin(i * f * 2.3 + y * 2) * a * .3); g.lineTo(UW, UH); g.fill(); } return c; })();

/* ── state ── */
const RECENT = ['how many mugs on a desk is too many', 'can my plant hear me singing', 'is 47 open tabs a personality', 'why does my chair only squeak in meetings', 'do pigeons know they are cool'];
const ANSWER = ['Science says one more than you have now.', 'Yes, and it has some notes on the chorus.', 'It is now. Close one and see who you become.', 'It is waiting for you to unmute.', 'Look at that walk. They know.'];
const ui = { on: 1, at: 'lock', app: null, open: 0, openTo: 0, from: [0, 0, 1, 1], pull: 0, pullTo: 0, search: 0, searchTo: 0, found: -1, glow: 1, scroll: {}, vel: 0, liked: {}, said: [], tab: 0, run: 0, base: 0, flash: 0, photos: 0, look: 0, item: -1, torch: 0, ripple: null, notes: 1 };
let hits = [], dirty = true, hot = true; const hit2 = (a, b, w, h, fn) => { if (hot) hits.push([a, b, w, h, fn]); }, touch = () => { dirty = true; };
const now2 = () => { const d = new Date(); return { d, hm: d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M/i, ''), day: d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) }; };
const status = c => { say2(now2().hm, 54, 42, 27, c, 700); for (let i = 0; i < 4; i++) box(560 + i * 9, 50 - i * 6, 6, 6 + i * 6, 2, c); box(618, 31, 44, 23, 7, null, c, 3); box(623, 36, 28, 13, 3, c); box(664, 38, 4, 9, 2, c); dot(UW / 2, 42, 15, '#07080c'); };
const bar2 = (c, fn = home) => { if (c === INKY) { const g = x.createLinearGradient(0, UH - 90, 0, UH - 30); g.addColorStop(0, 'rgba(247,241,230,0)'); g.addColorStop(1, 'rgba(247,241,230,.96)'); x.fillStyle = g; x.fillRect(0, UH - 90, UW, 90); } box(UW / 2 - 100, UH - 26, 200, 9, 5, c); hit2(UW / 2 - 190, UH - 64, 380, 64, fn); };
const hands = (a, b, r, c, sec = true) => { const d = new Date(), s = d.getSeconds() + d.getMilliseconds() / 1000, m = d.getMinutes() + s / 60, h = d.getHours() % 12 + m / 60, arm = (t, l, w, k) => pen(k, w, () => { x.moveTo(a, b); x.lineTo(a + Math.sin(t) * l, b - Math.cos(t) * l); }); arm(h / 12 * Math.PI * 2, r * .5, r * .11, c); arm(m / 60 * Math.PI * 2, r * .76, r * .08, c); if (sec) arm(Math.floor(s) / 60 * Math.PI * 2, r * .82, r * .035, CORAL); dot(a, b, r * .08, sec ? CORAL : c); };

/* ── home-screen icons: this phone's own little family ── */
const ICONS = {
  Photos: [TEAL, (a, b) => { x.fillStyle = '#fbf3e4'; for (let i = 0; i < 4; i++) { x.save(); x.translate(a, b); x.rotate(i * Math.PI / 2 + Math.PI / 4); x.beginPath(); x.ellipse(0, -19, 11, 20, 0, 0, 7); x.fill(); x.restore(); } dot(a, b, 9, GOLD); }],
  Work: [GOLD, (a, b) => { box(a - 32, b - 15, 64, 44, 10, '#fbf3e4'); pen('#fbf3e4', 7, () => { x.moveTo(a - 13, b - 17); x.lineTo(a - 13, b - 29); x.lineTo(a + 13, b - 29); x.lineTo(a + 13, b - 17); }); box(a - 32, b + 1, 64, 5, 0, GOLD); box(a - 6, b - 3, 12, 14, 4, GOLD); }],
  Friends: [CORAL, (a, b) => { box(a - 34, b - 30, 48, 38, 15, '#fbf3e4'); box(a - 10, b - 6, 44, 34, 14, '#f3c9b6'); for (const k of [-24, -10, 4]) dot(a + k, b - 11, 4, CORAL); }],
  Portfolio: [PLUM, (a, b) => { x.save(); x.translate(a, b); x.rotate(-.2); box(-26, -28, 42, 54, 7, '#cdc2e2'); x.rotate(.32); box(-16, -28, 42, 54, 7, '#fbf3e4'); x.restore(); dot(a + 6, b - 5, 8, PLUM); }],
  Camera: ['#3b4256', (a, b) => { box(a - 34, b - 21, 68, 48, 13, '#fbf3e4'); box(a - 14, b - 31, 28, 16, 6, '#fbf3e4'); dot(a, b + 3, 17, '#3b4256'); dot(a, b + 3, 9, TEAL); dot(a + 23, b - 11, 4, CORAL); }],
  Clock: ['#fbf3e4', (a, b) => { for (let i = 0; i < 12; i++) { const t = i * Math.PI / 6; dot(a + Math.sin(t) * 43, b - Math.cos(t) * 43, i % 3 ? 2 : 4, MUTE); } hands(a, b, 42, INKY); }],
};
const icon = (n, a, b, tag = true) => { const [c, f] = ICONS[n]; x.save(); x.shadowColor = 'rgba(20,14,30,.3)'; x.shadowBlur = 14 * RES; x.shadowOffsetY = 5 * RES; box(a - 59, b - 59, 118, 118, 42, c); x.restore(); f(a, b); if (tag) say2(n, a, b + 88, 24, '#fff8ec', 600, 'center'); hit2(a - 74, b - 70, 148, 176, () => launch(n, [a - 59, b - 59, 118, 118])); };

/* ── screens ── */
{ const g = wall.getContext('2d'), s = g.createLinearGradient(0, 0, 0, UH); s.addColorStop(0, '#171b13'); s.addColorStop(1, '#262e1d'); g.fillStyle = s; g.fillRect(0, 0, UW, UH); for (const [a, b, r, c] of [[640, 1240, 620, '#2c3722'], [90, 1560, 560, '#35422a'], [760, 1700, 520, '#42513a']]) { g.fillStyle = c; g.beginPath(); g.arc(a, b, r, 0, 7); g.fill(); } }
const lock = () => { hit2(0, 0, UW, UH, () => unlock()); x.drawImage(wall, 0, 0); const n = now2(); status('#fff8ec'); pen('#fff8ec', 5, () => { x.moveTo(UW / 2 - 10, 142); x.lineTo(UW / 2 - 10, 133); x.arc(UW / 2, 133, 10, Math.PI, 0); x.lineTo(UW / 2 + 10, 142); }); box(UW / 2 - 16, 142, 32, 25, 7, '#fff8ec');
  say2(n.day, UW / 2, 566, 40, '#dcd8c8', 600, 'center'); const [h, m] = n.hm.split(':'); say2(n.hm, UW / 2, 420, 196, '#f4efe2', 500, 'center');
  if (ui.notes) { const card = (y, name, a, b, go) => { box(40, y, 640, 124, 34, '#f6ecdd'); x.save(); x.translate(104, y + 62); x.scale(.62, .62); const [c, f] = ICONS[name]; box(-59, -59, 118, 118, 42, c); f(0, 0); x.restore(); say2(a, 164, y + 42, 28, INKY, 700); say2(b, 164, y + 82, 25, MUTE, 500, 'left', 480); hit2(40, y, 640, 124, go); }; card(724, 'Friends', 'Friends', 'Did you water the desk plant?', () => unlock('Friends')); card(864, 'Photos', 'Photos', 'Your boat sketch got a new heart', () => unlock('Photos')); }
  const fy = 1230; dot(UW / 2, fy, 56, 'rgba(255,248,236,.18)'); for (let i = 0; i < 4; i++) pen('#fff8ec', 5, () => x.arc(UW / 2, fy + 8, 9 + i * 9, Math.PI * (1.02 - i * .03), Math.PI * (2.12 - i * .02 + (i % 2) * .1))); hit2(UW / 2 - 80, fy - 80, 160, 160, () => unlock());
  say2('Swipe up or tap to unlock', UW / 2, 1350, 26, '#fff3df', 600, 'center');
  dot(92, 1440, 46, ui.torch ? '#fff3cf' : 'rgba(255,248,236,.22)'); { const c = ui.torch ? NIGHT : '#fff8ec'; box(80, 1414, 24, 14, 4, c); box(84, 1431, 16, 34, 5, c); } hit2(40, 1386, 106, 108, () => { ui.torch ^= 1; });
  dot(UW - 92, 1440, 46, 'rgba(255,248,236,.22)'); x.save(); x.translate(UW - 92, 1440); x.scale(.66, .66); box(-34, -21, 68, 48, 13, '#fff8ec'); box(-14, -31, 28, 16, 6, '#fff8ec'); dot(0, 3, 16, '#6c4f73'); x.restore(); hit2(UW - 146, 1386, 106, 108, () => unlock('Camera')); box(UW / 2 - 100, UH - 26, 200, 9, 5, '#fff8ec'); };
const searchBar = (a, b, w, t, c = INKY) => { box(a, b, w, 96, 48, 'rgba(255,250,240,.95)'); magnifier(a + 50, b + 43, 14, CORAL); say2(t, a + 92, b + 49, 27, c, 500, 'left', w - 196); const m = a + w - 50; box(m - 9, b + 25, 18, 30, 9, TEAL); pen(TEAL, 5, () => { x.arc(m, b + 45, 19, .15, Math.PI - .15); x.moveTo(m, b + 65); x.lineTo(m, b + 73); }); };
const homeScreen = () => { x.drawImage(wall, 0, 0); status('#fff8ec'); const n = now2(); // clock widget
  box(48, 130, 624, 300, 64, 'rgba(255,248,236,.92)'); dot(212, 280, 112, PAPER); x.strokeStyle = SOFT; x.lineWidth = 6; x.stroke(); for (let i = 0; i < 12; i++) { const t = i * Math.PI / 6; dot(212 + Math.sin(t) * 92, 280 - Math.cos(t) * 92, i % 3 ? 3 : 6, i % 3 ? '#b9aea0' : INKY); } hands(212, 280, 92, INKY); say2(n.hm, 362, 250, 88, INKY, 800); say2(n.d.toLocaleDateString([], { weekday: 'long' }), 364, 318, 30, CORAL, 700); say2(n.d.toLocaleDateString([], { month: 'long', day: 'numeric' }), 364, 356, 27, MUTE, 600); hit2(48, 130, 624, 300, () => launch('Clock', [48, 130, 624, 300]));
  searchBar(48, 486, 624, RECENT[0], '#6a625a'); hit2(48, 486, 624, 96, () => { ui.searchTo = 1; ui.found = -1; }); say2('Recent search', 96, 612, 21, 'rgba(255,248,236,.85)', 600);
  ['Photos', 'Work', 'Friends', 'Portfolio'].forEach((k, i) => icon(k, 126 + i * 156, 1010)); box(190, 1296, 340, 172, 62, 'rgba(255,248,236,.24)'); icon('Camera', 282, 1382, false); icon('Clock', 438, 1382, false); box(UW / 2 - 100, UH - 26, 200, 9, 5, '#fff8ec'); };
const searchScreen = () => { x.fillStyle = PAPER; x.fillRect(0, 0, UW, UH); status(INKY); box(32, 100, 656, 96, 48, '#fffaf0', SOFT, 3); arrowBack(80, 148, INKY); hit2(32, 100, 100, 96, back); const f = ui.found; say2(f < 0 ? 'Ask me anything' : RECENT[f], 122, 149, 28, f < 0 ? MUTE : INKY, 500, 'left', 480); magnifier(628, 143, 13, CORAL);
  if (f < 0) { say2('Recent searches', 48, 262, 30, INKY, 700); RECENT.forEach((t, i) => { const y = 340 + i * 104; dot(84, y, 30, SOFT); pen(MUTE, 5, () => { x.arc(84, y, 14, 0, 7); x.moveTo(84, y - 8); x.lineTo(84, y); x.lineTo(91, y + 4); }); say2(t, 138, y, 29, INKY, 500, 'left', 480); pen('#b9aea0', 5, () => { x.moveTo(652, y + 9); x.lineTo(636, y - 7); x.moveTo(636, y + 5); x.lineTo(636, y - 7); x.lineTo(648, y - 7); }); hit2(32, y - 50, 656, 100, () => { ui.found = i; }); }); }
  else { box(40, 236, 640, 330, 40, '#fffaf0'); say2('Top answer', 80, 288, 24, CORAL, 700); wrap(ANSWER[f], 80, 350, 560, 42, 54, INKY, 700); say2('Was this helpful?', 80, 512, 24, MUTE, 500); [['Yes', 1], ['Also yes', 2]].forEach(([t, k], i) => { const on = ui.liked['a' + f] === k, a = 330 + i * 134; box(a, 484, i ? 170 : 116, 56, 28, on ? TEAL : SOFT); say2(t, a + (i ? 85 : 58), 513, 24, on ? '#fff8ec' : INKY, 600, 'center'); hit2(a, 480, i ? 170 : 116, 64, () => { ui.liked['a' + f] = on ? 0 : k; }); });
    say2('People also wonder', 48, 632, 30, INKY, 700); RECENT.filter((_, i) => i !== f).forEach((t, i) => { const y = 708 + i * 96; box(40, y - 40, 640, 80, 28, '#fffaf0'); say2(t, 74, y, 27, INKY, 500, 'left', 570); hit2(40, y - 42, 640, 84, () => { ui.found = RECENT.indexOf(t); }); }); } bar2(INKY); };
const header = (t, c, light) => { x.fillStyle = PAPER; x.fillRect(0, 0, UW, 178); status(INKY); arrowBack(52, 124, INKY); hit2(16, 84, 84, 84, back); say2(t, 98, 125, 42, c, 800); };
const scrolled = (name, tall, draw) => { const s = ui.scroll[name] = clamp(ui.scroll[name] || 0, 0, Math.max(0, tall - (UH - 178))); x.save(); x.beginPath(); x.rect(0, 178, UW, UH); x.clip(); const old = hits.length; x.translate(0, 178 - s); draw(); x.restore(); for (let i = old; i < hits.length; i++) hits[i][1] += 178 - s; };
const APPS = {
  Photos: { tall: 2400, draw() { x.fillStyle = PAPER; x.fillRect(0, 0, UW, UH); scrolled('Photos', this.tall, () => { ['You', 'mossy', 'tide', 'ember', 'pip'].forEach((n, i) => { const a = 90 + i * 135; shot(['sun', 'plant', 'boat', 'mug', 'moon'][i], a - 52, 22, 104, 96, 30); say2(n, a, 146, 23, MUTE, 600, 'center'); });
      [['boat', 'tide', 'Small boat, big plans.', 41], ['plant', 'mossy', 'New leaf. We are celebrating.', 128], ['hills', 'ember', 'Worth the uphill bit.', 76]].forEach(([p, n, t, c], i) => { const y = 200 + i * 730, id = 'g' + i, on = ui.liked[id]; dot(66, y + 30, 26, [TEAL, LEAF, CORAL][i]); say2(n, 106, y + 31, 28, INKY, 700); shot(p, 32, y + 76, 656, 520, 44); heart(74, y + 638, 17, on ? CORAL : INKY, on); say2(String(c + (on ? 1 : 0)), 108, y + 641, 27, INKY, 700); say2(t, 176, y + 641, 27, MUTE, 500, 'left', 500); const like = () => { ui.liked[id] = !on; }; hit2(32, y + 76, 656, 520, like); hit2(32, y + 600, 130, 80, like); }); }); header('Photos', TEAL); bar2(INKY); } },
  Work: { tall: 1700, draw() { x.fillStyle = SOFT; x.fillRect(0, 0, UW, UH); scrolled('Work', this.tall, () => { box(24, 24, 672, 280, 40, PAPER); x.save(); x.beginPath(); x.roundRect(24, 24, 672, 110, [40, 40, 0, 0]); x.clip(); x.drawImage(pics.hills, 24, -240, 672, 672); x.restore(); dot(116, 146, 58, PAPER); dot(116, 146, 50, NIGHT); say2('You', 116, 148, 32, '#fff8ec', 700, 'center'); say2('Your profile', 60, 240, 34, INKY, 800); say2('Making things clearer, one screen at a time', 60, 278, 24, MUTE, 500);
      const ok = ui.liked.r0; box(24, 328, 672, 196, 40, PAPER); say2('Open role', 60, 372, 23, CORAL, 700); say2('Chief Sticky Note Officer', 60, 416, 33, INKY, 800); say2('Hybrid. Must enjoy markers.', 60, 460, 25, MUTE, 500); box(500, 398, 160, 66, 33, ok ? LEAF : GOLD); say2(ok ? 'Sent' : 'Apply', 580, 432, 27, '#fffaf0', 700, 'center'); hit2(490, 388, 180, 86, () => { ui.liked.r0 = !ok; });
      [['Research tip', 'The most useful question in an interview is often a quiet pause.', 'moon', 64], ['Desk update', 'Tidied the desk. Found three pens and a whole new workflow.', 'mug', 23]].forEach(([a, t, p, c], i) => { const y = 548 + i * 560, id = 'r' + (i + 1), on = ui.liked[id]; box(24, y, 672, 536, 40, PAPER); say2(a, 60, y + 48, 30, INKY, 800); wrap(t, 60, y + 98, 600, 27, 38, MUTE); shot(p, 60, y + 176, 600, 250, 28); box(60, y + 446, 190, 64, 32, on ? GOLD : SOFT); say2((on ? 'Clapped ' : 'Clap ') + (c + (on ? 1 : 0)), 155, y + 479, 26, on ? '#fffaf0' : INKY, 700, 'center'); hit2(50, y + 436, 210, 84, () => { ui.liked[id] = !on; }); }); }); header('Work', '#a86f17'); bar2(INKY); } },
  Friends: { tall: 0, draw() { x.fillStyle = PAPER; x.fillRect(0, 0, UW, UH); let y = 236; const say3 = (t, me) => { F(29, 500); const w = Math.min(520, x.measureText(t).width + 60); box(me ? 688 - w : 32, y, w, 78, 34, me ? CORAL : SOFT); say2(t, (me ? 688 - w : 32) + 30, y + 40, 29, me ? '#fff8ec' : INKY, 500, 'left', w - 60); y += 96; }; say2('Today', UW / 2, 206, 23, MUTE, 600, 'center'); say3('Did you water the desk plant?'); say3('It is looking at me'); const R = [['On it!', 'Hero. It says thanks'], ['It is plastic', '...we do not tell it that'], ['Which plant?', 'Oh no']]; for (const i of ui.said) { say3(R[i][0], true); say3(R[i][1]); }
      const left = R.map((_, i) => i).filter(i => !ui.said.includes(i)); say2(left.length ? 'Tap a reply' : 'You are all caught up', 48, 1322, 24, MUTE, 600); let a = 32; for (const i of left) { F(27, 600); const w = x.measureText(R[i][0]).width + 56; box(a, 1352, w, 78, 39, '#fffaf0', CORAL, 4); say2(R[i][0], a + 28, 1392, 27, CORAL, 700); hit2(a, 1342, w, 98, () => { ui.said.push(i); }); a += w + 16; } header('Friends', CORAL); bar2(INKY); } },
  Portfolio: { tall: 1580, draw() { x.fillStyle = PAPER; x.fillRect(0, 0, UW, UH); const P5 = [['desk', 'Desk scene'], ['boat', 'Little boat'], ['plant', 'Leaf study'], ['moon', 'Moon phases'], ['mug', 'Warm mug'], ['hills', 'Two hills']], i = ui.item; if (i >= 0) { shot(P5[i][0], 0, 178, UW, 760, 0); say2(P5[i][1], 48, 1010, 50, INKY, 800); wrap('A sample project page. Your own work can go here, with a picture and a short story about it.', 48, 1078, 620, 28, 42, MUTE); const on = ui.liked['f' + i]; box(48, 1250, 270, 84, 42, on ? PLUM : SOFT); say2(on ? 'Applauded' : 'Applaud', 183, 1293, 29, on ? '#fff8ec' : INKY, 700, 'center'); hit2(48, 1240, 270, 104, () => { ui.liked['f' + i] = !on; }); }
      else scrolled('Portfolio', this.tall, () => { say2('Selected work', 40, 44, 32, INKY, 700); P5.forEach(([p, n], k) => { const a = 32 + (k % 2) * 336, y = 92 + (k / 2 | 0) * 440; shot(p, a, y, 320, 350, 36); say2(n, a + 8, y + 384, 27, INKY, 700); if (ui.liked['f' + k]) heart(a + 292, y + 382, 10, PLUM, true); hit2(a, y, 320, 410, () => { ui.item = k; }); }); }); header('Portfolio', PLUM); bar2(INKY); } },
  Camera: { tall: 0, draw() { x.fillStyle = '#15171e'; x.fillRect(0, 0, UW, UH); const V5 = ['desk', 'plant', 'mug', 'hills'], v = V5[ui.photos % 4]; if (ui.look) { shot(V5[(ui.photos + 3) % 4], 32, 220, 656, 860, 44); say2('Saved just now', UW / 2, 1140, 27, '#d8d2c6', 600, 'center'); }
      else { const t = performance.now() / 1000, dx = Math.sin(t * .8) * 7, dy = Math.cos(t * .63) * 6; x.save(); x.beginPath(); x.roundRect(0, 150, UW, 960, 44); x.clip(); x.drawImage(pics[v], -140 + dx, 130 + dy, 1000, 1000); x.restore(); for (const k of [1, 2]) { pen('rgba(255,250,240,.28)', 2, () => { x.moveTo(UW * k / 3, 150); x.lineTo(UW * k / 3, 1110); x.moveTo(0, 150 + 320 * k); x.lineTo(UW, 150 + 320 * k); }); } pen('#f8dda6', 5, () => x.roundRect(300, 570, 120, 120, 22)); }
      status('#fff8ec'); arrowBack(52, 112, '#fff8ec'); hit2(16, 74, 84, 76, back); say2(ui.look ? 'Photo' : 'Camera', 98, 113, 32, '#fff8ec', 700); ['Night', 'Photo', 'Video'].forEach((t, i) => { const on = i === 1; if (on) box(296, 1148, 128, 54, 27, 'rgba(255,248,236,.18)'); if (!ui.look) say2(t, 200 + i * 160, 1176, 26, on ? '#f8dda6' : '#a9a59c', 700, 'center'); });
      dot(UW / 2, 1330, 78, '#fff8ec'); dot(UW / 2, 1330, 66, '#15171e'); dot(UW / 2, 1330, 58, '#fff8ec'); hit2(UW / 2 - 90, 1240, 180, 180, () => { if (ui.look) ui.look = 0; else { ui.flash = 1; ui.photos++; } }); if (ui.photos) { shot(V5[(ui.photos + 3) % 4], 92, 1278, 104, 104, 52); hit2(80, 1266, 128, 128, () => { ui.look ^= 1; }); } else { dot(144, 1330, 52, '#2a2d38'); } dot(576, 1330, 52, '#2a2d38'); pen('#fff8ec', 5, () => { x.arc(576, 1330, 21, -2.7, -.5); }); pen('#fff8ec', 5, () => { x.arc(576, 1330, 21, .45, 2.65); }); pen('#fff8ec', 5, () => { x.moveTo(600, 1308); x.lineTo(595, 1321); x.lineTo(582, 1317); x.moveTo(552, 1352); x.lineTo(557, 1339); x.lineTo(570, 1343); }); hit2(516, 1270, 120, 120, () => { ui.photos++; ui.look = 0; });
      if (ui.flash > 0) { x.fillStyle = `rgba(255,252,244,${ui.flash})`; x.fillRect(0, 150, UW, 960); } bar2('#fff8ec'); } },
  Clock: { tall: 0, draw() { x.fillStyle = PAPER; x.fillRect(0, 0, UW, UH); const a = UW / 2, b = 640; if (!ui.tab) { dot(a, b, 270, '#fffaf0'); for (let i = 0; i < 60; i++) { const t = i * Math.PI / 30; dot(a + Math.sin(t) * 240, b - Math.cos(t) * 240, i % 5 ? 2.5 : 8, i % 5 ? '#c9beb0' : INKY); } hands(a, b, 235, INKY); const n = now2(); say2(new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }), a, 1030, 74, INKY, 800, 'center'); say2(n.day, a, 1096, 30, MUTE, 600, 'center'); }
      else { const ms = ui.base + (ui.run ? performance.now() - ui.run : 0), s = ms / 1000, f = v => String(Math.floor(v)).padStart(2, '0'); x.lineWidth = 26; x.strokeStyle = SOFT; x.beginPath(); x.arc(a, b, 250, 0, 7); x.stroke(); x.strokeStyle = CORAL; x.lineCap = 'round'; x.beginPath(); x.arc(a, b, 250, -Math.PI / 2, -Math.PI / 2 + (s % 60) / 60 * Math.PI * 2 + .001); x.stroke(); say2(`${f(s / 60)}:${f(s % 60)}`, a, b - 10, 122, INKY, 800, 'center'); say2('.' + f(ms / 10 % 100), a, b + 84, 46, CORAL, 700, 'center');
        box(120, 1010, 220, 100, 50, SOFT); say2('Reset', 230, 1062, 32, INKY, 700, 'center'); hit2(120, 1000, 220, 120, () => { ui.base = 0; ui.run = 0; }); box(380, 1010, 220, 100, 50, ui.run ? CORAL : LEAF); say2(ui.run ? 'Pause' : 'Start', 490, 1062, 32, '#fffaf0', 700, 'center'); hit2(380, 1000, 220, 120, () => { if (ui.run) { ui.base += performance.now() - ui.run; ui.run = 0; } else ui.run = performance.now(); }); }
      box(110, 1350, 500, 100, 50, SOFT); box(114 + ui.tab * 246, 1354, 246, 92, 46, '#fffaf0'); ['Clock', 'Stopwatch'].forEach((t, i) => { say2(t, 237 + i * 246, 1402, 29, ui.tab === i ? CORAL : MUTE, 700, 'center'); hit2(110 + i * 250, 1340, 250, 120, () => { ui.tab = i; }); }); header('Clock', INKY); bar2(INKY); } },
};
/* ── moves between screens ── */
const launch = (n, from) => { ui.app = n; ui.from = from; ui.open = Math.max(ui.open, .001); ui.openTo = 1; ui.look = 0; ui.item = -1; };
const unlock = n => { ui.at = 'home'; ui.pullTo = 1; ui.notes = 0; if (n) launch(n, [UW / 2 - 60, UH - 300, 120, 120]); };
const home = () => { ui.openTo = 0; ui.searchTo = 0; ui.vel = 0; };
const back = () => { if (ui.openTo) { if (ui.app === 'Portfolio' && ui.item >= 0) ui.item = -1; else if (ui.app === 'Camera' && ui.look) ui.look = 0; else home(); } else if (ui.searchTo && ui.found >= 0) ui.found = -1; else home(); };
const press = () => { if (ui.on) { ui.on = 0; } else { ui.on = 1; } if (!ui.on) setTimeout(() => { if (!ui.on) { Object.assign(ui, { at: 'lock', pull: 0, pullTo: 0, open: 0, openTo: 0, search: 0, searchTo: 0, torch: 0 }); touch(); } }, 260); touch(); };
const paint = () => { hits = []; x.setTransform(RES, 0, 0, RES, 0, 0); x.globalAlpha = 1; const wasHot = v => { hot = v; };
  wasHot(ui.at === 'home' && !ui.openTo && !ui.searchTo && ui.pull > .5); homeScreen();
  if (ui.search > .002) { wasHot(ui.searchTo && !ui.openTo); const e = ss(0, 1, ui.search); x.save(); x.beginPath(); x.roundRect(lerp(48, 0, e), lerp(486, 0, e), lerp(624, UW, e), lerp(96, UH, e), lerp(48, 0, e)); x.clip(); x.globalAlpha = ss(0, .35, ui.search); searchScreen(); x.restore(); }
  if (ui.open > .002 && ui.app) { wasHot(ui.openTo && ui.at === 'home'); const e = ss(0, 1, ui.open), [a, b, w, h] = ui.from, X = lerp(a, 0, e), Y = lerp(b, 0, e), Wd = lerp(w, UW, e), Hd = lerp(h, UH, e); x.save(); x.beginPath(); x.roundRect(X, Y, Wd, Hd, lerp(42, 0, e)); x.clip(); x.globalAlpha = ss(0, .4, ui.open); x.translate(X, Y); const k = Wd / UW; x.scale(k, k); const keep = hits.length; APPS[ui.app].draw(); if (e < .98) hits.length = keep; x.restore(); }
  if (ui.pull < .999) { wasHot(ui.at === 'lock'); x.save(); const e = ui.pull; x.globalAlpha = 1 - ss(.35, 1, e); x.translate(0, -e * UH * .5); lock(); x.restore(); }
  hot = true; if (ui.ripple) { x.globalAlpha = .22 * (1 - ui.ripple.t); dot(ui.ripple.x, ui.ripple.y, 20 + ui.ripple.t * 70, '#8b7f9c'); x.globalAlpha = 1; }
  if (ui.glow < 1) { x.fillStyle = `rgba(6,7,11,${1 - ui.glow})`; x.fillRect(0, 0, UW, UH); if (ui.glow < .35) { x.globalAlpha = (1 - ui.glow / .35) * .55; say2(now2().hm, UW / 2, 430, 120, '#cfc7b8', 600, 'center'); say2(now2().day, UW / 2, 530, 28, '#cfc7b8', 500, 'center'); x.globalAlpha = 1; } }
  screenMap.needsUpdate = true; tell(); };
let told = ''; const tell = () => { const t = !ui.on ? 'Phone with the screen off. Tap the screen or the gold side button to wake it.' : ui.at === 'lock' ? 'Phone lock screen. Swipe up, or press Enter, to unlock.' : ui.openTo ? `${ui.app} app open on the phone. Press Escape to go back.` : ui.searchTo ? 'Search open on the phone. Press Escape to go back.' : 'Phone home screen with a clock, a search bar and apps. Press 1 to 6 to open Photos, Work, Friends, Portfolio, Camera or Clock, or S to search.'; if (t !== told) canvas.setAttribute('aria-label', told = t); };
let tick = -1, thumb = null;
function live(dt) {
  const go = (k, to, sp) => { if (ui[k] === to) return; ui[k] = damp(ui[k], to, sp, dt); if (Math.abs(ui[k] - to) < .002) ui[k] = to; touch(); };
  if (!(thumb && thumb.mode === 'home')) go('open', ui.openTo, 11); go('search', ui.searchTo, 12); if (!(thumb && thumb.mode === 'pull')) go('pull', ui.pullTo, 10); go('glow', ui.on, 14); go('flash', 0, 9);
  if (ui.ripple) { ui.ripple.t += dt * 3.2; if (ui.ripple.t >= 1) ui.ripple = null; touch(); }
  if (Math.abs(ui.vel) > 4 && !thumb) { ui.scroll[ui.app] = (ui.scroll[ui.app] || 0) + ui.vel * dt; ui.vel *= Math.exp(-3.4 * dt); touch(); }
  const s = Math.floor(Date.now() / 1000); if (s !== tick) { tick = s; touch(); } if (ui.on && ui.openTo && (ui.app === 'Camera' && !ui.look || ui.app === 'Clock' && ui.tab && ui.run)) touch();
  power.position.x = damp(power.position.x, BW / 2 + (performance.now() < pushed ? -.03 : .015), 24, dt);
  if (dirty) { dirty = false; paint(); }
}
let pushed = 0;
/* ───────────── view & input ───────────── */
const UP = Math.PI / 2 - .001, LOW = .62, VIEWS = { full: { h: 7.5, w: 4 }, close: { h: 6.35, w: 3.3 } }, cam = { ...VIEWS.full }, damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
let view = 'full', turn = 0, turnTo = 0, tilt = UP, tiltTo = UP, drag = null, held = null;
const zoom = document.getElementById('zoom'), angle = document.getElementById('angle'), deg = document.getElementById('deg');
zoom.onclick = () => { view = view === 'full' ? 'close' : 'full'; zoom.setAttribute('aria-pressed', view === 'close'); };
const showAngle = () => { const a = Math.round(Math.atan2(Math.sin(turnTo), Math.cos(turnTo)) * 180 / Math.PI); angle.value = a; deg.value = a + '°'; };
angle.oninput = () => { const T = Math.PI * 2, a = Math.abs(angle.value) < 4 ? 0 : +angle.value; turnTo = rad(a) + Math.round((turnTo - rad(a)) / T) * T; deg.value = a + '°'; };
const ray = new THREE.Raycaster(), flat = new THREE.Plane(V(0, 1, 0), -.4), hit = V(), nib = new THREE.Vector2();

const local = e => { const r = canvas.getBoundingClientRect(); nib.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(nib, camera); flat.constant = -(BD + .02); if (!ray.ray.intersectPlane(flat, hit)) return null; const c = Math.cos(turn), s = Math.sin(turn); return { x: hit.x * c - hit.z * s, z: hit.x * s + hit.z * c }; };
const onGlass = q => q && Math.abs(q.x) < SW / 2 && Math.abs(q.z) < SH / 2, toUI = q => ({ x: (q.x / SW + .5) * UW, y: (q.z / SH + .5) * UH });
const onPower = q => q && q.x > BW / 2 - .1 && q.x < BW / 2 + .32 && Math.abs(q.z + .75) < .48;
const tapAt = p => { if (!ui.on) { press(); return; } ui.ripple = { x: p.x, y: p.y, t: 0 }; for (let i = hits.length - 1; i >= 0; i--) { const [a, b, w, h, fn] = hits[i]; if (p.x >= a && p.x <= a + w && p.y >= b && p.y <= b + h) { fn(); break; } } touch(); };
canvas.addEventListener('pointerdown', e => { const q = local(e); canvas.setPointerCapture?.(e.pointerId); if (onPower(q)) { pushed = performance.now() + 160; press(); return; } if (onGlass(q)) { const p = toUI(q); thumb = { p, last: p, t: performance.now(), mode: '' }; ui.vel = 0; } else drag = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointermove', e => { const q = local(e);
  if (thumb) { if (!q) return; const p = toUI(q), dx = p.x - thumb.p.x, dy = p.y - thumb.p.y, n = performance.now(); if (!thumb.mode && Math.hypot(dx, dy) > 16) thumb.mode = !ui.on ? 'none' : ui.at === 'lock' ? 'pull' : thumb.p.y > UH - 90 && (ui.openTo || ui.searchTo) ? 'home' : (thumb.p.x < 60 || thumb.p.x > UW - 60) && Math.abs(dx) > Math.abs(dy) && (ui.openTo || ui.searchTo) ? 'back' : ui.openTo && APPS[ui.app].tall ? 'scroll' : 'none';
    if (thumb.mode === 'pull') { ui.pull = clamp(-dy / (UH * .5), 0, 1); touch(); } if (thumb.mode === 'home' && ui.openTo) { ui.open = clamp(1 + dy / (UH * .75), .35, 1); touch(); } if (thumb.mode === 'scroll') { ui.scroll[ui.app] = (ui.scroll[ui.app] || 0) - (p.y - thumb.last.y); ui.vel = lerp(ui.vel, -(p.y - thumb.last.y) / Math.max(.008, (n - thumb.t) / 1000), .5); touch(); } thumb.last = p; thumb.t = n; thumb.dx = dx; thumb.dy = dy; return; }
  if (drag) { turnTo += (e.clientX - drag.x) * .009; tiltTo = clamp(tiltTo + (e.clientY - drag.y) * .006, LOW, UP); drag = { x: e.clientX, y: e.clientY }; showAngle(); return; } canvas.style.cursor = onGlass(q) || onPower(q) ? 'pointer' : 'grab'; });
const lift2 = e => { if (thumb) { const t = thumb; thumb = null; if (e.type === 'pointerup') { if (!t.mode) tapAt(t.p); else if (t.mode === 'pull') { if (ui.pull > .16) unlock(); else ui.pullTo = 0; } else if (t.mode === 'home') { if (t.dy < -120) home(); } else if (t.mode === 'back') { if (Math.abs(t.dx) > 70) back(); } else if (t.mode === 'scroll' && performance.now() - t.t > 90) ui.vel = 0; } touch(); } drag = null; };
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, lift2);
addEventListener('keydown', e => { if (e.target === angle || e.target === zoom && e.key === 'Enter' || e.metaKey || e.ctrlKey) return; const k = e.key.toLowerCase(), i = '123456'.indexOf(k); if (!ui.on) { if (k === 'enter') press(); return; } if (ui.at === 'lock') { if (k === 'enter' || k === 'arrowup') unlock(); } else if (k === 'escape') back(); else if (k === 'h') home(); else if (i >= 0) { ui.searchTo = 0; launch(Object.keys(ICONS)[i], [UW / 2 - 59, 951, 118, 118]); } else if (k === 's') { home(); ui.searchTo = 1; ui.found = -1; } else if (k === 'arrowdown' || k === 'arrowup') ui.scroll[ui.app] = (ui.scroll[ui.app] || 0) + (k === 'arrowdown' ? 160 : -160); touch(); });


return { rig, VIEWS, step(dt) { for (const k in cam) cam[k] = damp(cam[k], VIEWS[view][k], 5, dt); turn = damp(turn, turnTo, 7, dt); tilt = damp(tilt, tiltTo, 7, dt); rig.rotation.y = turn; live(dt); }, get cam() { return cam; }, get turn() { return turn; }, get tilt() { return tilt; }, aim(a, b) { if (a !== null) turnTo = a; if (b !== null) tiltTo = b; }, get turnTo() { return turnTo; }, look(v) { view = v; }, busy() { return !!drag; }, put() {}, wide() { return cam.w; }, ui };
};

/* ═════════════ lamp ═════════════ */
const make_lamp = async env => {
const { canvas, addEventListener, camera, scene, document, canvas: stage } = env; let seed = 7; const rnd = (a = -1, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647; };
/* ───────────── the desk, in the character's own units: 1 unit is about 14 cm, he stands 12.3 tall ───────────── */
const TOP = 5.15, WIDE = 10.2, DEEP = 4.9, rig = new THREE.Group(); scene.add(rig);
const add = (geo, mat, parent = rig, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
/* a box with softly rounded edges */
function soft(w, h, d, r = .08, seg = 5) {
  const n = seg * 2 + 1, g = new THREE.BoxGeometry(1, 1, 1, n, n, n).toNonIndexed(), p = g.attributes.position, m = g.attributes.normal, bx = w / 2 - r, by = h / 2 - r, bz = d / 2 - r, half = .5 / n, q = V(), s = Math.sign;
  for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i); q.set(X - s(X) * half, Y - s(Y) * half, Z - s(Z) * half).normalize(); p.setXYZ(i, bx * s(X) + q.x * r, by * s(Y) + q.y * r, bz * s(Z) + q.z * r); m.setXYZ(i, q.x, q.y, q.z); }
  return g;
}
const block = (w, h, d, x, y, z, mat, r, parent) => { const m = add(soft(w, h, d, r), mat, parent); m.position.set(x, y, z); return m; };
/* a turned form: radius and height stops, smoothed */
const turned = (stops, seg = 56, smooth = true) => { let pts = stops.map(([r, y]) => new THREE.Vector2(r, y)); if (smooth) pts = new THREE.SplineCurve(pts).getPoints(stops.length * 8).map(q => q.setX(Math.max(q.x, 0))); return new THREE.LatheGeometry(pts, seg); };
/* a rod between two points, thicker at one end, with rounded ends */
const rod = (a, b, ra, rb, mat, parent) => { const L = a.distanceTo(b), k = [[0, -rb * .5]]; for (let i = 1; i <= 6; i++) { const t = i / 6 * Math.PI / 2; k.push([Math.sin(t) * rb, -Math.cos(t) * rb * .5]); } for (let i = 0; i <= 6; i++) { const t = i / 6 * Math.PI / 2; k.push([Math.cos(t) * ra, L + Math.sin(t) * ra * .5]); }
  const m = add(turned(k, 32, false), mat, parent); m.position.copy(b); m.quaternion.setFromUnitVectors(V(0, 1, 0), a.clone().sub(b).normalize()); return m; };

/* ───────────── materials ───────────── */
/* Wood: long, quiet grain running along one axis, drawn from the object's own position so it never stretches. */
const wood = (base, axis = 'x', o = {}) => {
  const m = new THREE.MeshPhysicalMaterial({ color: col(base), roughness: .52, clearcoat: .16, clearcoatRoughness: .42, ...o });
  m.onBeforeCompile = p => {
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = (modelMatrix * vec4(position, 1.)).xyz * 0. + position + vec3(modelMatrix[3][0] * 1.7, modelMatrix[3][1] * 2.3, modelMatrix[3][2]);');
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vG;
      float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 g = ${axis === 'x' ? 'vG' : axis === 'y' ? 'vG.yzx' : 'vG.zxy'}; float warp = n3(g * vec3(.35, .9, .9)) * 2.4, ring = .5 + .5 * sin((g.y * 2.2 + g.z * 3.4 + warp) * 4.2), fine = n3(g * vec3(1.1, 26., 26.)), broad = n3(g * vec3(.22, 1.6, 1.6) + 7.);
        diffuseColor.rgb *= mix(.8, 1.1, broad) * mix(.9, 1.04, smoothstep(.1, .9, ring)) * mix(.93, 1.04, fine); }`);
  };
  m.customProgramCacheKey = () => 'wood' + axis; return m;
};
/* The top's own wood: each board is a different cut of the same tree, with a fine seam between. */
const boards = new THREE.MeshPhysicalMaterial({ color: col('#bd9a74'), roughness: .56, clearcoat: .12, clearcoatRoughness: .4 });
boards.onBeforeCompile = p => {
  p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position;');
  p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 vG; float gRough;
    float h2(vec2 p){ p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.3); }
    float n2(vec2 x){ vec2 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
    float fbm(vec2 p){ return n2(p) * .55 + n2(p * 2.1 + 3.7) * .28 + n2(p * 4.3 + 9.1) * .17; }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
    { float B = ${(DEEP / 4).toFixed(4)}, t = (vG.z + ${(DEEP / 2).toFixed(3)}) / B, id = clamp(floor(t), 0., 3.), f = t - id, px = fwidth(t);
      vec2 q = vec2(vG.x + id * 17.3, vG.z + id * 5.1);
      float heart = (f - .5 - .22 * sin(id * 2.4 + 1.)) * 2.1, sway = (fbm(vec2(q.x * .13, id * 9.)) - .5) * 1.3, arch = sqrt(pow(heart + sway, 2.) + .02 + .10 * pow(sin(q.x * .19 + id * 2.), 2.)) * 2.4;       // rings run long and close up toward the board's edge
      float ring = arch * 2.5 + fbm(vec2(q.x * .16, q.y * 1.7)) * .9, saw = fract(ring), line = smoothstep(.25, .93, saw) * (1. - smoothstep(.93, 1., saw)), pore = n2(vec2(q.x * 1.1, q.y * 46.)) * .6 + n2(vec2(q.x * 2.6, q.y * 95.)) * .4, broad = fbm(vec2(q.x * .16, q.y * 1.3));
      float tone = .94 + .09 * fract(id * .618 + .2), seam = 1. - smoothstep(px * .6, px * .6 + .012, min(f, 1. - f)) * 1.; if (id < .5 && f < .5) seam = 0.; if (id > 2.5 && f > .5) seam = 0.;
      diffuseColor.rgb *= tone * mix(.95, 1.05, broad) * mix(1.02, .915, line) * mix(.93, 1.05, pore) * mix(1., .68, seam); diffuseColor.rgb *= mix(vec3(1.), vec3(1.03, .99, .95), broad); gRough = line; }`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor += gRough * .12;');
};
const plain = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: col(c), roughness: .6, sheen: .15, sheenRoughness: .6, ...o });
const WALNUT = '#c8a48a', walnut = wood(WALNUT, 'x'), walnutZ = wood(WALNUT, 'z'), walnutY = wood('#b78d63', 'y'), inside = wood('#a37c55', 'x');
const cream = plain('#e2d6c4', { roughness: .55, clearcoat: .12, clearcoatRoughness: .5 }), mustard = plain('#c4812c', { roughness: .48, clearcoat: .22, clearcoatRoughness: .4 }), navy = plain('#26345a'), charcoal = plain('#2f3036', { roughness: .5 }), brass = new THREE.MeshStandardMaterial({ color: '#c9a25c', metalness: .85, roughness: .34 }), clay = plain('#b5653f', { roughness: .75 }), paper = plain('#efe8da', { roughness: .85 }), leafMat = plain('#5f7d4c', { roughness: .55, side: THREE.DoubleSide }), leafDark = plain('#4a6840', { roughness: .55, side: THREE.DoubleSide });


/* ───────────── the desk lamp: a rounded square base, one flexible neck and a softly domed head ───────────── */
const lamp = new THREE.Group(); rig.add(lamp);
const shell = new THREE.MeshPhysicalMaterial({ color: '#ebe5da', roughness: .5, sheen: .2, sheenRoughness: .6, clearcoat: .16, clearcoatRoughness: .5 }), trim = new THREE.MeshPhysicalMaterial({ color: '#ddd5c6', roughness: .55 });
const BASE = 2.0, BASEH = .5, B = V(1.25, 0, -1.2), A = V(B.x + .52, .78, B.z - .56), NECK = 4.35, R = .95, JOIN = R * .86 + .34, REST = V(-.55, 4.88, 0), at = REST.clone(), out = V(), UPY = V(0, 1, 0);
const roundSquare = (w, h, r2) => { const o = new THREE.Shape(), a = w / 2, b = h / 2; o.moveTo(-a + r2, -b); o.absarc(a - r2, -b + r2, r2, -Math.PI / 2, 0); o.absarc(a - r2, b - r2, r2, 0, Math.PI / 2); o.absarc(-a + r2, b - r2, r2, Math.PI / 2, Math.PI); o.absarc(-a + r2, -b + r2, r2, Math.PI, Math.PI * 1.5); return o; };
const plate = (w, h, d, r2, b, seg = 10) => { const g = new THREE.ExtrudeGeometry(roundSquare(w - b * 2, h - b * 2, r2 - b), { depth: d - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: seg, curveSegments: 28 }); g.translate(0, 0, b); g.rotateX(-Math.PI / 2); return g; };
/* base, on four small feet */
const base = new THREE.Group(); base.position.copy(B); lamp.add(base); add(plate(BASE, BASE, BASEH, .5, .13), shell, base).position.y = .06; for (const x of [-1, 1]) for (const z of [-1, 1]) add(new THREE.CylinderGeometry(.15, .13, .08, 28), trim, base).position.set(x * .62, .04, z * .62);
const TOPB = .06 + BASEH;
/* round power button, and a pill with three dots for warm, neutral and cool light */
const BTN = V(.42, TOPB, .42), PILL = V(-.36, TOPB, -.52), well = add(new THREE.TorusGeometry(.235, .018, 12, 56), trim, base, false); well.rotation.x = Math.PI / 2; well.position.copy(BTN);
const button = add(turned([[0, -.02], [.21, -.02], [.21, .025], [.19, .045], [0, .05]], 48, false), trim, base, false); button.position.copy(BTN); button.geometry.computeVertexNormals();
const mark = add(new THREE.RingGeometry(.062, .082, 40), new THREE.MeshPhysicalMaterial({ color: '#8d7a62', roughness: .6, emissive: '#ffc27c', emissiveIntensity: 0 }), button, false); mark.rotation.x = -Math.PI / 2; mark.position.y = .052;
add(plate(.86, .3, .04, .15, .015, 4), trim, base, false).position.set(PILL.x, TOPB - .015, PILL.z);
const TONES = [['Warm', '#ffc483', '#ffcf9a'], ['Neutral', '#ffdcb4', '#ffe9d0'], ['Cool', '#dbe7ff', '#eef4ff']], dots3 = TONES.map(([, c], i) => { const m = add(new THREE.CylinderGeometry(.062, .062, .02, 32), new THREE.MeshPhysicalMaterial({ color: ['#dca264', '#efe0c8', '#b9cbe6'][i], roughness: .5, emissive: c, emissiveIntensity: 0 }), base, false); m.position.set(PILL.x + (i - 1) * .24, TOPB + .03, PILL.z); return m; });
/* where the neck leaves the base */
{ const m = add(turned([[0, 0], [.2, 0], [.2, .05], [.17, .09], [.155, .3], [.14, .33], [0, .33]], 48, false), shell, lamp); m.position.set(A.x, TOPB - .02, A.z); m.geometry.computeVertexNormals(); }
/* the neck: a bendable tube of fixed length. It always lies in one upright plane, so its frame is simple */
const NS = 72, NR = 18, tube = rad2 => { const g = new THREE.BufferGeometry(), ix = []; for (let i = 0; i < NS; i++) for (let j = 0; j < NR; j++) { const a = i * (NR + 1) + j, b = a + NR + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); } g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((NS + 1) * (NR + 1) * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((NS + 1) * (NR + 1) * 3), 3)); g.setIndex(ix); g.userData.r = rad2; return g; };
const neckGeo = tube(.088), neck = add(neckGeo, shell, lamp), grabGeo = tube(.27); neck.frustumCulled = false; const bend = { s: 1, rho: 2, th: 1.2, point(l, q) { const a = Math.max(0, l - this.s) / this.rho; return q.copy(A).addScaledVector(UPY, Math.min(l, this.s) + this.rho * Math.sin(a)).addScaledVector(out, this.rho * (1 - Math.cos(a))); }, lean(l) { return Math.max(0, l - this.s) / this.rho; }, get len() { return this.s + this.rho * this.th; } }, side = V(), bnorm = V();
/* head: domed on top, with a recessed glowing face. It joins the neck at its side */
const head = new THREE.Group(); lamp.add(head); const POSE = new THREE.Quaternion(), basis = new THREE.Matrix4(), hx = V(), hy = V(), hz = V();
{ const q = []; for (let i = 0; i <= 26; i++) { const t = i / 26 * Math.PI / 2; q.push([Math.sin(t) ** .92 * R, .02 + .4 * Math.cos(t) ** 1.15]); } q.push([R + .005, -.05], [R - .015, -.085], [R - .05, -.09], [R - .075, -.06], [R - .08, -.02]); const m = add(new THREE.LatheGeometry(q.reverse().map(([a, b]) => new THREE.Vector2(Math.max(a, 0), b)), 128), shell, head); m.receiveShadow = false;
  const c = add(turned([[0, 0], [.15, 0], [.15, .16], [.115, .19], [.112, .4], [0, .4]], 40, false), shell, head); c.geometry.computeVertexNormals(); c.position.set(-R * .86, 0, 0); c.rotation.z = Math.PI / 2; }
const glowMat = new THREE.MeshPhysicalMaterial({ color: '#fbf4e8', roughness: .5, emissive: '#ffc98d', emissiveIntensity: 0, side: THREE.DoubleSide }), diffuser = add(new THREE.CircleGeometry(R - .075, 96), glowMat, head, false); diffuser.rotation.x = Math.PI / 2; diffuser.position.y = -.035;
/* The neck stands straight, then sweeps over in one even arc. Given how far out and how high the head is, find the arc that uses the right length of neck; the head follows its tangent. */
const solve = (d, v) => { let best = null; const go = (a, b, n) => { for (let i = 0; i <= n; i++) { const th = a + (b - a) * i / n, rho = (d - JOIN * Math.sin(th)) / (1 - Math.cos(th)), st = v - rho * Math.sin(th) - JOIN * Math.cos(th); if (rho < .45 || st < .12) continue; const err = Math.abs(st + rho * th - NECK), cost = err + .06 * Math.abs(th - 1.25); if (!best || cost < best.cost) best = { cost, err, th, rho, s: st }; } }; go(.6, 2.25, 66); if (best) go(best.th - .025, best.th + .025, 20); return best; };
const fold = () => { out.set(at.x - A.x, 0, at.z - A.z); const d = out.length(); out.normalize(); const f = solve(d, at.y - A.y); if (f) Object.assign(bend, { s: f.s, rho: f.rho, th: f.th }); const sn = Math.sin(bend.th), cs = Math.cos(bend.th), len = bend.len;
  hx.copy(out).multiplyScalar(sn).addScaledVector(UPY, cs); hy.copy(out).multiplyScalar(-cs).addScaledVector(UPY, sn); hz.crossVectors(hx, hy); basis.makeBasis(hx, hy, hz); POSE.setFromRotationMatrix(basis); side.crossVectors(out, UPY).normalize(); const q = V();
  for (const g of [neckGeo, grabGeo]) { const P = g.attributes.position, M = g.attributes.normal, rad2 = g.userData.r; for (let i = 0; i <= NS; i++) { const l = i / NS * len, a = bend.lean(l), ca = Math.cos(a), sa = Math.sin(a); bend.point(l, q); for (let j = 0; j <= NR; j++) { const t = j / NR * Math.PI * 2, c = Math.cos(t), k = Math.sin(t), nx = side.x * c + out.x * ca * k, ny = -sa * k, nz = side.z * c + out.z * ca * k, o = i * (NR + 1) + j; P.setXYZ(o, q.x + nx * rad2, q.y + ny * rad2, q.z + nz * rad2); M.setXYZ(o, nx, ny, nz); } } P.needsUpdate = M.needsUpdate = true; g.computeBoundingSphere(); } };

/* ── light: a wide warm pool, softened at its edge, with a small glow close to the head ── */
const beam = new THREE.SpotLight(TONES[0][1], 0, 22, 1.02, .85, 1.6); beam.position.set(0, -.12, 0); beam.target.position.set(0, -6, 0); beam.castShadow = true; beam.shadow.mapSize.set(1024, 1024); beam.shadow.radius = 10; beam.shadow.blurSamples = 18; beam.shadow.bias = -.002; beam.shadow.camera.near = .3; head.add(beam, beam.target);
const bounce = new THREE.PointLight(TONES[0][1], 0, 7, 2); bounce.position.y = -.6; head.add(bounce);
const ROOM = { key: key.intensity, fill: fill.intensity, rimR: rimR.intensity, rimL: rimL.intensity, env: scene.environmentIntensity };
let tone = 0, on = false, heat = 0, pushT = 0, since = 9;
const tell = () => { canvas.setAttribute('aria-pressed', on); canvas.setAttribute('aria-label', `Desk lamp, ${on ? `on, ${TONES[tone][0].toLowerCase()} light` : 'off'}. Tap it, or press Enter or Space, to turn it ${on ? 'off' : 'on'}. Press T to change between warm, neutral and cool light.`); };
canvas.setAttribute('role', 'button'); canvas.tabIndex = 0;
const nextTone = k => { if (!on) flick(); else tone = k ?? (tone + 1) % 3; if (k !== undefined) tone = k; tell(); }, tint = new THREE.Color();
const flick = () => { on = !on; since = 0; pushT = .16; tell(); };
function live(dt) {
  since += dt; pushT = Math.max(0, pushT - dt); button.position.y = damp(button.position.y, BTN.y - (pushT > 0 ? .035 : 0), 26, dt);
  heat = damp(heat, on ? 1 : 0, on ? 7 : 8, dt); if (heat < .001) heat = 0;                         // LEDs swell up and fade, with no flicker
   
  beam.intensity = 30 * heat; bounce.intensity = .55 * heat; glowMat.emissiveIntensity = 1.7 * heat; mark.material.emissiveIntensity = 1.8 * heat; const mix2 = 1 - Math.exp(-7 * dt); beam.color.lerp(tint.set(TONES[tone][1]), mix2); bounce.color.copy(beam.color); glowMat.emissive.lerp(tint.set(TONES[tone][2]), mix2); dots3.forEach((m, i) => { m.material.emissiveIntensity = damp(m.material.emissiveIntensity, on && i === tone ? 1.3 : 0, 14, dt); });
  const dim = lerp(1, .6, heat); key.intensity = ROOM.key * dim; fill.intensity = ROOM.fill * dim; rimR.intensity = ROOM.rimR * dim; rimL.intensity = ROOM.rimL * dim; scene.environmentIntensity = ROOM.env * dim;       // the room falls back as the lamp takes over
}
const tip = new THREE.Quaternion(), X1 = V(1, 0, 0);
/* ───────────── view & input ───────────── */
const UP = Math.PI / 2 - .001, LOW = .62, VIEWS = { full: { h: 8.2, w: 7 }, close: { h: 5.9, w: 6 } }, cam = { ...VIEWS.full }, damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
let view = 'full', turn = 0, turnTo = 0, tilt = UP, tiltTo = UP, drag = null, held = null;
const zoom = document.getElementById('zoom'), angle = document.getElementById('angle'), deg = document.getElementById('deg');
zoom.onclick = () => { view = view === 'full' ? 'close' : 'full'; zoom.setAttribute('aria-pressed', view === 'close'); };
const showAngle = () => { const a = Math.round(Math.atan2(Math.sin(turnTo), Math.cos(turnTo)) * 180 / Math.PI); angle.value = a; deg.value = a + '°'; };
angle.oninput = () => { const T = Math.PI * 2, a = Math.abs(angle.value) < 4 ? 0 : +angle.value; turnTo = rad(a) + Math.round((turnTo - rad(a)) / T) * T; deg.value = a + '°'; };
const ray = new THREE.Raycaster(), flat = new THREE.Plane(V(0, 1, 0), -.4), hit = V(), nib = new THREE.Vector2();

const ghost = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), proxy = (g, parent, y = 0, part = 'arm') => { const m = new THREE.Mesh(g, ghost); m.position.y = y; m.visible = false; m.userData.part = part; parent.add(m); return m; };
head.position.copy(at); fold(); head.quaternion.copy(POSE);      // one fixed pose
const reach = [proxy(new THREE.SphereGeometry(R * 1.06, 24, 16), head, .1, 'head'), proxy(grabGeo, lamp), proxy(new THREE.BoxGeometry(BASE + .1, .6, BASE + .1), base, .3, 'base'), proxy(new THREE.BoxGeometry(1.1, .2, .55), base, TOPB + .1, 'tone')]; reach[0].scale.y = .5; reach[3].position.set(PILL.x, TOPB + .1, PILL.z + .04);
const cast = e => { const r = canvas.getBoundingClientRect(); nib.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(nib, camera); };
const partAt = e => { cast(e); if (ray.intersectObject(reach[0], false).length) return 'head'; let best = null; for (const m of reach) { const h = ray.intersectObject(m, false)[0]; if (h && (!best || h.distance < best.distance)) best = h; } return best && best.object.userData.part; };
canvas.addEventListener('pointerdown', e => { const part = partAt(e); drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, part }; canvas.setPointerCapture?.(e.pointerId); });
canvas.addEventListener('pointermove', e => { if (!drag) { const q = partAt(e); canvas.style.cursor = q ? 'pointer' : 'grab'; return; }
  if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 7) drag.moved = true; if (drag.moved) {
turnTo += (e.clientX - drag.x) * .009; tiltTo = clamp(tiltTo + (e.clientY - drag.y) * .006, LOW, UP); showAngle(); } drag.x = e.clientX; drag.y = e.clientY; });
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { if (drag && t === 'pointerup' && !drag.moved && drag.part) drag.part === 'tone' ? nextTone() : flick(); drag = null; });
canvas.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); flick(); } else if (e.key.toLowerCase() === 't') nextTone(); else if ('123'.includes(e.key)) nextTone(e.key - 1); }); tell();


return { rig, VIEWS, step(dt) { for (const k in cam) cam[k] = damp(cam[k], VIEWS[view][k], 5, dt); turn = damp(turn, turnTo, 7, dt); tilt = damp(tilt, tiltTo, 7, dt); rig.rotation.y = turn; live(dt); }, get cam() { return cam; }, get turn() { return turn; }, get tilt() { return tilt; }, aim(a, b) { if (a !== null) turnTo = a; if (b !== null) tiltTo = b; }, get turnTo() { return turnTo; }, look(v) { view = v; }, busy() { return !!drag; }, put() {}, wide() { return cam.w; }, flick, poke: flick, get on() { return on || heat > 0; }, beam };
};

/* ═════════════ pens ═════════════ */
const make_pens = async env => {
const { canvas, addEventListener, camera, scene, document, canvas: stage } = env; let seed = 7; const rnd = (a = -1, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647; };
/* ───────────── the desk, in the character's own units: 1 unit is about 14 cm, he stands 12.3 tall ───────────── */
const TOP = 5.15, WIDE = 10.2, DEEP = 4.9, rig = new THREE.Group(); scene.add(rig);
const add = (geo, mat, parent = rig, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
/* a box with softly rounded edges */
function soft(w, h, d, r = .08, seg = 5) {
  const n = seg * 2 + 1, g = new THREE.BoxGeometry(1, 1, 1, n, n, n).toNonIndexed(), p = g.attributes.position, m = g.attributes.normal, bx = w / 2 - r, by = h / 2 - r, bz = d / 2 - r, half = .5 / n, q = V(), s = Math.sign;
  for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i); q.set(X - s(X) * half, Y - s(Y) * half, Z - s(Z) * half).normalize(); p.setXYZ(i, bx * s(X) + q.x * r, by * s(Y) + q.y * r, bz * s(Z) + q.z * r); m.setXYZ(i, q.x, q.y, q.z); }
  return g;
}
const block = (w, h, d, x, y, z, mat, r, parent) => { const m = add(soft(w, h, d, r), mat, parent); m.position.set(x, y, z); return m; };
/* a turned form: radius and height stops, smoothed */
const turned = (stops, seg = 56, smooth = true) => { let pts = stops.map(([r, y]) => new THREE.Vector2(r, y)); if (smooth) pts = new THREE.SplineCurve(pts).getPoints(stops.length * 8).map(q => q.setX(Math.max(q.x, 0))); return new THREE.LatheGeometry(pts, seg); };
/* a rod between two points, thicker at one end, with rounded ends */
const rod = (a, b, ra, rb, mat, parent) => { const L = a.distanceTo(b), k = [[0, -rb * .5]]; for (let i = 1; i <= 6; i++) { const t = i / 6 * Math.PI / 2; k.push([Math.sin(t) * rb, -Math.cos(t) * rb * .5]); } for (let i = 0; i <= 6; i++) { const t = i / 6 * Math.PI / 2; k.push([Math.cos(t) * ra, L + Math.sin(t) * ra * .5]); }
  const m = add(turned(k, 32, false), mat, parent); m.position.copy(b); m.quaternion.setFromUnitVectors(V(0, 1, 0), a.clone().sub(b).normalize()); return m; };

/* ───────────── materials ───────────── */
/* Wood: long, quiet grain running along one axis, drawn from the object's own position so it never stretches. */
const wood = (base, axis = 'x', o = {}) => {
  const m = new THREE.MeshPhysicalMaterial({ color: col(base), roughness: .52, clearcoat: .16, clearcoatRoughness: .42, ...o });
  m.onBeforeCompile = p => {
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = (modelMatrix * vec4(position, 1.)).xyz * 0. + position + vec3(modelMatrix[3][0] * 1.7, modelMatrix[3][1] * 2.3, modelMatrix[3][2]);');
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vG;
      float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 g = ${axis === 'x' ? 'vG' : axis === 'y' ? 'vG.yzx' : 'vG.zxy'}; float warp = n3(g * vec3(.35, .9, .9)) * 2.4, ring = .5 + .5 * sin((g.y * 2.2 + g.z * 3.4 + warp) * 4.2), fine = n3(g * vec3(1.1, 26., 26.)), broad = n3(g * vec3(.22, 1.6, 1.6) + 7.);
        diffuseColor.rgb *= mix(.8, 1.1, broad) * mix(.9, 1.04, smoothstep(.1, .9, ring)) * mix(.93, 1.04, fine); }`);
  };
  m.customProgramCacheKey = () => 'wood' + axis; return m;
};
/* The top's own wood: each board is a different cut of the same tree, with a fine seam between. */
const boards = new THREE.MeshPhysicalMaterial({ color: col('#bd9a74'), roughness: .56, clearcoat: .12, clearcoatRoughness: .4 });
boards.onBeforeCompile = p => {
  p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position;');
  p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 vG; float gRough;
    float h2(vec2 p){ p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.3); }
    float n2(vec2 x){ vec2 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
    float fbm(vec2 p){ return n2(p) * .55 + n2(p * 2.1 + 3.7) * .28 + n2(p * 4.3 + 9.1) * .17; }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
    { float B = ${(DEEP / 4).toFixed(4)}, t = (vG.z + ${(DEEP / 2).toFixed(3)}) / B, id = clamp(floor(t), 0., 3.), f = t - id, px = fwidth(t);
      vec2 q = vec2(vG.x + id * 17.3, vG.z + id * 5.1);
      float heart = (f - .5 - .22 * sin(id * 2.4 + 1.)) * 2.1, sway = (fbm(vec2(q.x * .13, id * 9.)) - .5) * 1.3, arch = sqrt(pow(heart + sway, 2.) + .02 + .10 * pow(sin(q.x * .19 + id * 2.), 2.)) * 2.4;       // rings run long and close up toward the board's edge
      float ring = arch * 2.5 + fbm(vec2(q.x * .16, q.y * 1.7)) * .9, saw = fract(ring), line = smoothstep(.25, .93, saw) * (1. - smoothstep(.93, 1., saw)), pore = n2(vec2(q.x * 1.1, q.y * 46.)) * .6 + n2(vec2(q.x * 2.6, q.y * 95.)) * .4, broad = fbm(vec2(q.x * .16, q.y * 1.3));
      float tone = .94 + .09 * fract(id * .618 + .2), seam = 1. - smoothstep(px * .6, px * .6 + .012, min(f, 1. - f)) * 1.; if (id < .5 && f < .5) seam = 0.; if (id > 2.5 && f > .5) seam = 0.;
      diffuseColor.rgb *= tone * mix(.95, 1.05, broad) * mix(1.02, .915, line) * mix(.93, 1.05, pore) * mix(1., .68, seam); diffuseColor.rgb *= mix(vec3(1.), vec3(1.03, .99, .95), broad); gRough = line; }`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor += gRough * .12;');
};
const plain = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: col(c), roughness: .6, sheen: .15, sheenRoughness: .6, ...o });
const WALNUT = '#c8a48a', walnut = wood(WALNUT, 'x'), walnutZ = wood(WALNUT, 'z'), walnutY = wood('#b78d63', 'y'), inside = wood('#a37c55', 'x');
const cream = plain('#e2d6c4', { roughness: .55, clearcoat: .12, clearcoatRoughness: .5 }), mustard = plain('#c4812c', { roughness: .48, clearcoat: .22, clearcoatRoughness: .4 }), navy = plain('#26345a'), charcoal = plain('#2f3036', { roughness: .5 }), brass = new THREE.MeshStandardMaterial({ color: '#c9a25c', metalness: .85, roughness: .34 }), clay = plain('#b5653f', { roughness: .75 }), paper = plain('#efe8da', { roughness: .85 }), leafMat = plain('#5f7d4c', { roughness: .55, side: THREE.DoubleSide }), leafDark = plain('#4a6840', { roughness: .55, side: THREE.DoubleSide });


/* ───────────── the pen stand: the lamp's rounded square, made into a cup ───────────── */
const stand = new THREE.Group(); rig.add(stand);
const shell = new THREE.MeshPhysicalMaterial({ color: '#ebe3d3', roughness: .5, sheen: .2, sheenRoughness: .6, clearcoat: .16, clearcoatRoughness: .5 }), trim = new THREE.MeshPhysicalMaterial({ color: '#d8cdb9', roughness: .55 }), gloss = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: .42, clearcoat: .35, clearcoatRoughness: .35, ...o });
const SIZE = 1.9, TALL = 2.35, FOOT = .06;
const square = (O, w, r2, back) => { const a = w / 2; if (!back) { O.moveTo(-a + r2, -a); O.absarc(a - r2, -a + r2, r2, -Math.PI / 2, 0); O.absarc(a - r2, a - r2, r2, 0, Math.PI / 2); O.absarc(-a + r2, a - r2, r2, Math.PI / 2, Math.PI); O.absarc(-a + r2, -a + r2, r2, Math.PI, Math.PI * 1.5); } else { O.moveTo(-a + r2, -a); O.absarc(-a + r2, -a + r2, r2, Math.PI * 1.5, Math.PI, true); O.absarc(-a + r2, a - r2, r2, Math.PI, Math.PI / 2, true); O.absarc(a - r2, a - r2, r2, Math.PI / 2, 0, true); O.absarc(a - r2, -a + r2, r2, 0, -Math.PI / 2, true); } return O; };
{ const b = .07, o = square(new THREE.Shape(), SIZE - b * 2, SIZE / 2 - b - .001); o.holes.push(square(new THREE.Path(), 1.58 + b * 2, .79 + b - .001, true)); const g = new THREE.ExtrudeGeometry(o, { depth: TALL - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 10, curveSegments: 30 }); g.translate(0, 0, b); g.rotateX(-Math.PI / 2); add(g, shell, stand).position.y = FOOT; }
{ const g = new THREE.ExtrudeGeometry(square(new THREE.Shape(), 1.62, .809), { depth: .12, bevelEnabled: false, curveSegments: 24 }); g.rotateX(-Math.PI / 2); add(g, trim, stand).position.y = FOOT + .02; } for (const x of [-1, 1]) for (const z of [-1, 1]) add(new THREE.CylinderGeometry(.14, .12, .08, 28), trim, stand).position.set(x * .58, .04, z * .58);

/* ── pens and pencils, each built upright from its foot and then leaned against the rim ── */
const lathe = (q, m, p, seg = 48) => { const g = turned(q, seg, false), o = add(g, m, p); g.computeVertexNormals(); return o; };
const hex = (r, a, b, m, p) => { const o = new THREE.Shape(); for (let i = 0; i < 6; i++) { const t = i * Math.PI / 3; o[i ? 'lineTo' : 'moveTo'](Math.cos(t) * (r - .018), Math.sin(t) * (r - .018)); } o.closePath(); const g = new THREE.ExtrudeGeometry(o, { depth: b - a - .03, bevelEnabled: true, bevelThickness: .015, bevelSize: .018, bevelSegments: 4 }); g.rotateX(-Math.PI / 2); g.translate(0, a + .015, 0); return add(g, m, p); };
const steel = new THREE.MeshPhysicalMaterial({ color: '#cfc4b0', metalness: .7, roughness: .35 }), wood2 = new THREE.MeshPhysicalMaterial({ color: '#3a3a3e', roughness: .75 });
const KINDS = [
  g => { hex(.118, 0, 3.95, gloss('#222225'), g); lathe([[0, 3.94], [.108, 3.94], [.112, 3.99], [.104, 4.03], [.112, 4.07], [.104, 4.11], [.112, 4.15], [.106, 4.2], [0, 4.2]], steel, g); lathe([[0, 4.19], [.098, 4.19], [.1, 4.38], [.085, 4.43], [.04, 4.45], [0, 4.45]], gloss('#ece8e0', { roughness: .8, clearcoat: 0 }), g); },                           // yellow pencil, rubber up
  g => { hex(.118, 0, 4.2, gloss('#2a2a2e'), g); lathe([[0, 4.18], [.108, 4.18], [.1, 4.22], [.036, 4.6], [0, 4.6]], wood2, g); lathe([[.038, 4.585], [.03, 4.64], [.012, 4.74], [0, 4.75]], gloss('#3b4256', { roughness: .6 }), g); },                                         // teal pencil, sharpened end up
  g => { lathe([[0, 0], [.03, .02], [.09, .35], [.115, .5], [.12, .62], [.12, 4.08], [.112, 4.14], [0, 4.14]], gloss('#1b1b1f'), g); lathe([[0, 4.12], [.05, 4.12], [.052, 4.27], [.04, 4.3], [0, 4.3]], steel, g); lathe([[.123, 2.72], [.125, 2.75], [.125, 2.82], [.123, 2.85]], steel, g); const c = add(soft(.055, 1.02, .03, .013, 3), steel, g); c.position.set(0, 3.52, .165); const k = add(soft(.055, .05, .1, .013, 3), steel, g); k.position.set(0, 4.0, .13); },   // navy ballpoint with a clip
  g => { lathe([[0, 0], [.13, 0], [.155, .03], [.16, .08], [.16, 2.75], [.152, 2.78], [0, 2.78]], gloss('#f4f1ea'), g); lathe([[0, 2.8], [.158, 2.8], [.166, 2.84], [.166, 3.94], [.15, 4.03], [.1, 4.09], [0, 4.1]], gloss('#ece8e0'), g); lathe([[.163, .5], [.165, .52], [.165, .74], [.163, .76]], gloss('#ece8e0'), g); },                                         // coral marker
  g => { lathe([[0, 0], [.095, 0], [.1, .03], [.1, 4.42], [.088, 4.5], [.05, 4.545], [0, 4.55]], gloss('#2f2f33'), g); lathe([[.102, 3.3], [.104, 3.32], [.104, 3.4], [.102, 3.42]], gloss('#f4f1ea'), g); },                                                            // slim sage liner
];
const LEANS = [[-.117, .2, -.228, .2938, .9505, -.1016], [.278, .2, -.19, .0218, .9389, .3436], [.275, .2, .362, -.2351, .9658, .1095], [-.314, .2, .422, -.1136, .9639, -.2409], [-.424, .2, -.169, .1279, .9707, -.2034]];
const NAMES = ['yellow pencil', 'teal pencil', 'navy pen', 'coral marker', 'green liner'], pens = LEANS.map(([a, b, c, d, e, f], i) => { const g = new THREE.Group(), dir = V(d, e, f).normalize(); stand.add(g); g.quaternion.setFromUnitVectors(V(0, 1, 0), dir); KINDS[i](g); const hold = new THREE.Mesh(new THREE.CylinderGeometry(.27, .27, 2.6, 10)); hold.position.y = 3.4; hold.visible = false; g.add(hold); return { g, dir, foot: V(a, b, c), rest: g.quaternion.clone(), up: 0, to: 0, v: 0, hold, near: 0 }; });
let over = -1, hop = 9;
const tell = () => { const n = pens.map((p, i) => p.to ? NAMES[i] : 0).filter(Boolean); canvas.setAttribute('aria-label', `Pen stand with two pencils, a pen, a marker and a fine liner. ${n.length ? `Lifted: ${n.join(', ')}.` : 'All in place.'} Tap one, or press 1 to 5, to lift it or put it back.`); };
const lift = i => { pens[i].to ^= 1; tell(); }; canvas.tabIndex = 0;
const spinQ = new THREE.Quaternion(), UP1 = V(0, 1, 0);
function live(dt) { hop += dt; pens.forEach((p, i) => { p.near = damp(p.near, over === i && !p.to ? 1 : 0, 12, dt); glide(p, p.to, dt, .85, 'up'); p.up = Math.max(p.up, 0);      // a small bounce as it lands
    const k = hop - i * .05, jump = k > 0 && k < .6 ? Math.sin(k / .6 * Math.PI) ** 2 * .22 : 0; p.g.position.copy(p.foot).addScaledVector(p.dir, p.up * 1.25 + p.near * .14 + jump); p.g.quaternion.copy(p.rest).multiply(spinQ.setFromAxisAngle(UP1, p.up * 1.1)); }); }
/* ───────────── view & input ───────────── */
const UP = Math.PI / 2 - .001, LOW = .62, VIEWS = { full: { h: 6.2, w: 4.7 }, close: { h: 5, w: 3.9 } }, cam = { ...VIEWS.full }, damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
let view = 'full', turn = 0, turnTo = 0, tilt = UP, tiltTo = UP, drag = null, held = null;
const zoom = document.getElementById('zoom'), angle = document.getElementById('angle'), deg = document.getElementById('deg');
zoom.onclick = () => { view = view === 'full' ? 'close' : 'full'; zoom.setAttribute('aria-pressed', view === 'close'); };
const showAngle = () => { const a = Math.round(Math.atan2(Math.sin(turnTo), Math.cos(turnTo)) * 180 / Math.PI); angle.value = a; deg.value = a + '°'; };
angle.oninput = () => { const T = Math.PI * 2, a = Math.abs(angle.value) < 4 ? 0 : +angle.value; turnTo = rad(a) + Math.round((turnTo - rad(a)) / T) * T; deg.value = a + '°'; };
const ray = new THREE.Raycaster(), flat = new THREE.Plane(V(0, 1, 0), -.4), hit = V(), nib = new THREE.Vector2();

const body = new THREE.Mesh(new THREE.BoxGeometry(SIZE, TALL, SIZE)); body.position.y = TALL / 2; body.visible = false; stand.add(body);
const at = e => { const r = canvas.getBoundingClientRect(); nib.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(nib, camera); let best = null, id = -1; pens.forEach((p, i) => { const h = ray.intersectObject(p.hold, false)[0]; if (h && (!best || h.distance < best.distance)) { best = h; id = i; } }); return id >= 0 ? id : ray.intersectObject(body, false).length ? 9 : -1; };
canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, id: at(e) }; canvas.setPointerCapture?.(e.pointerId); });
canvas.addEventListener('pointermove', e => { if (!drag) { const i = at(e); over = e.pointerType === 'mouse' && i < 9 ? i : -1; canvas.style.cursor = i >= 0 ? 'pointer' : 'grab'; return; } if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 7) { drag.moved = true; over = -1; } if (drag.moved) { turnTo += (e.clientX - drag.x) * .009; tiltTo = clamp(tiltTo + (e.clientY - drag.y) * .006, LOW, UP); showAngle(); } drag.x = e.clientX; drag.y = e.clientY; });
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { if (drag && t === 'pointerup' && !drag.moved && drag.id >= 0) { if (drag.id < 9) lift(drag.id); else if (pens.some(p => p.to)) { pens.forEach(p => { p.to = 0; }); tell(); } else hop = 0; } drag = null; });
canvas.addEventListener('pointerleave', () => { over = -1; }); addEventListener('keydown', e => { if (e.target !== angle && '12345'.includes(e.key)) lift(e.key - 1); }); tell();


return { rig, VIEWS, step(dt) { for (const k in cam) cam[k] = damp(cam[k], VIEWS[view][k], 5, dt); turn = damp(turn, turnTo, 7, dt); tilt = damp(tilt, tiltTo, 7, dt); rig.rotation.y = turn; live(dt); }, get cam() { return cam; }, get turn() { return turn; }, get tilt() { return tilt; }, aim(a, b) { if (a !== null) turnTo = a; if (b !== null) tiltTo = b; }, get turnTo() { return turnTo; }, look(v) { view = v; }, busy() { return !!drag; }, put() { pens.forEach(p => { p.to = 0; }); over = -1; }, poke() { hop = 0; }, wide() { return cam.w; } };
};

/* ═════════════ plant ═════════════ */
const make_plant = async env => {
const { canvas, addEventListener, camera, scene, document, canvas: stage } = env; let seed = 7; const rnd = (a = -1, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647; };
/* ───────────── the desk, in the character's own units: 1 unit is about 14 cm, he stands 12.3 tall ───────────── */
const TOP = 5.15, WIDE = 10.2, DEEP = 4.9, rig = new THREE.Group(); scene.add(rig);
const add = (geo, mat, parent = rig, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
/* a box with softly rounded edges */
function soft(w, h, d, r = .08, seg = 5) {
  const n = seg * 2 + 1, g = new THREE.BoxGeometry(1, 1, 1, n, n, n).toNonIndexed(), p = g.attributes.position, m = g.attributes.normal, bx = w / 2 - r, by = h / 2 - r, bz = d / 2 - r, half = .5 / n, q = V(), s = Math.sign;
  for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i); q.set(X - s(X) * half, Y - s(Y) * half, Z - s(Z) * half).normalize(); p.setXYZ(i, bx * s(X) + q.x * r, by * s(Y) + q.y * r, bz * s(Z) + q.z * r); m.setXYZ(i, q.x, q.y, q.z); }
  return g;
}
const block = (w, h, d, x, y, z, mat, r, parent) => { const m = add(soft(w, h, d, r), mat, parent); m.position.set(x, y, z); return m; };
/* a turned form: radius and height stops, smoothed */
const turned = (stops, seg = 56, smooth = true) => { let pts = stops.map(([r, y]) => new THREE.Vector2(r, y)); if (smooth) pts = new THREE.SplineCurve(pts).getPoints(stops.length * 8).map(q => q.setX(Math.max(q.x, 0))); return new THREE.LatheGeometry(pts, seg); };
/* a rod between two points, thicker at one end, with rounded ends */
const rod = (a, b, ra, rb, mat, parent) => { const L = a.distanceTo(b), k = [[0, -rb * .5]]; for (let i = 1; i <= 6; i++) { const t = i / 6 * Math.PI / 2; k.push([Math.sin(t) * rb, -Math.cos(t) * rb * .5]); } for (let i = 0; i <= 6; i++) { const t = i / 6 * Math.PI / 2; k.push([Math.cos(t) * ra, L + Math.sin(t) * ra * .5]); }
  const m = add(turned(k, 32, false), mat, parent); m.position.copy(b); m.quaternion.setFromUnitVectors(V(0, 1, 0), a.clone().sub(b).normalize()); return m; };

/* ───────────── materials ───────────── */
/* Wood: long, quiet grain running along one axis, drawn from the object's own position so it never stretches. */
const wood = (base, axis = 'x', o = {}) => {
  const m = new THREE.MeshPhysicalMaterial({ color: col(base), roughness: .52, clearcoat: .16, clearcoatRoughness: .42, ...o });
  m.onBeforeCompile = p => {
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = (modelMatrix * vec4(position, 1.)).xyz * 0. + position + vec3(modelMatrix[3][0] * 1.7, modelMatrix[3][1] * 2.3, modelMatrix[3][2]);');
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vG;
      float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 g = ${axis === 'x' ? 'vG' : axis === 'y' ? 'vG.yzx' : 'vG.zxy'}; float warp = n3(g * vec3(.35, .9, .9)) * 2.4, ring = .5 + .5 * sin((g.y * 2.2 + g.z * 3.4 + warp) * 4.2), fine = n3(g * vec3(1.1, 26., 26.)), broad = n3(g * vec3(.22, 1.6, 1.6) + 7.);
        diffuseColor.rgb *= mix(.8, 1.1, broad) * mix(.9, 1.04, smoothstep(.1, .9, ring)) * mix(.93, 1.04, fine); }`);
  };
  m.customProgramCacheKey = () => 'wood' + axis; return m;
};
/* The top's own wood: each board is a different cut of the same tree, with a fine seam between. */
const boards = new THREE.MeshPhysicalMaterial({ color: col('#bd9a74'), roughness: .56, clearcoat: .12, clearcoatRoughness: .4 });
boards.onBeforeCompile = p => {
  p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position;');
  p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 vG; float gRough;
    float h2(vec2 p){ p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.3); }
    float n2(vec2 x){ vec2 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
    float fbm(vec2 p){ return n2(p) * .55 + n2(p * 2.1 + 3.7) * .28 + n2(p * 4.3 + 9.1) * .17; }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
    { float B = ${(DEEP / 4).toFixed(4)}, t = (vG.z + ${(DEEP / 2).toFixed(3)}) / B, id = clamp(floor(t), 0., 3.), f = t - id, px = fwidth(t);
      vec2 q = vec2(vG.x + id * 17.3, vG.z + id * 5.1);
      float heart = (f - .5 - .22 * sin(id * 2.4 + 1.)) * 2.1, sway = (fbm(vec2(q.x * .13, id * 9.)) - .5) * 1.3, arch = sqrt(pow(heart + sway, 2.) + .02 + .10 * pow(sin(q.x * .19 + id * 2.), 2.)) * 2.4;       // rings run long and close up toward the board's edge
      float ring = arch * 2.5 + fbm(vec2(q.x * .16, q.y * 1.7)) * .9, saw = fract(ring), line = smoothstep(.25, .93, saw) * (1. - smoothstep(.93, 1., saw)), pore = n2(vec2(q.x * 1.1, q.y * 46.)) * .6 + n2(vec2(q.x * 2.6, q.y * 95.)) * .4, broad = fbm(vec2(q.x * .16, q.y * 1.3));
      float tone = .94 + .09 * fract(id * .618 + .2), seam = 1. - smoothstep(px * .6, px * .6 + .012, min(f, 1. - f)) * 1.; if (id < .5 && f < .5) seam = 0.; if (id > 2.5 && f > .5) seam = 0.;
      diffuseColor.rgb *= tone * mix(.95, 1.05, broad) * mix(1.02, .915, line) * mix(.93, 1.05, pore) * mix(1., .68, seam); diffuseColor.rgb *= mix(vec3(1.), vec3(1.03, .99, .95), broad); gRough = line; }`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor += gRough * .12;');
};
const plain = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: col(c), roughness: .6, sheen: .15, sheenRoughness: .6, ...o });
const WALNUT = '#c8a48a', walnut = wood(WALNUT, 'x'), walnutZ = wood(WALNUT, 'z'), walnutY = wood('#b78d63', 'y'), inside = wood('#a37c55', 'x');
const cream = plain('#e2d6c4', { roughness: .55, clearcoat: .12, clearcoatRoughness: .5 }), mustard = plain('#c4812c', { roughness: .48, clearcoat: .22, clearcoatRoughness: .4 }), navy = plain('#26345a'), charcoal = plain('#2f3036', { roughness: .5 }), brass = new THREE.MeshStandardMaterial({ color: '#c9a25c', metalness: .85, roughness: .34 }), clay = plain('#b5653f', { roughness: .75 }), paper = plain('#efe8da', { roughness: .85 }), leafMat = plain('#5f7d4c', { roughness: .55, side: THREE.DoubleSide }), leafDark = plain('#4a6840', { roughness: .55, side: THREE.DoubleSide });


/* ───────────── the plant: a low black bowl with a full tuft of arching grass ───────────── */
const plant = new THREE.Group(), SCALE = 1.5; plant.scale.setScalar(SCALE); rig.add(plant);
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const texOf = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

/* ── what is on the pages: quiet paper, handwriting as loops, a few pencil sketches ── */
const PW = 720, PH = 1008, INK = '#33405f', LEAD = '#5d544d', OCHRE = '#c98a35', CLAY = '#b8674a', SAGE = '#7d8f69';
const line = (x, pts, c = LEAD, w = 4, close = false) => {        // a hand-drawn stroke through points, slightly unsteady
  const q = pts.map(([a, b]) => [a + rnd() * 1.6, b + rnd() * 1.6]); x.strokeStyle = c; x.lineWidth = w; x.lineCap = x.lineJoin = 'round'; x.beginPath(); const n = q.length, at = i => close ? q[(i + n) % n] : q[clamp(i, 0, n - 1)];
  x.moveTo(...q[0]); for (let i = 0; i < (close ? n : n - 1); i++) { const a = at(i - 1), b = at(i), d = at(i + 1), e = at(i + 2); x.bezierCurveTo(b[0] + (d[0] - a[0]) / 6, b[1] + (d[1] - a[1]) / 6, d[0] - (e[0] - b[0]) / 6, d[1] - (e[1] - b[1]) / 6, d[0], d[1]); } x.stroke();
};
const ring = (x, cx, cy, rx, ry, c, w) => line(x, Array.from({ length: 10 }, (_, i) => [cx + Math.cos(i * .628) * rx, cy + Math.sin(i * .628) * ry]), c, w, true);
const wash = (x, cx, cy, rx, ry, c, o = .3) => { x.save(); x.globalAlpha = o; x.fillStyle = c; x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.fill(); x.restore(); };
const writing = (x, x0, y, len, c = INK) => { let p = x0; const end = x0 + len; while (p < end - 26) { const word = Math.min(rnd(38, 118), end - p), pts = []; let big = 0, a = 0; x.strokeStyle = c; x.lineWidth = 3; x.lineCap = x.lineJoin = 'round'; x.beginPath(); for (let i = 0; i <= word * 1.1; i++) { a += .42; if (i % 15 === 0) big = rnd(0, 1) > .74 ? rnd(8, 15) : rnd(-2, 1.5); const up = 7 + big * Math.max(0, Math.sin(a * 1)) , X = p + i / 1.1 + Math.cos(a) * 4.2 + (Math.sin(a) > 0 ? up * .22 : 0), Y = y - 6 - Math.sin(a) * up; i ? x.lineTo(X, Y) : x.moveTo(X, Y); } x.stroke(); p += word + 18; } };
const ruled = x => { x.strokeStyle = 'rgba(88,112,140,.26)'; x.lineWidth = 2; for (let y = 190; y < PH - 70; y += 50) { x.beginPath(); x.moveTo(62, y); x.lineTo(PW - 62, y); x.stroke(); } };
const dots = x => { x.fillStyle = 'rgba(98,92,86,.3)'; for (let y = 90; y < PH - 60; y += 40) for (let a = 80; a < PW - 60; a += 40) { x.beginPath(); x.arc(a, y, 2.4, 0, 7); x.fill(); } };
const heading = (x, w = 210, c = CLAY) => { writing(x, 66, 132, w, INK); line(x, [[64, 152], [64 + w * .5, 156], [64 + w, 151]], c, 5); };
const entry = (x, rows, from = 240, w = PW - 130) => { for (let i = 0; i < rows; i++) writing(x, 66, from + i * 50 - 5, i === rows - 1 ? w * rnd(.35, .7) : w * rnd(.9, 1)); };
const SK = {
  sun: (x, a, b, r) => { wash(x, a, b, r, r, OCHRE, .45); ring(x, a, b, r, r, OCHRE, 5); for (let i = 0; i < 10; i++) { const t = i * .628; line(x, [[a + Math.cos(t) * r * 1.35, b + Math.sin(t) * r * 1.35], [a + Math.cos(t) * r * 1.75, b + Math.sin(t) * r * 1.75]], OCHRE, 5); } },
  mug: (x, a, b) => { wash(x, a, b + 6, 92, 84, CLAY, .28); line(x, [[a - 95, b - 80], [a - 90, b + 20], [a - 62, b + 88], [a + 62, b + 88], [a + 90, b + 20], [a + 95, b - 80]], LEAD, 5); ring(x, a, b - 80, 95, 22, LEAD, 5); wash(x, a, b - 76, 80, 15, '#5b3526', .7); line(x, [[a + 94, b - 46], [a + 150, b - 40], [a + 146, b + 22], [a + 86, b + 32]], LEAD, 5); for (const k of [-34, 4, 42]) line(x, [[a + k, b - 122], [a + k + 13, b - 146], [a + k - 7, b - 172], [a + k + 8, b - 198]], LEAD, 4); },
  plant: (x, a, b) => { wash(x, a, b + 74, 72, 52, OCHRE, .4); line(x, [[a - 78, b + 20], [a - 58, b + 126], [a + 58, b + 126], [a + 78, b + 20]], LEAD, 5); line(x, [[a - 88, b + 20], [a, b + 23], [a + 88, b + 19]], LEAD, 6); for (const [dx, dy, s] of [[-105, -92, 1], [-52, -170, 1], [10, -215, 1], [66, -160, -1], [112, -84, -1]]) { const mx = a + dx * .45 - s * 14, my = b + dy * .55; line(x, [[a, b + 16], [mx, my], [a + dx, b + dy]], SAGE, 5); x.save(); x.translate(a + dx, b + dy); x.rotate(Math.atan2(dy, dx) + Math.PI / 2); wash(x, 0, 0, 21, 44, SAGE, .5); line(x, [[0, 46], [-22, 4], [0, -46], [22, 4]], '#5f7150', 4, true); line(x, [[0, 40], [0, -30]], '#5f7150', 3); x.restore(); } },
  hills: (x, a, b) => { SK.sun(x, a + 118, b - 168, 38); wash(x, a - 60, b + 6, 190, 62, SAGE, .3); wash(x, a + 130, b + 20, 160, 46, SAGE, .24); line(x, [[a - 262, b + 50], [a - 176, b - 44], [a - 92, b - 128], [a - 18, b - 38], [a + 40, b + 20]], LEAD, 5); line(x, [[a - 30, b - 48], [a + 62, b - 92], [a + 150, b - 20], [a + 262, b + 48]], LEAD, 5); line(x, [[a - 122, b - 96], [a - 100, b - 78], [a - 82, b - 98], [a - 62, b - 80]], LEAD, 4); line(x, [[a - 270, b + 62], [a - 90, b + 70], [a + 90, b + 60], [a + 270, b + 66]], LEAD, 5); },
  boat: (x, a, b) => { wash(x, a, b + 34, 118, 32, CLAY, .35); line(x, [[a - 142, b + 8], [a - 96, b + 66], [a + 92, b + 66], [a + 142, b + 8]], LEAD, 5); line(x, [[a - 142, b + 8], [a, b + 14], [a + 142, b + 8]], LEAD, 5); line(x, [[a, b + 10], [a, b - 186]], LEAD, 5); line(x, [[a + 10, b - 172], [a + 60, b - 100], [a + 104, b - 18], [a + 10, b - 12]], LEAD, 5); line(x, [[a - 10, b - 140], [a - 52, b - 70], [a - 74, b - 18], [a - 10, b - 14]], LEAD, 5); for (const r of [98, 126]) line(x, Array.from({ length: 11 }, (_, i) => [a - 200 + i * 40, b + r + (i % 2 ? 8 : -4)]), '#6d8ba4', 4); },
  moon: (x, a, b) => { for (let i = 0; i < 5; i++) { const c = a - 208 + i * 104; ring(x, c, b, 36, 36, INK, 4); if (i < 4) wash(x, c, b, 33 * (1 - i * .22), 33, INK, .5); } for (const [p, q] of [[-150, -92], [40, -118], [170, -84], [-60, 96], [120, 92]]) for (const t of [0, .785, 1.57, 2.356]) line(x, [[a + p + Math.cos(t) * 13, b + q + Math.sin(t) * 13], [a + p - Math.cos(t) * 13, b + q - Math.sin(t) * 13]], OCHRE, 3.5); },
};

const matte = new THREE.MeshPhysicalMaterial({ color: '#f1ede5', roughness: .55, clearcoat: .14, clearcoatRoughness: .5 });
const RIM = 1.3, POTR = 2.12, SOIL = RIM - .2;
/* the profile is a few straight walls with every corner rounded off, as thrown and trimmed clay would be */
{ const P = [[0, .03], [1.55, .03, .07], [1.6, .1, .05], [POTR, .54, .17], [1.86, RIM, .1], [1.6, RIM, .1], [1.7, .7, .1], [0, .7]], q = []; P.forEach(([r, y, k], i) => { if (!k) { q.push([r, y]); return; } const a = V(...P[i - 1].slice(0, 2), 0), b = V(r, y, 0), c = V(...P[i + 1].slice(0, 2), 0), s = b.clone().add(a.sub(b).setLength(k)), e = b.clone().add(c.sub(b).setLength(k)); for (let j = 0; j <= 9; j++) { const t = j / 9, u = 1 - t; q.push([u * u * s.x + 2 * u * t * b.x + t * t * e.x, u * u * s.y + 2 * u * t * b.y + t * t * e.y]); } }); add(turned(q, 112, false), matte, plant); }
{ const g = new THREE.SphereGeometry(1.7, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, p.getY(i) * .1 + Math.sin(x * 9 + z * 4) * .012 + Math.sin(z * 11 - x * 5) * .012); } g.computeVertexNormals(); add(g, plain('#25261a', { roughness: .95 }), plant).position.y = SOIL - .13;
  const pebble = new THREE.IcosahedronGeometry(1, 2), moss = [plain('#5d6b2c', { roughness: .95 }), plain('#47542a', { roughness: .95 }), plain('#4a3b2a', { roughness: .95 })]; for (let i = 0; i < 260; i++) { const a = rnd(0, 6.283), r = 1.56 * Math.sqrt(rnd(0, 1)), s = rnd(.03, .075), m = add(pebble, moss[i % 3], plant); m.scale.set(s, s * .7, s); m.position.set(Math.cos(a) * r, SOIL - .12 + .1 * Math.sqrt(Math.max(0, 1 - r * r / 2.89)), Math.sin(a) * r); } }
/* ── the grass: every leaf is a springy chain that can touch the other leaves, the pot, the soil and the desk ── */
const BUNCH = 28, EACH = 7, COUNT = BUNCH * EACH, NN = 9, NS = NN - 1, SEG = NS * 2, ROW = SEG + 1, COLS = 4, EDGE = [-1, 0, 0, 1], HALF = [-1, -1, 1, 1], blades = [], pos = new Float32Array(COUNT * ROW * 12), nor = new Float32Array(COUNT * ROW * 12), tint = new Float32Array(COUNT * ROW * 12), index = [];
const GREENS = ['#5c6f45', '#6b7f50', '#7b8e5b', '#4d5f3b', '#8b9b69', '#435436'].map(c => new THREE.Color(c)), ROOT = new THREE.Color('#2b3522'), TIP = new THREE.Color('#a5b17f'), mixC = new THREE.Color();
const wide = t => (.4 + .6 * ss(0, .4, t)) * Math.pow(1 - t, .48) + .006;
for (let i = 0; i < COUNT; i++) { const n = Math.floor(i / EACH), m = i % EACH, f = Math.sqrt((n + .5) / BUNCH), a0 = n * 2.39996, mid = n < 4, fan = (m / (EACH - 1) - .5) * lerp(4.4, 1.7, f) + rnd(-.15, .15), dir = mid ? i * 2.39996 : a0 + fan, r = f * 1.27, inner = m % 4 === 3, out = m % 4 === 1, ring = rnd(.1, .17);
  const b = { x: Math.cos(a0) * r + Math.cos(dir) * ring, z: Math.sin(a0) * r + Math.sin(dir) * ring, dx: Math.cos(dir), dz: Math.sin(dir), lean: lerp(.12, .42, f) + rnd(-.12, .12) + (inner ? -.12 : 0), curl: rnd(-.75, .75), bend: mid ? rnd(.95, 1.5) : out ? rnd(1, 1.5) : rnd(.5, 1.15), len: (mid ? rnd(1.6, 2.4) : inner ? rnd(1.5, 2.2) : rnd(2.4, 3.2)) * lerp(.92, 1, f) * .74, w: rnd(.105, .15), twist: rnd(-.25, .25), keel: rnd(.4, .55), ph: rnd(0, 6.28) }; blades.push(b);
  const c = GREENS[Math.floor(rnd(0, 5.99))], shade = rnd(.88, 1.1); for (let s = 0; s < ROW; s++) { const t = s / SEG; mixC.copy(ROOT).lerp(c, ss(.08, .62, t)).lerp(TIP, ss(.55, 1, t) * .32).multiplyScalar(shade); for (let k = 0; k < COLS; k++) { const e = k === 1 || k === 2 ? 1.22 : HALF[k] < 0 ? 1.04 : .88, j = ((i * ROW + s) * COLS + k) * 3; tint[j] = mixC.r * e; tint[j + 1] = mixC.g * e; tint[j + 2] = mixC.b * e; } if (s < SEG) { const o = (i * ROW + s) * COLS; for (const k of [0, 2]) index.push(o + k, o + k + 1, o + k + COLS, o + k + 1, o + k + COLS + 1, o + k + COLS); } } }
const bladeGeo = new THREE.BufferGeometry(); bladeGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); bladeGeo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); bladeGeo.setAttribute('color', new THREE.BufferAttribute(tint, 3)); bladeGeo.setIndex(index);
const bladeMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .78, specularIntensity: .25, emissive: '#2c3620', emissiveIntensity: .14 }), tuft = add(bladeGeo, bladeMat, plant); tuft.frustumCulled = false;
/* P now, Q a moment ago, R the resting step from each point to the next; give = how easily a point yields */
const M = COUNT * NN, P = new Float64Array(M * 3), Q = new Float64Array(M * 3), R = new Float64Array(M * 3), S = COUNT * NS, sideV = new Float64Array(S * 3), faceV = new Float64Array(S * 3), segW = new Float64Array(S), segH = new Float64Array(S), twC = new Float64Array(S), twS = new Float64Array(S), segL = new Float64Array(COUNT), give = Array.from({ length: NN }, (_, i) => i < 2 ? 0 : Math.pow((i - 1) / (NN - 2), 1.1)), hold = Array.from({ length: NN }, (_, i) => lerp(.5, .26, i / NS));
blades.forEach((b, i) => { segL[i] = b.len / NS; let x = b.x, y = SOIL - .08, z = b.z; for (let n = 0; n < NN; n++) { const o = (i * NN + n) * 3; P[o] = x; P[o + 1] = y; P[o + 2] = z; const t = (n + .5) / NS, th = b.lean + b.bend * Math.pow(t, 1.7) * 1.35, cu = b.curl * t * t, hx = b.dx * Math.cos(cu) - b.dz * Math.sin(cu), hz = b.dz * Math.cos(cu) + b.dx * Math.sin(cu), sn = Math.sin(th); x += hx * sn * segL[i]; y += Math.cos(th) * segL[i]; z += hz * sn * segL[i]; if (n < NS) { const g = i * NS + n, w = b.w * wide(t), tw = b.twist * (.4 + t); segW[g] = w; segH[g] = w * b.keel * .6 + .008; twC[g] = Math.cos(tw); twS[g] = Math.sin(tw); } } });
const learn = () => { for (let i = 0; i < COUNT; i++) for (let n = 1; n < NN; n++) { const o = (i * NN + n) * 3; for (let k = 0; k < 3; k++) R[o + k] = P[o + k] - P[o - 3 + k]; } }; learn(); Q.set(P);
const frames = () => { for (let i = 0, g = 0; i < COUNT; i++) { const b = blades[i]; let ex = -b.dz, ey = 0, ez = b.dx; for (let n = 0; n < NS; n++, g++) { const o = (i * NN + n) * 3; let tx = P[o + 3] - P[o], ty = P[o + 4] - P[o + 1], tz = P[o + 5] - P[o + 2], l = 1 / Math.hypot(tx, ty, tz); tx *= l; ty *= l; tz *= l; const d = ex * tx + ey * ty + ez * tz; let ax = ex - d * tx, ay = ey - d * ty, az = ez - d * tz; l = 1 / Math.hypot(ax, ay, az); ax *= l; ay *= l; az *= l; ex = ax; ey = ay; ez = az; const nx = ay * tz - az * ty, ny = az * tx - ax * tz, nz = ax * ty - ay * tx, c = twC[g], q = twS[g], k = g * 3; sideV[k] = ax * c + nx * q; sideV[k + 1] = ay * c + ny * q; sideV[k + 2] = az * c + nz * q; faceV[k] = nx * c - ax * q; faceV[k + 1] = ny * c - ay * q; faceV[k + 2] = nz * c - az * q; } } };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, brush = { on: false, x: 0, z: 0, cx: 0, cz: 0, r: 0, y: 9, cy: 9 }, ripple = { x: 0, z: 0, t: 9 }; let clock2 = 0, rock = 9, lastTurn = 0, owed = 0, turnBy = 0;
/* once grown, a leaf is a strip fixed at its root: it can only lean (A) and curve (B), both smooth along its length. pushAt bends a whole leaf so that one spot on it moves by v */
const F1 = Array.from({ length: NN }, (_, n) => n < 1 ? 0 : Math.pow(n / NS, 1.55)), F2 = F1.map((_, n) => Math.pow(n / NS, 3)), CB = 1.5, A = new Float64Array(COUNT * 3), B = new Float64Array(COUNT * 3), A0 = new Float64Array(COUNT * 3), B0 = new Float64Array(COUNT * 3), BASE = new Float64Array(M * 3); let grown = false;
const ease3 = (n, s) => { const a = F1[n] * (1 - s) + F1[n + 1] * s, b = F2[n] * (1 - s) + F2[n + 1] * s; return a * a + CB * b * b; };
const pushAt = (i, n, s, x, y, z) => { const a = F1[n] * (1 - s) + F1[n + 1] * s, b = F2[n] * (1 - s) + F2[n + 1] * s, d = Math.max(a * a + CB * b * b, .06), p = a / d, q = CB * b / d, k = i * 3; A[k] += x * p; A[k + 1] += y * p; A[k + 2] += z * p; B[k] += x * q; B[k + 1] += y * q; B[k + 2] += z * q; const e = .85; A0[k] += x * p * e; A0[k + 1] += y * p * e; A0[k + 2] += z * p * e; B0[k] += x * q * e; B0[k + 1] += y * q * e; B0[k + 2] += z * q * e; for (let m = 1, o = i * NN * 3 + 3; m < NN; m++, o += 3) { const f = p * F1[m] + q * F2[m]; P[o] += x * f; P[o + 1] += y * f; P[o + 2] += z * f; } };
/* which leaves are close enough to touch: a grid finds them, and a few leaves refresh their list each step */
const CELL = .5, GX = 20, GY = 10, head = new Int32Array(GX * GY * GX), next = new Int32Array(S), cellOf = (x, y, z) => clamp((x + 5) / CELL | 0, 0, GX - 1) + GX * (clamp(y / CELL | 0, 0, GY - 1) + GY * clamp((z + 5) / CELL | 0, 0, GX - 1)), near = Array.from({ length: COUNT }, () => []); let sC = 0, tC = 0;
const closest = (A, a, c) => { const x1 = A[a + 3] - A[a], y1 = A[a + 4] - A[a + 1], z1 = A[a + 5] - A[a + 2], x2 = A[c + 3] - A[c], y2 = A[c + 4] - A[c + 1], z2 = A[c + 5] - A[c + 2], rx = A[a] - A[c], ry = A[a + 1] - A[c + 1], rz = A[a + 2] - A[c + 2], aa = x1 * x1 + y1 * y1 + z1 * z1, ee = x2 * x2 + y2 * y2 + z2 * z2, f = x2 * rx + y2 * ry + z2 * rz, cc = x1 * rx + y1 * ry + z1 * rz, bb = x1 * x2 + y1 * y2 + z1 * z2, den = aa * ee - bb * bb; sC = den > 1e-9 ? clamp((bb * f - cc * ee) / den, 0, 1) : .5; tC = (bb * sC + f) / ee; if (tC < 0) { tC = 0; sC = clamp(-cc / aa, 0, 1); } else if (tC > 1) { tC = 1; sC = clamp((bb - cc) / aa, 0, 1); } };
const at3 = g => (Math.floor(g / NS) * NN + g % NS) * 3;
const look = (from, by) => { head.fill(-1); for (let g = 0; g < S; g++) { const o = at3(g), c = cellOf((P[o] + P[o + 3]) / 2, (P[o + 1] + P[o + 4]) / 2, (P[o + 2] + P[o + 5]) / 2); next[g] = head[c]; head[c] = g; }
  for (let i = from; i < COUNT; i += by) { const list = near[i]; list.length = 0; for (let n = 0; n < NS; n++) { const g = i * NS + n, o = at3(g), x = (P[o] + P[o + 3]) / 2, y = (P[o + 1] + P[o + 4]) / 2, z = (P[o + 2] + P[o + 5]) / 2; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (let q = head[cellOf(x + a * CELL, y + b * CELL, z + c * CELL)]; q >= 0; q = next[q]) { if (q < (i + 1) * NS || (n === 0 && q % NS === 0)) continue; const u = at3(q), dx = (P[u] + P[u + 3]) / 2 - x, dy = (P[u + 1] + P[u + 4]) / 2 - y, dz = (P[u + 2] + P[u + 5]) / 2 - z; if (dx * dx + dy * dy + dz * dz > .3) continue; closest(P, o, u); const ex = P[o] + (P[o + 3] - P[o]) * sC - P[u] - (P[u + 3] - P[u]) * tC, ey = P[o + 1] + (P[o + 4] - P[o + 1]) * sC - P[u + 1] - (P[u + 4] - P[u + 1]) * tC, ez = P[o + 2] + (P[o + 5] - P[o + 2]) * sC - P[u + 2] - (P[u + 5] - P[u + 2]) * tC, far = segW[g] + segW[q] + .1; if (ex * ex + ey * ey + ez * ez < far * far && !list.includes(g * S + q)) list.push(g * S + q); } } } };
/* two leaves touching: flat ribbons, so they part across the face or edge to edge, whichever is the shorter way out, and never swap sides */
let worst = 0, hitsN = 0;
const contacts = soft2 => { worst = 0; hitsN = 0; for (let i = 0; i < COUNT; i++) for (const id of near[i]) { const g = Math.floor(id / S), q = id - g * S, o = at3(g), u = at3(q); closest(P, o, u); const s1 = sC, t1 = tC, s0 = 1 - s1, t0 = 1 - t1, dx = P[o] * s0 + P[o + 3] * s1 - P[u] * t0 - P[u + 3] * t1, dy = P[o + 1] * s0 + P[o + 4] * s1 - P[u + 1] * t0 - P[u + 4] * t1, dz = P[o + 2] * s0 + P[o + 5] * s1 - P[u + 2] * t0 - P[u + 5] * t1, a = g * 3, b = q * 3, w = segW[q], h = segH[q];
  let fx = faceV[a] + 0, fy = faceV[a + 1], fz = faceV[a + 2], ex = sideV[a], ey = sideV[a + 1], ez = sideV[a + 2]; const dn = dx * fx + dy * fy + dz * fz, hn = segH[g] + Math.abs(sideV[b] * fx + sideV[b + 1] * fy + sideV[b + 2] * fz) * w + Math.abs(faceV[b] * fx + faceV[b + 1] * fy + faceV[b + 2] * fz) * h, was = (Q[o] * s0 + Q[o + 3] * s1 - Q[u] * t0 - Q[u + 3] * t1) * fx + (Q[o + 1] * s0 + Q[o + 4] * s1 - Q[u + 1] * t0 - Q[u + 4] * t1) * fy + (Q[o + 2] * s0 + Q[o + 5] * s1 - Q[u + 2] * t0 - Q[u + 5] * t1) * fz, sg = was >= 0 ? 1 : -1, pn = hn - dn * sg; if (pn <= 0) continue;
  const de = dx * ex + dy * ey + dz * ez, he = segW[g] + Math.abs(sideV[b] * ex + sideV[b + 1] * ey + sideV[b + 2] * ez) * w + Math.abs(faceV[b] * ex + faceV[b + 1] * ey + faceV[b + 2] * ez) * h, pe = he - Math.abs(de); if (pe <= 0) continue; if (pn > hn * 1.9 && Math.abs(dn) > hn) continue;
  let k = pn; if (pe < pn) { k = pe; const z = de >= 0 ? 1 : -1; fx = ex * z; fy = ey * z; fz = ez * z; } else { fx *= sg; fy *= sg; fz *= sg; } if (k > worst) worst = k; if (k > .02) hitsN++;
  const n1 = g % NS, n2 = q % NS; if (grown) { if (measuring) { if (k > .001) eased.set(id, k); continue; } k -= .004 + (eased.get(id) || 0); if (k <= 0) continue; if (brush.r < .02 && ripple.t > 1.6) k *= .22; const da = ease3(n1, s1), db = ease3(n2, t1), all = da + db; if (all < .004) continue; k = Math.min(k, .07) * soft2 / all; pushAt(i, n1, s1, fx * k * da, fy * k * da, fz * k * da); pushAt(Math.floor(q / NS), n2, t1, -fx * k * db, -fy * k * db, -fz * k * db); continue; } const w0 = give[n1] * s0, w1 = give[n1 + 1] * s1, w2 = give[n2] * t0, w3 = give[n2 + 1] * t1, sum = w0 * s0 + w1 * s1 + w2 * t0 + w3 * t1; if (sum < 1e-5) continue; k = Math.min(k, .09) * soft2 / Math.max(sum, .04); fx *= k; fy *= k; fz *= k;
  P[o] += fx * w0; P[o + 1] += fy * w0; P[o + 2] += fz * w0; P[o + 3] += fx * w1; P[o + 4] += fy * w1; P[o + 5] += fz * w1; P[u] -= fx * w2; P[u + 1] -= fy * w2; P[u + 2] -= fz * w2; P[u + 3] -= fx * w3; P[u + 4] -= fy * w3; P[u + 5] -= fz * w3; } };
/* the pot's rim is a rounded ring: leaves rest on it and hang over it. Below it are the wall, the soil and the desk */
const slack = new Float64Array(M * 2), eased = new Map(); let measuring = false;      // touches that are already there at rest are left in peace
const solids = () => { for (let i = 0; i < COUNT; i++) for (let n = 2; n < NN; n++) for (let half = 0; half < 2; half++) { const o = (i * NN + n) * 3, m = half * .5, x = P[o] * (1 - m) + P[o - 3] * m, y = P[o + 1] * (1 - m) + P[o - 2] * m, z = P[o + 2] * (1 - m) + P[o - 1] * m, rho = Math.hypot(x, z) + 1e-6, r = segH[i * NS + n - 1] + .02; let ro = rho, yy = y; if (yy < SOIL + .02 && rho < 1.6) yy = SOIL + .02; const a = rho - 1.73, b = y - (RIM - .13), d = Math.hypot(a, b), need = .14 + r; if (d < need) { ro += a / (d || 1) * (need - d); yy += (d ? b / d : 1) * (need - d); } else if (y < RIM - .13 && y > 0) { const wall = y > .54 ? lerp(POTR, 1.86, (y - .54) / (RIM - .54)) : lerp(1.58, POTR, y / .54); if (rho > 1.73 && rho < wall + r) ro = wall + r; else if (rho <= 1.73 && rho > 1.6 - r) ro = 1.6 - r; } if (yy < .04 + r) yy = .04 + r; if (ro === rho && yy === y) continue; const sx = x * (ro / rho - 1), sz = z * (ro / rho - 1), sy = yy - y; if (grown) { const e = (i * NN + n) * 2 + half, l = Math.hypot(sx, sy, sz); if (measuring) { slack[e] = l + .004; continue; } if (n > 2 && l > slack[e]) { const g = .45 * (l - slack[e]) / l; pushAt(i, n - 1, 1 - m, sx * g, sy * g, sz * g); } continue; } P[o] += sx; P[o + 1] += sy; P[o + 2] += sz; if (half && n > 2) { P[o - 3] += sx; P[o - 2] += sy; P[o - 1] += sz; } } };
const lengths = () => { for (let i = 0; i < COUNT; i++) { const L = segL[i]; for (let n = 2; n < NN; n++) { const o = (i * NN + n) * 3, x = P[o] - P[o - 3], y = P[o + 1] - P[o - 2], z = P[o + 2] - P[o - 1], k = L / (Math.hypot(x, y, z) || 1); P[o] = P[o - 3] + x * k; P[o + 1] = P[o - 2] + y * k; P[o + 2] = P[o - 1] + z * k; } } };
const spring = (k, stiff = 0) => { for (let i = 0; i < COUNT; i++) { const L = segL[i]; for (let n = 2; n < NN; n++) { const o = (i * NN + n) * 3, h = hold[n] * k, ux = R[o - 3] / L, uy = R[o - 2] / L, uz = R[o - 1] / L; let vx = P[o - 3] - P[o - 6], vy = P[o - 2] - P[o - 5], vz = P[o - 1] - P[o - 4]; const l = 1 / (Math.hypot(vx, vy, vz) || 1); vx *= l; vy *= l; vz *= l;
  /* the resting step is turned the way the piece before it has turned, so a pushed leaf leans as one and its tip is carried along */
  const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx, q = 1 / (1 + Math.max(-.9, ux * vx + uy * vy + uz * vz)), x = R[o], y = R[o + 1], z = R[o + 2], ax = cy * z - cz * y, ay = cz * x - cx * z, az = cx * y - cy * x, gx = x + (ax + (cy * az - cz * ay) * q) * stiff, gy = y + (ay + (cz * ax - cx * az) * q) * stiff, gz = z + (az + (cx * ay - cy * ax) * q) * stiff; P[o] += (P[o - 3] + gx - P[o]) * h; P[o + 1] += (P[o - 2] + gy - P[o + 1]) * h; P[o + 2] += (P[o - 1] + gz - P[o + 2]) * h; } } };
/* grow the plant into place once: start from the drawn pose, let the leaves push each other apart, and keep where they come to rest */
const settle = (rounds = 260) => { const firm = give.slice(); give[0] = .3; give[1] = .34; for (let n = 2; n < NN; n++) give[n] = Math.max(give[n], .36); for (let r = 0; r < rounds; r++) { const late = r / rounds; Q.set(P); spring(.3 * (1 - late), 0); for (let i = 0; i < COUNT; i++) for (let n = 2; n < NS; n++) { const o = (i * NN + n) * 3; for (let k = 0; k < 3; k++) P[o + k] += ((P[o - 3 + k] + P[o + 3 + k]) / 2 - P[o + k] - (R[o + 3 + k] - R[o + k]) / 2) * .06; } if (r % 4 === 0) look(0, 1); frames(); contacts(.5); for (let i = 0; i < COUNT; i++) { const o = i * NN * 3, d = Math.hypot(P[o], P[o + 2]), k = d > 1.36 ? 1.36 / d : 1; P[o] *= k; P[o + 1] = SOIL - .08; P[o + 2] *= k; P[o + 4] = Math.max(P[o + 4], SOIL + segL[i] * .55 - .08); } solids(); lengths(); } give.splice(0, NN, ...firm); Q.set(P); learn(); };
const BAKED = [285,1020,1,380,1186,47,376,1366,13,418,1542,-21,508,1701,-20,620,1845,-40,759,1958,-81,913,2031,-150,1065,2054,-249,81,1020,81,116,1166,11,80,1300,71,75,1451,81,52,1600,90,-9,1736,114,-127,1814,168,-215,1878,273,-284,1857,406,179,1020,-107,176,1127,-117,169,1240,-254,169,1391,-347,192,1547,-430,228,1701,-511,281,1829,-621,343,1891,-775,399,1860,-941,232,1020,81,239,1182,44,236,1327,10,240,1474,-8,255,1621,-10,248,1477,24,259,1336,68,256,1200,127,328,1218,255,24,1020,-26,-36,1170,-48,-39,1323,-16,-56,1476,15,-91,1627,39,-151,1771,42,-248,1895,42,-396,1947,32,-552,1946,26,301,1020,-75,372,1202,-120,402,1370,-186,437,1547,-222,485,1721,-258,554,1878,-323,664,1984,-424,786,2052,-543,916,2026,-671,134,1020,134,172,1211,215,197,1373,219,213,1531,264,200,1683,324,160,1823,401,109,1921,523,52,1979,666,-1,1985,821,-272,1020,70,-300,1247,-90,-383,1416,-113,-409,1601,-149,-423,1787,-192,-443,1965,-255,-443,1840,-399,-489,1976,-525,-521,2040,-701,-116,1020,235,-110,1171,270,-90,1323,272,-52,1468,300,-124,1601,326,-17,1685,395,95,1760,468,234,1806,513,380,1799,555,-357,1020,257,-379,1179,294,-443,1326,330,-521,1458,388,-599,1591,442,-689,1727,461,-801,1844,480,-915,1963,484,-1075,1993,495,-164,1020,86,-172,1207,64,-212,1388,48,-240,1569,24,-212,1699,-105,-218,1884,-104,-244,2067,-116,-253,2153,-280,-302,2035,-414,-174,1020,335,-174,1211,419,-184,1407,437,-177,1598,485,-154,1777,563,-133,1929,687,-122,2055,837,-125,2146,1012,-151,2192,1202,-343,1020,125,-392,1164,123,-397,1299,85,-411,1438,73,-428,1576,55,-473,1706,26,-579,1759,-48,-681,1761,-145,-751,1654,-205,51,1020,-61,194,2617,46,265,2810,48,364,2991,39,495,3148,18,659,3268,-15,848,3336,-57,1049,3344,-102,1242,3286,-144,-32,1020,-291,-135,1188,-261,-179,1365,-260,-203,1538,-207,-223,1617,-44,-297,1748,58,-362,1883,163,-403,2008,289,-457,1973,460,13,1020,-529,-78,1196,-593,-49,1363,-660,-4,1534,-703,-34,1705,-760,-52,1857,-858,-6,1970,-993,31,2054,-1151,89,2096,-1319,112,1020,-312,116,1155,-421,99,1298,-534,125,1419,-400,151,1561,-287,171,1742,-268,226,1908,-216,317,2042,-131,401,2067,30,-74,1020,-373,-52,1245,-349,-24,1439,-335,-57,1633,-324,-118,1819,-305,-216,1985,-263,-364,2108,-222,-511,2133,-350,-674,2138,-461,129,1020,-474,234,1178,-547,265,1327,-548,300,1475,-552,209,1439,-668,326,1474,-758,427,1582,-794,553,1667,-792,654,1773,-834,23,1020,-252,-13,1221,-147,26,1361,-167,29,1507,-152,7,1650,-127,-16,1767,-42,-15,1854,76,-36,1874,220,-143,1802,289,-41,1020,-467,-54,1221,-518,-125,1389,-539,-188,1551,-599,-219,1711,-683,-271,1864,-770,-354,1961,-902,-393,2004,-1076,-400,2003,-1260,392,1020,373,449,1185,400,506,1376,412,584,1559,399,689,1725,374,839,1856,358,1011,1955,345,1196,2016,307,1387,2007,248,137,1020,451,62,1164,476,-5,1306,524,-95,1430,582,-168,1565,639,-262,1694,679,-388,1768,754,-535,1793,823,-679,1820,895,353,1020,186,341,1658,80,389,1851,123,471,2033,161,401,1953,-12,451,1975,-209,388,2038,-392,307,2070,-576,203,2068,-751,349,1020,483,416,1217,574,435,1402,641,459,1574,735,503,1748,818,551,1915,913,629,2009,1068,748,2090,1203,834,2077,1381,129,1020,310,105,1162,307,91,1301,336,62,1441,328,61,1552,238,-15,1672,224,-142,1734,207,-283,1751,193,-417,1765,145,408,1020,294,463,1178,246,541,1326,233,637,1464,237,743,1593,216,858,1690,143,967,1740,25,1039,1800,-114,1139,1846,-241,229,1020,461,220,1200,493,195,1334,573,191,1456,674,163,1584,761,122,1695,866,65,1677,1012,4,1717,1152,-97,1693,1272,-502,1020,47,-587,1225,133,-596,1464,206,-566,1704,269,-566,1951,305,-599,2186,386,-645,2341,577,-719,2468,779,-825,2554,988,-569,1020,13,-542,1271,30,-593,1500,73,-655,1726,118,-769,1901,233,-875,2042,393,-976,2213,526,-1093,2349,683,-1226,2443,857,-640,1020,-22,-730,1240,-11,-798,1462,12,-883,1675,61,-979,1884,101,-1103,2077,148,-1255,2248,197,-1432,2393,243,-1634,2505,279,-664,1020,-100,-669,1192,-122,-685,1350,-98,-734,1503,-82,-774,1656,-54,-852,1792,-20,-957,1912,-41,-1109,1961,-57,-1217,2072,-98,-579,1020,-157,-524,1282,-167,-672,1433,-283,-794,1617,-381,-906,1811,-474,-1045,1979,-579,-1215,2102,-699,-1424,2119,-821,-1606,2122,-979,-517,1020,-202,-472,1298,-317,-433,1571,-296,-486,1842,-322,-505,2068,-481,-501,2245,-694,-482,2369,-941,-434,2413,-1210,-346,2363,-1468,-409,1020,-208,-263,1504,-442,-244,1770,-529,-230,2033,-625,-172,2269,-765,-87,2477,-933,31,2642,-1126,183,2754,-1334,367,2802,-1540,393,1020,-450,425,1289,-551,430,1501,-628,301,1667,-710,206,1863,-772,202,2078,-841,120,2186,-1022,47,2251,-1225,-8,2253,-1444,474,1020,-459,486,1313,-445,486,1555,-539,480,1787,-654,492,1982,-824,516,2114,-1046,557,2233,-1273,617,2271,-1522,696,2220,-1764,551,1020,-419,616,1222,-493,659,1425,-545,674,1627,-610,665,1823,-695,668,2001,-812,754,2148,-941,873,2263,-1075,1006,2340,-1223,575,1020,-353,593,1218,-378,630,1404,-391,684,1585,-411,754,1759,-437,822,1930,-480,928,2076,-538,1080,2160,-615,1241,2213,-700,590,1020,-310,706,1217,-329,778,1423,-333,870,1621,-339,990,1804,-345,1139,1964,-353,1317,2092,-360,1517,2179,-365,1734,2210,-369,560,1020,-242,516,1286,-220,647,1469,-167,842,1568,-91,881,1790,-38,976,1973,68,1118,2104,195,1253,2061,378,1356,1979,569,534,1020,-197,550,1241,-99,527,1457,61,607,1703,140,676,1934,262,726,2149,418,763,2340,606,777,2499,824,755,2619,1065,-4,1020,646,26,1318,756,21,1528,701,33,1744,696,118,1939,741,221,2121,797,343,2282,876,479,2413,982,618,2505,1121,-73,1020,716,-7,1294,950,187,1489,889,312,1730,961,398,1980,1056,553,2191,1160,756,2334,1293,992,2420,1420,1250,2435,1531,-102,1020,731,-172,1263,909,-139,1501,957,-93,1727,1038,-33,1928,1164,4,2114,1318,27,2279,1497,25,2419,1698,-12,2527,1914,-176,1020,732,-161,1192,743,-177,1357,779,-222,1512,831,-222,1667,898,-220,1823,965,-209,1969,1051,-179,2083,1173,-131,1986,1304,-265,1020,705,-343,1286,738,-413,1482,848,-438,1695,947,-514,1907,1018,-610,2110,1087,-733,2298,1158,-888,2463,1225,-1073,2600,1276,-275,1020,625,-264,1280,633,-370,1483,672,-540,1613,762,-628,1824,805,-804,1958,876,-1012,2001,971,-1208,1925,1071,-1404,1881,1187,-259,1020,550,-333,1266,508,-379,1517,483,-478,1749,440,-640,1944,472,-772,2157,422,-971,2285,325,-1188,2360,213,-1412,2365,89,-433,1020,-507,-545,1257,-451,-602,1519,-466,-682,1746,-346,-803,1974,-277,-954,2175,-181,-1124,2348,-67,-1312,2485,66,-1514,2578,217,-434,1020,-557,-393,1338,-516,-496,1589,-553,-651,1813,-563,-808,2038,-554,-1013,2213,-509,-1252,2307,-415,-1490,2310,-280,-1690,2212,-121,-406,1020,-639,-647,1211,-821,-719,1419,-874,-659,1637,-863,-747,1826,-951,-890,1940,-1085,-1034,2051,-1221,-1172,2081,-1398,-1274,2056,-1599,-357,1020,-669,-389,1184,-674,-492,1281,-733,-615,1338,-803,-518,1450,-765,-476,1597,-775,-439,1743,-801,-460,1880,-865,-527,1998,-936,-274,1020,-722,-220,1265,-758,-222,1491,-806,-223,1710,-880,-215,1917,-982,-224,2118,-1096,-249,2301,-1234,-303,2461,-1392,-399,2587,-1560,-240,1020,-715,-224,1254,-834,-212,1498,-900,-193,1737,-983,-173,1967,-1089,-134,2163,-1245,-105,2323,-1440,-93,2430,-1669,-110,2473,-1919,-181,1020,-676,-75,1260,-740,-34,1500,-845,87,1725,-912,176,1966,-972,317,2183,-1031,517,2339,-1105,754,2434,-1176,1013,2467,-1218,703,1020,120,727,1204,113,727,1448,-13,667,1687,-132,753,1917,-254,825,2142,-394,909,2343,-560,1004,2521,-746,1110,2667,-952,802,1020,163,904,1241,109,974,1459,84,1079,1664,67,1129,1879,-1,1231,2053,-113,1357,2191,-249,1488,2272,-419,1605,2290,-618,805,1020,236,928,1251,295,1039,1467,345,1211,1642,384,1357,1842,382,1552,1996,377,1772,2110,384,2010,2174,405,2256,2173,439,759,1020,270,779,1166,256,804,1306,257,843,1442,271,898,1571,297,973,1687,332,1075,1775,378,1210,1819,366,1314,1731,324,723,1020,350,758,1241,440,808,1465,478,830,1683,555,884,1897,626,949,2101,717,1028,2289,828,1121,2457,959,1229,2597,1109,678,1020,369,719,1372,404,773,1621,440,793,1859,536,799,2083,664,800,2279,831,789,2433,1037,759,2533,1272,704,2565,1522,632,1020,349,570,1267,496,631,1511,583,612,1769,643,560,1986,788,494,2182,954,408,2350,1142,293,2484,1341,146,2575,1543,-668,1020,448,-538,1287,527,-542,1560,584,-529,1832,647,-536,2070,792,-561,2283,971,-614,2458,1182,-705,2580,1416,-843,2636,1652,-724,1020,420,-644,1273,448,-709,1484,544,-765,1689,656,-822,1857,819,-876,1961,1030,-914,1991,1265,-926,1975,1505,-907,1946,1743,-782,1020,394,-902,1196,409,-831,1458,375,-901,1703,475,-982,1927,609,-1066,2140,759,-1145,2324,946,-1205,2479,1164,-1235,2588,1413,-785,1020,339,-797,1185,348,-719,1313,306,-856,1341,375,-968,1440,422,-1057,1566,441,-1148,1690,466,-1264,1787,505,-1408,1811,561,-865,1020,261,-990,1285,218,-1130,1530,245,-1216,1799,262,-1372,2035,272,-1556,2250,295,-1712,2482,340,-1955,2613,404,-2209,2693,501,-783,1020,226,-866,1271,172,-948,1490,113,-1082,1675,33,-1212,1863,-44,-1335,2045,-144,-1472,2150,-313,-1596,2185,-517,-1693,2127,-731,-762,1020,143,-883,1202,65,-935,1414,-35,-914,1632,-132,-900,1840,-250,-985,2015,-390,-1070,2147,-570,-1153,2239,-775,-1231,2278,-999,206,1020,-827,123,1199,-935,39,1409,-1007,-48,1618,-1079,-149,1808,-1179,-280,1994,-1247,-445,2150,-1316,-642,2269,-1376,-866,2312,-1440,268,1020,-861,267,1260,-1000,191,1510,-1042,154,1759,-1120,87,1983,-1242,-24,2118,-1440,-163,2187,-1653,-324,2173,-1862,-493,2066,-2034,310,1020,-841,213,1229,-846,202,1490,-916,237,1743,-1006,232,1983,-1129,190,2204,-1279,120,2397,-1454,23,2551,-1655,-106,2654,-1869,415,1020,-845,452,1154,-893,489,1279,-943,526,1404,-991,560,1534,-1028,606,1660,-1065,673,1774,-1109,748,1874,-1170,844,1958,-1226,421,1020,-764,399,1230,-835,391,1440,-950,479,1662,-962,609,1855,-1019,779,2011,-1083,972,2128,-1165,1175,2225,-1247,1399,2263,-1323,461,1020,-722,617,1224,-746,731,1442,-790,855,1652,-837,1009,1846,-865,1141,2056,-880,1332,2214,-906,1570,2278,-942,1816,2270,-979,436,1020,-686,581,1328,-722,670,1560,-759,773,1783,-812,840,2025,-811,914,2262,-844,1101,2423,-889,1331,2495,-959,1554,2517,-1071,355,1020,781,493,1235,788,620,1456,795,766,1664,806,919,1866,821,1091,2052,845,1285,2212,883,1499,2339,937,1725,2426,1013,368,1020,822,400,1276,800,493,1499,840,612,1705,899,759,1892,958,894,2076,1048,1053,2217,1170,1220,2304,1326,1377,2325,1513,324,1020,886,394,1251,1015,419,1509,1096,518,1756,1151,610,1999,1233,666,2214,1389,727,2411,1566,773,2584,1771,794,2728,2001,276,1020,936,304,1214,919,320,1381,953,330,1543,1007,342,1698,1077,360,1850,1154,395,1977,1263,444,2076,1393,509,2140,1538,200,1020,899,140,1201,1085,92,1363,1283,137,1620,1297,146,1846,1428,115,2040,1601,108,2205,1803,132,2330,2031,191,2402,2275,185,1020,873,149,1234,1029,126,1501,1067,46,1570,1315,-29,1816,1398,-105,2063,1476,-252,2263,1583,-466,2335,1732,-688,2247,1859,111,1020,905,-46,1301,1107,-145,1543,1152,-243,1788,1185,-305,2024,1290,-425,2227,1413,-578,2320,1609,-725,2349,1828,-894,2293,2025,-824,1020,-353,-817,1319,-346,-959,1559,-293,-1086,1808,-248,-1136,2076,-170,-1281,2299,-72,-1457,2487,47,-1667,2623,180,-1903,2696,320,-831,1020,-391,-921,1249,-301,-1013,1480,-258,-1136,1695,-214,-1309,1876,-180,-1502,2016,-99,-1719,2103,-3,-1947,2113,104,-2163,2041,213,-882,1020,-433,-1013,1263,-478,-1078,1527,-456,-1156,1788,-444,-1260,2039,-463,-1410,2265,-492,-1587,2468,-535,-1790,2639,-600,-2011,2771,-691,-865,1020,-512,-908,1233,-457,-917,1414,-492,-964,1586,-534,-1058,1718,-622,-1174,1853,-669,-1321,1954,-712,-1489,2027,-733,-1671,2050,-729,-797,1020,-522,-888,1222,-651,-931,1441,-722,-950,1658,-811,-1030,1860,-901,-1101,2055,-1011,-1157,2216,-1173,-1215,2288,-1389,-1244,2313,-1621,-762,1020,-563,-748,1290,-605,-785,1544,-654,-833,1791,-730,-883,2017,-853,-898,2154,-1076,-918,2255,-1317,-923,2251,-1580,-900,2068,-1765,-744,1020,-614,-822,1367,-997,-741,1567,-1088,-704,1783,-1170,-707,1992,-1276,-707,2182,-1413,-712,2333,-1592,-748,2409,-1810,-876,2398,-2006,881,1020,-321,871,1297,-582,870,1566,-615,908,1835,-627,993,2063,-747,1094,2247,-919,1167,2418,-1117,1264,2555,-1331,1387,2650,-1553,907,1020,-296,918,1236,-346,960,1438,-420,1048,1627,-485,1109,1816,-576,1208,1963,-705,1329,2095,-830,1486,2083,-981,1599,1902,-1030,975,1020,-293,1054,1226,-365,1181,1412,-416,1330,1574,-482,1403,1749,-614,1488,1883,-780,1545,1971,-986,1652,2017,-1185,1700,1943,-1398,1007,1020,-222,1004,1191,-232,1034,1356,-238,1061,1521,-248,1122,1676,-265,1200,1821,-293,1295,1952,-337,1404,2063,-399,1516,2157,-481,1020,1020,-146,1113,1236,-124,1216,1442,-99,1323,1645,-73,1444,1840,-45,1570,2031,-11,1740,2183,25,1937,2303,50,2154,2379,68,946,1020,-129,978,1269,-69,1099,1484,-59,1212,1704,-67,1319,1904,31,1444,2077,155,1592,2207,305,1753,2270,482,1907,2252,674,929,1020,-89,1023,1268,36,1180,1476,158,1187,1757,216,1246,1993,368,1394,2205,492,1553,2342,688,1733,2428,894,1930,2451,1102,-468,1020,852,-375,1191,1031,-375,1400,1107,-384,1605,1192,-375,1796,1306,-335,1968,1442,-308,2129,1593,-278,2294,1739,-277,2457,1891,-453,1020,850,-408,1243,957,-449,1476,1031,-479,1698,1134,-500,1909,1260,-510,2104,1411,-450,2206,1628,-392,2324,1837,-292,2441,2031,-557,1020,851,-655,1273,1000,-561,1434,870,-642,1625,965,-669,1826,1066,-703,2028,1166,-733,2218,1286,-758,2393,1430,-778,2544,1598,-529,1020,784,-448,1326,619,-540,1358,761,-639,1299,889,-697,1437,975,-734,1591,1043,-762,1746,1112,-790,1893,1199,-812,2027,1304,-675,1020,777,-812,1176,826,-868,1447,873,-980,1691,957,-1110,1924,1045,-1230,2170,1108,-1415,2372,1171,-1647,2521,1227,-1906,2622,1265,-646,1020,755,-757,1367,769,-817,1581,791,-937,1767,822,-1084,1932,855,-1248,2066,925,-1427,2130,1043,-1624,2178,1136,-1811,2157,1257,-624,1020,705,-758,1231,598,-879,1438,615,-975,1658,623,-1097,1863,587,-1207,2063,512,-1367,2213,413,-1536,2337,295,-1697,2485,196,-237,1020,-951,-348,1288,-914,-404,1559,-959,-486,1821,-1016,-644,2052,-1003,-825,2265,-986,-1051,2430,-975,-1304,2546,-948,-1575,2603,-902,-231,1020,-1031,-353,1245,-1061,-419,1467,-1128,-466,1686,-1218,-525,1889,-1334,-614,2069,-1468,-767,2183,-1616,-887,2278,-1802,-1009,2297,-2010,-189,1020,-1069,-232,1247,-1233,-266,1512,-1306,-275,1788,-1329,-360,2001,-1484,-447,2211,-1642,-546,2400,-1819,-658,2560,-2016,-783,2684,-2230,-155,1020,-1088,-188,1225,-1132,-182,1415,-1140,-172,1604,-1126,-246,1604,-1300,-327,1645,-1466,-404,1779,-1576,-497,1883,-1705,-610,1956,-1839,-73,1020,-1078,-13,1228,-1199,25,1438,-1277,28,1641,-1377,30,1832,-1500,83,2016,-1622,103,2169,-1788,113,2292,-1978,112,2376,-2189,-46,1020,-1056,97,1397,-1131,105,1630,-1204,127,1847,-1316,243,2004,-1462,348,2129,-1644,494,2218,-1819,638,2327,-1984,802,2382,-2157,-4,1020,-982,143,1208,-1122,289,1448,-1191,414,1708,-1214,576,1947,-1231,780,2147,-1276,1024,2302,-1285,1295,2400,-1261,1573,2442,-1191,870,1020,580,901,1245,561,971,1461,561,1039,1677,559,1090,1898,562,1166,2110,540,1275,2307,511,1448,2440,449,1640,2545,390,896,1020,618,1003,1282,576,1095,1550,557,1226,1800,529,1421,1998,469,1652,2159,434,1911,2250,363,2175,2243,258,2405,2133,133,863,1020,666,976,1259,725,1071,1501,770,1183,1735,819,1333,1952,844,1531,2125,870,1758,2258,881,2009,2341,869,2269,2363,827,821,1020,708,834,1212,712,874,1387,754,921,1558,801,980,1724,857,1052,1881,921,1141,2026,992,1246,2155,1069,1371,2266,1148,803,1020,738,870,1236,846,928,1460,919,975,1674,1024,1032,1870,1157,1098,2038,1320,1169,2166,1515,1238,2242,1735,1299,2255,1971,754,1020,773,727,1232,935,779,1459,1039,790,1682,1161,796,1880,1320,806,2032,1524,820,2130,1759,831,2107,2012,846,2044,2258,706,1020,733,629,1286,885,610,1505,1049,592,1692,1248,511,1919,1379,445,2103,1572,376,2232,1803,310,2312,2057,250,2331,2324,-1044,1020,176,-1099,1177,300,-1161,1415,428,-1229,1647,563,-1273,1894,680,-1348,2123,817,-1479,2279,1005,-1606,2378,1230,-1756,2428,1457,-1114,1020,126,-1501,1152,383,-1489,1392,377,-1446,1628,360,-1526,1847,418,-1713,1963,514,-1918,2051,603,-2146,2067,678,-2373,2003,725,-1095,1020,98,-1455,1174,321,-1438,1438,312,-1379,1695,295,-1484,1926,371,-1620,2128,475,-1765,2310,601,-1916,2464,754,-2069,2580,936,-1120,1020,62,-1138,1187,54,-1183,1340,68,-1240,1488,87,-1308,1629,112,-1403,1758,128,-1555,1781,168,-1710,1779,207,-1863,1779,253,-1161,1020,9,-1261,1241,-7,-1362,1462,-24,-1477,1675,-45,-1608,1879,-51,-1774,2052,-90,-1966,2195,-131,-2181,2301,-176,-2411,2361,-225,-1108,1020,-33,-1173,1302,-90,-1271,1556,-122,-1391,1787,-210,-1535,1997,-311,-1704,2175,-435,-1888,2313,-583,-2089,2389,-754,-2291,2391,-940,-1043,1020,-66,-1040,1270,-175,-1166,1472,-274,-1266,1684,-382,-1329,1899,-511,-1370,2100,-667,-1394,2301,-828,-1444,2426,-1048,-1487,2508,-1289,693,1020,-873,657,1259,-967,631,1464,-1130,634,1695,-1256,598,1915,-1396,532,2131,-1531,432,2293,-1712,306,2342,-1939,159,2322,-2156,748,1020,-882,793,1220,-1088,821,1459,-1215,856,1696,-1344,912,1690,-1610,963,1811,-1848,1029,1842,-2110,1107,1776,-2362,1185,1614,-2566,794,1020,-871,821,1355,-1076,833,1635,-1153,902,1893,-1269,1001,2122,-1418,1136,2312,-1593,1311,2444,-1784,1523,2505,-1974,1760,2481,-2142,811,1020,-833,827,1206,-843,890,1363,-901,983,1498,-975,1045,1643,-1060,1128,1766,-1160,1230,1860,-1274,1348,1916,-1397,1480,1914,-1519,852,1020,-802,931,1229,-914,1041,1401,-1019,1188,1549,-1117,1330,1704,-1211,1464,1868,-1299,1617,2006,-1402,1791,2102,-1517,1977,2153,-1643,902,1020,-745,1089,1413,-823,1154,1692,-836,1307,1934,-864,1532,2110,-846,1765,2277,-822,2037,2364,-793,2307,2290,-730,2578,2245,-647,848,1020,-691,904,1208,-703,1015,1404,-641,1138,1601,-623,1271,1786,-569,1433,1953,-563,1621,2093,-572,1828,2194,-609,2055,2208,-662,57,1020,1147,220,1223,1216,264,1475,1278,372,1699,1363,492,1865,1527,631,2020,1687,816,2037,1874,989,2066,2069,1144,2030,2278,-1,1020,1121,88,1310,1671,179,1491,1810,277,1670,1947,390,1825,2100,517,1948,2270,625,2025,2476,728,2035,2699,815,1972,2919,4,1020,1207,214,1156,1522,202,1387,1596,196,1591,1729,243,1779,1876,297,1927,2061,360,2032,2271,471,2075,2484,599,2046,2688,-72,1020,1196,-80,1153,1263,-71,1233,1430,-80,1379,1545,-87,1525,1662,-84,1657,1793,-68,1762,1946,-26,1816,2119,43,1804,2291,-140,1020,1280,-128,2500,1708,-167,2714,1891,-205,2903,2101,-239,3061,2334,-265,3184,2589,-272,3263,2862,-252,3291,3144,-199,3263,3422,-129,1020,1106,-201,1360,1155,-298,1530,1309,-413,1679,1472,-590,1818,1578,-725,1999,1682,-903,2121,1806,-1108,2169,1939,-1319,2137,2066,-174,1020,1134,-249,1219,1180,-347,1403,1274,-507,1544,1359,-652,1713,1413,-533,1908,1410,-641,2083,1511,-757,2257,1606,-872,2398,1743,-823,1020,-817,-1089,1146,-797,-1177,1358,-776,-1167,1581,-726,-1241,1780,-636,-1421,1913,-587,-1619,2006,-517,-1825,2048,-426,-2026,2031,-315,-822,1020,-855,-1026,1178,-926,-1157,1430,-967,-1327,1660,-976,-1511,1880,-982,-1727,2069,-974,-1978,2203,-941,-2257,2227,-878,-2517,2154,-782,-890,1020,-914,-1050,1485,-934,-1119,1755,-1010,-1218,2008,-1105,-1353,2236,-1219,-1527,2459,-1277,-1757,2628,-1317,-2020,2745,-1332,-2303,2798,-1308,-776,1020,-934,-822,1142,-1057,-902,1248,-1173,-973,1382,-1264,-975,1555,-1232,-1015,1704,-1319,-1058,1837,-1427,-1098,1947,-1559,-1128,2027,-1713,-732,1020,-921,-795,1225,-1053,-917,1389,-1201,-934,1637,-1154,-967,1831,-1312,-1023,2029,-1458,-1110,2207,-1614,-1222,2371,-1771,-1366,2491,-1940,-674,1020,-956,-588,1319,-1044,-615,1573,-1170,-649,1806,-1331,-684,2013,-1524,-711,2163,-1765,-763,2246,-2033,-836,2239,-2308,-924,2133,-2558,-664,1020,-981,-643,1273,-1088,-622,1514,-1220,-599,1738,-1377,-578,1937,-1565,-558,2150,-1739,-548,2333,-1944,-551,2470,-2183,-574,2557,-2443,1164,1020,64,1255,1214,-91,1370,1386,-245,1414,1637,-286,1537,1816,-426,1686,1958,-582,1846,2048,-763,2013,2078,-957,2185,2036,-1145,1201,1020,75,1232,1271,-54,1415,1459,-133,1520,1711,-109,1651,1925,-220,1817,2103,-347,2010,2236,-489,2196,2354,-654,2346,2366,-883,1236,1020,92,1370,1277,58,1396,1539,87,1515,1775,58,1657,1986,-16,1810,2180,-113,1983,2337,-239,2161,2444,-403,2328,2492,-603,1250,1020,174,1342,1174,217,1418,1318,263,1505,1462,272,1604,1599,269,1727,1715,260,1870,1802,238,2026,1851,194,2180,1857,126,1203,1020,203,1276,1244,216,1367,1447,286,1474,1633,376,1607,1809,451,1762,1952,550,1932,2053,673,2108,2100,817,2279,2085,975,1175,1020,250,1274,1244,418,1407,1462,553,1537,1683,688,1650,1901,840,1755,2078,1044,1854,2202,1286,1946,2212,1560,2003,2137,1833,1146,1020,240,1148,1237,324,1244,1396,442,1307,1564,568,1375,1734,691,1443,1848,865,1537,1945,1039,1628,1983,1235,1722,1960,1433,-917,1020,793,-881,1202,983,-915,1465,1084,-909,1729,1189,-902,1951,1365,-880,2192,1514,-885,2301,1776,-879,2372,2050,-881,2368,2334,-952,1020,751,-1040,1244,940,-1112,1468,1072,-1214,1664,1227,-1306,1820,1427,-1389,1925,1660,-1480,1957,1913,-1569,1903,2161,-1644,1753,2373,-1056,1020,776,-1162,1202,853,-1248,1388,940,-1336,1568,1038,-1435,1742,1136,-1556,1903,1232,-1694,2048,1330,-1854,2172,1424,-2036,2269,1510,-1027,1020,702,-1108,1188,786,-1168,1333,812,-1243,1469,845,-1337,1591,884,-1453,1688,933,-1574,1755,1012,-1704,1781,1100,-1833,1762,1191,-1094,1020,635,-1119,1302,682,-1208,1551,733,-1337,1785,768,-1482,2010,803,-1612,2241,852,-1762,2452,929,-1922,2636,1043,-2083,2789,1197,-1056,1020,636,-1213,1203,623,-1395,1342,613,-1572,1486,600,-1759,1617,581,-1962,1719,555,-2184,1761,521,-2408,1735,481,-2609,1634,439,-1033,1020,608,-1139,1295,519,-1359,1475,586,-1580,1665,599,-1784,1861,524,-1999,2041,441,-2242,2177,351,-2508,2256,260,-2786,2268,173,175,1020,-1204,61,1231,-1320,-6,1430,-1492,-117,1647,-1613,-255,1855,-1719,-417,2048,-1821,-602,2213,-1932,-811,2349,-2039,-1046,2447,-2134,203,1020,-1223,152,1279,-1305,118,1487,-1438,60,1683,-1582,-31,1860,-1733,-143,2030,-1878,-285,2145,-2048,-451,2199,-2227,-631,2181,-2400,253,1020,-1269,241,1188,-1437,239,1388,-1562,238,1571,-1710,236,1727,-1886,233,1846,-2090,230,1915,-2315,226,1923,-2550,221,1862,-2778,284,1020,-1280,316,1196,-1361,332,1360,-1442,353,1517,-1535,381,1660,-1646,417,1793,-1768,465,1903,-1907,526,1983,-2060,602,2029,-2221,313,1020,-1247,324,1302,-1311,370,1545,-1424,449,1773,-1547,550,1981,-1690,678,2158,-1851,839,2297,-2019,1029,2395,-2186,1250,2435,-2338,367,1020,-1207,442,1248,-1213,512,1453,-1290,588,1641,-1396,692,1819,-1496,835,1964,-1602,1006,2049,-1730,1198,2046,-1855,1384,1958,-1956,380,1020,-1196,501,1224,-1252,586,1422,-1354,681,1603,-1476,799,1794,-1557,989,1927,-1611,1193,2027,-1685,1395,2089,-1794,1602,2095,-1913,691,1020,1045,858,1201,1055,999,1398,1074,1156,1583,1091,1340,1742,1105,1550,1865,1110,1778,1946,1099,2018,1974,1068,2253,1938,1015,710,1020,1073,820,1292,1107,980,1537,1133,1164,1761,1183,1385,1949,1231,1646,2080,1265,1933,2145,1277,2226,2170,1259,2509,2110,1205,714,1020,1137,826,1216,1224,895,1428,1311,985,1635,1387,1096,1832,1468,1227,2012,1554,1383,2169,1644,1564,2299,1733,1768,2393,1813,671,1020,1138,677,1243,1108,723,1418,1160,792,1578,1233,846,1734,1322,921,1873,1425,1014,1996,1534,1127,2084,1656,1256,2128,1787,631,1020,1177,656,1248,1308,706,1464,1450,765,1665,1608,829,1878,1749,822,2110,1871,859,2326,2017,906,2474,2229,955,2594,2458,582,1020,1138,566,1295,1265,596,1535,1407,606,1750,1586,584,1902,1820,552,2064,2046,494,2160,2303,399,2170,2566,279,2089,2806,531,1020,1137,397,1262,1260,373,1466,1449,326,1693,1605,254,1915,1758,178,2117,1935,105,2297,2136,39,2449,2361,-14,2567,2609,-1231,1020,-298,-1323,1203,-207,-1429,1387,-139,-1544,1562,-61,-1648,1736,32,-1779,1882,139,-1942,1975,260,-2124,2018,382,-2316,2005,496,-1260,1020,-340,-1319,1307,-277,-1445,1560,-268,-1611,1788,-270,-1809,1988,-251,-2045,2143,-246,-2313,2230,-267,-2590,2233,-319,-2845,2144,-403,-1313,1020,-355,-1469,1270,-348,-1635,1510,-339,-1829,1726,-330,-2057,1908,-324,-2317,2040,-323,-2600,2106,-332,-2891,2096,-351,-3165,2005,-383,-1282,1020,-396,-1328,1223,-436,-1403,1407,-459,-1493,1585,-481,-1600,1753,-496,-1728,1906,-510,-1878,2038,-520,-2048,2144,-522,-2234,2217,-513,-1260,1020,-434,-1404,1236,-516,-1520,1463,-589,-1648,1681,-671,-1793,1882,-766,-1956,2061,-877,-2133,2212,-1004,-2304,2362,-1143,-2483,2479,-1300,-1224,1020,-475,-1270,1250,-579,-1366,1452,-686,-1470,1644,-804,-1586,1808,-950,-1695,1952,-1120,-1823,2037,-1315,-1960,2047,-1521,-2094,1976,-1717,-1183,1020,-490,-1183,1283,-551,-1283,1510,-644,-1341,1739,-767,-1365,1975,-884,-1471,2167,-1034,-1574,2311,-1231,-1691,2407,-1449,-1839,2444,-1666,1144,1020,-621,1165,1249,-758,1263,1487,-877,1314,1736,-1003,1343,1971,-1160,1366,2190,-1339,1377,2390,-1540,1367,2566,-1763,1329,2710,-2004,1197,1020,-645,1297,1202,-799,1379,1398,-919,1482,1574,-1054,1611,1712,-1207,1770,1798,-1371,1954,1817,-1531,2148,1757,-1666,2324,1618,-1760,1223,1020,-594,1322,1222,-685,1416,1431,-726,1513,1639,-768,1623,1841,-799,1640,2069,-751,1801,2168,-887,1993,2259,-983,2204,2306,-1068,1216,1020,-565,1273,1224,-610,1322,1406,-650,1402,1581,-662,1507,1742,-670,1625,1894,-663,1764,1918,-794,1909,1971,-909,2061,1978,-1027,1241,1020,-533,1431,1217,-545,1577,1432,-562,1724,1645,-583,1893,1840,-610,2087,2009,-648,2303,2145,-698,2533,2246,-764,2770,2315,-846,1246,1020,-471,1472,1410,-510,1624,1655,-496,1791,1886,-447,1990,2084,-376,2216,2232,-272,2453,2316,-129,2678,2321,52,2864,2239,258,1257,1020,-438,1320,1235,-333,1491,1388,-337,1604,1581,-289,1729,1760,-218,1873,1914,-127,2040,2029,-20,2225,2095,99,2416,2103,224,-428,1020,1258,-355,1180,1318,-321,1361,1445,-271,1544,1565,-227,1728,1685,-182,1899,1822,-144,2050,1984,-124,2173,2170,-128,2262,2376,-455,1020,1277,-407,1184,1431,-368,1364,1560,-316,1525,1708,-242,1649,1880,-139,1720,2067,-9,1747,2248,143,1705,2408,297,1589,2524,-470,1020,1276,-538,1277,1441,-533,1490,1585,-530,1698,1735,-539,1918,1867,-566,2111,2033,-615,2270,2229,-693,2386,2444,-803,2449,2667,-512,1020,1260,-528,1192,1301,-555,1323,1357,-594,1438,1435,-645,1532,1534,-711,1615,1633,-772,1674,1751,-846,1693,1874,-930,1669,1991,-587,1020,1227,-718,1295,1319,-829,1543,1429,-945,1796,1521,-1084,2034,1623,-1248,2253,1728,-1445,2447,1827,-1678,2605,1909,-1943,2721,1961,-591,1020,1225,-722,1226,1372,-838,1437,1469,-976,1622,1587,-1139,1765,1730,-1320,1848,1895,-1508,1854,2075,-1681,1779,2252,-1821,1624,2407,-634,1020,1203,-817,1271,1186,-952,1512,1261,-1072,1756,1350,-1251,1968,1421,-1448,2148,1522,-1659,2290,1655,-1870,2382,1824,-2067,2415,2029]; if (BAKED) { for (let i = 0; i < M * 3; i++) P[i] = BAKED[i] / 1000; Q.set(P); learn(); } else settle();
BASE.set(P); grown = true; look(0, 1); frames(); measuring = true; solids(); contacts(1); measuring = false;
/* ── draw: a smooth ribbon through each chain ── */
const shapeUp = () => { let j = 0; for (let i = 0; i < COUNT; i++) { const b = blades[i], base = i * NN * 3; let ex = -b.dz, ey = 0, ez = b.dx; for (let s = 0; s < ROW; s++) { const t = s / SEG, n = Math.min(s >> 1, NS - 1), u = s === SEG ? 1 : (s & 1) * .5, o1 = base + n * 3, o0 = n ? o1 - 3 : o1, o2 = o1 + 3, o3 = n < NS - 1 ? o2 + 3 : o2; let x, y, z, tx, ty, tz;
    if (u === 0) { x = P[o1]; y = P[o1 + 1]; z = P[o1 + 2]; tx = P[o2] - P[o0]; ty = P[o2 + 1] - P[o0 + 1]; tz = P[o2 + 2] - P[o0 + 2]; } else if (u === 1) { x = P[o2]; y = P[o2 + 1]; z = P[o2 + 2]; tx = x - P[o1]; ty = y - P[o1 + 1]; tz = z - P[o1 + 2]; } else { x = (P[o1] + P[o2]) * .5625 - (P[o0] + P[o3]) * .0625; y = (P[o1 + 1] + P[o2 + 1]) * .5625 - (P[o0 + 1] + P[o3 + 1]) * .0625; z = (P[o1 + 2] + P[o2 + 2]) * .5625 - (P[o0 + 2] + P[o3 + 2]) * .0625; tx = P[o2] - P[o1]; ty = P[o2 + 1] - P[o1 + 1]; tz = P[o2 + 2] - P[o1 + 2]; }
    let l = 1 / Math.hypot(tx, ty, tz); tx *= l; ty *= l; tz *= l; const d = ex * tx + ey * ty + ez * tz; let ax = ex - d * tx, ay = ey - d * ty, az = ez - d * tz; l = 1 / Math.hypot(ax, ay, az); ax *= l; ay *= l; az *= l; ex = ax; ey = ay; ez = az; let nx = ay * tz - az * ty, ny = az * tx - ax * tz, nz = ax * ty - ay * tx; const tw = b.twist * (.4 + t), c = Math.cos(tw), q = Math.sin(tw), ux = ax * c + nx * q, uy = ay * c + ny * q, uz = az * c + nz * q; nx = nx * c - ax * q; ny = ny * c - ay * q; nz = nz * c - az * q;
    const w = b.w * WIDTH[s], k = w * b.keel; for (let q2 = 0; q2 < COLS; q2++) { const e = EDGE[q2], up = (e ? .5 : -.5) * k; pos[j] = x + ux * w * e + nx * up; pos[j + 1] = y + uy * w * e + ny * up; pos[j + 2] = z + uz * w * e + nz * up; const g = -HALF[q2] * b.keel; let px = nx + ux * g, py = ny + uy * g + .3, pz = nz + uz * g; l = 1 / Math.hypot(px, py, pz); nor[j] = px * l; nor[j + 1] = py * l; nor[j + 2] = pz * l; j += 3; } } }
  bladeGeo.attributes.position.needsUpdate = bladeGeo.attributes.normal.needsUpdate = true; };
const WIDTH = Array.from({ length: ROW }, (_, s) => wide(s / SEG));
/* triangles must face the way the normals do, or the two-sided shading flips them */
shapeUp(); for (let i = 0; i < COUNT; i++) { const o = (i * ROW + 5) * COLS, g = n => V(pos[n * 3], pos[n * 3 + 1], pos[n * 3 + 2]), a = g(o), n = g(o + 1).sub(a).cross(g(o + COLS).sub(a)); if (n.dot(V(nor[(o + 1) * 3], nor[(o + 1) * 3 + 1], nor[(o + 1) * 3 + 2])) < 0) { const f = i * SEG * 12; for (let k = f; k < f + SEG * 12; k += 3) { const t = index[k + 1]; index[k + 1] = index[k + 2]; index[k + 2] = t; } } } bladeGeo.setIndex(index);
/* ── breeze, a fingertip, and rustling: each only pushes leaves, and the leaves then push each other ── */
/* how it answers a touch. The pot is about 15 cm wide, so 1 unit is 3.5 cm and a fingertip is about .24. A leaf gives a little, slides off, sways back once or twice and stops */
const TOUCH = { finger: .36, give: .46, speed: .03, tap: .075, reach: 1.3, spring: .022, drag: .915, turn: .00016 };
const rustle = (x, z) => { ripple.x = x; ripple.z = z; ripple.t = 0; }, STEP = 1 / 60;
let calm = 0; const step = () => { clock2 += STEP; calm = brush.on || brush.r > .02 || ripple.t < 1.6 || Math.abs(turnBy) > .00006 ? 0 : calm + 1; if (calm > 120 && calm % 2) return; const before = ripple.t; ripple.t += STEP; const air = still ? 0 : 1, gust = air * (.6 + .4 * Math.sin(clock2 * .37)); brush.r = damp(brush.r, brush.on ? TOUCH.finger : 0, 9, STEP); brush.cy = damp(brush.cy, brush.y, 5, STEP); { const dx = brush.x - brush.cx, dz = brush.z - brush.cz, k = Math.min(1, .07 / (Math.hypot(dx, dz) + 1e-6)); brush.cx += dx * k; brush.cz += dz * k; }
  Q.set(P); for (let i = 0; i < COUNT; i++) { const b = blades[i], k = i * 3, tip = (i * NN + NN - 2) * 3, x = P[tip], z = P[tip + 2], push = [(Math.sin(clock2 * .9 + b.x * .8 + b.z * .4) * .00062 + Math.sin(clock2 * 1.9 + b.ph) * .00012) * gust - z * turnBy, 0, Math.cos(clock2 * .7 + b.z * .9) * .00035 * gust + x * turnBy];
    if (ripple.t < 1) { const dx = x - ripple.x, dz = z - ripple.z, d = Math.hypot(dx, dz), a = d / 9; if (before <= a && ripple.t > a) { const g = TOUCH.tap * Math.exp(-d * TOUCH.reach) / (d + .3); push[0] += dx * g; push[1] -= d * g * .35; push[2] += dz * g; } }
    for (let c = 0; c < 3; c++) { const a = A[k + c], v = B[k + c], was = a - A0[k + c]; A[k + c] = clamp(a + (a - A0[k + c]) * TOUCH.drag - a * TOUCH.spring + push[c], -.7, .7); B[k + c] = clamp(v + (v - B0[k + c]) * .92 - v * .028 - (A[k + c] - a - was) * .55, -.6, .6);      // the tip is late: it lags as the leaf starts to move and swings on as it stops
      A0[k + c] = a; B0[k + c] = v; }
    for (let n = 1; n < NN; n++) { const o = (i * NN + n) * 3, f = F1[n] - F1[n - 1], g = F2[n] - F2[n - 1], L = segL[i], x0 = R[o], y0 = R[o + 1], z0 = R[o + 2]; let dx = A[k] * f + B[k] * g, dy = A[k + 1] * f + B[k + 1] * g, dz = A[k + 2] * f + B[k + 2] * g; const al = (dx * x0 + dy * y0 + dz * z0) / (L * L); dx += x0 - al * x0; dy += y0 - al * y0; dz += z0 - al * z0; const l = L / Math.hypot(dx, dy, dz); P[o] = P[o - 3] + dx * l; P[o + 1] = P[o - 2] + dy * l; P[o + 2] = P[o - 1] + dz * l; } }      // only the part of a push that is across the leaf bends it, so it can never fold back on itself
  if (brush.r > .02) for (let i = 0; i < COUNT; i++) { const lean = Math.hypot(A[i * 3], A[i * 3 + 1], A[i * 3 + 2]), yields = 1 - ss(TOUCH.give * .35, TOUCH.give, lean); if (yields <= 0) continue; let best = 0, bn = 0; for (let n = 3; n < NN; n++) { const o = (i * NN + n) * 3; if (P[o + 1] < brush.cy - .6) continue; const d = Math.hypot(P[o] - brush.cx, P[o + 2] - brush.cz), k = (brush.r - d) * give[n]; if (k > best) { best = k; bn = n; } } if (bn) { const o = (i * NN + bn) * 3, dx = P[o] - brush.cx, dz = P[o + 2] - brush.cz, d = Math.hypot(dx, dz) || .01, k = Math.min((brush.r - d) * .3, TOUCH.speed) * yields; pushAt(i, bn - 1, 1, dx / d * k, -k * .35, dz / d * k); } }
  const busy = brush.r > .02 || ripple.t < 1.6 || Math.abs(turnBy) > .00006; look(tickN++ % 5, 5); frames(); contacts(.5); solids(); if (busy) { contacts(.5); solids(); } }; let tickN = 0, cost = 0;
function live(dt) { rock += dt; const spin = clamp((turn - lastTurn) / Math.max(dt, .001), -5, 5); lastTurn = turn; turnBy = -spin * TOUCH.turn; owed = Math.min(owed + dt, STEP * (cost > 7 ? 1 : 2.5)); while (owed >= STEP - 1e-6) { const a = performance.now(); step(); cost += (performance.now() - a - cost) * .1; owed -= STEP; }
  shapeUp(); const k = rock < 1.3 ? Math.exp(-rock * 5) * Math.sin(rock * 13) * .022 : 0; plant.rotation.z = k; plant.position.y = Math.abs(k) * POTR * .72 * SCALE; }
/* ───────────── view & input ───────────── */
const UP = Math.PI / 2 - .001, LOW = .62, VIEWS = { full: { h: 10.2, w: 9 }, close: { h: 8.9, w: 8 } }, cam = { ...VIEWS.full }, damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
let view = 'full', turn = 0, turnTo = 0, tilt = UP, tiltTo = UP, drag = null, held = null;
const zoom = document.getElementById('zoom'), angle = document.getElementById('angle'), deg = document.getElementById('deg');
zoom.onclick = () => { view = view === 'full' ? 'close' : 'full'; zoom.setAttribute('aria-pressed', view === 'close'); };
const showAngle = () => { const a = Math.round(Math.atan2(Math.sin(turnTo), Math.cos(turnTo)) * 180 / Math.PI); angle.value = a; deg.value = a + '°'; };
angle.oninput = () => { const T = Math.PI * 2, a = Math.abs(angle.value) < 4 ? 0 : +angle.value; turnTo = rad(a) + Math.round((turnTo - rad(a)) / T) * T; deg.value = a + '°'; };
const ray = new THREE.Raycaster(), flat = new THREE.Plane(V(0, 1, 0), -.4), hit = V(), nib = new THREE.Vector2();

const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20)); dome.scale.set(2.2, 1.35, 2.2); dome.position.y = 2.1; const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.86, POTR, RIM, 40)); bowl.position.y = RIM / 2; for (const m of [dome, bowl]) { m.visible = false; plant.add(m); }
canvas.tabIndex = 0; canvas.setAttribute('aria-label', 'Green grass plant in a low white bowl, seen from above. Move the pointer over the leaves to brush them, tap them to rustle, or tap the pot to rock it. Press Space to rustle.');
const at = e => { const r = canvas.getBoundingClientRect(); nib.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(nib, camera); const D = ray.intersectObject(dome, false)[0], B = ray.intersectObject(bowl, false)[0], L = ray.intersectObject(tuft, false)[0]; if (B && !L) return { part: 'pot' }; if (!D) return { part: null }; const p = plant.worldToLocal(L ? L.point.clone() : D.point.clone().addScaledVector(ray.ray.direction, .9)); return { part: 'leaves', x: p.x, y: p.y, z: p.z }; };
canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, q: at(e) }; canvas.setPointerCapture?.(e.pointerId); });
canvas.addEventListener('pointermove', e => { if (!drag) { if (e.pointerType !== 'mouse') return; const q = at(e); canvas.style.cursor = q.part ? 'pointer' : 'grab'; if (q.part === 'leaves') { if (!brush.on) { brush.cx = q.x; brush.cz = q.z; brush.cy = q.y; brush.r = 0; } brush.y = q.y; brush.x = q.x; brush.z = q.z; } brush.on = q.part === 'leaves'; return; }
  if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 7) { drag.moved = true; brush.on = false; } if (drag.moved) { turnTo += (e.clientX - drag.x) * .009; tiltTo = clamp(tiltTo + (e.clientY - drag.y) * .006, LOW, UP); showAngle(); } drag.x = e.clientX; drag.y = e.clientY; });
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { if (drag && t === 'pointerup' && !drag.moved) { if (drag.q.part === 'leaves') rustle(drag.q.x, drag.q.z); else if (drag.q.part) { rock = 0; rustle(0, 0); } } drag = null; });
canvas.addEventListener('pointerleave', () => { brush.on = false; }); addEventListener('keydown', e => { if (e.key === ' ' && (true)) { rustle(0, 0); e.preventDefault(); } });


return { rig, VIEWS, step(dt) { for (const k in cam) cam[k] = damp(cam[k], VIEWS[view][k], 5, dt); turn = damp(turn, turnTo, 7, dt); tilt = damp(tilt, tiltTo, 7, dt); rig.rotation.y = turn; live(dt); }, get cam() { return cam; }, get turn() { return turn; }, get tilt() { return tilt; }, aim(a, b) { if (a !== null) turnTo = a; if (b !== null) tiltTo = b; }, get turnTo() { return turnTo; }, look(v) { view = v; }, busy() { return !!drag; }, put() { brush.on = false; }, poke() { rustle(0, 0); }, wide() { return cam.w; } };
};
const typing = { at: -1e9, k: 0 };
/* ═════════════ setting the desk ═════════════
   Each thing runs in its own sealed space inside a holder. x and z are places on the desk, s its size, r its turn: they face him, because it is his desk. */
const DESKTOP = 5.15, THINGS = [      // zoom: these are lifted off the desk and brought close. The rest are used where they stand
  { n: 'journal', name: 'Journal', make: make_journal, zoom: true, x: -2.6, z: .72, s: .44, r: Math.PI - .2, box: [3.6, .8, 4.6, 0, .4, 0], eye: [.3, .3] },
  { n: 'folder', name: 'Project folder', make: make_folder, zoom: true, x: 3.6, z: .82, s: .48, r: Math.PI + .13, box: [3.8, .8, 4.6, 0, .4, 0], eye: [.3, .3] },
  { n: 'phone', name: 'Phone', make: make_phone, zoom: true, x: 2.0, z: .55, s: .21, r: Math.PI - .1, box: [3.3, .7, 6.3, 0, .2, 0], eye: [.2, .2] },
  { n: 'laptop', name: 'Laptop', make: make_laptop, x: 0, z: .55, s: .47, r: Math.PI, box: [5.7, 1.6, 4.9, 0, .8, -.4] },
  { n: 'lamp', name: 'Desk lamp', make: make_lamp, x: 3.62, z: 2.75, s: .55, r: -.62, box: [4, 5.6, 3.4, .2, 2.8, -.4] },
  { n: 'pens', name: 'Pen stand', make: make_pens, x: 1.95, z: 3.3, s: .33, r: .3, box: [2.4, 4.6, 2.8, .1, 2.3, .1] },
  { n: 'plant', name: 'Plant', make: make_plant, x: -3.75, z: 2.75, s: .25, r: 0, box: [7.4, 4, 7.4, 0, 2, 0] }];
{ const at = (n, o) => Object.assign(THINGS.find(t => t.n === n), o); const on = (n, across, down, r, s) => at(n, { x: -across, z: 4.04 - down, r, s });      // as seen on screen, from the middle of his chair and the far edge of the desk
  on('laptop', .04, 2.58, Math.PI, .49); on('journal', -2.96, 2.98, Math.PI + .2, .44); on('phone', 2.12, 1.86, Math.PI - .05, .225); on('folder', 3.74, 3.12, Math.PI - .09, .44);
  on('lamp', 4.36, 1.36, Math.PI, .52); on('plant', -3.62, .84, 0, .185); on('pens', 2.92, .74, .5, .34); }
let held = null, hoverThing = null; const home = new THREE.PerspectiveCamera(), ghost = new THREE.MeshBasicMaterial();
for (const t of THINGS) {
  const holder = new THREE.Group(), hears = {}, lens = new THREE.PerspectiveCamera(), hear = (k, f) => { (hears[k] ||= []).push(f); }, attrs = {}; lens.matrixAutoUpdate = lens.matrixWorldAutoUpdate = false;
  holder.position.set(t.x, DESKTOP, t.z); holder.rotation.y = t.r; holder.scale.setScalar(t.s); room.add(holder);
  Object.defineProperty(holder, 'environmentIntensity', { get: () => scene.environmentIntensity, set: v => { scene.environmentIntensity = v; } });
  const shim = { addEventListener: hear, getBoundingClientRect: () => canvas.getBoundingClientRect(), setPointerCapture: id => { try { canvas.setPointerCapture(id); } catch {} }, setAttribute(k, v) { attrs[k] = v; if (held === t && k === 'aria-label') canvas.setAttribute(k, v); }, style: { set cursor(v) { if (held === t || hoverThing === t) canvas.style.cursor = v; } } };
  const parts = {}; const paper2 = { createElement: k => document.createElement(k), getElementById: id => parts[id] ||= { setAttribute() {}, addEventListener() {}, blur() {} }, get fonts() { return document.fonts; }, body: null };
  t.it = await t.make({ canvas: shim, addEventListener: hear, camera: t.zoom ? lens : camera, scene: holder, document: paper2 });
  Object.assign(t, { holder, lens, attrs, u: 0, uv: 0, near: 0, fire: (k, e) => { for (const f of hears[k] || []) f(e); } });
  const [w, h, d, x, y, z] = t.box; t.grab = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ghost); t.grab.position.set(x, y, z); t.grab.visible = false; holder.add(t.grab);
  // a held thing rests here: lifted a little, turned to face you, clear of his lap and of the lamp
t.rest = V(clamp(t.x * .2, -.3, .3), DESKTOP + 5.0, 1.4);
}
const thing = Object.fromEntries(THINGS.map(t => [t.n, t])); thing.laptop.it.open(); for (let i = 0; i < 60; i++) thing.laptop.it.step(.04);
/* the desk falls back softly behind whatever is held */
const veil = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: '#1d1512', transparent: true, opacity: 0, depthWrite: false })); veil.rotation.x = -Math.PI / 2; veil.position.y = DESKTOP + 4.72; veil.visible = false; room.add(veil);
const turnBack = new THREE.Matrix4();
/* the floor only shows shadows from the room's light, not the edge of the lamp's cone */
{ const chunk = THREE.ShaderChunk.common, fn = chunk.slice(chunk.indexOf('float sH('), chunk.indexOf('vec3 sunlit('));
scene.traverse(m => { if (m.material?.isShadowMaterial) { m.scale.set(2.4, 2.4, 1); m.material.onBeforeCompile = p => { p.vertexShader = p.vertexShader.replace('void main() {', 'varying vec2 wp; varying vec2 sy; void main() { wp = (modelMatrix * vec4(position, 1.)).xz; sy = (projectionMatrix * modelViewMatrix * vec4(position, 1.)).yw;');
  p.fragmentShader = p.fragmentShader.replace('#include <shadowmask_pars_fragment>', THREE.ShaderChunk.shadowmask_pars_fragment.replace('#if NUM_SPOT_LIGHT_SHADOWS > 0', '#if 0') + 'varying vec2 wp; varying vec2 sy; ' + fn).replace('gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );', 'float sun = mix(.52, 1., sunBars(wp - 5.15 * vec2(.385, .569))) * getShadowMask(); gl_FragColor = vec4( color, opacity * ( 1.0 - sun ) * smoothstep( -1.0, -0.45, sy.x / sy.y ) );'); }; m.material.needsUpdate = true; } }); }
camera.near = .3; camera.updateProjectionMatrix();
/* One clock moves the thing, the camera, the light and the dimming, so nothing starts, stops or arrives on its own. It eases in and eases out, and runs backwards to put the thing away. */
const TRIP = 1.35;
function moveThings(dt) {
  for (const t of THINGS) {
const goal3 = held === t && THINGS.every(o => o === t || o.u === 0) ? 1 : held === t && t.u === 0 ? 0 : held === t ? 1 : 0; glide(t, goal3, dt, TRIP, 'u', 'uv'); t.u = clamp(t.u, 0, 1); const u = t.u; t.near = damp(t.near, hoverThing === t && t.zoom && !held ? 1 : 0, 7, dt);
    if (t.zoom) { const from = Math.atan2(Math.sin(t.r), Math.cos(t.r)); const over3 = u * u * (3 - 2 * u), rise = 1 - (1 - u) ** 2.2; t.holder.position.set(lerp(t.x, t.rest.x, over3), lerp(DESKTOP, t.rest.y, rise) + t.near * .07, lerp(t.z, t.rest.z, over3));      // up first, then across
      { const gap = -turn - from; t.holder.rotation.y = from + Math.atan2(Math.sin(gap), Math.cos(gap)) * u; } }
    if (held !== t && t.u === 0) { if (t.it.turnTo) t.it.aim(0, UP); t.it.look('full'); }
    /* things lying still are left alone; the two screens just keep their clocks */
    t.idle = held === t || t.u > 0 || t.poked > 0 || (hoverThing === t && !held) ? 0 : (t.idle || 0) + dt; const screen = t.n === 'laptop' || t.n === 'phone'; t.wait = (t.wait || 0) + dt; t.poked = Math.max(0, (t.poked || 0) - dt);
    if (t.idle < (t.n === 'plant' ? .3 : 2.5) || t.n === 'lamp') t.it.step(dt); else if (screen && t.wait > .5) { t.wait = 0; t.it.step(.02); }
  }
  { const u = Math.max(...THINGS.map(t => t.u)); veil.visible = u > .001; veil.material.opacity = .46 * u; }
  for (const [m, o, t] of touching) { m.opacity = o * (1 - ss(0, .16, t.u)); m.visible = m.opacity > .01; }
  const L = thing.lamp.it; L.beam.shadow.autoUpdate = L.on;
}
/* ═════════════ the things that make a desk look used: sketches, notes, a glass of water, a crumpled idea ═════════════
   Places are written as seen on screen: across from the middle of the desk, and down from its far edge. */
{
  const spot = (x, d) => [-x, 4.04 - d], desk3 = new THREE.Group(); room.add(desk3); let sd = 11; const rr = (a, b) => { sd = (sd * 16807) % 2147483647; return a + (b - a) * sd / 2147483647; };
  const put = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; desk3.add(m); return m; };
  const draw = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  /* a sheet that lies almost flat, with one corner that has lifted a little */
  const leaf = (w, h, map, x, d, turn2, lift, lie, curl = .05) => { const g = new THREE.PlaneGeometry(w, h, 18, 18), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i) / w + .5, v = p.getY(i) / h + .5; p.setZ(i, curl * (Math.pow(u, 5) * Math.pow(v, 3) * 1.6 + Math.pow(1 - u, 6) * Math.pow(1 - v, 4))); } g.computeVertexNormals(); g.rotateX(-Math.PI / 2); const m = put(g, new THREE.MeshPhysicalMaterial({ map, roughness: .9, side: THREE.DoubleSide, ...lie })), [X, Z] = spot(x, d); m.position.set(X, DESKTOP + lift, Z); m.rotation.y = Math.PI + turn2; return m; };
  const shaky = (g, pts) => { g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x + rr(-2, 2), y + rr(-2, 2))); g.stroke(); }, frame4 = (g, x, y, w, h) => shaky(g, [[x, y], [x + w, y + 2], [x + w - 2, y + h], [x + 1, y + h - 1], [x, y - 3]]);
  /* wireframe sketches in soft pencil */
  const sketch = n => draw(640, 900, (g, w, h) => { g.fillStyle = '#f4efe6'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(92,88,84,.62)'; g.lineWidth = 3; g.lineCap = 'round'; for (let r = 0; r < 3; r++) for (let q = 0; q < 2; q++) { const x = 46 + q * 290, y = 44 + r * 282; frame4(g, x, y, 256, 246); if ((r + q + n) % 3 === 0) { frame4(g, x + 18, y + 18, 220, 104); shaky(g, [[x + 20, y + 120], [x + 236, y + 20]]); shaky(g, [[x + 20, y + 20], [x + 236, y + 120]]); for (let i = 0; i < 4; i++) shaky(g, [[x + 20, y + 146 + i * 22], [x + rr(120, 232), y + 146 + i * 22]]); } else if ((r + q + n) % 3 === 1) { for (let i = 0; i < 3; i++) { frame4(g, x + 18, y + 20 + i * 74, 58, 56); for (let k = 0; k < 3; k++) shaky(g, [[x + 94, y + 30 + i * 74 + k * 17], [x + rr(150, 236), y + 30 + i * 74 + k * 17]]); } } else { for (let i = 0; i < 4; i++) frame4(g, x + 18 + (i % 2) * 114, y + 18 + (i >> 1) * 108, 104, 96); } } });
  const typed = photo => draw(640, 900, (g, w, h) => { g.fillStyle = '#f7f3ea'; g.fillRect(0, 0, w, h); if (photo) { const s = g.createLinearGradient(0, 60, 0, 430); s.addColorStop(0, '#cfd8d2'); s.addColorStop(.6, '#e8dfc6'); s.addColorStop(1, '#8c9a66'); g.fillStyle = s; g.fillRect(60, 60, 520, 370); for (const [x, y, r, c] of [[210, 270, 74, '#4d5f33'], [262, 236, 62, '#5c7040'], [160, 300, 52, '#41522c'], [430, 320, 60, '#56693a'], [480, 300, 48, '#48592f']]) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } g.fillStyle = '#6f7d45'; g.fillRect(60, 352, 520, 78); } g.fillStyle = 'rgba(70,64,58,.5)'; for (let i = 0; i < 13; i++) g.fillRect(60, (photo ? 480 : 90) + i * 32, i % 5 === 4 ? 260 : rr(430, 520), 9); });
  await Promise.race([window.penFile, new Promise(r => setTimeout(r, 1200))]);
  const dump = draw(1000, 1404, (g, w, h) => {
    g.fillStyle = '#fbf7ef'; g.fillRect(0, 0, w, h); g.lineCap = g.lineJoin = 'round'; const INK = '#33302f', RED = '#d9604f', soft = 'rgba(51,48,47,.72)';
    const say4 = (t, x, y, size, c = INK, turn = 0) => { g.save(); g.translate(x, y); g.rotate(turn); g.fillStyle = c; g.font = `700 ${size}px Caveat, "Segoe Print", "Bradley Hand", cursive`; g.fillText(t, 0, 0); g.restore(); };
    const pen4 = (c, k, f) => { g.strokeStyle = c; g.lineWidth = k; f(); }, dash = (x, y, l) => shaky(g, [[x, y], [x + l * .5, y + rr(-3, 3)], [x + l, y]]), bow = (x, y, a, b, X, Y, c = INK) => { pen4(c, 7, () => { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(a, b, X, Y); g.stroke(); const t = Math.atan2(Y - b, X - a); for (const s of [-.5, .5]) { g.beginPath(); g.moveTo(X, Y); g.lineTo(X - Math.cos(t + s) * 30, Y - Math.sin(t + s) * 30); g.stroke(); } }); };
    say4('Brain dump', 62, 172, 188); pen4(RED, 10, () => { g.beginPath(); g.moveTo(66, 212); g.quadraticCurveTo(360, 188, 720, 206); g.stroke(); });
    /* six small page ideas */
    const box4 = (x, y, W4, H4) => { pen4(INK, 6, () => frame4(g, x, y, W4, H4)); }, W4 = 262, H4 = 216, at5 = (c, r) => [62 + c * 304, 274 + r * 372];
    const inside = [(x, y) => { frame4(g, x + 22, y + 24, 100, 92); shaky(g, [[x + 22, y + 24], [x + 122, y + 116]]); shaky(g, [[x + 122, y + 24], [x + 22, y + 116]]); for (let i = 0; i < 3; i++) dash(x + 144, y + 40 + i * 32, 92 - i * 16); dash(x + 24, y + 150, 210); dash(x + 24, y + 182, 150); },
      (x, y) => { for (let i = 0; i < 3; i++) { frame4(g, x + 20 + i * 78, y + 78, 64, 98); } dash(x + 24, y + 42, 150); },
      (x, y) => { frame4(g, x + 18, y + 40, 226, 84); for (let i = 0; i < 3; i++) dash(x + 40, y + 62 + i * 22, 90); g.beginPath(); g.arc(x + 194, y + 82, 27, 0, 7); g.stroke(); dash(x + 24, y + 156, 208); dash(x + 24, y + 186, 130); },
      (x, y) => { for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(x + 46, y + 46 + i * 60, 19, 0, 7); g.stroke(); dash(x + 82, y + 38 + i * 60, 140); dash(x + 82, y + 58 + i * 60, 90); } },
      (x, y) => { g.beginPath(); g.moveTo(x + 20, y + 176); g.lineTo(x + 92, y + 80); g.lineTo(x + 138, y + 134); g.lineTo(x + 182, y + 92); g.lineTo(x + 244, y + 176); g.closePath(); g.stroke(); g.beginPath(); g.arc(x + 204, y + 48, 19, 0, 7); g.stroke(); },
      (x, y) => { frame4(g, x + 84, y + 20, 94, 178); dash(x + 104, y + 50, 54); frame4(g, x + 102, y + 74, 58, 50); dash(x + 104, y + 150, 54); dash(x + 104, y + 172, 34); }], words = ['home?', 'cards', 'big hello', 'list', 'picture', 'phone first!'];
    inside.forEach((f, i) => { const [x, y] = at5(i % 3, Math.floor(i / 3)); box4(x, y, W4, H4); pen4(soft, 5, () => f(x, y)); say4(words[i], x + 8, y + H4 + 66, 70, i === 5 ? RED : INK, -.03); });
    pen4(RED, 8, () => { g.beginPath(); g.ellipse(802, 756, 160, 146, -.06, .2, 6.7); g.stroke(); });      // the one he likes
    /* loose thoughts */
    say4('keep it simple', 66, 1086, 96, INK, -.02); say4('ask real people', 66, 1206, 96, INK, -.02); say4('try it, then fix it', 66, 1326, 96, INK, -.02); pen4(RED, 7, () => { dash(66, 1108, 420); });
  });
  const [sA, sB] = [sketch(0), sketch(1)], tA = typed(true), tB = typed(false);
  leaf(1.66, 2.32, sB, -3.3, 2.86, -.02, .008); leaf(1.7, 2.38, dump, -3.46, 2.84, .13, .02, { color: '#ffffff' });
  leaf(1.62, 2.24, tB, 3.9, 3.0, -.02, .008); leaf(1.62, 2.24, tB, 3.86, 3.14, -.15, .02);
  /* a pencil left on the sketches */
  { const P = new THREE.Group(), [X, Z] = spot(-4.02, 3.3); P.position.set(X, DESKTOP + .09, Z); P.rotation.y = -.34; desk3.add(P); const rod = (r1, r2, l, z, c) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, l, 20), new THREE.MeshPhysicalMaterial({ color: c, roughness: .5, clearcoat: .3 })); o.rotation.x = Math.PI / 2; o.position.z = z; o.castShadow = o.receiveShadow = true; P.add(o); }; rod(.055, .055, .72, 0, '#2a2829'); rod(.055, .02, .13, -.425, '#d8b98d'); rod(.02, .003, .05, -.515, '#242224'); rod(.056, .056, .05, .385, '#b9b4ab'); }
  /* sticky notes: the glued edge is flat, the free edge has curled up */
  const note = (c, x, d, r2, f) => { const map = draw(256, 256, (g, w, h) => { const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, c[0]); s.addColorStop(1, c[1]); g.fillStyle = s; g.fillRect(0, 0, w, h); f?.(g); }), g = new THREE.PlaneGeometry(.6, .6, 10, 10), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, .075 * Math.pow(Math.max(0, .5 - p.getY(i) / .6), 2.6)); g.computeVertexNormals(); g.rotateX(-Math.PI / 2); const m = put(g, new THREE.MeshPhysicalMaterial({ map, roughness: .85, side: THREE.DoubleSide })), [X, Z] = spot(x, d); m.position.set(X, DESKTOP + .05, Z); m.rotation.y = Math.PI + r2; };
  if (0) note(['#a9bb82', '#bccd97'], 2.02, 1.66, -.42); 
  /* a mug of black coffee */
  { const [X, Z] = spot(2.2, 3.42), G = new THREE.Group(); G.position.set(X, DESKTOP, Z); G.rotation.y = 1.98; desk3.add(G); const clay = new THREE.MeshPhysicalMaterial({ color: '#f1ebe1', roughness: .42, clearcoat: .35, clearcoatRoughness: .35, side: THREE.DoubleSide }), part = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; G.add(o); return o; };
    part(new THREE.LatheGeometry([[0, 0], [.27, 0], [.31, .02], [.335, .07], [.365, .5], [.372, .66], [.366, .685], [.35, .692], [.332, .68], [.325, .64], [.3, .1], [0, .08]].map(([a, b]) => new THREE.Vector2(a, b)), 80), clay); const loop = part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(.345, .56, 0), V(.47, .56, 0), V(.545, .45, 0), V(.53, .3, 0), V(.44, .2, 0), V(.34, .19, 0)]), 50, .042, 14), clay);
    const brew = part(new THREE.CircleGeometry(.324, 64), new THREE.MeshPhysicalMaterial({ color: '#2a1610', roughness: .12, clearcoat: 1, clearcoatRoughness: .06 })); brew.rotation.x = -Math.PI / 2; brew.position.y = .585; brew.castShadow = false; }
}
const touching = []; for (const n of ['lamp', 'laptop']) thing[n].holder.traverse(m => { if (m.material && !Array.isArray(m.material)) m.material.shadowSide = THREE.DoubleSide; });
{ const soft4 = (w, h, r, spread) => { const P = 150, pad = spread * 2.4, W4 = Math.ceil((w + pad * 2) * P), H4 = Math.ceil((h + pad * 2) * P), c = document.createElement('canvas'); c.width = W4; c.height = H4; const x = c.getContext('2d'); x.shadowColor = 'rgba(46,25,14,1)'; x.shadowBlur = spread * P * 2; x.shadowOffsetX = W4 * 2; x.fillStyle = '#000'; x.beginPath(); x.roundRect(pad * P - W4 * 2, pad * P, w * P, h * P, r * P); x.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return [t, w + pad * 2, h + pad * 2]; };
  const lay = (across, down, w, h, r, turn4, o, spread = .1, y = .004, t = null) => { const [map, W4, H4] = soft4(w, h, r, spread), m = new THREE.Mesh(new THREE.PlaneGeometry(W4, H4), new THREE.MeshBasicMaterial({ map, transparent: true, opacity: o, depthWrite: false, toneMapped: false })); m.rotation.set(-Math.PI / 2, 0, turn4); m.position.set(-across, DESKTOP + y, 4.04 - down); m.renderOrder = 1; room.add(m); if (t) touching.push([m.material, o, t]); };
  const by = (n, w, h, r, o, spread, y, dx = 0, dz = 0) => { const t = thing[n], c = Math.cos(t.r), s = Math.sin(t.r), X = t.x + (dx * c + dz * s) * t.s, Z = t.z + (dz * c - dx * s) * t.s; lay(-X, 4.04 - Z, w * t.s, h * t.s, r * t.s, t.r, o, spread, y, t.zoom ? t : null); };
  /* only a hairline: the light itself draws the rest */
  by('laptop', 5.7, 3.8, .35, .7, .035, .004); by('journal', 3.45, 4.45, .3, .7, .035, .036); by('folder', 3.65, 4.45, .15, .6, .03, .036); by('phone', 3.0, 5.95, .5, .6, .02, .004);
  by('lamp', 1.8, 1.8, .45, .6, .03, .004, 1.25, -1.2); by('plant', 2.9, 2.9, 1.45, .7, .05, .004); by('pens', 1.6, 1.6, .45, .6, .03, .004); lay(2.2, 3.42, .5, .5, .25, 0, .65, .03); }
/* get everything ready before the first tap: shaders are built and the first pages are already on the graphics card, so nothing stalls mid-move */
/* the pebbles on the soil never move, so each colour is fused into one piece */
{ const by = new Map(); let P = null; thing.plant.holder.updateMatrixWorld(true); thing.plant.holder.traverse(m => { if (m.isMesh && m.geometry.type === 'IcosahedronGeometry') P ||= m.parent; }); const inv = P.matrixWorld.clone().invert(), small = new THREE.IcosahedronGeometry(1, 1), M = new THREE.Matrix4(); P.traverse(m => { if (m.isMesh && m.geometry.type === 'IcosahedronGeometry') { if (!by.has(m.material)) by.set(m.material, []); by.get(m.material).push(m); } });
  for (const [mat, list] of by) { const n = small.attributes.position.count, A = new Float32Array(n * 3 * list.length), B = new Float32Array(A.length); list.forEach((m, i) => { const g = small.clone().applyMatrix4(M.multiplyMatrices(inv, m.matrixWorld)); A.set(g.attributes.position.array, i * n * 3); B.set(g.attributes.normal.array, i * n * 3); m.removeFromParent(); }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(A, 3)); g.setAttribute('normal', new THREE.BufferAttribute(B, 3)); const o = new THREE.Mesh(g, mat); o.castShadow = false; o.receiveShadow = true; P.add(o); } }
/* pages that can't be seen while the journal and the folder are shut: not drawn until one is picked up */
for (const [n, ids] of Object.entries({"journal": [1, 5, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38], "folder": [0, 2, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25]})) { const all = []; thing[n].holder.traverse(m => { if (m.isMesh) all.push(m); }); thing[n].inner = ids.map(i => all[i]).filter(m => m !== thing[n].grab && m.visible && m.material.visible !== false); thing[n].open2 = true; }
const tuck = t => { const on = held === t || t.u > 0; if (on === t.open2) return; t.open2 = on; for (const m of t.inner) m.layers.set(on ? 0 : 2); };
const queue = []; const mapsOf = t => { const list = []; t.it.rig.traverse(m => { for (const k of [].concat(m.material || [])) if (k.map && !list.includes(k.map)) list.push(k.map); }); return list; };
for (const t of THINGS) mapsOf(t).forEach((m, i) => { queue.push(m); });

/* ───────────── view & input ───────────── */
/* at rest his left hand is on the keyboard. The forearm is swung forward and down from the raised pose until it points at the keys, palm down */
const EASY = 24, BUSY = 7; let easyAt = -EASY - .01; const sitsBack = () => { if (waveFrom <= -50 && calm) return 0; if (over || (waveFrom > -50 && easyAt < waveFrom)) easyAt = now; return (now - easyAt) % (EASY + BUSY) < EASY ? 1 : 0; };
const hi = { g: 0, gv: 0 }, arm = { g: 0, gv: 0 }, LIFT = .5, LINGER = 3.4,      // he keeps looking up for a while after the wave; his hand goes back first
   REST_ELBOW = new THREE.Quaternion(), REST_WRIST = new THREE.Quaternion(), tapQ = new THREE.Quaternion(), TAP_AXIS = V(1, 0, 0);
const REACH = { x: .98, y: 5.62, z: .55, roll: 0, wx: -.12, wy: 0, wz: 0 };
const gone = { g: 0, gv: 0 }, AWAY_ELBOW = new THREE.Quaternion(), AWAY = { x: 2.2, y: 3.6, z: -1.2 }, NEAR = { x: .75, y: 5.66, z: .12 };      // close up, the desk is left clear: his hand drops to his side
/* ───────────── how he holds his arms ─────────────
   Every pose is just two directions, shoulder to elbow and elbow to wrist. The joints are worked out from those, so the palm always turns the way a real one does. */
const LIMB = { u: elbow.position.clone().normalize(), f: wrist.position.clone().normalize(), a: elbow.position.length(), b: wrist.position.length() };
const frameOf = (u, f) => { const x = u.clone().normalize(), z = V().crossVectors(x, f).normalize(), y = V().crossVectors(z, x); return new THREE.Matrix4().makeBasis(x, y, z); }, bendOf = (u, f) => Math.acos(clamp(u.clone().normalize().dot(f.clone().normalize()), -1, 1));
const F0INV = frameOf(LIMB.u, LIMB.f).transpose(), HINGE = V().crossVectors(LIMB.u, LIMB.f).normalize(), BEND0 = bendOf(LIMB.u, LIMB.f);
const armPose = (u, f, w = [0, 0, 0], roll = 0, out4 = 0) => ({ U: new THREE.Quaternion().setFromRotationMatrix(frameOf(u, f).multiply(F0INV)), E: new THREE.Quaternion().setFromAxisAngle(HINGE, bendOf(u, f) - BEND0), W: new THREE.Quaternion().setFromAxisAngle(LIMB.f, roll).multiply(new THREE.Quaternion().setFromAxisAngle(HINGE, out4)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...w))) });
/* reach for a point: the elbow swings out to the side and a little down, as it does over a keyboard */
const reachFor = (to, pole, w, roll, out4) => { const s = upper.position, d = to.clone().sub(s), L = Math.min(d.length(), LIMB.a + LIMB.b - .03), n = d.normalize(), c = (LIMB.a ** 2 + L * L - LIMB.b ** 2) / (2 * L), h = Math.sqrt(Math.max(0, LIMB.a ** 2 - c * c)), p = pole.clone().addScaledVector(n, -pole.dot(n)).normalize(), e = n.clone().multiplyScalar(c).addScaledVector(p, h); return armPose(e, n.clone().multiplyScalar(L).sub(e), w, roll, out4); };
const ARMS = {}; { const inBody = v => body.worldToLocal(room.localToWorld(v)), dirIn = v => v.clone().applyQuaternion(body.quaternion.clone().invert());
  sit(0); room.updateMatrixWorld(true); ARMS.keysL = reachFor(inBody(V(1.16, 5.54, KEYS_Z)), dirIn(V(1, -.34, -.1)), [-.1, 0, 0], 0, -.3); ARMS.keysR = reachFor(inBody(V(1.12, 5.54, KEYS_Z - .03)), dirIn(V(1, -.34, -.1)), [-.1, 0, 0], 0, -.3);
}
const J = ['U', 'E', 'W'], qt = new THREE.Quaternion();
/* his hands never leave the desk: when he sits back they slide a little toward him and lie by its edge, and the one that waves lifts from there and comes back down to the same spot.
   Each stop is where the wrist is, which way the hand points, and which way the elbow hangs. The arm is worked out from that every frame, wherever he is leaning. */
const TRACKS = [KEYS_Z, KEYS_Z - .03].map(z0 => ({ w: [V(1.16, 5.6, z0), V(1.3, 5.42, -.5)], d: [V(-.46, .25, .86), V(-.36, .2, .92)], p: [V(1, .5, -.3), V(1, .15, -.3)], keys: null }));
const inv5 = new THREE.Matrix4(), rot5 = new THREE.Quaternion(), aa = V(), bb = V(), cc = V(), at5 = new THREE.Quaternion();
const along = (tr, u) => { body.updateMatrix(); inv5.copy(body.matrix).invert(); rot5.copy(body.quaternion).invert(); aa.lerpVectors(tr.w[0], tr.w[1], u).y += .16 * Math.sin(Math.PI * u) ** 2; const P = reachFor(aa.applyMatrix4(inv5), bb.lerpVectors(tr.p[0], tr.p[1], u).applyQuaternion(rot5), [0, 0, 0], 0, 0); at5.copy(P.U).multiply(P.E).invert(); P.W.setFromUnitVectors(LIMB.f, cc.lerpVectors(tr.d[0], tr.d[1], u).normalize().applyQuaternion(rot5).applyQuaternion(at5)); if (tr.keys) P.W.multiply(tr.keys); return P; };
TRACKS.forEach((tr, i) => { sit(0); const K = ARMS[i ? 'keysR' : 'keysL'], P = along(tr, 0); tr.keys = P.U.clone().multiply(P.E).multiply(P.W).invert().multiply(K.U).multiply(K.E).multiply(K.W); });
const hold = (bones, side, g, a, waving, tap) => { const P = along(TRACKS[side], g); if (tap) P.W.premultiply(qt.setFromAxisAngle(TAP_AXIS, tap)); J.forEach((k, i) => { if (a > 0) P[k].slerp(waving[i], a); bones[i].quaternion.copy(P[k]); }); };
const waveQ = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];

/* ───────────── sleeves ─────────────
   A loose tube of cloth hung on the upper arm. It lies on top of the arm, hangs free underneath, gathers a little under the armpit when the arm is down, and ends in a turned, stitched hem. It is redrawn whenever the arm moves, with a touch of delay, because cloth follows. */
const LONG = 1.12, AROUND = 72, ROWS = []; for (let i = 0; i <= 40; i++) ROWS.push([lerp(-.5, LONG, i / 40), 0]); for (const [ds, dr] of [[.016, -.008], [.02, -.026], [.012, -.044], [-.01, -.05]]) ROWS.push([LONG + ds, dr]); for (let i = 1; i <= 8; i++) ROWS.push([LONG - i * .07, -.05]);
const E2 = V(0, 1, 0).addScaledVector(LIMB.u, -LIMB.u.y).normalize(), E1 = V().crossVectors(E2, LIMB.u).normalize();
const makeSleeve = bone => { const g = new THREE.BufferGeometry(), n = ROWS.length * (AROUND + 1), I = [], C = new Float32Array(n * 3), c = new THREE.Color(), tone4 = clothTone(TEE); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  ROWS.forEach(([s, dr], i) => { for (let j = 0; j <= AROUND; j++) { tone4(c, 0, 0, 0, i > 44 ? lerp(.7, .3, (i - 44) / 8) : lerp(.82, .97, ss(-.2, .35, s)) - .1 * Math.exp(-(((s - LONG + .13) / .012) ** 2))); C.set([c.r, c.g, c.b], (i * (AROUND + 1) + j) * 3); if (i && j) { const a = (i - 1) * (AROUND + 1) + j - 1, b = a + AROUND + 1; I.push(a, a + 1, b, a + 1, b + 1, b); } } });
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setIndex(I); const m = new THREE.Mesh(g, teeMat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; bone.add(m); const hang = V(0, -1, 0), was = V(9, 9, 9), inv = new THREE.Matrix4(), want = V(), P = g.attributes.position, N = g.attributes.normal;
  return (dt, first) => { bone.updateWorldMatrix(true, false); want.set(0, -1, 0).transformDirection(inv.copy(bone.matrixWorld).invert()); hang.lerp(want, first ? 1 : 1 - Math.exp(-11 * dt)); if (was.distanceTo(hang) < .0015) return; was.copy(hang);
    const dx = hang.dot(E1), dy = hang.dot(E2), side4 = Math.min(1, Math.hypot(dx, dy)), down4 = 1 - side4;
    ROWS.forEach(([s, dr], i) => { const t = clamp(s / LONG, 0, 1), R = s < 0 ? Math.sqrt(Math.max(.02, .57 ** 2 - s * s * 1.05)) : lerp(.57, .535, ss(0, .45, t)) + .05 * ss(.45, 1, t), drop = ss(.02, .75, t) * (R - .33) * side4, soft = ss(.06, .8, t), band = s > LONG - .13 ? .011 : 0, seam = -.014 * Math.exp(-(((s - LONG + .13) / .014) ** 2)) - .016 * Math.exp(-(((s + .02) / .02) ** 2));
      for (let j = 0; j <= AROUND; j++) { const th = j / AROUND * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th), low = (cs * dx + sn * dy) / Math.max(side4, .2), under = clamp(low, 0, 1);
        const fold = soft * (.03 * Math.cos(5 * th + 1.7 * t + .6) * (.35 + .65 * Math.max(under, down4 * .7)) + .014 * Math.cos(8 * th - 3.2 * t + 2)) + down4 * .03 * Math.cos(s * 13 + 1.5 * cs + .8 * sn) * Math.exp(-(((s - .3) / .3) ** 2)) + side4 * .02 * Math.cos(s * 11 - 2 * sn) * under * Math.exp(-(((s - .35) / .25) ** 2));
        const r = R + dr + fold + band + seam, x = cs * r + dx * drop, y = sn * r + dy * drop + dy * .05 * soft * under * side4, l = s + .025 * soft * Math.cos(2 * th + 1), o = i * (AROUND + 1) + j; P.setXYZ(o, LIMB.u.x * l + E1.x * x + E2.x * y, LIMB.u.y * l + E1.y * x + E2.y * y, LIMB.u.z * l + E1.z * x + E2.z * y); } });
    P.needsUpdate = true; g.computeVertexNormals(); for (let i = 0; i < ROWS.length; i++) { const a = i * (AROUND + 1), b = a + AROUND, nx = N.getX(a) + N.getX(b), ny = N.getY(a) + N.getY(b), nz = N.getZ(a) + N.getZ(b), l = Math.hypot(nx, ny, nz) || 1; N.setXYZ(a, nx / l, ny / l, nz / l); N.setXYZ(b, nx / l, ny / l, nz / l); } }; };
const sleeves = [makeSleeve(upper), makeSleeve(upper2)]; { [upper, upper2].forEach((b, i) => b.quaternion.copy(ARMS[i ? 'keysR' : 'keysL'].U)); sit(0); sleeves.forEach(f => f(0, true)); }

const WAVE = 1.3, SEAT_Y = body.position.y, HEADBACK = 1.14;                                                                 // how far his head tips back
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const VIEWS = { full: { x: -.6, y: 5.15, z: 1.12, h: 7.9, w: 10.6, back: 0 }, close: { x: -.6, y: 5.15, z: 1.12, h: 7.9, w: 10.6, back: 0 } }, cam = { ...VIEWS.full }, UP = Math.PI / 2 - .001, look = { x: 0, y: 0 }, aim = { yaw: 0, pitch: 0 }, eye = { x: 0, y: 0 };
let view = 'full', turn = Math.PI, turnTo = Math.PI, tilt = UP, tiltTo = UP, over = false, mouse = null, waveFrom = -99, armed = true, away = 0, wave = 0, beat = 0, joy = 0, drag = null, now = 0, lastMove = -1e9, nextBlink = 1.8, blinkAt = -9;
const zoom = document.getElementById('zoom'), angle = document.getElementById('angle'), deg = document.getElementById('deg');
zoom.onclick = () => { putBack(); canvas.focus({ preventScroll: true }); };
const showAngle = () => { const q = held ? held.it.turnTo : turnTo - Math.PI, a = Math.round(Math.atan2(Math.sin(q), Math.cos(q)) * 180 / Math.PI); angle.value = a; deg.value = a + '°'; };
angle.oninput = () => { if (held) { const T2 = Math.PI * 2, a = Math.abs(angle.value) < 4 ? 0 : +angle.value; held.it.aim(rad(a) + Math.round((held.it.turnTo - rad(a)) / T2) * T2, null); deg.value = a + '°'; return; } const T = Math.PI * 2, a = Math.abs(angle.value) < 4 ? 0 : +angle.value; turnTo = rad(a) + Math.PI + Math.round((turnTo - rad(a) - Math.PI) / T) * T; deg.value = a + '°'; };
function point(e) {
  const r = canvas.getBoundingClientRect(), c = skull.localToWorld(V(0, -.1, .9)).project(camera), m = Math.min(r.width, r.height);
  look.x = clamp((e.clientX - r.left - (c.x + 1) / 2 * r.width) / m * 1.7, -1.2, 1.2); look.y = clamp((e.clientY - r.top - (1 - c.y) / 2 * r.height) / m * (view === 'full' ? 1 : 1.6), -1, 1); lastMove = now;
}
addEventListener('pointermove', e => { if (held) { mouse = null; return; } point(e); mouse = e.pointerType !== 'touch' && e.target === canvas ? [e.clientX, e.clientY] : null; if (0) { turnTo += (e.clientX - drag.x) * .011; tiltTo = clamp(tiltTo + (e.clientY - drag.y) * .006, .2, UP); drag.x = e.clientX; drag.y = e.clientY; showAngle(); } });      // sideways turns him, up and down swings the camera
canvas.addEventListener('pointerdown', e => { if (held) return; point(e); drag = { x: e.clientX, y: e.clientY }; if (e.pointerType === 'touch' && !thingAt(e) && onHim(e.clientX, e.clientY, 1.4)) waveFrom = now + LIFT; });
document.documentElement.addEventListener('pointerleave', () => { mouse = null; });
/* Is this point of the screen on him? A few balls around his head, raised hand, chest, lap and legs are enough. */
const BALLS = [[0, .1, 0, 1.35], [2.3, -2.3, .1, .6], [2.7, -.4, -.2, 1], [1.2, -2.6, 0, .8], [0, -3.4, .2, 1.3], [-1.4, -3.4, -.3, .7], [0, -5.2, .3, 1.3], [0, -5.9, .9, .9]];
function onHim(px, py, reach = 1) {
  const r = canvas.getBoundingClientRect(), focal = RH / 2 / Math.tan(rad(camera.fov / 2));
  return BALLS.some(([x, y, z, s]) => { const p = body.localToWorld(V(x, y, z)), k = s * reach * focal / p.distanceTo(camera.position); p.project(camera); return Math.hypot((p.x + 1) / 2 * r.width + r.left - px, (1 - p.y) / 2 * r.height + r.top - py) < k; });
}
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { drag = null; });
/* ── picking things up ── */
const ray2 = new THREE.Raycaster(), nib2 = new THREE.Vector2();
const aimRay = e => { const r = canvas.getBoundingClientRect(); nib2.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray2.setFromCamera(nib2, camera); };
const thingAt = e => { aimRay(e); const near4 = THINGS.map(t => ({ t, h: ray2.intersectObject(t.grab, false)[0] })).filter(q => q.h).sort((p, q) => p.h.distance - q.h.distance); if (near4.length < 2) return near4[0]?.t || null; let best = null, far = 1e9; for (const { t } of near4) { const h = ray2.intersectObject(t.it.rig, true).find(q => q.object.isMesh && shown(q.object)); if (h && h.distance < far) { far = h.distance; best = t; } } return best || near4[0].t; };
const shown = m => { for (; m; m = m.parent) if (!m.visible) return false; return true; };
const onHeld = e => { aimRay(e); return ray2.intersectObject(held.it.rig, true).some(h => shown(h.object)); };
const deskLabel = canvas.getAttribute('aria-label');
function pickUp(t) { hoverThing = null; held = t; t.it.look('close'); t.it.lite?.(true); mouse = null; drag = null; document.documentElement.classList.add('held'); zoom.setAttribute('aria-pressed', false); canvas.style.cursor = ''; canvas.setAttribute('aria-label', (t.attrs['aria-label'] || t.name) + ' Press Escape to go back to the desk.'); showAngle(); }
function putBack() { const t = held; if (!t) return; t.fire('pointerleave', {}); held = null; t.it.put(); t.it.lite?.(false); t.it.aim(null, UP); zoom.setAttribute('aria-pressed', view === 'close'); canvas.style.cursor = ''; canvas.setAttribute('aria-label', deskLabel); showAngle(); }
/* used where it stands: a tap goes straight to the thing itself */
const useHere = (t, e) => { t.poked = 6; t.it.lite?.(true); if (t.n === 'laptop') { t.it.poke(); return; } t.fire('pointerdown', e); t.fire('pointerup', e); };
let press2 = null, over2 = null;
canvas.addEventListener('pointerdown', e => { press2 = { x: e.clientX, y: e.clientY, t: held || thingAt(e), was: held, on: held ? onHeld(e) : true }; if (held) held.fire('pointerdown', e); });
canvas.addEventListener('pointermove', e => { if (press2 && Math.hypot(e.clientX - press2.x, e.clientY - press2.y) > 8) press2.moved = true; if (held) { held.fire('pointermove', e); showAngle(); return; } if (press2 || e.pointerType !== 'mouse') return; hoverThing = thingAt(e); if (over2 && over2 !== hoverThing) over2.fire('pointerleave', e); over2 = hoverThing; canvas.style.cursor = hoverThing ? 'pointer' : ''; if (hoverThing && (hoverThing.n === 'plant' || hoverThing.n === 'pens')) hoverThing.fire('pointermove', e); });
canvas.addEventListener('pointerup', e => { const p = press2; press2 = null; if (held) held.fire('pointerup', e); if (!p || p.moved) return; if (p.was) { if (held === p.was && !p.on) putBack(); } else if (p.t) { drag = null; if (p.t.zoom) pickUp(p.t); else useHere(p.t, e); } });
canvas.addEventListener('pointercancel', e => { press2 = null; if (held) held.fire('pointercancel', e); }); canvas.addEventListener('pointerleave', e => { over2?.fire('pointerleave', e); over2 = hoverThing = null; if (held) held.fire('pointerleave', e); });
canvas.tabIndex = 0;
addEventListener('keydown', e => { if (e.target === angle || e.target === zoom) return; if (held) { if (e.key === 'Escape') { putBack(); return; } held.fire('keydown', e); return; } if (e.key >= '1' && e.key <= '7' && !e.ctrlKey && !e.metaKey && !e.altKey) { const t = THINGS[e.key - 1]; if (t.zoom) pickUp(t); else { t.poked = 6; t.it.poke(); } } });

let W = 0, H = 0, pinned = 0;
let F0 = [0, 0, 1, 1], lifted = 0, RH = 1; const DESK_AT = [];
function frame() { const k = lifted * lifted * (3 - 2 * lifted), [x, y, w, h] = F0.map((v, i) => lerp(v, [0, 0, W, H][i], k)); RH = h; camera.aspect = w / h; camera.setViewOffset(w, h, -x, -y, W, H); }
const layFrame = () => { F0 = W > 640 ? [W * .345, H * .055, W * .645, H * .945] : (y => [0, y, W, Math.max(H - y - 88, 200)])(document.querySelector('.go').getBoundingClientRect().bottom - stage.getBoundingClientRect().top + W * .06); };
function resize() { W = stage.clientWidth; H = stage.clientHeight; if (!W || !H) return; layFrame(); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(W, H, false); frame(); pinned = 0; }
document.fonts?.ready.then(() => resize()); const watch = new ResizeObserver(resize); watch.observe(stage); resize();

let ticks = 0, beatNo = 0, stirred = -1; const hairWas = { yaw: 0, pitch: 0 }, spring = { x: 0, y: 0 };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const blink = t => t < 0 || t > .36 ? 0 : t < .1 ? ss(0, .1, t) : t < .15 ? 1 : 1 - ss(.15, .36, t);
function update(dt) {
  now += dt;
  moveThings(dt); for (const t of THINGS) if (t.inner) tuck(t); { const u = Math.max(...THINGS.map(t => t.u)); if (u !== lifted) { lifted = u; frame(); } }
  for (const k in cam) cam[k] = VIEWS[view][k]; cam.z -= .36 * hi.g; cam.w += .5 * hi.g; cam.h += .38 * hi.g;      // the view follows him a little as he sits back
  turn = damp(turn, turnTo, 7, dt); rig.rotation.y = turn; tilt = damp(tilt, tiltTo, 7, dt);
  const tan = Math.tan(rad(camera.fov / 2)), wide = lerp(cam.w, Math.max(cam.w, cam.h * .9), Math.abs(Math.sin(turn))), dist = Math.max(cam.h / 2 / tan, wide / 2 / (tan * camera.aspect)) + 1, el = Math.max(tilt - cam.back, .12), st = Math.sin(turn), ct = Math.cos(turn), tx0 = cam.x * ct + cam.z * st, tz0 = cam.z * ct - cam.x * st;
  /* two cameras: the one over the desk, and the one each thing was made for. `near2` slides between them */
  home.up.set(0, Math.cos(el), -Math.sin(el)); home.position.set(tx0, cam.y + dist * Math.sin(el), tz0 + dist * Math.cos(el)); home.lookAt(tx0, cam.y, tz0);
  const aimed = V(tx0, cam.y, tz0), half0 = 9.6, way = home.position.clone().sub(aimed); let half = half0, reach = way.length(), f = 0; way.normalize(); camera.up.copy(home.up); key.position.set(-5, 7.4, 13);
  for (const t of THINGS) if (t.u > 0) { const it = t.it, s = t.s, u = t.u, tl = it.tilt, s1 = Math.abs(Math.sin(it.turn)), w = it.wide(), tall = lerp(it.cam.h, Math.max(it.cam.h, w), s1), d = (Math.max(tall / 2 / tan, w / 2 / (tan * camera.aspect)) + .8) * s;
    const goal = V(0, t.eye[0] * s, 0).add(t.rest).applyAxisAngle(V(0, 1, 0), turn); aimed.lerp(goal, u); reach = Math.exp(lerp(Math.log(reach), Math.log(d), u)); way.lerp(V(0, Math.sin(tl), Math.cos(tl)), u).normalize(); camera.up.lerp(V(0, Math.cos(tl), -Math.sin(tl)), u).normalize(); half = Math.exp(lerp(Math.log(half), Math.log(6 * s), u)); key.position.lerp(V(-7, 6.4, 11).multiplyScalar(s), u); f = Math.max(f, u); }
  camera.position.copy(aimed).addScaledVector(way, reach); camera.lookAt(aimed); camera.updateMatrixWorld();
  studio.position.copy(aimed); studio.quaternion.copy(camera.quaternion); scene.environmentRotation.setFromQuaternion(camera.quaternion);
  { const s2 = key.shadow.camera; key.shadow.radius = .115 * (s2.far - s2.near) / (s2.right - s2.left); } key.shadow.blurSamples = 18; key.shadow.intensity = lerp(1, .74, f); key.shadow.normalBias = .03 * Math.max(half / half0, .12); if (queue.length && now > 1.2 && ++ticks % 3 === 0 && (f === 0 || f === 1)) renderer.initTexture(queue.shift());
  const s = key.shadow.camera; if (Math.abs(s.top - half) > .004) { Object.assign(s, { left: -half, right: half, top: half, bottom: -half, near: lerp(1, .2, f), far: lerp(44, 14, f) }); s.updateProjectionMatrix(); }
  rig.updateMatrixWorld(); if (held) { const t = held; t.lens.projectionMatrix.copy(camera.projectionMatrix); t.lens.projectionMatrixInverse.copy(camera.projectionMatrixInverse); t.lens.matrixWorld.copy(turnBack.copy(t.holder.matrixWorld).invert()).multiply(camera.matrixWorld); }
  // where is the camera, seen from his resting head? He looks there, and a little toward the pointer.
  let lx = look.x, ly = look.y; if (now - lastMove > 4) { lx = calm ? 0 : .4 * Math.sin(now * .45) * Math.sin(now * .21 + 1); ly = calm ? 0 : .12 * Math.sin(now * .33 + 2); }
  const near = dist * .34, eyeTo = V(lx * near, -ly * near, 0).applyQuaternion(home.quaternion).add(home.position).sub(body.localToWorld(V(0, -.6, .4))).applyQuaternion(body.getWorldQuaternion(new THREE.Quaternion()).invert()).applyAxisAngle(V(1, 0, 0), HEADBACK).normalize();
  const sees = ss(-.1, .55, eyeTo.z), tx = clamp(Math.atan2(eyeTo.x, Math.max(eyeTo.z, .05)) * 1.3, -1, 1) * sees * hi.g, ty = clamp(-Math.atan2(eyeTo.y, Math.hypot(eyeTo.x, eyeTo.z)) * 1.3, -1, 1) * sees * hi.g;
  glide(hi, sitsBack(), dt, hi.goal ? .9 : 1.5, 'g', 'gv'); glide(arm, now < waveFrom + WAVE + .55 && waveFrom > -50 ? 1 : 0, dt, arm.goal ? .8 : 1.1, 'g', 'gv'); aim.yaw = damp(aim.yaw, tx * .42 + (calm ? 0 : (1 - hi.g) * .13 * Math.sin(now * .55) * Math.sin(now * .23 + 1)), 4.5, dt); aim.pitch = damp(aim.pitch, ty * .4, 4.5, dt);
  // the wave: the forearm swings from the elbow and the hand follows through
  over = !!mouse && !hoverThing && onHim(mouse[0], mouse[1]); away = over ? 0 : away + dt; if (away > .2) armed = true;      // he waves again only after the pointer has left him
  if (over && armed && !drag) { armed = false; if (now - waveFrom > WAVE) waveFrom = now + LIFT; }
  const w = now - waveFrom; wave = w < 0 || w > WAVE ? 0 : ss(0, .1, w) * (1 - ss(WAVE - .16, WAVE, w)); beat = clamp(w / (WAVE - .1), 0, 1) * Math.PI * 4;
  waveQ[1].setFromAxisAngle(ELBOW_AXIS, (Math.sin(beat) * .4 - .03) * wave + (calm ? 0 : Math.sin(now * 1.5) * .022)); waveQ[2].setFromAxisAngle(WRIST_AXIS, Math.sin(beat - .85) * .46 * wave);
  { const busy = performance.now() - typing.at < 260 ? 1 : 0, g = hi.g; typing.k = damp(typing.k, busy, 10, dt); const tapping = (rate, ph) => calm ? 0 : (1 - g) * Math.sin(now * rate + ph) * (.03 * ss(.15, .7, Math.sin(now * .8 + ph * .5)) + .072 * typing.k); hold([upper, elbow, wrist], 0, g, arm.g, waveQ, tapping(13, 0)); hold([upper2, elbow2, wrist2], 1, g, 0, waveQ, tapping(11.3, 1.7)); for (const f of sleeves) f(dt); }
  const breath = calm ? 0 : Math.sin(now * 1.6), lean = calm ? 0 : Math.sin(now * .5);
  headBone.rotation.set(aim.pitch - lerp(-.02, HEADBACK, hi.g) + breath * .006, aim.yaw, -aim.yaw * .1 + lean * .012, 'YXZ'); root.position.set(0, -DROP, LEAN); headBone.position.y = NECK.y + breath * .008;      // the head is carried forward of the shoulders
  if (!calm && dt > 0) {      // hair lags behind the head, then settles
    const vy = (aim.yaw + turn - hairWas.yaw) / dt, vp = (aim.pitch - hairWas.pitch) / dt; hairWas.yaw = aim.yaw + turn; hairWas.pitch = aim.pitch;
    const h = Math.min(dt, .033); for (const [k, goal] of [['x', clamp(-vy * .05, -.09, .09)], ['y', clamp(vp * .05, -.05, .05)]]) { spring[k] += ((goal - sway.uSway.value[k]) * 90 - spring[k] * 9) * h; sway.uSway.value[k] += spring[k] * h; }
    sway.uTime.value = now;
  }
  shirt.scale.set(1 + breath * .0018, 1, 1 + breath * .005);
  eye.x = damp(eye.x, clamp(tx * .75 - aim.yaw, -.42, .42), 13, dt); eye.y = damp(eye.y, clamp(ty * .65 - aim.pitch, -.28, .3), 13, dt);
  if (now > nextBlink) { blinkAt = now; nextBlink = now + (Math.random() < .15 ? .45 : 2.4 + Math.random() * 3.4); }
  const shut = blink(now - blinkAt);
  for (const e of eyes) {
    e.u.uLook.value.set(clamp((eye.x + e.s * .03) * .19, -.066, .066), clamp(-eye.y * .2, -.05, .05)); e.u.uShut.value = shut; e.close(shut);
  }
  joy = damp(joy, w >= 0 && w < WAVE + .5 ? 1 : 0, w < WAVE ? 12 : 3.5, dt); const pep = joy * (calm ? .5 : 1), hop = wave * (calm ? 0 : Math.abs(Math.sin(beat / 2)));
  for (const b of brows) b.b.position.y = .004 - eye.y * .05 - shut * .014 + pep * .022 + (calm ? 0 : .005 * Math.sin(now * 1.3));      // brows up and open
  for (const e of eyes) e.u.uJoy.value = .15 + .55 * joy;
  const say3 = speak((w - .02) / .6), open = Math.min(1, say3[0] + say3[1] + say3[2]), drop = say3.reduce((a, v, i) => a + v * POSES[i].jaw, 0);
  mouthOpen.value = open; throat.visible = open > .01; say3.forEach((v, i) => { head.morphTargetInfluences[i + 1] = v; throat.morphTargetInfluences[i] = v; });
  lowerTeeth.position.y = -drop - .036 + .026 * say3[2]; tongue.position.y = MOUTH.y - .03 - drop * .8; tongue.visible = say3[0] + say3[1] > .12;
  head.morphTargetInfluences[0] = pep * (1 - .8 * open); headBone.rotation.z += wave * Math.sin(beat / 2) * (calm ? .03 : .1); headBone.rotation.x -= pep * .035 - hop * .03;
  sit(hi.g); body.position.y += hop * .055;      // he bounces in his seat
}
let prev = 0; renderer.shadowMap.autoUpdate = false;
function loop(ms) { const dt = Math.min((ms - prev) / 1000 || 0, .05); prev = ms; update(dt); { const stir = hi.g + arm.g * 3 + lifted * 7; if (++beatNo & 1 || Math.abs(stir - stirred) > 1e-4) renderer.shadowMap.needsUpdate = true; stirred = stir; } if (W && H) renderer.render(scene, camera); pin(); flutter(ms / 1000); }
/* ───────────── the page around the scene ───────────── */
let flutter = () => {};
/* the drawn marks are pinned to the desk's top edge, so they sit right at any window size */
const marks = document.getElementById('marks');
let away2 = false; function pin() { const up2 = !!held || lifted > .22; if (up2 !== away2) { away2 = up2; document.documentElement.classList.toggle("held", up2); } if (hi.g > 0) pinned = 0; if (pinned > 1 || lifted) return; pinned++; const r = canvas.getBoundingClientRect(), to = (across, down) => { const p = room.localToWorld(V(-across, DESKTOP, 4.04 - down)).project(camera); return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H]; }, a = to(-4.5, 0), b = to(5.7, 0); marks.style.cssText = `left:${a[0]}px;top:${a[1]}px;width:${b[0] - a[0]}px`; document.getElementById('top').style.setProperty('--mid', a[1] + (b[0] - a[0]) * .24 + 'px'); document.documentElement.classList.add('pinned'); }
const heroBox = document.getElementById('top'); let seen = true; new IntersectionObserver(([e]) => { if (e.isIntersecting === seen) return; seen = e.isIntersecting; prev = performance.now(); renderer.setAnimationLoop(seen ? loop : null); }).observe(heroBox);
/* the butterfly drifts along its dashed line, rests, then drifts back */
{ const fly = document.getElementById('fly'), trail = document.getElementById('trail'), wl = document.getElementById('wl'), wr = document.getElementById('wr'), L = trail.getTotalLength(); let at = .47, from = .47, to = .47, t0 = 0, go = 0, next = 7; const stops = [.47, .16, .8, .3, .66]; let k = 0;
  flutter = (t) => { if (calm && t0 !== 0) return; if (!t0) t0 = t; if (!go && t - t0 > next) { go = t; from = at; k = (k + 1) % stops.length; to = stops[k]; } let sp = 0; if (go) { const u = clamp((t - go) / (Math.abs(to - from) * 11), 0, 1), e = u * u * u * (u * (6 * u - 15) + 10); at = lerp(from, to, e); sp = 30 * u * u * (1 - u) * (1 - u) / 1.9; if (u === 1) { go = 0; t0 = t; next = 5 + Math.random() * 5; } }
    const p = trail.getPointAtLength(at * L), f = lerp(.90, .62, sp) + lerp(.09, .36, sp) * Math.sin(t * lerp(3.2, 17, sp)); fly.setAttribute('transform', `translate(${p.x.toFixed(1)} ${(p.y - 7 + Math.sin(t * 1.3) * 1.6).toFixed(1)})`); wl.setAttribute('transform', `scale(${f.toFixed(3)} 1)`); wr.setAttribute('transform', `scale(${(f * .86).toFixed(3)} 1)`); }; flutter(.001); t0 = 0; }

/* materials are prepared off to the side while the still picture shows; then the live scene takes its place */
update(0); await renderer.compileAsync(scene, camera); await say(); loop(performance.now());
requestAnimationFrame(ms => { loop(ms); loop(ms); document.documentElement.classList.add('ready'); renderer.setAnimationLoop(seen ? loop : null); setTimeout(() => document.getElementById('still')?.remove(), 900); });

/* homepage only: bring in the site's own bar once the hero has scrolled away */
new IntersectionObserver(([e]) => document.body.classList.toggle('past-hero', !e.isIntersecting), { rootMargin: '-80px 0px 0px' }).observe(heroBox);
