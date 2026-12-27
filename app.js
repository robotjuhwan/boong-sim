/**
 * BOONG-M3-Ultra Rev I — Browser-Native Three.js + C++17 WebAssembly 3D Digital Twin
 * ----------------------------------------------------------------------------------
 * Runs 100% client-side on static hosting (e.g. https://poul.kr/boong-sim/) with
 * ZERO backend server and ZERO external CDNs!
 * Loads all 47 actual Rev I CAD STL meshes (`./parts_revI/*.stl`) and drives every
 * actuator, heater glow, Y-Laydown stream, 3-fish filling/browning/ejection, steam
 * exhaust, and 6-DOF motorcycle lean directly from compiled `boong_fw.wasm`!
 */

import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { STLLoader } from './vendor/STLLoader.js';
import { WasmDigitalTwinEngine } from './wasm_hil_engine.js';

// ---------------------------------------------------------------------------
// PBR Material Palette matched to Rev I Studio CAD Renders
// ---------------------------------------------------------------------------
function makeMaterial(matKey) {
  const specs = {
    dark_epdm_rubber:       { color: 0x1b1e24, roughness: 0.90, metalness: 0.05 },
    anodized_dark_chassis:  { color: 0x2a313c, roughness: 0.42, metalness: 0.78 },
    charcoal_epp_foam:      { color: 0x222731, roughness: 0.88, metalness: 0.04 },
    dark_pcb_bezel:         { color: 0x154734, roughness: 0.48, metalness: 0.25 },
    embossed_foil_ceramic:  { color: 0xd0d6df, roughness: 0.36, metalness: 0.82 },
    gunmetal_ptfe_aluminum: { color: 0x454f5e, roughness: 0.35, metalness: 0.72 },
    peek_amber_polymer:     { color: 0xc28b3c, roughness: 0.36, metalness: 0.08, transparent: true, opacity: 0.78 },
    ptfe_dam_cyan:          { color: 0x14d8e8, roughness: 0.28, metalness: 0.12, emissive: 0x053a44, emissiveIntensity: 0.45 },
    white_ptfe_blade:       { color: 0xf0f4f8, roughness: 0.32, metalness: 0.05 },
    copper_metal:           { color: 0xd97642, roughness: 0.28, metalness: 0.88, emissive: 0x000000, emissiveIntensity: 0.0 },
    preheat_copper_glow:    { color: 0xe6843c, roughness: 0.26, metalness: 0.85, emissive: 0x000000, emissiveIntensity: 0.0 },
    anodized_red_latch:     { color: 0xdc2626, roughness: 0.34, metalness: 0.65 },
    polished_chrome:        { color: 0xdbe3ee, roughness: 0.16, metalness: 0.94 },
    golden_baked_pastry:    { color: 0xe3b963, roughness: 0.65, metalness: 0.02 },
    red_bean_paste:         { color: 0x611c24, roughness: 0.52, metalness: 0.05 },
    custard_cream:          { color: 0xf4c44e, roughness: 0.40, metalness: 0.04 },
    anodized_blue_bayonet:  { color: 0x2563eb, roughness: 0.32, metalness: 0.72 },
    brushed_stainless_steel:{ color: 0xb7c2cf, roughness: 0.28, metalness: 0.86 },
    machined_brass:         { color: 0xd4a438, roughness: 0.26, metalness: 0.88 },
    dark_motor_housing:     { color: 0x202630, roughness: 0.55, metalness: 0.52 },
    clear_polycarbonate:    { color: 0xbbeeff, roughness: 0.10, metalness: 0.05, transparent: true, opacity: 0.26 },
    safety_orange_handle:   { color: 0xf97316, roughness: 0.36, metalness: 0.18 },
    dough_pouch_cream:      { color: 0xf3e5ab, roughness: 0.55, metalness: 0.02 },
    ice_blue_pcm_gel:       { color: 0x38bdf8, roughness: 0.22, metalness: 0.10, transparent: true, opacity: 0.68 },
    spring_steel_silver:    { color: 0x9aa6b5, roughness: 0.25, metalness: 0.88 },
  };
  const cfg = specs[matKey] || { color: 0x94a3b8, roughness: 0.5, metalness: 0.3 };
  return new THREE.MeshStandardMaterial({ ...cfg, side: THREE.DoubleSide });
}

// ---------------------------------------------------------------------------
// Three.js Scene Setup
// ---------------------------------------------------------------------------
const canvasHost = document.getElementById('canvasHost');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b101b);
scene.fog = new THREE.FogExp2(0x0b101b, 0.55);

const camera = new THREE.PerspectiveCamera(
  40,
  Math.max(1, canvasHost.clientWidth) / Math.max(1, canvasHost.clientHeight),
  0.01,
  20
);
camera.position.set(0.44, 0.30, 0.48);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(canvasHost.clientWidth, canvasHost.clientHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.localClippingEnabled = true;
canvasHost.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.target.set(0, 0.11, 0.0);
controls.minDistance = 0.16;
controls.maxDistance = 1.65;

// Studio + Motorcycle Lighting
scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.95));

const keyLight = new THREE.DirectionalLight(0xfff4e4, 2.0);
keyLight.position.set(0.8, 1.3, 0.9);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0x7dd3fc, 0.95);
fillLight.position.set(-0.9, 0.5, 0.5);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xf97316, 0.75);
rimLight.position.set(0.1, 0.6, -1.1);
scene.add(rimLight);

// ---------------------------------------------------------------------------
// Stylized Winter Delivery Road + Motorcycle Rear Tail-Rack Rig
// ---------------------------------------------------------------------------
const roadGroup = new THREE.Group();
scene.add(roadGroup);

const roadPlane = new THREE.Mesh(
  new THREE.PlaneGeometry(6.0, 12.0),
  new THREE.MeshStandardMaterial({ color: 0x121824, roughness: 0.92, metalness: 0.05 })
);
roadPlane.rotation.x = -Math.PI / 2;
roadPlane.position.y = -0.17;
roadPlane.receiveShadow = true;
roadGroup.add(roadPlane);

const laneStripes = [];
const stripeMat = new THREE.MeshBasicMaterial({ color: 0x334155 });
const centerMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.55 });
for (let i = -8; i <= 8; i++) {
  const s = new THREE.Mesh(new THREE.PlaneGeometry(0.035, 0.34), centerMat);
  s.rotation.x = -Math.PI / 2;
  s.position.set(0, -0.168, i * 0.70);
  roadGroup.add(s);
  laneStripes.push(s);

  for (const sx of [-0.62, 0.62]) {
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.55), stripeMat);
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(sx, -0.168, i * 0.70);
    roadGroup.add(edge);
    laneStripes.push(edge);
  }
}

const bikeRig = new THREE.Group();
scene.add(bikeRig);

(function buildMotorcycleRack() {
  const rackMat = new THREE.MeshStandardMaterial({ color: 0x1f2733, roughness: 0.45, metalness: 0.82 });
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xff2222, emissive: 0xdc2626, emissiveIntensity: 1.4, roughness: 0.2
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x13161c, roughness: 0.95 });

  for (const x of [-0.155, 0.155]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.32, 12), rackMat);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(x, -0.014, 0.0);
    bikeRig.add(rail);

    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.13, 10), rackMat);
    strut.rotation.x = 0.42;
    strut.position.set(x, -0.068, -0.05);
    bikeRig.add(strut);
  }
  for (const z of [-0.135, 0.135]) {
    const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.33, 12), rackMat);
    cross.rotation.z = Math.PI / 2;
    cross.position.set(0, -0.014, z);
    bikeRig.add(cross);
  }
  const fender = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.34), rackMat);
  fender.position.set(0, -0.095, -0.02);
  bikeRig.add(fender);

  const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.024, 0.016), tailLightMat);
  tailLight.position.set(0, -0.088, 0.154);
  tailLight.name = 'brakeLight';
  bikeRig.add(tailLight);

  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.095, 24), tireMat);
  wheel.rotation.z = Math.PI / 2;
  wheel.position.set(0, -0.105, -0.04);
  bikeRig.add(wheel);
})();

// ---------------------------------------------------------------------------
// CAD Root Group (Exact Rev I mm coordinates, Z-up -> Y-up)
// ---------------------------------------------------------------------------
const cadRoot = new THREE.Group();
cadRoot.rotation.x = -Math.PI / 2;
bikeRig.add(cadRoot);

const staticGroup = new THREE.Group();
const cutawayGroup = new THREE.Group();
const pistonGroup = new THREE.Group();
const damGroup = new THREE.Group();
const nozzleXGroup = new THREE.Group();
const nozzleYGroup = new THREE.Group();
const ejectorGroup = new THREE.Group();
const drawerGroup = new THREE.Group();
const fishGroups = [new THREE.Group(), new THREE.Group(), new THREE.Group()];

cadRoot.add(staticGroup, cutawayGroup, pistonGroup, damGroup, nozzleXGroup, ejectorGroup, drawerGroup);
nozzleXGroup.add(nozzleYGroup);
fishGroups.forEach((g) => cadRoot.add(g));

let lowerHeaterMat = null;
let upperHeaterMat = null;
let preheatBandMat = null;
let damGateMat = null;
const cutawayMaterials = [];
const fishParts = [
  { shell: null, coreRB: null, coreCU: null, halfRB: null, halfCU: null, shellMat: null },
  { shell: null, coreRB: null, coreCU: null, halfRB: null, halfCU: null, shellMat: null },
  { shell: null, coreRB: null, coreCU: null, halfRB: null, halfCU: null, shellMat: null },
];

// Telescopic Y-Laydown Co-Axial Delivery Snout + Extrusion Jet
const nozzleTipMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.22, metalness: 0.90 });
const doughJetMat = new THREE.MeshStandardMaterial({ color: 0xf4e8be, roughness: 0.45, metalness: 0.02, transparent: true, opacity: 0.92 });
const coreJetMat = new THREE.MeshStandardMaterial({ color: 0x6b1d26, roughness: 0.45, metalness: 0.04, transparent: true, opacity: 0.95 });

const telescopicTube = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 1.0, 14), nozzleTipMat);
nozzleXGroup.add(telescopicTube);

const dropperOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.007, 0.018, 16), nozzleTipMat);
dropperOuter.rotation.x = Math.PI / 2;
dropperOuter.position.set(0, 0, 0.088);
nozzleYGroup.add(dropperOuter);

const doughStream = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0085, 0.018, 14), doughJetMat);
doughStream.rotation.x = Math.PI / 2;
doughStream.position.set(0, 0, 0.072);
doughStream.visible = false;
nozzleYGroup.add(doughStream);

const coreStream = new THREE.Mesh(new THREE.CylinderGeometry(0.0040, 0.0052, 0.019, 12), coreJetMat);
coreStream.rotation.x = Math.PI / 2;
coreStream.position.set(0, 0, 0.072);
coreStream.visible = false;
nozzleYGroup.add(coreStream);

// Steam Exhaust Plume Particles
const steamParticles = [];
const steamGeo = new THREE.SphereGeometry(0.008, 10, 10);
const steamGroup = new THREE.Group();
cadRoot.add(steamGroup);
for (let i = 0; i < 36; i++) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.0, depthWrite: false });
  const m = new THREE.Mesh(steamGeo, mat);
  const cav = i % 3;
  const cx = [-0.086, 0.0, 0.086][cav];
  m.position.set(cx, -0.030, 0.122);
  steamGroup.add(m);
  steamParticles.push({
    mesh: m,
    cav,
    cx,
    phase: i / 36,
    driftX: (Math.random() - 0.5) * 0.014,
    driftY: (Math.random() - 0.5) * 0.014,
  });
}

// ---------------------------------------------------------------------------
// Load ALL 47 Real Rev I CAD STL Parts via Relative Paths (`./parts_revI/`)
// ---------------------------------------------------------------------------
const CUTAWAY_PREFIXES = [
  '02a_Ultra28L_EPP_Box',
  '03c_OvenRoof',
  '03d_RamAir',
  '03f_ColdDeck',
  '04a_TopFlat',
  '04b_LayFlat',
  '04c_LayFlat',
  '04d_LayFlat',
  '04e_LayFlat',
  '04f_Lid_Integrated',
];
const PISTON_PARTS = new Set([
  '06c_Vented_Telescopic_Upper_Pistons',
  '06j_Top_SteamVent_PTFE_Caps',
  '06e_Upper_48V_Heaters',
]);
const NOZZLE_X_PARTS = new Set([
  '05f_Traversing_YLaydown_CoAxial_Head',
  '05g_RearCompact_Brass_3WayValve',
  '05h_Inner_17mm_CoreTube',
  '05i_Bayonet_Lock_Collar',
  '05l_YLaydown_Traverse_SlideRods',
]);

let isCutaway = true;

function applyCutawayVisuals() {
  for (const item of cutawayMaterials) {
    if (isCutaway) {
      item.mat.transparent = true;
      item.mat.opacity = item.xrayOpacity;
      item.mat.depthWrite = false;
    } else {
      item.mat.transparent = item.origTransparent;
      item.mat.opacity = item.origOpacity;
      item.mat.depthWrite = !item.origTransparent;
    }
    item.mat.needsUpdate = true;
  }
}

async function loadAllCadParts() {
  const loadingText = document.getElementById('loadingText');
  const manifestRes = await fetch('./manifest.json');
  const manifest = await manifestRes.json();
  const parts = manifest.parts || [];
  const loader = new STLLoader();

  let loaded = 0;
  let coreFullGeo = null;
  let coreHalfRBGeo = null;
  let coreHalfCUGeo = null;

  const jobs = parts.map((p) => {
    const fname = `${p.name}.stl`;
    return new Promise((resolve) => {
      loader.load(
        `./parts_revI/${fname}`,
        (geo) => {
          geo.scale(0.001, 0.001, 0.001);
          geo.computeVertexNormals();
          loaded++;
          loadingText.textContent = `실물 Rev I 3D CAD STL 로딩 중 (${loaded}/${parts.length})...`;

          const mat = makeMaterial(p.material);
          const mesh = new THREE.Mesh(geo, mat);
          mesh.name = p.name;
          mesh.castShadow = true;
          mesh.receiveShadow = true;

          if (p.name === '06d_Lower_48V_Heaters') lowerHeaterMat = mat;
          if (p.name === '06e_Upper_48V_Heaters') upperHeaterMat = mat;
          if (p.name === '05b_Copper_240W_PreHeat_Bands') preheatBandMat = mat;
          if (p.name === '06i_Retractable_Front_PTFE_DamGate') {
            damGateMat = mat;
            damGroup.add(mesh);
          } else if (PISTON_PARTS.has(p.name)) {
            pistonGroup.add(mesh);
          } else if (NOZZLE_X_PARTS.has(p.name)) {
            nozzleXGroup.add(mesh);
          } else if (p.name === '06h_Auto_PTFE_Ejector_Bar') {
            ejectorGroup.add(mesh);
          } else if (p.name === '08c_Front_3pc_Crisp_Drawer' || p.name === '08d_Drawer_Pull_Handle') {
            drawerGroup.add(mesh);
          } else if (p.name.startsWith('07a_Fish_Shell_Cav')) {
            const idx = parseInt(p.name.slice(-1), 10) - 1;
            const cx = [-0.086, 0.0, 0.086][idx];
            geo.translate(-cx, 0.0801, -0.072);
            mesh.position.set(0, 0, 0);
            fishParts[idx].shell = mesh;
            fishParts[idx].shellMat = mat;
            fishGroups[idx].position.set(cx, -0.0801, 0.072);
            fishGroups[idx].add(mesh);
          } else if (p.name === '07b_Fish_Core_Cav1_RedBean') {
            geo.translate(0.086, 0.0801, -0.072);
            coreFullGeo = geo;
          } else if (p.name === '07b_Fish_Core_Cav2_RB') {
            geo.translate(0.0, 0.0801, -0.072);
            coreHalfRBGeo = geo;
          } else if (p.name === '07c_Fish_Core_Cav2_CU') {
            geo.translate(0.0, 0.0801, -0.072);
            coreHalfCUGeo = geo;
          } else if (p.name === '07b_Fish_Core_Cav3_Custard') {
            // Reused via coreFullGeo for dynamic per-cavity flavor switching
          } else if (CUTAWAY_PREFIXES.some((pre) => p.name.startsWith(pre))) {
            const xrayOpacity = p.name.startsWith('02a_') ? 0.11 : 0.14;
            cutawayMaterials.push({
              mat,
              origTransparent: mat.transparent,
              origOpacity: mat.opacity,
              xrayOpacity,
            });
            cutawayGroup.add(mesh);
          } else {
            staticGroup.add(mesh);
          }
          resolve();
        },
        undefined,
        (err) => {
          console.error('Failed loading STL:', fname, err);
          resolve();
        }
      );
    });
  });

  await Promise.all(jobs);

  const rbMat = makeMaterial('red_bean_paste');
  const cuMat = makeMaterial('custard_cream');
  for (let i = 0; i < 3; i++) {
    if (coreFullGeo) {
      const mRB = new THREE.Mesh(coreFullGeo, rbMat);
      const mCU = new THREE.Mesh(coreFullGeo, cuMat);
      mRB.visible = false;
      mCU.visible = false;
      fishGroups[i].add(mRB, mCU);
      fishParts[i].coreRB = mRB;
      fishParts[i].coreCU = mCU;
    }
    if (coreHalfRBGeo && coreHalfCUGeo) {
      // Match C++ firmware M5 valve flip: Tail (-74..-30mm) = Red Bean, Head (-30..+13.5mm) = Custard
      const hTailRB = new THREE.Mesh(coreHalfCUGeo, rbMat);
      const hHeadCU = new THREE.Mesh(coreHalfRBGeo, cuMat);
      hTailRB.visible = false;
      hHeadCU.visible = false;
      fishGroups[i].add(hTailRB, hHeadCU);
      fishParts[i].halfRB = hTailRB;
      fishParts[i].halfCU = hHeadCU;
    }
    fishGroups[i].visible = false;
  }

  applyCutawayVisuals();
}

// ---------------------------------------------------------------------------
// Camera Presets
// ---------------------------------------------------------------------------
const CAM_PRESETS = {
  hero:  { pos: [0.44, 0.30, 0.48], target: [0.0, 0.10, 0.0] },
  mold:  { pos: [0.22, 0.21, 0.28], target: [0.0, 0.085, 0.02] },
  front: { pos: [0.02, 0.14, 0.44], target: [0.0, 0.075, 0.06] },
  rear:  { pos: [-0.30, 0.22, -0.44], target: [0.0, 0.095, -0.05] },
  bike:  { pos: [0.68, 0.28, 0.68], target: [0.0, 0.04, 0.0] },
};

let camAnim = null;
function goCamera(name) {
  const p = CAM_PRESETS[name];
  if (!p) return;
  camAnim = {
    t: 0,
    fromPos: camera.position.clone(),
    toPos: new THREE.Vector3(...p.pos),
    fromTarget: controls.target.clone(),
    toTarget: new THREE.Vector3(...p.target),
  };
}

// ---------------------------------------------------------------------------
// Live Oscilloscope Canvas
// ---------------------------------------------------------------------------
const scopeCanvas = document.getElementById('scopeCanvas');
const scopeCtx = scopeCanvas.getContext('2d');
const scopeHist = { tLower: [], tBarrel: [], iTot: [], imuG: [] };
const MAX_SCOPE = 150;

function pushScope(snap) {
  scopeHist.tLower.push(snap.sensors.t_lower_mold_c);
  scopeHist.tBarrel.push(snap.sensors.t_barrel_wall_c);
  scopeHist.iTot.push(snap.batch.est_total_current_a * 8.0);
  scopeHist.imuG.push(snap.sensors.imu_g_dyn * 80.0);
  for (const k of Object.keys(scopeHist)) {
    if (scopeHist[k].length > MAX_SCOPE) scopeHist[k].shift();
  }
}

function drawScope() {
  const w = scopeCanvas.width;
  const h = scopeCanvas.height;
  scopeCtx.clearRect(0, 0, w, h);

  scopeCtx.strokeStyle = 'rgba(148,163,184,0.12)';
  scopeCtx.lineWidth = 1;
  for (const val of [55, 100, 150, 195, 213.6]) {
    const y = h - (val / 240) * (h - 10) - 5;
    scopeCtx.beginPath();
    scopeCtx.moveTo(0, y);
    scopeCtx.lineTo(w, y);
    scopeCtx.stroke();
  }

  const yCap = h - (213.6 / 240) * (h - 10) - 5;
  scopeCtx.save();
  scopeCtx.setLineDash([4, 4]);
  scopeCtx.strokeStyle = 'rgba(56,189,248,0.45)';
  scopeCtx.beginPath();
  scopeCtx.moveTo(0, yCap);
  scopeCtx.lineTo(w, yCap);
  scopeCtx.stroke();
  scopeCtx.restore();

  const series = [
    { data: scopeHist.tLower, color: '#f97316' },
    { data: scopeHist.tBarrel, color: '#facc15' },
    { data: scopeHist.iTot, color: '#38bdf8' },
    { data: scopeHist.imuG, color: '#f43f5e' },
  ];

  for (const s of series) {
    if (s.data.length < 2) continue;
    scopeCtx.strokeStyle = s.color;
    scopeCtx.lineWidth = 1.6;
    scopeCtx.beginPath();
    for (let i = 0; i < s.data.length; i++) {
      const x = (i / (MAX_SCOPE - 1)) * w;
      const clamped = Math.max(0, Math.min(240, s.data[i]));
      const y = h - (clamped / 240) * (h - 10) - 5;
      if (i === 0) scopeCtx.moveTo(x, y);
      else scopeCtx.lineTo(x, y);
    }
    scopeCtx.stroke();
  }
}

// ---------------------------------------------------------------------------
// Direct In-Browser C++ WASM Engine State & Visual Interpolators
// ---------------------------------------------------------------------------
let engine = null;
let latestSnap = null;
let simSpeed = 5;
let isPaused = false;
let lastRenderedLogSig = '';

const rawDoughColor = new THREE.Color(0xf4e8c1);
const bakedCrustColor = new THREE.Color(0xb85e16);
const tmpColor = new THREE.Color();

const vis = {
  xMm: 0,
  yMm: 30.5,
  pistonMm: 36,
  damMm: 0,
  ejectorMm: 0,
  rollDeg: 0,
  pitchDeg: 0,
  heaveMm: 0,
  drawerOpenMm: 0,
};

function updateDomFromSnap(snap) {
  if (!snap) return;
  const s = snap.sensors;
  const a = snap.actuators;
  const b = snap.batch;

  const banner = document.getElementById('fsmBanner');
  document.getElementById('fsmStateCode').textContent = snap.state_name;
  document.getElementById('fsmStateKo').textContent = snap.state_label_ko;
  banner.classList.remove('baking', 'ready', 'fault');
  const dot = document.getElementById('liveDot');
  dot.classList.remove('fault');
  if (snap.state_id === 12) {
    banner.classList.add('fault');
    dot.classList.add('fault');
  } else if (snap.state_id === 11) {
    banner.classList.add('ready');
  } else if (snap.state_id >= 4 && snap.state_id <= 10) {
    banner.classList.add('baking');
  }

  document.getElementById('btnPickup').disabled = snap.state_id !== 11;

  const alarmHost = document.getElementById('alarmBadges');
  alarmHost.innerHTML = snap.active_faults
    .map((f) => {
      const cls = f.startsWith('WARN_') || f === 'IMU_SHOCK_HOLD' ? 'alarm-pill warn' : 'alarm-pill';
      return `<div class="${cls}">⚠ ${f}</div>`;
    })
    .join('');

  for (let i = 0; i < 3; i++) {
    const fillPct = Math.round(b.cav_fill_01[i] * 100);
    const bakePct = Math.round(b.cav_bake_01[i] * 100);
    document.getElementById(`cavFlv${i}`).textContent = b.cav_flavor_names[i];
    document.getElementById(`cavFill${i}`).style.width = `${fillPct}%`;
    document.getElementById(`cavBake${i}`).style.width = `${bakePct}%`;
    document.getElementById(`cavMeta${i}`).textContent = `충진 ${fillPct}% · 굽기 ${bakePct}%`;
    document.getElementById(`cavCard${i}`).classList.toggle('active', b.active_cavity === i);
  }

  document.getElementById('kX').textContent = a.cur_x_mm.toFixed(1);
  document.getElementById('kY').textContent = (a.cur_y_mm >= 0 ? '+' : '') + a.cur_y_mm.toFixed(1);
  document.getElementById('kP').textContent = a.cur_piston_mm.toFixed(1);
  document.getElementById('kD').textContent = a.cur_dam_mm.toFixed(1);
  document.getElementById('kE').textContent = a.cur_ejector_mm.toFixed(1);
  document.getElementById('kTotal').textContent = String(b.total_fish_cooked);

  document.getElementById('tLower').textContent = `${s.t_lower_mold_c.toFixed(1)}°C`;
  document.getElementById('tUpper').textContent = `${s.t_upper_mold_c.toFixed(1)}°C`;
  document.getElementById('tBarWall').textContent = `${s.t_barrel_wall_c.toFixed(1)}°C`;
  document.getElementById('tBarCore').textContent = `${s.t_barrel_core_c.toFixed(1)}°C`;
  document.getElementById('tCold').textContent = `${s.t_cold_bay_c.toFixed(1)}°C`;
  document.getElementById('iTot').textContent = `${b.est_total_current_a.toFixed(1)} A`;
  document.getElementById('vBss').textContent = `${s.v_bss_volts.toFixed(1)}V`;
  document.getElementById('pTot').textContent = `${Math.round(b.est_total_power_w)}W`;

  document.getElementById('dLower').textContent = `${Math.round(a.duty_lower_oven * 100)}%`;
  document.getElementById('dUpper').textContent = `${Math.round(a.duty_upper_oven * 100)}%`;
  document.getElementById('dBar').textContent = `${Math.round(a.duty_preheat_barrel * 100)}%`;
  document.getElementById('dFan').textContent = `${Math.round(a.duty_ram_air_fan * 100)}%`;

  document.getElementById('mEta').textContent = s.gps_eta_sec >= 0 ? s.gps_eta_sec.toFixed(0) : '즉시';
  document.getElementById('mRem').textContent = b.batch_remaining_s > 0 ? b.batch_remaining_s.toFixed(0) : '0';
  document.getElementById('mWh').textContent = b.batch_energy_wh.toFixed(1);
  document.getElementById('mImu').textContent = s.imu_g_dyn.toFixed(2);

  document.getElementById('injDamJam').checked = snap.fault_inject.dam_jam;
  document.getElementById('injLowBatt').checked = snap.fault_inject.low_batt;
  document.getElementById('injTcoTrip').checked = snap.fault_inject.tco_trip;
  document.getElementById('injBarrelHot').checked = snap.fault_inject.barrel_overheat;
  document.getElementById('injEstop').checked = snap.fault_inject.estop;

  const logSig = snap.events.map((e) => `${e.t}:${e.msg}`).join('|');
  if (logSig !== lastRenderedLogSig) {
    lastRenderedLogSig = logSig;
    const host = document.getElementById('eventLog');
    host.innerHTML = snap.events
      .slice()
      .reverse()
      .map(
        (e) =>
          `<div class="log-row"><span class="log-t">${e.t.toFixed(1)}s</span><span class="log-tag ${e.tag}">[${e.tag}]</span><span class="log-msg">${e.msg}</span></div>`
      )
      .join('');
  }
}

function update3DScene(dtReal) {
  if (!latestSnap) return;
  const a = latestSnap.actuators;
  const b = latestSnap.batch;
  const bk = latestSnap.bike;
  const s = latestSnap.sensors;
  const lerpK = Math.min(1.0, dtReal * 14.0);

  vis.xMm += (a.cur_x_mm - vis.xMm) * lerpK;
  vis.yMm += (a.cur_y_mm - vis.yMm) * lerpK;
  vis.pistonMm += (a.cur_piston_mm - vis.pistonMm) * lerpK;
  vis.damMm += (a.cur_dam_mm - vis.damMm) * lerpK;
  vis.ejectorMm += (a.cur_ejector_mm - vis.ejectorMm) * lerpK;
  vis.rollDeg += (bk.roll_deg - vis.rollDeg) * Math.min(1.0, dtReal * 10.0);
  vis.pitchDeg += (bk.pitch_deg - vis.pitchDeg) * Math.min(1.0, dtReal * 10.0);
  vis.heaveMm += (bk.heave_mm - vis.heaveMm) * Math.min(1.0, dtReal * 16.0);

  const targetDrawer = latestSnap.state_id === 11 ? 62.0 : 0.0;
  vis.drawerOpenMm += (targetDrawer - vis.drawerOpenMm) * Math.min(1.0, dtReal * 7.0);

  bikeRig.rotation.z = THREE.MathUtils.degToRad(-vis.rollDeg);
  bikeRig.rotation.x = THREE.MathUtils.degToRad(vis.pitchDeg);
  bikeRig.position.y = vis.heaveMm * 0.001;

  const roadDelta = (s.bike_speed_kmh / 3.6) * dtReal * 0.14;
  for (const st of laneStripes) {
    st.position.z += roadDelta;
    if (st.position.z > 5.6) st.position.z -= 11.2;
  }

  const brakeLight = bikeRig.getObjectByName('brakeLight');
  if (brakeLight) {
    brakeLight.material.emissiveIntensity = bk.hazard === 'brake' ? 4.5 : 1.3;
  }

  pistonGroup.position.z = ((vis.pistonMm / 36.0) * 20.0 - 11.0) * 0.001;
  damGroup.position.z = (vis.damMm / 52.0) * 34.0 * 0.001;
  if (damGateMat) {
    if (latestSnap.active_faults.includes('DAM_INTERLOCK')) {
      damGateMat.color.setHex(0xef4444);
      damGateMat.emissive.setHex(0x991b1b);
      damGateMat.emissiveIntensity = 0.8 + 0.5 * Math.sin(performance.now() * 0.015);
    } else if (s.lim_dam_closed) {
      damGateMat.color.setHex(0x14d8e8);
      damGateMat.emissive.setHex(0x064e5c);
      damGateMat.emissiveIntensity = 0.55;
    } else {
      damGateMat.color.setHex(0xf59e0b);
      damGateMat.emissive.setHex(0x78350f);
      damGateMat.emissiveIntensity = 0.45;
    }
  }

  nozzleXGroup.position.x = vis.xMm * 0.001;
  nozzleYGroup.position.y = vis.yMm * 0.001;

  const reachMm = Math.max(4.0, 31.0 - vis.yMm);
  telescopicTube.scale.set(1, reachMm * 0.001, 1);
  telescopicTube.position.set(0, (31.0 - reachMm * 0.5) * 0.001, 0.095);

  doughStream.visible = a.extruding_dough === 1;
  coreStream.visible = a.extruding_core === 1;
  if (a.extruding_core === 1) {
    coreJetMat.color.setHex(a.cur_valve_deg > 90 ? 0xf4c44e : 0x6b1d26);
  }

  ejectorGroup.position.y = -vis.ejectorMm * 0.001;
  drawerGroup.position.y = -vis.drawerOpenMm * 0.001;

  const cavXs = [-0.086, 0.0, 0.086];
  const st = latestSnap.state_id;
  for (let i = 0; i < 3; i++) {
    const fg = fishGroups[i];
    const fp = fishParts[i];
    const fill = b.cav_fill_01[i];
    const bake = b.cav_bake_01[i];
    const flv = b.cav_flavor[i];

    const showFish = fill > 0.02 || st === 10 || st === 11;
    fg.visible = showFish;
    if (!showFish) continue;

    fg.scale.set(1.0, Math.max(0.08, fill), 0.72 + 0.28 * fill);
    if (fp.shellMat) {
      tmpColor.copy(rawDoughColor).lerp(bakedCrustColor, bake);
      fp.shellMat.color.copy(tmpColor);
    }

    if (fp.coreRB) fp.coreRB.visible = flv === 1 && fill > 0.14;
    if (fp.coreCU) fp.coreCU.visible = flv === 3 && fill > 0.14;
    if (fp.halfRB) fp.halfRB.visible = flv === 2 && fill > 0.14;
    if (fp.halfCU) fp.halfCU.visible = flv === 2 && fill > 0.50;

    if (st === 11) {
      fg.position.set(cavXs[i], -0.142 - vis.drawerOpenMm * 0.001, 0.036);
      fg.rotation.x = 0.18;
    } else if (st === 10 && vis.ejectorMm > 2.0) {
      const u = Math.min(1.0, vis.ejectorMm / 115.0);
      if (u < 0.55) {
        const slide = (u / 0.55) * 0.052;
        fg.position.set(cavXs[i], -0.0801 - slide, 0.072);
        fg.rotation.x = 0.0;
      } else {
        const chuteU = (u - 0.55) / 0.45;
        fg.position.set(cavXs[i], -0.1321 - chuteU * 0.036, 0.072 - chuteU * 0.036);
        fg.rotation.x = -0.45 * Math.sin(Math.PI * chuteU) + 0.18 * chuteU;
      }
    } else {
      fg.position.set(cavXs[i], -0.0801, 0.072);
      fg.rotation.x = 0.0;
    }
  }

  if (lowerHeaterMat) {
    lowerHeaterMat.emissive.setHex(0xff4500);
    lowerHeaterMat.emissiveIntensity = a.duty_lower_oven * 1.4;
  }
  if (upperHeaterMat) {
    upperHeaterMat.emissive.setHex(0xff4500);
    upperHeaterMat.emissiveIntensity = a.duty_upper_oven * 1.4;
  }
  if (preheatBandMat) {
    preheatBandMat.emissive.setHex(0xff7b00);
    preheatBandMat.emissiveIntensity = a.duty_preheat_barrel * 1.25;
  }

  const venting = a.steam_venting === 1;
  for (const sp of steamParticles) {
    if (!venting) {
      sp.mesh.material.opacity = Math.max(0, sp.mesh.material.opacity - dtReal * 2.5);
      continue;
    }
    sp.phase = (sp.phase + dtReal * 0.72) % 1.0;
    const p = sp.phase;
    sp.mesh.position.set(
      sp.cx + sp.driftX * p * 2.4,
      -0.030 + sp.driftY * p * 2.4,
      0.120 + p * 0.068
    );
    sp.mesh.scale.setScalar(0.55 + p * 1.65);
    sp.mesh.material.opacity = Math.sin(Math.PI * p) * 0.34;
  }
}

// ---------------------------------------------------------------------------
// 60 FPS Render Loop + Zero-Latency In-Browser C++ WASM 50 Hz Step Loop
// ---------------------------------------------------------------------------
let lastFrameMs = performance.now();
let lastUiMs = performance.now();

function animate(nowMs) {
  requestAnimationFrame(animate);
  const dtReal = Math.min(0.05, (nowMs - lastFrameMs) / 1000);
  lastFrameMs = nowMs;

  if (engine && !isPaused) {
    const dtSim = dtReal * simSpeed;
    const substeps = Math.max(1, Math.ceil(dtSim / 0.02));
    latestSnap = engine.step(dtSim, substeps);
    if (nowMs - lastUiMs >= 50) {
      lastUiMs = nowMs;
      updateDomFromSnap(latestSnap);
      pushScope(latestSnap);
      drawScope();
    }
  }

  if (camAnim) {
    camAnim.t = Math.min(1.0, camAnim.t + dtReal * 2.6);
    const e = 1 - Math.pow(1 - camAnim.t, 3);
    camera.position.lerpVectors(camAnim.fromPos, camAnim.toPos, e);
    controls.target.lerpVectors(camAnim.fromTarget, camAnim.toTarget, e);
    if (camAnim.t >= 1.0) camAnim = null;
  }

  controls.update();
  update3DScene(dtReal);
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------------------
// UI Wiring
// ---------------------------------------------------------------------------
function wireUI() {
  document.querySelectorAll('#speedGroup .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#speedGroup .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      simSpeed = Number(btn.dataset.speed);
    });
  });

  const btnPause = document.getElementById('btnPause');
  btnPause.addEventListener('click', () => {
    isPaused = !isPaused;
    btnPause.textContent = isPaused ? '▶ 재개' : '⏸ 일시정지';
  });

  document.getElementById('btnReset').addEventListener('click', () => {
    if (!engine) return;
    latestSnap = engine.reset();
    for (const k of Object.keys(scopeHist)) scopeHist[k].length = 0;
    updateDomFromSnap(latestSnap);
  });

  const etaSlider = document.getElementById('etaSlider');
  const etaSliderVal = document.getElementById('etaSliderVal');
  const updateEtaLabel = () => {
    const sec = Number(etaSlider.value);
    const m = Math.floor(sec / 60);
    const r = sec % 60;
    etaSliderVal.textContent = `${sec}초 (${m}분 ${String(r).padStart(2, '0')}초)`;
  };
  etaSlider.addEventListener('input', updateEtaLabel);
  updateEtaLabel();

  const getFlavors = () => [
    Number(document.getElementById('selCav1').value),
    Number(document.getElementById('selCav2').value),
    Number(document.getElementById('selCav3').value),
  ];

  document.getElementById('btnOrderEta').addEventListener('click', () => {
    if (!engine) return;
    const [c1, c2, c3] = getFlavors();
    latestSnap = engine.submitOrder(c1, c2, c3, Number(etaSlider.value));
    updateDomFromSnap(latestSnap);
  });

  document.getElementById('btnOrderNow').addEventListener('click', () => {
    if (!engine) return;
    const [c1, c2, c3] = getFlavors();
    latestSnap = engine.submitOrder(c1, c2, c3, -1);
    updateDomFromSnap(latestSnap);
  });

  document.getElementById('btnPickup').addEventListener('click', () => {
    if (!engine) return;
    latestSnap = engine.ackPickup();
    updateDomFromSnap(latestSnap);
  });

  const speedSlider = document.getElementById('speedSlider');
  const speedSliderVal = document.getElementById('speedSliderVal');
  speedSlider.addEventListener('input', () => {
    speedSliderVal.textContent = `${speedSlider.value} km/h`;
    if (engine) latestSnap = engine.setControls({ bike_speed_kmh: Number(speedSlider.value) });
  });

  document.getElementById('chkAutoRoute').addEventListener('change', (e) => {
    if (engine) latestSnap = engine.setControls({ auto_route: e.target.checked });
  });

  document.querySelectorAll('[data-hazard]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!engine) return;
      latestSnap = engine.setControls({ hazard: btn.dataset.hazard });
      updateDomFromSnap(latestSnap);
    });
  });

  const faultBindings = [
    ['injDamJam', 'dam_jam'],
    ['injLowBatt', 'low_batt'],
    ['injTcoTrip', 'tco_trip'],
    ['injBarrelHot', 'barrel_overheat'],
    ['injEstop', 'estop'],
  ];
  for (const [id, key] of faultBindings) {
    document.getElementById(id).addEventListener('change', (e) => {
      if (!engine) return;
      latestSnap = engine.setControls({ fault_inject: { [key]: e.target.checked } });
      updateDomFromSnap(latestSnap);
    });
  }

  document.getElementById('btnClearFaults').addEventListener('click', () => {
    if (!engine) return;
    latestSnap = engine.clearFaults();
    updateDomFromSnap(latestSnap);
  });

  document.querySelectorAll('[data-cam]').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('[data-cam]').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      goCamera(chip.dataset.cam);
    });
  });

  const btnCutaway = document.getElementById('btnCutaway');
  btnCutaway.addEventListener('click', () => {
    isCutaway = !isCutaway;
    btnCutaway.classList.toggle('toggle-on', isCutaway);
    applyCutawayVisuals();
  });

  const onResize = () => {
    const w = Math.max(1, canvasHost.clientWidth);
    const h = Math.max(1, canvasHost.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);
  new ResizeObserver(onResize).observe(canvasHost);
}

// ---------------------------------------------------------------------------
// Bootstrap: Instantiate Real C++ WASM Firmware + Load All 47 Rev I STLs
// ---------------------------------------------------------------------------
(async function init() {
  wireUI();
  const overlay = document.getElementById('loadingOverlay');
  const loadingText = document.getElementById('loadingText');
  try {
    const [eng] = await Promise.all([
      WasmDigitalTwinEngine.create('./boong_fw.wasm'),
      loadAllCadParts(),
    ]);
    engine = eng;
    // Start a live ETA-Sync demo order automatically so visitors immediately see action!
    latestSnap = engine.submitOrder(1, 2, 3, 154);
    updateDomFromSnap(latestSnap);
    overlay.classList.add('hidden');
    requestAnimationFrame(animate);
  } catch (err) {
    console.error('Digital Twin init failed:', err);
    loadingText.textContent = `초기화 오류: ${err.message}`;
  }
})();
