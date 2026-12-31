// Interactive 3D hero: a stylized desk scene replacing the flat hero photo
// cluster. Built from plain Three.js primitives (no external model files),
// so it ships as pure code. Click the laptop, journal, folder, phone, plant
// or Adarsh himself to jump to the matching part of the site.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const WOOD = 0x9a6a42;
const WOOD_DARK = 0x6e4527;
const GOLD = 0xd9a441;
const INK = 0x2b2a29;
const SKIN = 0xc98b5e;
const SWEATER = 0xfbf4e6;
const CUSHION = 0xc9a77c;

function stdMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.6,
    metalness: opts.metalness ?? 0.05,
    flatShading: opts.flat ?? true,
  });
}

function makeScreenTexture(topColor, bottomColor, label) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, topColor);
  grad.addColorStop(1, bottomColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.font = '600 46px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, size / 2, size / 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLabelTexture(text, bg, fg) {
  const w = 256, h = 96;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = fg;
  ctx.font = '600 34px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addHotspot(interactive, mesh, action, label) {
  mesh.userData.hotspot = true;
  interactive.push({ mesh, action, label, curScale: 1, targetScale: 1 });
}

function buildDesk(root) {
  const top = new THREE.Mesh(new RoundedBoxGeometry(9.6, 0.5, 5.6, 3, 0.18), stdMat(WOOD, { roughness: 0.55 }));
  top.receiveShadow = true;
  root.add(top);

  const apron = new THREE.Mesh(new RoundedBoxGeometry(9.2, 0.6, 0.5, 2, 0.08), stdMat(WOOD_DARK));
  apron.position.set(0, -0.55, 2.6);
  root.add(apron);

  const knob = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.045, 8, 20), stdMat(GOLD, { metalness: 0.6, roughness: 0.3, flat: false }));
  knob.position.set(0, -0.55, 2.86);
  knob.rotation.x = Math.PI / 2;
  root.add(knob);

  const legGeo = new RoundedBoxGeometry(0.4, 3.4, 0.4, 2, 0.08);
  const legMat = stdMat(WOOD_DARK);
  [[-4.4, -1.95, 2.4], [4.4, -1.95, 2.4], [-4.4, -1.95, -2.4], [4.4, -1.95, -2.4]].forEach((p) => {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(...p);
    leg.castShadow = true;
    root.add(leg);
  });
}

function buildCharacter(root, state) {
  const group = new THREE.Group();
  group.position.set(0, 0.25, -1.1);
  root.add(group);

  const skin = stdMat(SKIN);
  const hairMat = stdMat(INK, { roughness: 0.5 });
  const sweaterMat = stdMat(SWEATER, { roughness: 0.75 });
  const woodMat = stdMat(WOOD_DARK);
  const goldMat = stdMat(GOLD, { metalness: 0.6, roughness: 0.3, flat: false });

  const postGeo = new THREE.CapsuleGeometry(0.09, 1.7, 4, 8);
  [[-1.05, 1.55, -0.55], [1.05, 1.55, -0.55]].forEach((p) => {
    const post = new THREE.Mesh(postGeo, woodMat);
    post.position.set(...p);
    post.castShadow = true;
    group.add(post);
  });
  const rail = new THREE.Mesh(new RoundedBoxGeometry(2.3, 0.16, 0.16, 2, 0.06), woodMat);
  rail.position.set(0, 2.15, -0.6);
  group.add(rail);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.62, 1.0, 6, 12), sweaterMat);
  torso.position.set(0, 1.15, 0);
  torso.castShadow = true;
  group.add(torso);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.22, 10), skin);
  neck.position.set(0, 1.92, 0.02);
  group.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 20, 16), skin);
  head.position.set(0, 2.42, 0.02);
  head.castShadow = true;
  group.add(head);

  const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), hairMat);
  hairTop.position.set(0, 2.5, -0.05);
  hairTop.scale.set(1.05, 1.0, 1.02);
  group.add(hairTop);

  const hairSideGeo = new THREE.SphereGeometry(0.3, 12, 10);
  [[-0.4, 2.15, 0.02], [0.4, 2.15, 0.02]].forEach((p, i) => {
    const chunk = new THREE.Mesh(hairSideGeo, hairMat);
    chunk.position.set(...p);
    chunk.scale.set(0.7, 1.1, 0.9);
    chunk.rotation.z = i === 0 ? 0.3 : -0.3;
    group.add(chunk);
  });

  const band = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.05, 8, 24, Math.PI), hairMat);
  band.rotation.z = Math.PI;
  band.position.set(0, 2.78, 0.02);
  group.add(band);

  const cupGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.14, 14);
  const cushionMat = stdMat(CUSHION);
  [-0.47, 0.47].forEach((x) => {
    const cup = new THREE.Mesh(cupGeo, hairMat);
    cup.rotation.z = Math.PI / 2;
    cup.position.set(x, 2.4, 0.02);
    group.add(cup);
    const cushion = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.035, 8, 14), cushionMat);
    cushion.rotation.y = Math.PI / 2;
    cushion.position.set(x + (x < 0 ? -0.04 : 0.04), 2.4, 0.02);
    group.add(cushion);
  });

  const eyeMat = stdMat(INK, { roughness: 0.3 });
  const eyeGeo = new THREE.SphereGeometry(0.045, 8, 8);
  [[-0.16, 2.46, 0.42], [0.16, 2.46, 0.42]].forEach((p) => {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(...p);
    group.add(eye);
  });

  const necklace = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.02, 8, 20), goldMat);
  necklace.rotation.x = Math.PI / 2;
  necklace.position.set(0, 1.56, 0.4);
  group.add(necklace);
  const pendant = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), goldMat);
  pendant.position.set(0, 1.42, 0.46);
  group.add(pendant);

  const restArm = new THREE.Group();
  restArm.position.set(-0.6, 1.55, 0.1);
  const restUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.55, 4, 8), sweaterMat);
  restUpper.rotation.z = 0.9;
  restUpper.position.set(-0.2, -0.1, 0.15);
  restArm.add(restUpper);
  const restHand = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), skin);
  restHand.position.set(-0.55, -0.35, 0.45);
  restArm.add(restHand);
  group.add(restArm);

  const waveShoulder = new THREE.Group();
  waveShoulder.position.set(0.58, 1.85, 0.05);
  const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.5, 4, 8), sweaterMat);
  upperArm.rotation.z = -1.0;
  upperArm.position.set(0.15, 0.15, 0);
  waveShoulder.add(upperArm);

  const waveForearm = new THREE.Group();
  waveForearm.position.set(0.42, 0.55, 0);
  const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.45, 4, 8), sweaterMat);
  forearm.position.set(0, 0.25, 0);
  waveForearm.add(forearm);
  const hand = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), skin);
  hand.position.set(0, 0.52, 0);
  waveForearm.add(hand);
  waveShoulder.add(waveForearm);
  group.add(waveShoulder);

  state.waveShoulder = waveShoulder;
  state.waveForearm = waveForearm;

  return group;
}

function buildLaptop(root, interactive) {
  const group = new THREE.Group();
  group.position.set(-1.5, 0.26, 0.5);
  root.add(group);

  const baseMat = stdMat(0xf5efe4, { roughness: 0.5 });
  const base = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.1, 1.05, 3, 0.06), baseMat);
  base.position.y = 0.05;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  const kbInset = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.85), stdMat(INK, { roughness: 0.8 }));
  kbInset.rotation.x = -Math.PI / 2;
  kbInset.position.y = 0.101;
  group.add(kbInset);

  const screenGroup = new THREE.Group();
  screenGroup.position.set(0, 0.1, -0.48);
  screenGroup.rotation.x = -1.95;
  group.add(screenGroup);

  const screenBack = new THREE.Mesh(new RoundedBoxGeometry(1.5, 1.0, 0.08, 3, 0.06), baseMat);
  screenBack.position.y = 0.5;
  screenBack.castShadow = true;
  screenGroup.add(screenBack);

  const screenTex = makeScreenTexture('#9b8cf0', '#5eb8e4', '6:32');
  const screenFace = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.8), new THREE.MeshBasicMaterial({ map: screenTex }));
  screenFace.position.set(0, 0.5, 0.045);
  screenGroup.add(screenFace);

  addHotspot(interactive, group, () => scrollToWork(), 'See my work');
}

function buildJournal(root, interactive) {
  const group = new THREE.Group();
  group.position.set(-3.1, 0.26, 0.35);
  group.rotation.y = 0.15;
  root.add(group);

  const body = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.18, 1.5, 2, 0.05), stdMat(0x2b3a67, { roughness: 0.5 }));
  body.position.y = 0.09;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const spine = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.19, 1.5, 2, 0.04), stdMat(GOLD, { metalness: 0.4, roughness: 0.4, flat: false }));
  spine.position.set(-0.48, 0.09, 0);
  group.add(spine);

  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.2), new THREE.MeshStandardMaterial({ map: makeLabelTexture('Journal', '#fbf4e6', '#2b2a29'), roughness: 0.8 }));
  label.rotation.x = -Math.PI / 2;
  label.position.set(0.15, 0.182, 0);
  group.add(label);

  addHotspot(interactive, group, () => openResume(), 'Read my résumé');
}

function buildFolder(root, interactive) {
  const group = new THREE.Group();
  group.position.set(3.2, 0.26, 0.3);
  group.rotation.y = -0.12;
  root.add(group);

  const body = new THREE.Mesh(new RoundedBoxGeometry(1.35, 0.14, 1.65, 2, 0.05), stdMat(0xf5a623, { roughness: 0.55 }));
  body.position.y = 0.07;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.24), new THREE.MeshStandardMaterial({ map: makeLabelTexture('Projects', '#fbf4e6', '#2b2a29'), roughness: 0.8 }));
  label.rotation.x = -Math.PI / 2;
  label.position.set(0, 0.142, 0.1);
  group.add(label);

  addHotspot(interactive, group, () => scrollToWork(), 'See my work');
}

function buildPhone(root, interactive) {
  const group = new THREE.Group();
  group.position.set(1.55, 0.26, 1.55);
  group.rotation.y = -0.3;
  group.rotation.x = 0.55;
  root.add(group);

  const bodyMat = stdMat(0x9b8cf0, { roughness: 0.45 });
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.45, 0.9, 0.06, 2, 0.08), bodyMat);
  body.position.y = 0.46;
  body.castShadow = true;
  group.add(body);

  const screenTex = makeScreenTexture('#f58ba0', '#5eb8e4', '6:32');
  const screenFace = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.8), new THREE.MeshBasicMaterial({ map: screenTex }));
  screenFace.position.set(0, 0.46, 0.035);
  group.add(screenFace);

  addHotspot(interactive, group, () => openPhone(), 'Look at my phone');
}

function buildPlant(root, interactive, state) {
  const group = new THREE.Group();
  group.position.set(-3.6, 0.26, 1.7);
  root.add(group);

  const potMat = stdMat(0xc06b45, { roughness: 0.65 });
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.28, 0.5, 14), potMat);
  pot.position.y = 0.25;
  pot.castShadow = true;
  pot.receiveShadow = true;
  group.add(pot);

  const dirt = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 14), stdMat(0x3f2d22));
  dirt.position.y = 0.5;
  group.add(dirt);

  const leaves = new THREE.Group();
  leaves.position.y = 0.52;
  const leafMat = stdMat(0x4c8c5b, { roughness: 0.6 });
  const leafMat2 = stdMat(0x6aa66e, { roughness: 0.6 });
  const leafCount = 7;
  for (let i = 0; i < leafCount; i++) {
    const angle = (i / leafCount) * Math.PI * 2;
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.55, 6), i % 2 ? leafMat : leafMat2);
    leaf.position.set(Math.cos(angle) * 0.14, 0.26, Math.sin(angle) * 0.14);
    leaf.rotation.x = Math.cos(angle) * 0.3 + 0.1;
    leaf.rotation.z = Math.sin(angle) * -0.3;
    leaf.castShadow = true;
    leaves.add(leaf);
  }
  group.add(leaves);

  state.plantLeaves = leaves;
  state.plantWiggleStart = null;

  addHotspot(interactive, group, () => {
    state.plantWiggleStart = state.clock ? state.clock.getElapsedTime() : 0;
  }, 'Say hi to the plant');
}

function buildPenCup(root) {
  const group = new THREE.Group();
  group.position.set(3.4, 0.26, -1.4);
  root.add(group);

  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.4, 14), stdMat(0xfbf4e6, { roughness: 0.4 }));
  cup.position.y = 0.2;
  cup.castShadow = true;
  group.add(cup);

  const penColors = [0x5eb8e4, 0xf58ba0, 0xf5a623];
  penColors.forEach((color, i) => {
    const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.7, 8), stdMat(color, { roughness: 0.4 }));
    pen.position.set((i - 1) * 0.08, 0.5, (i - 1) * 0.03);
    pen.rotation.z = (i - 1) * 0.25;
    group.add(pen);
  });
}

function scrollToWork() {
  document.getElementById('work')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function goAbout() {
  window.location.href = 'about.html';
}

function openResume() {
  window.open('https://docs.google.com/document/d/17h42TiYOHcUaAq26e9CIxp-ldGM8yglsutl0dhBler0/edit?usp=sharing', '_blank', 'noopener');
}

function openPhone() {
  const modal = document.getElementById('phoneModal');
  if (!modal || modal.open) return;
  modal.showModal();
  // Loaded on first open, so it costs nothing until someone clicks the phone.
  const frame = modal.querySelector('iframe');
  if (!frame.getAttribute('src')) frame.src = frame.dataset.src;
}

function closePhone() {
  document.getElementById('phoneModal')?.close();
}

document.querySelector('.phone-modal__close')?.addEventListener('click', closePhone);
window.addEventListener('message', (e) => {
  const frame = document.querySelector('#phoneModal iframe');
  if (e.source === frame?.contentWindow && e.data === 'close-phone') closePhone();
});

function showFallback() {
  clearTimeout(window.__hero3dFallbackTimer);
  document.querySelector('.hero3d-wrap')?.classList.add('is-fallback');
}

function hideFallback() {
  clearTimeout(window.__hero3dFallbackTimer);
  document.querySelector('.hero3d-wrap')?.classList.remove('is-fallback');
}

function init() {
  const container = document.getElementById('hero3d');
  if (!container) return;

  let gl;
  try {
    const testCanvas = document.createElement('canvas');
    gl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
  } catch (e) {
    gl = null;
  }
  if (!gl) {
    showFallback();
    return;
  }

  const hint = document.getElementById('hero3dHint');
  const defaultHint = hint ? hint.textContent : '';
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const state = { clock: null, waveShoulder: null, waveForearm: null, plantLeaves: null, plantWiggleStart: null };
  const interactive = [];

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 6.4, 10.2);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const hemi = new THREE.HemisphereLight(0xfff3dd, 0x6b5a46, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff6e8, 1.15);
  sun.position.set(-4, 8, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -6;
  sun.shadow.camera.right = 6;
  sun.shadow.camera.top = 6;
  sun.shadow.camera.bottom = -6;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xbcd8ff, 0.35);
  fill.position.set(5, 3, -4);
  scene.add(fill);

  const root = new THREE.Group();
  scene.add(root);

  buildDesk(root);
  const characterGroup = buildCharacter(root, state);
  addHotspot(interactive, characterGroup, () => goAbout(), 'Get to know me');
  buildLaptop(root, interactive);
  buildJournal(root, interactive);
  buildFolder(root, interactive);
  buildPhone(root, interactive);
  buildPlant(root, interactive, state);
  buildPenCup(root);

  camera.lookAt(0, 1.6, 0);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1.6, 0);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.minPolarAngle = Math.PI / 3.2;
  controls.maxPolarAngle = Math.PI / 2.3;
  controls.minAzimuthAngle = -Math.PI / 7;
  controls.maxAzimuthAngle = Math.PI / 7;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.autoRotate = !prefersReducedMotion;
  controls.autoRotateSpeed = 0.6;
  controls.update();

  let resumeTimer = null;
  controls.addEventListener('start', () => {
    controls.autoRotate = false;
    clearTimeout(resumeTimer);
  });
  controls.addEventListener('end', () => {
    resumeTimer = setTimeout(() => {
      if (!prefersReducedMotion) controls.autoRotate = true;
    }, 2500);
  });

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let hovered = null;
  let downPos = null;

  function setPointerFromEvent(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function pickHotspot() {
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(interactive.map((h) => h.mesh), true);
    if (!hits.length) return null;
    let obj = hits[0].object;
    while (obj && !obj.userData.hotspot) obj = obj.parent;
    return obj ? interactive.find((h) => h.mesh === obj) : null;
  }

  function setHovered(hit) {
    if (hit === hovered) return;
    if (hovered) hovered.targetScale = 1;
    hovered = hit;
    if (hovered) hovered.targetScale = 1.08;
    renderer.domElement.style.cursor = hovered ? 'pointer' : 'grab';
    if (hint) hint.textContent = hovered ? hovered.label : defaultHint;
  }

  renderer.domElement.addEventListener('pointermove', (e) => {
    setPointerFromEvent(e);
    setHovered(pickHotspot());
  });
  renderer.domElement.addEventListener('pointerleave', () => setHovered(null));
  renderer.domElement.addEventListener('pointerdown', (e) => {
    downPos = { x: e.clientX, y: e.clientY };
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!downPos) return;
    const dx = e.clientX - downPos.x;
    const dy = e.clientY - downPos.y;
    downPos = null;
    if (Math.hypot(dx, dy) > 6) return;
    setPointerFromEvent(e);
    const hit = pickHotspot();
    if (hit) hit.action();
  });

  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  window.addEventListener('resize', resize);
  resize();

  const clock = new THREE.Clock();
  state.clock = clock;

  function animateFrame() {
    const t = clock.getElapsedTime();

    if (state.waveShoulder) {
      state.waveShoulder.rotation.z = Math.sin(t * 2.2) * 0.12 - 1.0;
      state.waveForearm.rotation.z = Math.sin(t * 2.6 + 0.4) * 0.35;
    }

    if (state.plantWiggleStart !== null && state.plantLeaves) {
      const dt = t - state.plantWiggleStart;
      if (dt < 1.2) {
        const decay = 1 - dt / 1.2;
        state.plantLeaves.rotation.z = Math.sin(dt * 14) * 0.25 * decay;
      } else {
        state.plantLeaves.rotation.z = 0;
        state.plantWiggleStart = null;
      }
    }

    interactive.forEach((entry) => {
      entry.curScale += (entry.targetScale - entry.curScale) * 0.2;
      entry.mesh.scale.setScalar(entry.curScale);
    });

    controls.update();
    renderer.render(scene, camera);
  }

  if (prefersReducedMotion) {
    animateFrame();
    hideFallback();
  } else {
    hideFallback();
    renderer.setAnimationLoop(animateFrame);
  }
}

try {
  init();
} catch (e) {
  console.error('hero3d init failed', e);
  showFallback();
}
