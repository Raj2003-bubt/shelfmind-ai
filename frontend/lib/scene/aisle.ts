/**
 * The ShelfMind aisle: a small shop after closing time, built with three.js.
 *
 * One scene tells the product story in six stages (0..5):
 *   0 wide aisle · 1 an empty shelf (stockout) · 2 the forecast line rises
 *   3 shelves refill, reorder tags light up · 4 stock moves between four shops · 5 wide again
 *
 * The landing page drives it from scroll position; the film renders it frame by frame
 * with a fixed clock, so everything here is deterministic (seeded randomness, time passed in).
 */
import * as THREE from "three";

export const STAGE_COUNT = 6;

export interface AisleScene {
  /** Story position from 0 (first stage) to 1 (last stage). */
  setProgress(p: number): void;
  /** Shop lights from 0 (dark) to 1 (open); used for the opening "lights on" moment. */
  setLight(level: number): void;
  render(timeSec: number): void;
  resize(width: number, height: number, pixelRatio?: number): void;
  dispose(): void;
}

const COLOR = {
  night: 0x06120e,
  floor: 0x0a1813,
  metal: 0x16302a,
  lamp: 0xf2b544,
  mint: 0x5fe3b0,
  coral: 0xff6a5c,
  mist: 0xe4eee9,
};

type Vec3 = [number, number, number];
const CAMERA_KEYS: { pos: Vec3; look: Vec3 }[] = [
  { pos: [0, 2.4, 15.5], look: [0, 1.45, 0] },
  { pos: [-0.1, 1.3, 4.2], look: [1.78, 0.95, 0.67] },
  { pos: [4.5, 5.6, 17], look: [-0.95, 5.0, 8.6] },
  { pos: [-1.0, 1.5, 3.4], look: [2.2, 1.15, -0.6] },
  { pos: [0, 15.5, -12.5], look: [0, 0, -27] },
  { pos: [0, 3.3, 19.5], look: [0, 1.6, -2] },
];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
};
const ramp = (s: number, start: number, length: number) => smooth((s - start) / length);

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function glowTexture(color: string) {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, color);
  g.addColorStop(0.25, color.replace("1)", "0.35)"));
  g.addColorStop(1, color.replace("1)", "0)"));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createAisleScene(canvas: HTMLCanvasElement): AisleScene {
  const rand = seeded(20261221);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLOR.night);
  scene.fog = new THREE.FogExp2(COLOR.night, 0.034);

  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 140);
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);

  // ── Light ──────────────────────────────────────────────────────────────
  scene.add(new THREE.HemisphereLight(0x2b5a4c, 0x040a08, 0.55));
  const lampLights: THREE.PointLight[] = [];
  for (const z of [7, 2.5, -2, -6.5]) {
    const light = new THREE.PointLight(COLOR.lamp, 7, 10, 1.4);
    light.position.set(0, 3.35, z);
    scene.add(light);
    lampLights.push(light);
  }

  // ── Floor ──────────────────────────────────────────────────────────────
  const floor = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(80, 140)),
    keep(new THREE.MeshStandardMaterial({ color: COLOR.floor, roughness: 0.42, metalness: 0.25 })),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = -15;
  scene.add(floor);
  const grid = new THREE.GridHelper(80, 80, 0x5fe3b0, 0x5fe3b0);
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.05;
  grid.position.set(0, 0.002, -15);
  scene.add(grid);

  // ── Shelving: two rows of six units along the aisle ───────────────────
  const metal = keep(new THREE.MeshStandardMaterial({ color: COLOR.metal, roughness: 0.5, metalness: 0.6 }));
  const boardGeo = keep(new THREE.BoxGeometry(0.9, 0.05, 2.6));
  const postGeo = keep(new THREE.BoxGeometry(0.06, 2.6, 0.06));
  const BOARD_Y = [0.15, 0.8, 1.45, 2.1];
  const UNIT_Z = Array.from({ length: 6 }, (_, i) => 8 - 1.35 - i * 2.7);

  for (const side of [-1, 1]) {
    for (const z of UNIT_Z) {
      for (const y of BOARD_Y) {
        const b = new THREE.Mesh(boardGeo, metal);
        b.position.set(side * 2.3, y, z);
        scene.add(b);
      }
      for (const dz of [-1.28, 1.28]) {
        const p = new THREE.Mesh(postGeo, metal);
        p.position.set(side * 1.88, 1.3, z + dz);
        scene.add(p);
      }
    }
  }

  // Products: instanced cartons on every board. The gap (right side, third unit,
  // second board) is the stockout; those cartons scale in when the shelf refills.
  // Grocery packaging: cream, tomato red, tea green, sky blue, mustard, berry, rice-bag white.
  const palette = [0xd8c8a0, 0xa9443a, 0x4f7f4a, 0x3f6f8c, 0xd39a35, 0x7d3a55, 0xe6e0cf, 0x2f5a4c].map(
    (c) => new THREE.Color(c),
  );
  const cartonGeo = keep(new THREE.BoxGeometry(1, 1, 1));
  const cartonMat = keep(new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.05 }));
  type Slot = { pos: THREE.Vector3; scale: THREE.Vector3; gap: boolean };
  const slots: Slot[] = [];
  for (const side of [-1, 1]) {
    UNIT_Z.forEach((z, unit) => {
      BOARD_Y.forEach((y, board) => {
        for (let k = 0; k < 7; k++) {
          const w = 0.31 + rand() * 0.03;
          const h = 0.2 + rand() * 0.2;
          const d = 0.36 + rand() * 0.22;
          const gap = side === 1 && unit === 2 && board === 1 && k >= 1 && k <= 5;
          slots.push({
            pos: new THREE.Vector3(side * (2.3 - (0.45 - d / 2) + 0.02), y + 0.025 + h / 2, z - 1.1 + k * 0.365),
            scale: new THREE.Vector3(d, h, w),
            gap,
          });
        }
      });
    });
  }
  const cartons = new THREE.InstancedMesh(cartonGeo, cartonMat, slots.length);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  slots.forEach((s, i) => cartons.setColorAt(i, palette[Math.floor(rand() * palette.length)]));
  scene.add(cartons);
  const placeCartons = (fill: number) => {
    slots.forEach((s, i) => {
      const k = s.gap ? smooth(fill * 1.4 - (i % 7) * 0.08) : 1;
      const sc = s.scale.clone().multiplyScalar(Math.max(k, 0.0001));
      const pos = s.pos.clone();
      if (s.gap) pos.y = s.pos.y - s.scale.y / 2 + sc.y / 2;
      cartons.setMatrixAt(i, m4.compose(pos, q, sc));
    });
    cartons.instanceMatrix.needsUpdate = true;
  };

  // The empty shelf glows coral until it is refilled.
  const gapZ = UNIT_Z[2];
  const coralStrip = new THREE.Mesh(
    keep(new THREE.BoxGeometry(0.02, 0.03, 1.9)),
    keep(new THREE.MeshBasicMaterial({ color: COLOR.coral, transparent: true })),
  );
  coralStrip.position.set(1.84, 0.84, gapZ);
  scene.add(coralStrip);
  // A glowing outline marks the empty slot.
  const gapBox = new THREE.LineSegments(
    keep(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.82, 0.5, 1.95))),
    keep(new THREE.LineBasicMaterial({ color: COLOR.coral, transparent: true })),
  );
  gapBox.position.set(2.3, 0.8 + 0.28, gapZ);
  scene.add(gapBox);
  const gapGlow = new THREE.Sprite(
    keep(
      new THREE.SpriteMaterial({
        map: keep(glowTexture("rgba(255,106,92,1)")),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    ),
  );
  gapGlow.position.set(1.95, 1.05, gapZ);
  gapGlow.scale.set(2.6, 1.2, 1);
  scene.add(gapGlow);
  const coralLight = new THREE.PointLight(COLOR.coral, 0, 3.5, 1.5);
  coralLight.position.set(1.6, 1.1, gapZ);
  scene.add(coralLight);

  // Reorder tags: small amber labels on each board front, lit in sequence.
  const tagGeo = keep(new THREE.PlaneGeometry(0.22, 0.07));
  const tagMat = keep(new THREE.MeshBasicMaterial({ color: COLOR.lamp, side: THREE.DoubleSide }));
  const tagSpots: THREE.Vector3[] = [];
  for (const side of [-1, 1])
    for (const z of UNIT_Z) for (const y of BOARD_Y) tagSpots.push(new THREE.Vector3(side * 1.84, y - 0.02, z + 0.6));
  const tags = new THREE.InstancedMesh(tagGeo, tagMat, tagSpots.length);
  const tagRot = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));
  scene.add(tags);
  const placeTags = (amount: number) => {
    tagSpots.forEach((p, i) => {
      const order = (8 - p.z) / 16;
      const k = smooth(amount * 1.6 - order * 0.6);
      tags.setMatrixAt(i, m4.compose(p, tagRot, new THREE.Vector3(k, k, k).addScalar(0.0001)));
    });
    tags.instanceMatrix.needsUpdate = true;
  };

  // Ceiling lamps with soft glow sprites.
  const lampBarMat = keep(new THREE.MeshBasicMaterial({ color: 0xffd58a }));
  const lampBarGeo = keep(new THREE.BoxGeometry(2.4, 0.04, 0.12));
  const lampGlow = keep(glowTexture("rgba(242,181,68,1)"));
  const glowMat = keep(
    new THREE.SpriteMaterial({ map: lampGlow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }),
  );
  for (const z of [7, 2.5, -2, -6.5]) {
    const bar = new THREE.Mesh(lampBarGeo, lampBarMat);
    bar.position.set(0, 3.55, z);
    scene.add(bar);
    const g = new THREE.Sprite(glowMat);
    g.position.set(0, 3.5, z);
    g.scale.set(4.2, 1.5, 1);
    scene.add(g);
  }

  // ── Forecast line: history in mist, forecast in mint with its likely range ──
  const linePoints = (from: number, to: number) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 80; i++) {
      const z = from + ((to - from) * i) / 80;
      const y = 4.3 + 0.42 * Math.sin(z * 1.15) + 0.12 * Math.sin(z * 3.3 + 1) + (z < 2 ? (2 - z) * 0.02 : 0);
      pts.push(new THREE.Vector3(0, y, z));
    }
    return new THREE.CatmullRomCurve3(pts);
  };
  const histCurve = linePoints(9.5, 2);
  const fcCurve = linePoints(2, -9.5);
  const histMat = keep(new THREE.MeshBasicMaterial({ color: COLOR.mist, transparent: true, opacity: 0.85, fog: false }));
  const fcMat = keep(new THREE.MeshBasicMaterial({ color: COLOR.mint, transparent: true, fog: false }));
  const histTube = new THREE.Mesh(keep(new THREE.TubeGeometry(histCurve, 300, 0.028, 8, false)), histMat);
  const fcTube = new THREE.Mesh(keep(new THREE.TubeGeometry(fcCurve, 300, 0.034, 8, false)), fcMat);
  // Prediction band: a vertical ribbon that widens with the horizon.
  const bandGeo = keep(new THREE.BufferGeometry());
  {
    const n = 200;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const p = fcCurve.getPoint(u);
      const half = 0.14 + 0.5 * u;
      pos.push(p.x, p.y + half, p.z, p.x, p.y - half, p.z);
      if (i < n) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
    }
    bandGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    bandGeo.setIndex(idx);
  }
  const bandMat = keep(
    new THREE.MeshBasicMaterial({
      color: COLOR.mint,
      transparent: true,
      opacity: 0.16,
      fog: false,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const band = new THREE.Mesh(bandGeo, bandMat);
  scene.add(histTube, fcTube, band);
  const drawPart = (mesh: THREE.Mesh, f: number) => {
    const total = mesh.geometry.index ? mesh.geometry.index.count : 0;
    const count = Math.floor((total * f) / 6) * 6;
    mesh.geometry.setDrawRange(0, count);
    mesh.visible = count > 0;
  };

  // ── Four shops for the transfer stage ─────────────────────────────────
  const shopSpots: Vec3[] = [
    [-6.5, 0, -21],
    [6.5, 0, -22.5],
    [-5.5, 0, -33],
    [7, 0, -31.5],
  ];
  const shopGeo = keep(new THREE.BoxGeometry(3, 1.3, 2.4));
  const shopMat = keep(new THREE.MeshStandardMaterial({ color: 0x10241e, roughness: 0.6, metalness: 0.3 }));
  const edgeGeo = keep(new THREE.EdgesGeometry(shopGeo));
  const edgeMat = keep(new THREE.LineBasicMaterial({ color: COLOR.lamp, transparent: true, opacity: 0.55 }));
  const shopGlow = keep(
    new THREE.SpriteMaterial({ map: lampGlow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 }),
  );
  for (const [x, , z] of shopSpots) {
    const shop = new THREE.Mesh(shopGeo, shopMat);
    shop.position.set(x, 0.65, z);
    const edges = new THREE.LineSegments(edgeGeo, edgeMat);
    edges.position.copy(shop.position);
    const g = new THREE.Sprite(shopGlow);
    g.position.set(x, 1.6, z);
    g.scale.set(4, 2, 1);
    scene.add(shop, edges, g);
  }
  const routes = [
    [0, 1],
    [2, 0],
    [3, 1],
  ].map(([a, b]) => {
    const A = new THREE.Vector3(...shopSpots[a]).setY(1.4);
    const B = new THREE.Vector3(...shopSpots[b]).setY(1.4);
    const mid = A.clone().lerp(B, 0.5).setY(5.2);
    return new THREE.QuadraticBezierCurve3(A, mid, B);
  });
  const routeMat = keep(new THREE.MeshBasicMaterial({ color: COLOR.mint, transparent: true, opacity: 0.9 }));
  const routeTubes = routes.map((c) => {
    const t = new THREE.Mesh(keep(new THREE.TubeGeometry(c, 120, 0.05, 6, false)), routeMat);
    scene.add(t);
    return t;
  });
  const parcelGeo = keep(new THREE.BoxGeometry(0.32, 0.32, 0.32));
  const parcelMat = keep(new THREE.MeshBasicMaterial({ color: COLOR.lamp }));
  const parcels = routes.flatMap((curve, r) =>
    [0, 0.5].map((offset) => {
      const m = new THREE.Mesh(parcelGeo, parcelMat);
      scene.add(m);
      return { mesh: m, curve, offset: offset + r * 0.17 };
    }),
  );

  // ── Dust in the lamp light ─────────────────────────────────────────────
  const dustGeo = keep(new THREE.BufferGeometry());
  {
    const pts: number[] = [];
    for (let i = 0; i < 520; i++) pts.push((rand() - 0.5) * 7, 0.3 + rand() * 3.4, -10 + rand() * 22);
    dustGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  }
  const dust = new THREE.Points(
    dustGeo,
    keep(
      new THREE.PointsMaterial({
        color: 0xf7cf7d,
        size: 0.03,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    ),
  );
  scene.add(dust);

  // ── State ──────────────────────────────────────────────────────────────
  let progress = 0;
  let light = 1;
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();

  function render(t: number) {
    const s = clamp01(progress) * (STAGE_COUNT - 1);
    const i = Math.min(Math.floor(s), STAGE_COUNT - 2);
    const f = smooth(s - i);
    const k0 = CAMERA_KEYS[i];
    const k1 = CAMERA_KEYS[i + 1];
    camPos.copy(a.set(...k0.pos)).lerp(b.set(...k1.pos), f);
    camLook.copy(a.set(...k0.look)).lerp(b.set(...k1.look), f);
    camPos.x += Math.sin(t * 0.31) * 0.06;
    camPos.y += Math.sin(t * 0.43) * 0.035;
    camera.position.copy(camPos);
    camera.lookAt(camLook);

    const refill = ramp(s, 2.45, 0.65);
    placeCartons(refill);
    const pulse = (1 - refill) * (0.55 + 0.45 * Math.sin(t * 2.6));
    (coralStrip.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.75 * pulse;
    coralLight.intensity = 3.2 * pulse;
    (gapBox.material as THREE.LineBasicMaterial).opacity = (1 - refill) * (0.55 + 0.45 * pulse);
    gapBox.visible = refill < 0.99;
    gapGlow.material.opacity = 0.18 + 0.5 * pulse;
    gapGlow.visible = refill < 0.99;

    drawPart(histTube, ramp(s, 1.15, 0.45));
    const fc = ramp(s, 1.5, 0.6);
    drawPart(fcTube, fc);
    drawPart(band, fc);
    // The chart belongs to the forecast stages; it fades before the camera pulls back.
    const chart = 1 - ramp(s, 3.15, 0.45);
    histMat.opacity = 0.85 * chart;
    fcMat.opacity = chart;
    bandMat.opacity = 0.16 * chart;
    histTube.visible &&= chart > 0.01;
    fcTube.visible &&= chart > 0.01;
    band.visible &&= chart > 0.01;
    placeTags(ramp(s, 2.7, 0.7));

    const routesOn = ramp(s, 3.35, 0.55);
    routeTubes.forEach((m) => drawPart(m, routesOn));
    parcels.forEach(({ mesh, curve, offset }) => {
      mesh.visible = routesOn > 0.95;
      if (mesh.visible) curve.getPoint((t * 0.22 + offset) % 1, mesh.position);
      mesh.rotation.set(t * 0.8, t * 0.6, 0);
    });

    lampLights.forEach((l, n) => (l.intensity = light * (7 + Math.sin(t * 1.7 + n * 1.3) * 0.25)));
    glowMat.opacity = 0.55 * light;
    lampBarMat.color.setRGB(0.2 + 0.8 * light, 0.17 + 0.67 * light, 0.1 + 0.44 * light);
    renderer.toneMappingExposure = 0.35 + 0.8 * light;
    dust.position.y = Math.sin(t * 0.12) * 0.15;
    dust.rotation.y = Math.sin(t * 0.05) * 0.05;

    renderer.render(scene, camera);
  }

  return {
    setProgress(p: number) {
      progress = clamp01(p);
    },
    setLight(level: number) {
      light = clamp01(level);
    },
    render,
    resize(width: number, height: number, pixelRatio = 1) {
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      // Narrow screens see a little more of the aisle.
      camera.fov = width / height < 1 ? 58 : 42;
      camera.updateProjectionMatrix();
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
      cartons.dispose();
      tags.dispose();
      grid.dispose();
      renderer.dispose();
    },
  };
}
