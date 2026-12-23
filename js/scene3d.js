// 3D Steam UNO-style table powered by Three.js + Apple Liquid Glass materials.
// Circular frosted glass tabletop, metallic rim, orbiting 3D direction chevrons,
// high-res procedural card textures, 3D draw deck & discard pile, curved 3D
// opponent card fans with turn spotlights, flying card arcs, and shockwave bursts.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const TABLE_TOP_Y = 0.18;
const DECK_POS = new THREE.Vector3(-1.08, TABLE_TOP_Y, -0.2);
const DISCARD_POS = new THREE.Vector3(1.08, TABLE_TOP_Y, -0.2);
const CARD_W = 1.18;
const CARD_H = 0.026;
const CARD_L = 1.72;

const COLOR_HEX = {
  red: 0xff3b5c,
  blue: 0x0a84ff,
  green: 0x16c784,
  yellow: 0xf5b700
};

const COLOR_GRAD = {
  red: ["#ff6584", "#ff3b5c", "#c9183e"],
  blue: ["#56a8ff", "#007aff", "#0047b3"],
  green: ["#46eba6", "#16c784", "#098a57"],
  yellow: ["#ffdc5c", "#f5b700", "#c48400"],
  wild: ["#334155", "#0f172a", "#1e1b4b"]
};

const COLOR_INK = {
  red: "#c9183e",
  blue: "#0047b3",
  green: "#098a57",
  yellow: "#b87900",
  wild: "#ffffff"
};

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function cornerSymbol(value) {
  if (value === "skip") return "⊘";
  if (value === "skipAll") return "⊘⊘";
  if (value === "discardAll") return "⇳";
  if (value === "reverse") return "⇄";
  if (value === "draw2") return "+2";
  if (value === "draw4") return "+4";
  if (value === "wild") return "✦";
  if (value === "wild4") return "+4";
  if (value === "wildRev4") return "⇄4";
  if (value === "wild6") return "+6";
  if (value === "wild10") return "+10";
  if (value === "wildRoulette") return "◎";
  return String(value);
}

// ============================================================
// Procedural High-Res Card Textures (cached)
// ============================================================

const faceTexCache = new Map();
let backTexCache = null;

function getCardBackTexture() {
  if (backTexCache) return backTexCache;
  const W = 256;
  const H = 372;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  // White frosted Liquid Glass frame (fill full canvas to avoid black corners)
  const frameGrad = ctx.createLinearGradient(0, 0, W, H);
  frameGrad.addColorStop(0, "#ffffff");
  frameGrad.addColorStop(1, "#e2e8f0");
  ctx.fillStyle = frameGrad;
  ctx.fillRect(0, 0, W, H);

  // Inner dark obsidian panel
  drawRoundRect(ctx, 14, 14, W - 28, H - 28, 20);
  const inner = ctx.createLinearGradient(0, 0, W, H);
  inner.addColorStop(0, "#24324d");
  inner.addColorStop(0.55, "#0f172a");
  inner.addColorStop(1, "#1e1b4b");
  ctx.fillStyle = inner;
  ctx.fill();

  // Subtle sheen
  ctx.save();
  drawRoundRect(ctx, 14, 14, W - 28, H * 0.45, 20);
  const sheen = ctx.createLinearGradient(0, 14, 0, H * 0.48);
  sheen.addColorStop(0, "rgba(255,255,255,0.28)");
  sheen.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = sheen;
  ctx.fill();
  ctx.restore();

  // Tilted aurora oval
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-0.32);
  ctx.beginPath();
  ctx.ellipse(0, 0, 96, 68, 0, 0, Math.PI * 2);
  const ovalGrad = ctx.createLinearGradient(-90, -60, 90, 60);
  ovalGrad.addColorStop(0, "#ff3b5c");
  ovalGrad.addColorStop(0.5, "#f5b700");
  ovalGrad.addColorStop(1, "#007aff");
  ctx.fillStyle = ovalGrad;
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.stroke();

  ctx.rotate(0.32);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 56px Inter, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 12;
  ctx.fillText("UNO", 0, 2);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  backTexCache = tex;
  return tex;
}

function getCardTexture(card) {
  if (!card) return getCardBackTexture();
  const key = `${card.color}_${card.value}`;
  if (faceTexCache.has(key)) return faceTexCache.get(key);

  const W = 256;
  const H = 372;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  // White crystal frame (fill full canvas to avoid black corners)
  const frameGrad = ctx.createLinearGradient(0, 0, W, H);
  frameGrad.addColorStop(0, "#ffffff");
  frameGrad.addColorStop(1, "#e2e8f0");
  ctx.fillStyle = frameGrad;
  ctx.fillRect(0, 0, W, H);

  // Jewel body gradient
  const stops = COLOR_GRAD[card.color] || COLOR_GRAD.blue;
  drawRoundRect(ctx, 14, 14, W - 28, H - 28, 20);
  const bg = ctx.createLinearGradient(0, 14, W, H - 14);
  bg.addColorStop(0, stops[0]);
  bg.addColorStop(0.5, stops[1]);
  bg.addColorStop(1, stops[2]);
  ctx.fillStyle = bg;
  ctx.fill();

  // Specular top glass sheen
  ctx.save();
  drawRoundRect(ctx, 14, 14, W - 28, H * 0.45, 20);
  const sheen = ctx.createLinearGradient(0, 14, 0, H * 0.48);
  sheen.addColorStop(0, "rgba(255,255,255,0.34)");
  sheen.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = sheen;
  ctx.fill();
  ctx.restore();

  // Tilted central oval
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-0.32);
  ctx.beginPath();
  ctx.ellipse(0, 0, 96, 126, 0, 0, Math.PI * 2);
  ctx.fillStyle = card.color === "wild" ? "rgba(15,23,42,0.72)" : "rgba(255,255,255,0.95)";
  ctx.shadowColor = "rgba(0,0,0,0.22)";
  ctx.shadowBlur = 16;
  ctx.fill();
  ctx.restore();

  // Center artwork
  const ink = COLOR_INK[card.color] || "#0047b3";
  ctx.save();
  ctx.translate(W / 2, H / 2);

  if (card.value === "wild") {
    const r = 64;
    const quads = [
      ["#ff3b5c", Math.PI, Math.PI * 1.5],
      ["#007aff", Math.PI * 1.5, Math.PI * 2],
      ["#16c784", 0, Math.PI * 0.5],
      ["#f5b700", Math.PI * 0.5, Math.PI]
    ];
    for (const [col, a0, a1] of quads) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, a0, a1);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
  } else if (card.value === "wild4") {
    const fan = [
      ["#16c784", -34, 14, -0.34],
      ["#007aff", -12, -10, -0.1],
      ["#f5b700", 14, -10, 0.14],
      ["#ff3b5c", 36, 16, 0.36]
    ];
    for (const [col, ox, oy, rot] of fan) {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(rot);
      drawRoundRect(ctx, -22, -32, 44, 64, 9);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 58px Inter, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,0.65)";
    ctx.shadowBlur = 12;
    ctx.fillText("+4", 0, 2);
  } else if (card.value === "draw2") {
    const drawMini = (ox, oy, rot, label) => {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(rot);
      drawRoundRect(ctx, -30, -44, 60, 88, 12);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      if (label) {
        ctx.fillStyle = "#ffffff";
        ctx.font = "900 32px Inter, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, 0, 2);
      }
      ctx.restore();
    };
    drawMini(-22, -12, -0.18, null);
    drawMini(20, 14, 0.16, "+2");
  } else if (card.value === "draw4") {
    const drawMini = (ox, oy, rot, label) => {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(rot);
      drawRoundRect(ctx, -26, -38, 52, 76, 10);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      if (label) {
        ctx.fillStyle = "#ffffff";
        ctx.font = "900 28px Inter, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, 0, 2);
      }
      ctx.restore();
    };
    drawMini(-30, -14, -0.22, null);
    drawMini(-10, -4, -0.06, null);
    drawMini(10, 8, 0.1, null);
    drawMini(26, 18, 0.22, "+4");
  } else if (card.value === "skipAll") {
    ctx.strokeStyle = ink;
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.arc(-22, -10, 32, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-45, 13);
    ctx.lineTo(1, -33);
    ctx.lineCap = "round";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(22, 16, 32, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-1, 39);
    ctx.lineTo(45, -7);
    ctx.stroke();
  } else if (card.value === "discardAll") {
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.translate((i - 1) * 20, (i - 1) * 10);
      ctx.rotate((i - 1) * 0.14);
      drawRoundRect(ctx, -28, -40, 56, 80, 10);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 32px Inter, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("ALL", 0, 2);
  } else if (card.value === "wild6" || card.value === "wild10" || card.value === "wildRev4" || card.value === "wildRoulette") {
    const r = 64;
    const quads = [
      ["#ff3b5c", Math.PI, Math.PI * 1.5],
      ["#007aff", Math.PI * 1.5, Math.PI * 2],
      ["#16c784", 0, Math.PI * 0.5],
      ["#f5b700", Math.PI * 0.5, Math.PI]
    ];
    for (const [col, a0, a1] of quads) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, a0, a1);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    const lbl = card.value === "wild6" ? "+6" : card.value === "wild10" ? "+10" : card.value === "wildRev4" ? "⇄+4" : "◎";
    ctx.font = card.value === "wild10" ? "900 50px Inter, -apple-system, sans-serif" : card.value === "wildRev4" ? "900 40px Inter, -apple-system, sans-serif" : card.value === "wildRoulette" ? "900 66px Inter, -apple-system, sans-serif" : "900 60px Inter, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,0.75)";
    ctx.shadowBlur = 14;
    ctx.fillText(lbl, 0, 2);
  } else if (card.value === "skip") {
    ctx.strokeStyle = ink;
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(0, 0, 50, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-36, 36);
    ctx.lineTo(36, -36);
    ctx.lineCap = "round";
    ctx.stroke();
  } else if (card.value === "reverse") {
    ctx.strokeStyle = ink;
    ctx.lineWidth = 14;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // Top arrow right
    ctx.beginPath();
    ctx.moveTo(-48, -20);
    ctx.lineTo(42, -20);
    ctx.lineTo(20, -40);
    ctx.moveTo(42, -20);
    ctx.lineTo(20, 0);
    ctx.stroke();
    // Bottom arrow left
    ctx.beginPath();
    ctx.moveTo(48, 20);
    ctx.lineTo(-42, 20);
    ctx.lineTo(-20, 0);
    ctx.moveTo(-42, 20);
    ctx.lineTo(-20, 40);
    ctx.stroke();
  } else {
    ctx.fillStyle = ink;
    ctx.font = "900 128px Inter, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(card.value), 0, 6);
  }
  ctx.restore();

  // Corner indices
  const sym = cornerSymbol(card.value);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 42px Inter, -apple-system, sans-serif";
  ctx.shadowColor = "rgba(0,0,0,0.28)";
  ctx.shadowBlur = 6;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(sym, 26, 22);

  ctx.save();
  ctx.translate(W - 26, H - 22);
  ctx.rotate(Math.PI);
  ctx.fillText(sym, 0, 0);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  faceTexCache.set(key, tex);
  return tex;
}

const cardEdgeMat = new THREE.MeshStandardMaterial({
  color: 0xf8fafc,
  roughness: 0.25,
  metalness: 0.06
});

const cardGeo = new THREE.BoxGeometry(CARD_W, CARD_H, CARD_L);

function createCardMesh(card, faceUp = true) {
  const faceTex = faceUp ? getCardTexture(card) : getCardBackTexture();
  const backTex = getCardBackTexture();
  const faceMat = new THREE.MeshPhysicalMaterial({
    map: faceTex,
    roughness: 0.38,
    metalness: 0.02,
    clearcoat: 0.28,
    clearcoatRoughness: 0.24,
    envMapIntensity: 0.45
  });
  const backMat = new THREE.MeshPhysicalMaterial({
    map: backTex,
    roughness: 0.42,
    metalness: 0.04,
    clearcoat: 0.25,
    clearcoatRoughness: 0.26,
    envMapIntensity: 0.45
  });
  // BoxGeometry faces: +x, -x, +y (top), -y (bottom), +z, -z
  const mesh = new THREE.Mesh(cardGeo, [
    cardEdgeMat, cardEdgeMat,
    faceMat, backMat,
    cardEdgeMat, cardEdgeMat
  ]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function deterministicYaw(str, idx) {
  let h = idx * 31;
  for (let i = 0; i < str.length; i++) h = (h * 33 + str.charCodeAt(i)) % 1000;
  return ((h / 1000) - 0.5) * 0.34;
}

// ============================================================
// Main 3D Scene Factory
// ============================================================

export function createUnoScene3D(container, callbacks = {}) {
  let isActive = true;
  let isDark = document.documentElement.dataset.theme === "dark";
  let direction = 1;
  let targetAccent = new THREE.Color(COLOR_HEX.blue);
  let currentAccent = new THREE.Color(COLOR_HEX.blue);
  let deckInteractive = false;
  let deckHovered = false;
  let pendingDrawActive = false;
  let lastActionKey = "";
  let opponentSeatMap = new Map(); // playerId -> { pos, rotY }

  // Scene & Camera (Steam UNO seated angle)
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    42,
    Math.max(1, container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
    0.1,
    100
  );
  camera.position.set(0, 8.2, 9.8);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: "high-performance"
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = isDark ? 1.16 : 1.05;
  container.appendChild(renderer.domElement);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.minDistance = 6.2;
  controls.maxDistance = 14.5;
  controls.minPolarAngle = 0.32;
  controls.maxPolarAngle = 1.08;
  controls.target.set(0, 0.15, -0.1);

  // Lighting
  const hemiLight = new THREE.HemisphereLight(0xf4f8ff, 0x8ca6c9, isDark ? 0.65 : 1.15);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xffffff, isDark ? 2.0 : 1.85);
  keyLight.position.set(5.5, 12.5, 8.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 32;
  keyLight.shadow.camera.left = -8.5;
  keyLight.shadow.camera.right = 8.5;
  keyLight.shadow.camera.top = 8.5;
  keyLight.shadow.camera.bottom = -8.5;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x93c5fd, isDark ? 1.4 : 0.85);
  rimLight.position.set(-7, 6.5, -8);
  scene.add(rimLight);

  const accentLight = new THREE.PointLight(COLOR_HEX.blue, isDark ? 26 : 16, 20, 1.4);
  accentLight.position.set(0, 2.2, -0.2);
  scene.add(accentLight);

  // ============================================================
  // 3D Apple Liquid Glass Table
  // ============================================================

  const tabletopMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4f8ff,
    roughness: 0.16,
    metalness: 0.04,
    transmission: 0.38,
    thickness: 0.6,
    ior: 1.48,
    clearcoat: 1.0,
    clearcoatRoughness: 0.07,
    transparent: true,
    opacity: 0.88
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.2,
    metalness: 0.88
  });

  const arenaMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6efff,
    roughness: 0.22,
    metalness: 0.06,
    clearcoat: 0.9,
    transparent: true,
    opacity: 0.72
  });

  const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.1, 0.36, 72), tabletopMat);
  tableTop.position.y = 0;
  tableTop.receiveShadow = true;
  tableTop.castShadow = true;
  scene.add(tableTop);

  const outerRim = new THREE.Mesh(new THREE.TorusGeometry(6.82, 0.11, 18, 96), rimMat);
  outerRim.rotation.x = Math.PI / 2;
  outerRim.position.y = TABLE_TOP_Y - 0.02;
  scene.add(outerRim);

  const centerDisc = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.65, 0.05, 64), arenaMat);
  centerDisc.position.set(0, TABLE_TOP_Y - 0.015, -0.2);
  centerDisc.receiveShadow = true;
  scene.add(centerDisc);

  const glowRingMat = new THREE.MeshBasicMaterial({
    color: COLOR_HEX.blue,
    transparent: true,
    opacity: 0.65
  });
  const glowRing = new THREE.Mesh(new THREE.TorusGeometry(2.58, 0.032, 12, 96), glowRingMat);
  glowRing.rotation.x = Math.PI / 2;
  glowRing.position.set(0, TABLE_TOP_Y + 0.018, -0.2);
  scene.add(glowRing);

  // Orbiting 3D Direction Chevrons
  const chevGroup = new THREE.Group();
  chevGroup.position.set(0, TABLE_TOP_Y + 0.04, -0.2);
  scene.add(chevGroup);

  const chevShape = new THREE.Shape();
  chevShape.moveTo(0, 0.18);
  chevShape.lineTo(0.22, -0.06);
  chevShape.lineTo(0.11, -0.06);
  chevShape.lineTo(0.11, -0.16);
  chevShape.lineTo(-0.11, -0.16);
  chevShape.lineTo(-0.11, -0.06);
  chevShape.lineTo(-0.22, -0.06);
  chevShape.closePath();

  const chevGeo = new THREE.ShapeGeometry(chevShape);
  const chevMat = new THREE.MeshBasicMaterial({
    color: COLOR_HEX.blue,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide
  });

  const CHEV_COUNT = 10;
  const chevRadius = 2.98;
  const chevronPivots = [];
  let chevFlip = 0; // 0 = clockwise, Math.PI = counter-clockwise
  let targetChevFlip = 0;
  let chevSpeedBoost = 0;
  let isMyTurn3D = false;
  let mustDraw3D = false;

  for (let i = 0; i < CHEV_COUNT; i++) {
    const a = (i / CHEV_COUNT) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.position.set(Math.cos(a) * chevRadius, 0, Math.sin(a) * chevRadius);
    pivot.rotation.y = Math.PI - a; // Points clockwise tangent when viewed from above
    const m = new THREE.Mesh(chevGeo, chevMat);
    m.rotation.x = -Math.PI / 2;
    pivot.add(m);
    chevGroup.add(pivot);
    chevronPivots.push({ pivot, angle: a });
  }

  // Luminous Player Turn Arc on the near edge of the 3D table
  const turnArcMat = new THREE.MeshBasicMaterial({
    color: COLOR_HEX.blue,
    transparent: true,
    opacity: 0.08,
    side: THREE.DoubleSide
  });
  const turnArc = new THREE.Mesh(new THREE.RingGeometry(4.0, 4.32, 48, 1, Math.PI * 0.24, Math.PI * 0.52), turnArcMat);
  turnArc.rotation.x = -Math.PI / 2;
  turnArc.position.set(0, TABLE_TOP_Y + 0.025, 0.25);
  scene.add(turnArc);

  // Draw Prompt Ring around deck when player has 0 playable cards on their turn
  const drawPromptMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide
  });
  const drawPromptRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.12, 48), drawPromptMat);
  drawPromptRing.rotation.x = -Math.PI / 2;
  drawPromptRing.position.set(DECK_POS.x, TABLE_TOP_Y + 0.026, DECK_POS.z);
  scene.add(drawPromptRing);

  // Penalty pulsing halo around Draw Deck
  const penaltyRingMat = new THREE.MeshBasicMaterial({
    color: 0xff3b5c,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide
  });
  const penaltyRing = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.18, 48), penaltyRingMat);
  penaltyRing.rotation.x = -Math.PI / 2;
  penaltyRing.position.set(DECK_POS.x, TABLE_TOP_Y + 0.028, DECK_POS.z);
  scene.add(penaltyRing);

  // ============================================================
  // 3D Draw Deck & Discard Pile
  // ============================================================

  const deckGroup = new THREE.Group();
  deckGroup.position.copy(DECK_POS);
  scene.add(deckGroup);

  const deckBaseMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.35,
    metalness: 0.05
  });
  const deckBlock = new THREE.Mesh(new THREE.BoxGeometry(CARD_W * 0.99, 0.45, CARD_L * 0.99), deckBaseMat);
  deckBlock.castShadow = true;
  deckBlock.receiveShadow = true;
  deckBlock.userData = { kind: "deck" };
  deckGroup.add(deckBlock);

  const deckTopCard = createCardMesh(null, false);
  deckTopCard.userData = { kind: "deck" };
  deckTopCard.traverse((ch) => { ch.userData = { kind: "deck" }; });
  deckGroup.add(deckTopCard);

  let deckTopY = 0.45;
  function updateDeckHeight(count) {
    const h = Math.max(0.08, Math.min(0.68, (count / 108) * 0.68));
    deckBlock.scale.y = h / 0.45;
    deckBlock.position.y = h / 2;
    deckTopY = h + CARD_H / 2;
    deckTopCard.position.y = deckTopY;
  }
  updateDeckHeight(90);

  const discardGroup = new THREE.Group();
  discardGroup.position.copy(DISCARD_POS);
  scene.add(discardGroup);

  function rebuildDiscard(cards) {
    while (discardGroup.children.length > 0) {
      discardGroup.remove(discardGroup.children.pop());
    }
    const list = cards || [];
    list.forEach((c, i) => {
      const m = createCardMesh(c, true);
      const yaw = deterministicYaw(c.id || String(i), i);
      m.position.set(Math.sin(yaw * 2) * 0.04, 0.02 + i * (CARD_H + 0.004), Math.cos(yaw * 2) * 0.03);
      m.rotation.y = yaw;
      discardGroup.add(m);
    });
  }

  // ============================================================
  // 3D Opponent Seats & Curved Card Fans
  // ============================================================

  const opponentsGroup = new THREE.Group();
  scene.add(opponentsGroup);
  const opponentSpotlights = new Map();

  function orderedOpponents(players, viewerId) {
    if (!players || players.length === 0) return [];
    const idx = players.findIndex((p) => p.id === viewerId);
    if (idx === -1) return players.filter((p) => p.id !== viewerId);
    const rotated = [];
    for (let i = 1; i < players.length; i++) {
      rotated.push(players[(idx + i) % players.length]);
    }
    return rotated;
  }

  function seatAngleForIndex(i, n) {
    // Clockwise from viewer's seat: Left (-PI/2) -> Front (0) -> Right (+PI/2)
    if (n === 1) return 0;
    if (n === 2) return i === 0 ? -Math.PI * 0.46 : Math.PI * 0.46;
    if (n === 3) return i === 0 ? -Math.PI * 0.5 : i === 1 ? 0 : Math.PI * 0.5;
    return -Math.PI * 0.54 + (i / (n - 1)) * (Math.PI * 1.08);
  }

  function rebuildOpponents(game, viewerId) {
    while (opponentsGroup.children.length > 0) {
      opponentsGroup.remove(opponentsGroup.children.pop());
    }
    opponentSeatMap.clear();
    opponentSpotlights.clear();

    const opps = orderedOpponents(game?.players || [], viewerId);
    if (opps.length === 0) return;

    const n = opps.length;
    const radius = 5.05;

    opps.forEach((p, i) => {
      const angle = seatAngleForIndex(i, n);
      const x = Math.sin(angle) * radius;
      const z = -Math.cos(angle) * radius * 0.86 - 0.05;
      const rotY = -angle;

      const seat = new THREE.Group();
      seat.position.set(x, TABLE_TOP_Y, z);
      seat.rotation.y = rotY;
      opponentsGroup.add(seat);

      opponentSeatMap.set(p.id, {
        pos: new THREE.Vector3(x, TABLE_TOP_Y + 0.7, z),
        rotY
      });

      const isElim = Boolean(p.eliminated);
      const isTurn = !isElim && game.status === "playing" && game.currentPlayerId === p.id;
      const isVuln = !isElim && game.unoVulnerableId === p.id && p.cardCount === 1;
      const padScale = n > 12 ? 0.52 : n > 7 ? 0.72 : 1;
      const padColor = isElim
        ? 0x7f1d1d
        : isVuln
        ? 0xf5b700
        : isTurn
        ? COLOR_HEX[game.activeColor] || COLOR_HEX.blue
        : isDark
        ? 0x334155
        : 0xcbd5e1;
      const padMat = new THREE.MeshBasicMaterial({
        color: padColor,
        transparent: true,
        opacity: isElim ? 0.28 : isTurn || isVuln ? 0.56 : 0.2,
        side: THREE.DoubleSide
      });
      const pad = new THREE.Mesh(new THREE.CircleGeometry(0.95 * padScale, 32), padMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.y = 0.015;
      seat.add(pad);
      if (game.rules?.teamsEnabled && typeof p.teamId === "number") {
        const teamHex = [0x007aff, 0xff3b5c, 0x16c784, 0xf5b700][p.teamId % 4];
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.95 * padScale, 1.07 * padScale, 32),
          new THREE.MeshBasicMaterial({ color: teamHex, transparent: true, opacity: isElim ? 0.25 : 0.85, side: THREE.DoubleSide })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.02;
        seat.add(ring);
      }
      if (isTurn || isVuln) {
        opponentSpotlights.set(p.id, padMat);
      }

      if (isElim) return;

      // 3D curved fan of face-down cards (scales gracefully for many players)
      const maxFan = n > 14 ? 4 : n > 8 ? 6 : n > 5 ? 9 : 13;
      const fanCount = Math.max(0, Math.min(maxFan, p.cardCount));
      const cardScale = n > 14 ? 0.34 : n > 8 ? 0.44 : 0.56;
      const spread = fanCount <= 1 ? 0 : Math.min(1.8 * (cardScale / 0.56), 0.22 * (cardScale / 0.56) * fanCount);
      for (let c = 0; c < fanCount; c++) {
        const cm = createCardMesh(null, false);
        cm.scale.setScalar(cardScale);
        const t = fanCount <= 1 ? 0 : c / (fanCount - 1) - 0.5;
        cm.position.set(t * spread, 0.52 * (cardScale / 0.56) + 0.08 + Math.abs(t) * -0.04, Math.abs(t) * 0.06 + c * 0.012);
        cm.rotation.x = Math.PI * 0.42;
        cm.rotation.z = -t * 0.58;
        seat.add(cm);
      }
    });
  }

  // ============================================================
  // Flying Card Animations & Shockwave Bursts
  // ============================================================

  const fxGroup = new THREE.Group();
  scene.add(fxGroup);
  let flyingCards = [];
  let shockwaves = [];
  let sparks = [];
  let shakeAmount = 0;
  let discardBounce = 0;
  const sparkGeo = new THREE.OctahedronGeometry(0.085, 0);

  function triggerShake(strength = 0.16) {
    shakeAmount = Math.max(shakeAmount, strength);
  }

  function spawnSparks(pos, colorHex = COLOR_HEX.blue, count = 16) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 1
      });
      const m = new THREE.Mesh(sparkGeo, mat);
      m.position.copy(pos);
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 2.8;
      const vel = new THREE.Vector3(Math.cos(ang) * spd, 2.2 + Math.random() * 2.6, Math.sin(ang) * spd);
      fxGroup.add(m);
      sparks.push({ mesh: m, mat, vel, start: performance.now(), dur: 520 + Math.random() * 280 });
    }
  }

  function triggerBurst(colorHex = COLOR_HEX.blue, doubleRing = false) {
    const addRing = (delay = 0) => {
      setTimeout(() => {
        const mat = new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide
        });
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.48, 48), mat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(DISCARD_POS.x, TABLE_TOP_Y + 0.08, DISCARD_POS.z);
        fxGroup.add(ring);
        shockwaves.push({ mesh: ring, mat, start: performance.now(), dur: 560 });
      }, delay);
    };
    addRing(0);
    if (doubleRing) addRing(120);
  }

  function animateCardPlay(fromPlayerId, card, viewerId, delay = 0) {
    if (!card) return;
    setTimeout(() => {
      const isMe = fromPlayerId === viewerId;
      const startPos = isMe
        ? new THREE.Vector3(0, 1.35, 5.1)
        : opponentSeatMap.get(fromPlayerId)?.pos.clone() || new THREE.Vector3(0, 1.4, -4.5);
      const endPos = new THREE.Vector3(DISCARD_POS.x, TABLE_TOP_Y + 0.28, DISCARD_POS.z);

      const mesh = createCardMesh(card, true);
      mesh.position.copy(startPos);
      fxGroup.add(mesh);
      flyingCards.push({
        mesh,
        from: startPos,
        to: endPos,
        start: performance.now(),
        dur: 370,
        arc: 1.65,
        spinY: (Math.random() - 0.5) * 0.85,
        flipFromX: isMe ? 0.55 : Math.PI * 0.78,
        burstColor: COLOR_HEX[card.color] || COLOR_HEX.blue,
        isPlay: true
      });
    }, delay);
  }

  function animateCardDraw(toPlayerId, viewerId, count = 1) {
    const burst = Math.max(1, Math.min(6, count));
    for (let i = 0; i < burst; i++) {
      setTimeout(() => {
        const isMe = toPlayerId === viewerId;
        const startPos = new THREE.Vector3(DECK_POS.x, TABLE_TOP_Y + deckTopY, DECK_POS.z);
        const endPos = isMe
          ? new THREE.Vector3((i - (burst - 1) / 2) * 0.2, 1.15, 5.0)
          : opponentSeatMap.get(toPlayerId)?.pos.clone() || new THREE.Vector3(0, 1.3, -4.5);

        const mesh = createCardMesh(null, false);
        mesh.position.copy(startPos);
        fxGroup.add(mesh);
        flyingCards.push({
          mesh,
          from: startPos,
          to: endPos,
          start: performance.now(),
          dur: 320,
          arc: 1.15 + i * 0.08,
          spinY: (i % 2 === 0 ? 1 : -1) * 0.28,
          flipFromX: 0,
          burstColor: null,
          isPlay: false
        });
      }, i * 75);
    }
  }

  // ============================================================
  // Theme Adaptation
  // ============================================================

  function applyTheme() {
    renderer.toneMappingExposure = isDark ? 1.16 : 1.05;
    hemiLight.intensity = isDark ? 0.65 : 1.15;
    keyLight.intensity = isDark ? 2.0 : 1.85;
    rimLight.intensity = isDark ? 1.4 : 0.85;
    accentLight.intensity = isDark ? 26 : 16;

    if (isDark) {
      tabletopMat.color.setHex(0x162038);
      tabletopMat.transmission = 0.24;
      rimMat.color.setHex(0x64748b);
      arenaMat.color.setHex(0x1e2c4a);
    } else {
      tabletopMat.color.setHex(0xf4f8ff);
      tabletopMat.transmission = 0.38;
      rimMat.color.setHex(0xcbd5e1);
      arenaMat.color.setHex(0xe8f0ff);
    }
  }
  applyTheme();

  // ============================================================
  // Raycasting for 3D Draw Deck Click & Hover
  // ============================================================

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downPos = null;

  function isHittingDeck(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(deckGroup.children, true);
    return hits.length > 0;
  }

  renderer.domElement.addEventListener("pointermove", (e) => {
    if (!isActive || !deckInteractive) {
      deckHovered = false;
      renderer.domElement.style.cursor = "grab";
      return;
    }
    deckHovered = isHittingDeck(e.clientX, e.clientY);
    renderer.domElement.style.cursor = deckHovered ? "pointer" : "grab";
  });

  renderer.domElement.addEventListener("pointerdown", (e) => {
    downPos = { x: e.clientX, y: e.clientY };
  });

  renderer.domElement.addEventListener("pointerup", (e) => {
    if (!downPos || !isActive) return;
    const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    downPos = null;
    if (moved > 6) return;
    if (deckInteractive && isHittingDeck(e.clientX, e.clientY)) {
      callbacks.onDeckClick?.();
    }
  });

  // Resize
  function handleResize() {
    const w = Math.max(1, container.clientWidth || window.innerWidth);
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  window.addEventListener("resize", handleResize);

  // Decorative preview state behind lobby
  function setPreviewMode() {
    lastActionKey = "";
    pendingDrawActive = false;
    deckInteractive = false;
    updateDeckHeight(94);
    rebuildDiscard([
      { id: "p1", color: "blue", value: "7" },
      { id: "p2", color: "red", value: "reverse" },
      { id: "p3", color: "yellow", value: "draw2" }
    ]);
    rebuildOpponents({
      status: "playing",
      activeColor: "blue",
      currentPlayerId: "op1",
      players: [
        { id: "me", name: "Vous", cardCount: 7 },
        { id: "op1", name: "Nova", cardCount: 5 },
        { id: "op2", name: "Atlas", cardCount: 7 },
        { id: "op3", name: "Lumi", cardCount: 4 }
      ]
    }, "me");
  }
  setPreviewMode();

  // ============================================================
  // Render Loop
  // ============================================================

  let rafId = null;
  let lastT = performance.now();

  function loop(now) {
    if (!isActive) {
      rafId = null;
      return;
    }
    rafId = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;

    // Smooth active UNO color lerp across lights, halo & chevrons
    currentAccent.lerp(targetAccent, 0.08);
    accentLight.color.copy(currentAccent);
    glowRingMat.color.copy(currentAccent);
    chevMat.color.copy(currentAccent);
    turnArcMat.color.copy(currentAccent);

    // Properly oriented 3D direction chevrons (flip 180° + speed boost on reverse!)
    chevFlip += (targetChevFlip - chevFlip) * Math.min(1, dt * 8);
    for (const { pivot, angle } of chevronPivots) {
      pivot.rotation.y = Math.PI - angle + chevFlip;
    }
    const baseSpeed = 0.48 + chevSpeedBoost;
    chevSpeedBoost *= Math.max(0, 1 - dt * 2.2);
    chevGroup.rotation.y -= direction * dt * baseSpeed;

    // Player Turn Arc glow on near edge of table
    const targetArcOpacity = isMyTurn3D ? 0.56 + 0.28 * Math.sin(now * 0.0065) : 0.05;
    turnArcMat.opacity += (targetArcOpacity - turnArcMat.opacity) * 0.14;

    // Draw Prompt Ring when player has no playable cards on their turn
    if (mustDraw3D && !pendingDrawActive) {
      drawPromptMat.opacity = 0.45 + 0.4 * Math.sin(now * 0.008);
      const s = 1 + 0.07 * Math.sin(now * 0.008);
      drawPromptRing.scale.set(s, s, 1);
    } else {
      drawPromptMat.opacity *= 0.82;
    }

    // Discard pile landing bounce
    if (discardBounce > 0.005) {
      discardBounce *= Math.max(0, 1 - dt * 11);
      const bs = 1 + discardBounce * 0.16;
      discardGroup.scale.set(bs, 1, bs);
    } else {
      discardGroup.scale.set(1, 1, 1);
    }

    // Hover lift on interactive 3D draw deck
    const desiredTopY = deckTopY + (deckHovered && deckInteractive ? 0.24 : 0);
    deckTopCard.position.y += (desiredTopY - deckTopCard.position.y) * 0.18;

    // Pulsing penalty ring
    if (pendingDrawActive) {
      penaltyRingMat.opacity = 0.52 + 0.36 * Math.sin(now * 0.009);
      const s = 1 + 0.08 * Math.sin(now * 0.009);
      penaltyRing.scale.set(s, s, 1);
    } else {
      penaltyRingMat.opacity *= 0.85;
    }

    // Pulse active opponent spotlight pads
    for (const mat of opponentSpotlights.values()) {
      mat.opacity = 0.38 + 0.26 * Math.sin(now * 0.006);
    }

    // Flying cards
    if (flyingCards.length > 0) {
      const keep = [];
      for (const f of flyingCards) {
        const t = Math.min(1, (now - f.start) / f.dur);
        const eased = 1 - Math.pow(1 - t, 3);
        f.mesh.position.lerpVectors(f.from, f.to, eased);
        f.mesh.position.y += Math.sin(t * Math.PI) * f.arc;
        f.mesh.rotation.x = f.flipFromX * (1 - eased);
        f.mesh.rotation.y = f.spinY * eased;
        if (t < 1) {
          keep.push(f);
        } else {
          fxGroup.remove(f.mesh);
          if (f.isPlay) discardBounce = 0.85;
          if (f.burstColor) {
            triggerBurst(f.burstColor);
            spawnSparks(new THREE.Vector3(DISCARD_POS.x, TABLE_TOP_Y + 0.25, DISCARD_POS.z), f.burstColor, 8);
          }
        }
      }
      flyingCards = keep;
    }

    // Crystal sparks
    if (sparks.length > 0) {
      const keep = [];
      for (const sp of sparks) {
        const t = Math.min(1, (now - sp.start) / sp.dur);
        sp.vel.y -= 6.5 * dt;
        sp.mesh.position.addScaledVector(sp.vel, dt);
        sp.mesh.rotation.x += dt * 7;
        sp.mesh.rotation.y += dt * 5;
        sp.mat.opacity = 1 - t;
        sp.mesh.scale.setScalar(1 - t * 0.5);
        if (t < 1) keep.push(sp);
        else {
          fxGroup.remove(sp.mesh);
          sp.mat.dispose();
        }
      }
      sparks = keep;
    }

    // Shockwaves
    if (shockwaves.length > 0) {
      const keep = [];
      for (const sw of shockwaves) {
        const t = Math.min(1, (now - sw.start) / sw.dur);
        const s = 1 + t * 4.2;
        sw.mesh.scale.set(s, s, 1);
        sw.mat.opacity = (1 - t) * 0.85;
        if (t < 1) keep.push(sw);
        else {
          fxGroup.remove(sw.mesh);
          sw.mesh.geometry?.dispose();
          sw.mat.dispose();
        }
      }
      shockwaves = keep;
    }

    controls.update();

    // Subtle camera micro-shake on heavy impacts
    if (shakeAmount > 0.004) {
      const sx = (Math.random() - 0.5) * shakeAmount;
      const sy = (Math.random() - 0.5) * shakeAmount * 0.6;
      camera.position.x += sx;
      camera.position.y += sy;
      renderer.render(scene, camera);
      camera.position.x -= sx;
      camera.position.y -= sy;
      shakeAmount *= Math.max(0, 1 - dt * 11);
    } else {
      shakeAmount = 0;
      renderer.render(scene, camera);
    }
  }

  rafId = requestAnimationFrame(loop);

  return {
    update(game, viewerId) {
      if (!game) {
        setPreviewMode();
        return;
      }
      const nextDir = game.direction === -1 ? -1 : 1;
      if (nextDir !== direction) {
        direction = nextDir;
        targetChevFlip = direction === 1 ? 0 : Math.PI;
        chevSpeedBoost = 2.8;
        triggerBurst(COLOR_HEX[game.activeColor] || COLOR_HEX.blue, true);
      }
      targetAccent.setHex(COLOR_HEX[game.activeColor] || COLOR_HEX.blue);
      pendingDrawActive = game.pendingDraw > 0;
      isMyTurn3D =
        game.status === "playing" &&
        game.currentPlayerId === viewerId &&
        !game.pendingRoulette;
      mustDraw3D =
        isMyTurn3D &&
        !game.drawnPlayableCardId &&
        (!game.playableIds || game.playableIds.length === 0);
      deckInteractive = isMyTurn3D && !game.drawnPlayableCardId;

      updateDeckHeight(game.deckCount);
      rebuildDiscard(game.topDiscard);
      rebuildOpponents(game, viewerId);

      // Trigger flying card animations & FX on new action
      const la = game.lastAction;
      const actionKey = la ? `${game.roundNumber}:${game.log?.length}:${la.type}:${la.card?.id || ""}:${la.playerId || ""}` : "";
      if (la && actionKey !== lastActionKey) {
        lastActionKey = actionKey;
        const burstCol = COLOR_HEX[la.color] || COLOR_HEX.blue;
        if (["play", "action", "wild", "penalty", "roulette", "jump_in", "win"].includes(la.type) && la.card) {
          animateCardPlay(la.playerId, la.card, viewerId, 0);
          if (la.card.value === "discardAll" && la.discardedCount > 0) {
            const extra = Math.min(5, la.discardedCount);
            for (let i = 1; i <= extra; i++) {
              animateCardPlay(la.playerId, { color: la.card.color, value: "0" }, viewerId, i * 65);
            }
          }
          if (la.type === "penalty" || la.type === "wild" || la.type === "roulette" || la.type === "jump_in" || la.type === "win") {
            triggerBurst(burstCol, la.type === "win" || la.type === "roulette");
            spawnSparks(new THREE.Vector3(DISCARD_POS.x, TABLE_TOP_Y + 0.3, DISCARD_POS.z), la.type === "jump_in" ? 0xfacc15 : burstCol, la.type === "win" ? 28 : 16);
          }
          if (la.type === "penalty" || la.type === "roulette") {
            triggerShake(["wild6", "wild10", "wildRoulette"].includes(la.card.value) ? 0.28 : 0.16);
          }
        } else if (["draw", "draw_pass", "penalty_draw", "roulette_draw"].includes(la.type)) {
          animateCardDraw(la.playerId, viewerId, la.count || 1);
          if (la.type === "penalty_draw" || la.type === "roulette_draw") triggerShake(0.18);
        } else if (la.type === "uno") {
          triggerBurst(0xff3b5c, true);
          spawnSparks(new THREE.Vector3(0, TABLE_TOP_Y + 0.5, 0), 0xff7a18, 22);
        } else if (la.type === "eliminated") {
          triggerShake(0.32);
          triggerBurst(0xe11d48, true);
          spawnSparks(new THREE.Vector3(0, TABLE_TOP_Y + 0.5, 0), 0xe11d48, 24);
        }
      }
    },
    setPreviewMode,
    triggerBurst,
    setTheme(theme) {
      isDark = theme === "dark";
      applyTheme();
    },
    setActive(active) {
      isActive = Boolean(active);
      container.classList.toggle("hidden", !isActive);
      if (isActive) {
        handleResize();
        if (!rafId) {
          lastT = performance.now();
          rafId = requestAnimationFrame(loop);
        }
      }
    }
  };
}
