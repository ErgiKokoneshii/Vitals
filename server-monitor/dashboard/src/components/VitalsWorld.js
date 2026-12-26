import * as THREE from "three";

const TERRAIN_VS = `
  varying vec3 vWorldPos;
  varying float vElevation;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vElevation = position.z;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const TERRAIN_FS = `
  precision mediump float;

  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform vec3 uBaseColor;
  uniform vec3 uContourColor;

  varying vec3 vWorldPos;
  varying float vElevation;

  void main() {
    // Crisp topographic contour lines like architectural terrain studies
    float line = abs(fract(vElevation * 1.35 - 0.5) - 0.5) / fwidth(vElevation * 1.35);
    float contour = 1.0 - min(line, 1.0);

    vec3 col = mix(uBaseColor, uContourColor, contour * 0.42);
    float dist = length(vWorldPos - cameraPosition);
    float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(col, 1.0);
  }
`;

const PARTICLE_VS = `
  attribute float aPhase;
  attribute float aBand;

  uniform float uTime;
  uniform float uSpeed;
  uniform float uPixelRatio;
  uniform float uTxMix;

  varying float vBand;
  varying float vAlpha;

  void main() {
    vec3 p = position;
    float angle = uTime * (0.28 + uSpeed * 0.9) + aPhase;
    float radius = length(p.xz);
    float swirl = angle * (0.45 + 0.55 / max(1.0, radius * 0.4));

    vec3 moved;
    moved.x = p.x * cos(swirl) - p.z * sin(swirl);
    moved.z = p.x * sin(swirl) + p.z * cos(swirl);
    moved.y = p.y + sin(uTime * 1.2 + aPhase * 3.0) * (0.18 + uSpeed * 0.25);

    vec4 mvPos = modelViewMatrix * vec4(moved, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = clamp((16.0 * uPixelRatio) / max(1.0, -mvPos.z), 1.4, 5.5);

    vBand = step(1.0 - uTxMix, aBand);
    vAlpha = clamp(0.28 + uSpeed * 0.45, 0.28, 0.85);
  }
`;

const PARTICLE_FS = `
  precision mediump float;

  uniform vec3 uRxColor;
  uniform vec3 uTxColor;

  varying float vBand;
  varying float vAlpha;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.08, d);
    vec3 col = mix(uRxColor, uTxColor, vBand);
    gl_FragColor = vec4(col, soft * vAlpha);
  }
`;

function terrainHeight(x, z) {
  return (
    Math.sin(x * 0.14) * Math.cos(z * 0.11) * 1.7 +
    Math.sin(x * 0.31 + z * 0.22) * 0.55 +
    Math.cos(x * 0.06 - z * 0.09) * 1.15 -
    1.8
  );
}

export function createVitalsWorld(canvas) {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const fogColor = new THREE.Color("#101714");
  scene.background = fogColor;
  scene.fog = new THREE.FogExp2("#101714", 0.044);

  const camera = new THREE.PerspectiveCamera(
    42,
    window.innerWidth / Math.max(1, window.innerHeight),
    0.1,
    130
  );

  // Camera flight spline across all 4 chapters
  const camCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.9, 2.2, 8.8),   // 00 Core
    new THREE.Vector3(1.6, 2.9, -9.8),   // 01 Compute & Memory monoliths
    new THREE.Vector3(-1.9, 4.1, -27.2), // 02 Storage & Load strata
    new THREE.Vector3(0.0, 2.3, -43.5),  // 03 Network flow portal
  ]);

  const lookCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.3, 1.0, 0.0),
    new THREE.Vector3(-1.4, 1.35, -18.0),
    new THREE.Vector3(1.3, 0.65, -36.0),
    new THREE.Vector3(0.0, 1.45, -54.0),
  ]);

  // Lighting rig (warm mineral key + cool sage fill + crisp rim)
  const hemi = new THREE.HemisphereLight("#c6dcd0", "#131c18", 1.15);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight("#f2ead8", 2.2);
  keyLight.position.set(12, 18, 10);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight("#6ed09c", 1.5);
  rimLight.position.set(-14, 6, -24);
  scene.add(rimLight);

  const accentPoint = new THREE.PointLight("#63c291", 12, 26, 1.5);
  accentPoint.position.set(2.4, 2.4, 0.4);
  scene.add(accentPoint);

  // Continuous topographic terrain floor under the entire journey
  const terrainGeo = new THREE.PlaneGeometry(76, 98, 110, 140);
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i += 1) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const h = terrainHeight(x, -y - 24);
    posAttr.setZ(i, h);
  }
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.ShaderMaterial({
    vertexShader: TERRAIN_VS,
    fragmentShader: TERRAIN_FS,
    uniforms: {
      uFogColor: { value: fogColor },
      uFogDensity: { value: 0.044 },
      uBaseColor: { value: new THREE.Color("#131c18") },
      uContourColor: { value: new THREE.Color("#52a57a") },
    },
    extensions: { derivatives: true },
  });

  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.rotation.x = -Math.PI / 2;
  terrain.position.set(0, -1.35, -24);
  scene.add(terrain);

  // ── CHAPTER 00: Faceted Mineral Core ──────────────────────────────
  const coreGroup = new THREE.Group();
  coreGroup.position.set(2.55, 1.35, 0);
  scene.add(coreGroup);

  const coreMat = new THREE.MeshStandardMaterial({
    color: "#2b6f50",
    emissive: "#0d2a1d",
    roughness: 0.34,
    metalness: 0.28,
    flatShading: true,
  });
  const coreMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1.52, 1), coreMat);
  coreGroup.add(coreMesh);

  const coreWire = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.56, 1)),
    new THREE.LineBasicMaterial({ color: "#8adcb0", transparent: true, opacity: 0.42 })
  );
  coreGroup.add(coreWire);

  const ringMat = new THREE.MeshStandardMaterial({
    color: "#b8b4a6",
    roughness: 0.45,
    metalness: 0.55,
  });
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.018, 12, 96), ringMat);
  ringA.rotation.x = Math.PI * 0.42;
  coreGroup.add(ringA);

  const ringB = new THREE.Mesh(new THREE.TorusGeometry(2.75, 0.012, 12, 96), ringMat);
  ringB.rotation.set(Math.PI * 0.28, Math.PI * 0.2, 0);
  coreGroup.add(ringB);

  // ── CHAPTER 01: Compute & Memory Crystal Monoliths ────────────────
  const monolithGroup = new THREE.Group();
  monolithGroup.position.set(-3.2, -0.5, -18);
  scene.add(monolithGroup);

  const cpuMat = new THREE.MeshStandardMaterial({
    color: "#3d946b",
    emissive: "#103122",
    roughness: 0.32,
    metalness: 0.25,
    flatShading: true,
  });
  const memMat = new THREE.MeshStandardMaterial({
    color: "#528c92",
    emissive: "#112b2f",
    roughness: 0.36,
    metalness: 0.28,
    flatShading: true,
  });
  const frameWireMat = new THREE.LineBasicMaterial({
    color: "#ece8de",
    transparent: true,
    opacity: 0.22,
  });

  const monoliths = [];
  const pillarOffsets = [
    [-1.4, -0.4, 0.55, "cpu"],
    [-0.5, 0.5, 0.62, "cpu"],
    [0.35, -0.9, 0.5, "cpu"],
    [0.95, 0.25, 0.58, "mem"],
    [-0.9, -1.5, 0.48, "mem"],
    [1.65, -0.75, 0.52, "mem"],
  ];

  for (const [x, z, radius, kind] of pillarOffsets) {
    const geo = new THREE.CylinderGeometry(radius * 0.85, radius, 1, 6);
    const mesh = new THREE.Mesh(geo, kind === "cpu" ? cpuMat : memMat);
    mesh.position.set(x, 0.5, z);
    const wire = new THREE.LineSegments(new THREE.EdgesGeometry(geo), frameWireMat);
    mesh.add(wire);
    monolithGroup.add(mesh);
    monoliths.push({ mesh, kind, seed: x * 1.7 + z * 2.3 });
  }

  // ── CHAPTER 02: Storage Basalt Strata & Load Towers ───────────────
  const strataGroup = new THREE.Group();
  strataGroup.position.set(3.0, -0.6, -36);
  scene.add(strataGroup);

  const diskOuter = new THREE.Mesh(
    new THREE.RingGeometry(2.1, 2.55, 6),
    new THREE.MeshBasicMaterial({
      color: "#ece8de",
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
    })
  );
  diskOuter.rotation.x = -Math.PI / 2;
  diskOuter.position.y = 0.08;
  strataGroup.add(diskOuter);

  const diskFillMat = new THREE.MeshStandardMaterial({
    color: "#3b9169",
    emissive: "#113022",
    roughness: 0.35,
    metalness: 0.3,
    flatShading: true,
  });
  const diskPlate = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.2, 0.36, 6), diskFillMat);
  diskPlate.position.y = 0.18;
  strataGroup.add(diskPlate);

  const loadTowers = [];
  for (let i = 0; i < 3; i += 1) {
    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.42, 1, 6),
      new THREE.MeshStandardMaterial({
        color: i === 0 ? "#63c291" : i === 1 ? "#75aeb3" : "#b8b4a6",
        roughness: 0.38,
        metalness: 0.28,
        flatShading: true,
      })
    );
    tower.position.set((i - 1) * 1.15, 0.85, i === 1 ? -0.55 : 0.35);
    tower.add(new THREE.LineSegments(new THREE.EdgesGeometry(tower.geometry), frameWireMat));
    strataGroup.add(tower);
    loadTowers.push(tower);
  }

  // ── CHAPTER 03: Network I/O 3,800-Particle Vortex Portal ──────────
  const count = 3800;
  const pPos = new Float32Array(count * 3);
  const pPhase = new Float32Array(count);
  const pBand = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    const u = Math.random() * Math.PI * 2;
    const v = Math.random() * Math.PI * 2;
    const majorR = 3.2 + (Math.random() - 0.5) * 1.3;
    const minorR = 0.55 + Math.random() * 1.15;

    pPos[i * 3] = (majorR + minorR * Math.cos(v)) * Math.cos(u);
    pPos[i * 3 + 1] = minorR * Math.sin(v) * 0.9;
    pPos[i * 3 + 2] = (majorR + minorR * Math.cos(v)) * Math.sin(u);
    pPhase[i] = Math.random() * Math.PI * 2;
    pBand[i] = Math.random();
  }

  const vortexGeo = new THREE.BufferGeometry();
  vortexGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
  vortexGeo.setAttribute("aPhase", new THREE.BufferAttribute(pPhase, 1));
  vortexGeo.setAttribute("aBand", new THREE.BufferAttribute(pBand, 1));

  const vortexMat = new THREE.ShaderMaterial({
    vertexShader: PARTICLE_VS,
    fragmentShader: PARTICLE_FS,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uSpeed: { value: 0.15 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uTxMix: { value: 0.35 },
      uRxColor: { value: new THREE.Color("#63c291") },
      uTxColor: { value: new THREE.Color("#d69650") },
    },
  });

  const vortex = new THREE.Points(vortexGeo, vortexMat);
  vortex.position.set(0, 1.5, -54);
  vortex.rotation.x = Math.PI * 0.18;
  scene.add(vortex);

  // Subtle ambient dust corridor spanning entire camera flight
  const dustCount = 650;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i += 1) {
    dustPos[i * 3] = (Math.random() - 0.5) * 32;
    dustPos[i * 3 + 1] = Math.random() * 12 - 1;
    dustPos[i * 3 + 2] = 12 - Math.random() * 76;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({
      color: "#d8dfd4",
      size: 0.06,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    })
  );
  scene.add(dust);

  // Live reactive state
  const state = {
    scrollTarget: 0,
    scrollSmooth: 0,
    pointerX: 0,
    pointerY: 0,
    smoothPtrX: 0,
    smoothPtrY: 0,
    cpu: 0.18,
    mem: 0.38,
    disk: 0.45,
    loads: [0.3, 0.25, 0.2],
    netIntensity: 0.1,
    txRatio: 0.35,
    status: "ok",
    smoothCpu: 0.18,
    smoothMem: 0.38,
    smoothDisk: 0.45,
    smoothNet: 0.1,
  };

  window.addEventListener("pointermove", (e) => {
    state.pointerX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    state.pointerY = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
  });

  window.addEventListener("resize", () => {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    vortexMat.uniforms.uPixelRatio.value = pr;
  });

  const tmpCam = new THREE.Vector3();
  const tmpLook = new THREE.Vector3();
  const colorOk = new THREE.Color("#2b6f50");
  const colorWarn = new THREE.Color("#9e622b");
  const colorCrit = new THREE.Color("#9e3a2b");
  let lastNow = performance.now();

  function animate(now) {
    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;
    const t = (now / 1000) * (reducedMotion ? 0.15 : 1);

    // Smooth camera inertia & telemetry interpolation
    state.scrollSmooth += (state.scrollTarget - state.scrollSmooth) * 0.065;
    state.smoothPtrX += (state.pointerX - state.smoothPtrX) * 0.05;
    state.smoothPtrY += (state.pointerY - state.smoothPtrY) * 0.05;
    state.smoothCpu += (state.cpu - state.smoothCpu) * 0.06;
    state.smoothMem += (state.mem - state.smoothMem) * 0.06;
    state.smoothDisk += (state.disk - state.smoothDisk) * 0.06;
    state.smoothNet += (state.netIntensity - state.smoothNet) * 0.06;

    // Fly camera along spline
    const p = Math.max(0, Math.min(1, state.scrollSmooth));
    camCurve.getPointAt(p, tmpCam);
    lookCurve.getPointAt(p, tmpLook);

    camera.position.set(
      tmpCam.x + state.smoothPtrX * 0.85,
      tmpCam.y - state.smoothPtrY * 0.4,
      tmpCam.z
    );
    camera.lookAt(tmpLook);

    // Shift core tone smoothly based on system health
    const targetTint =
      state.status === "crit" ? colorCrit : state.status === "warn" ? colorWarn : colorOk;
    coreMat.color.lerp(targetTint, 0.05);

    // Animate Chapter 00 core
    coreGroup.rotation.y += dt * (0.18 + state.smoothCpu * 0.72) * (reducedMotion ? 0.1 : 1);
    const coreBreath = 0.92 + state.smoothMem * 0.24 + Math.sin(t * 1.4) * 0.03;
    coreMesh.scale.setScalar(coreBreath);
    coreWire.scale.setScalar(coreBreath * 1.01);
    ringA.rotation.z = t * 0.22;
    ringB.rotation.y = -t * 0.16;

    // Animate Chapter 01 monoliths
    for (const m of monoliths) {
      const base = m.kind === "cpu" ? 1.1 + state.smoothCpu * 3.4 : 1.0 + state.smoothMem * 3.1;
      const wave = Math.sin(t * 1.3 + m.seed) * 0.18;
      const h = Math.max(0.55, base + wave);
      m.mesh.scale.y += (h - m.mesh.scale.y) * 0.08;
      m.mesh.position.y = m.mesh.scale.y * 0.5;
    }

    // Animate Chapter 02 storage & load strata
    const diskScale = 0.5 + state.smoothDisk * 0.6;
    diskPlate.scale.set(diskScale, 1, diskScale);
    diskPlate.rotation.y = t * 0.08;
    for (let i = 0; i < 3; i += 1) {
      const targetH = Math.max(0.45, Math.min(4.2, 0.55 + (state.loads[i] || 0) * 0.95));
      const tw = loadTowers[i];
      tw.scale.y += (targetH - tw.scale.y) * 0.07;
      tw.position.y = 0.36 + tw.scale.y * 0.5;
    }

    // Animate Chapter 03 network vortex
    vortexMat.uniforms.uTime.value = t;
    vortexMat.uniforms.uSpeed.value = state.smoothNet;
    vortexMat.uniforms.uTxMix.value = state.txRatio;

    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  }

  requestAnimationFrame(animate);

  return {
    setScrollProgress(progress) {
      state.scrollTarget = Math.max(0, Math.min(1, progress));
    },
    updateTelemetry({
      cpuPercent = 0,
      memPercent = 0,
      diskPercent = 0,
      loads = [0, 0, 0],
      netRx = 0,
      netTx = 0,
      status = "ok",
    }) {
      state.cpu = Math.max(0, Math.min(1, cpuPercent / 100));
      state.mem = Math.max(0, Math.min(1, memPercent / 100));
      state.disk = Math.max(0, Math.min(1, diskPercent / 100));
      state.loads = loads.map((v) => (Number.isFinite(v) ? v : 0));
      const totalNet = Math.max(0, (netRx || 0) + (netTx || 0));
      state.netIntensity = Math.min(1, Math.log10(1 + totalNet / 1024) / 4);
      state.txRatio = totalNet > 0 ? Math.max(0.1, Math.min(0.9, (netTx || 0) / totalNet)) : 0.35;
      state.status = status;
    },
  };
}