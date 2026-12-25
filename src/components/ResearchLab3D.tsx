import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { AppearanceSettings, BackgroundThemeId } from '../types';

interface ResearchLab3DProps {
  themeId: BackgroundThemeId;
  appearance: AppearanceSettings;
  isDark: boolean;
  isAgentActive?: boolean;
  onFallbackTo2D?: () => void;
}

// Reusable scratch math objects (zero GC inside animation loop)
const _dummyObj = new THREE.Object3D();
const _targetColor = new THREE.Color();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createFloorGridTexture(accentHex: string, darkMode: boolean, maxAniso: number): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = darkMode ? '#050b18' : '#e2e8f0';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = darkMode ? 'rgba(148, 163, 184, 0.14)' : 'rgba(51, 65, 85, 0.16)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= size; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = darkMode ? 0.35 : 0.25;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(maxAniso, 8);
  return tex;
}

function disposeObjectTree(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std.map) std.map.dispose();
        m.dispose();
      }
    }
  });
}

function buildLabEnvironment(
  themeId: BackgroundThemeId,
  accentHex: string,
  darkMode: boolean,
  isSoftwareGl: boolean,
  particleCount: number,
  maxAniso: number
): { root: THREE.Group; animators: Array<(t: number, dt: number, activity: number) => void>; fogColor: number } {
  const root = new THREE.Group();
  const animators: Array<(t: number, dt: number, activity: number) => void> = [];
  const accent = new THREE.Color(accentHex);

  const bgColors: Record<string, number> = {
    lab_ai: darkMode ? 0x050b1a : 0xdbeafe,
    lab_molecular: darkMode ? 0x04131c : 0xcffafe,
    lab_supercomputer: darkMode ? 0x040711 : 0xe2e8f0,
    lab_holographic: darkMode ? 0x06091e : 0xe0e7ff,
    lab_library: darkMode ? 0x0c0f18 : 0xf1f5f9,
    lab_space: darkMode ? 0x02040a : 0xdbeafe,
  };
  const fogColor = bgColors[themeId] ?? 0x050b1a;

  // Shared PBR material palette with varied roughness & metalness
  const metalDark = new THREE.MeshPhysicalMaterial({
    color: darkMode ? 0x162033 : 0x64748b,
    metalness: 0.85,
    roughness: 0.34,
    clearcoat: 0.2,
  });
  const metalBrushed = new THREE.MeshPhysicalMaterial({
    color: darkMode ? 0x94a3b8 : 0xcbd5e1,
    metalness: 0.92,
    roughness: 0.22,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: accent,
    metalness: 0.05,
    roughness: 0.08,
    transmission: isSoftwareGl ? 0 : 0.65,
    transparent: true,
    opacity: isSoftwareGl ? 0.22 : 0.38,
    depthWrite: false,
    ior: 1.5,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: 1.4,
    roughness: 0.2,
    metalness: 0.1,
  });
  const violetMat = new THREE.MeshStandardMaterial({
    color: 0x8b5cf6,
    emissive: 0x7c3aed,
    emissiveIntensity: 1.15,
    roughness: 0.25,
    metalness: 0.2,
  });

  // Reflective gridded floor plane (grounded at Y = 0)
  const floorTex = createFloorGridTexture(accentHex, darkMode, maxAniso);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(56, 56),
    new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.28,
      metalness: 0.55,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  floor.receiveShadow = !isSoftwareGl;
  root.add(floor);

  // Subtle ambient research particles via InstancedMesh
  const instGeo = new THREE.OctahedronGeometry(0.055, 0);
  const instMat = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: 0.9,
    roughness: 0.3,
  });
  const safeCount = Math.max(24, Math.min(240, particleCount));
  const particles = new THREE.InstancedMesh(instGeo, instMat, safeCount);
  const seeds = Array.from({ length: safeCount }, (_, i) => ({
    angle: (i / safeCount) * Math.PI * 2 + Math.random() * 0.6,
    radius: 3.5 + Math.random() * 11,
    y: 0.7 + Math.random() * 6.5,
    speed: 0.08 + Math.random() * 0.18,
    scale: 0.6 + Math.random() * 0.9,
    phase: Math.random() * Math.PI * 2,
  }));
  for (let i = 0; i < safeCount; i++) {
    const s = seeds[i];
    _dummyObj.position.set(Math.cos(s.angle) * s.radius, s.y, Math.sin(s.angle) * s.radius);
    _dummyObj.scale.setScalar(s.scale);
    _dummyObj.updateMatrix();
    particles.setMatrixAt(i, _dummyObj.matrix);
    _targetColor.copy(i % 3 === 0 ? new THREE.Color(0x8b5cf6) : accent);
    particles.setColorAt(i, _targetColor);
  }
  particles.instanceMatrix.needsUpdate = true;
  if (particles.instanceColor) particles.instanceColor.needsUpdate = true;
  particles.computeBoundingSphere();
  particles.frustumCulled = false;
  root.add(particles);

  animators.push((t, _dt, act) => {
    for (let i = 0; i < safeCount; i++) {
      const s = seeds[i];
      const a = s.angle + t * s.speed * act;
      _dummyObj.position.set(
        Math.cos(a) * s.radius,
        s.y + Math.sin(t * 0.9 + s.phase) * 0.25,
        Math.sin(a) * s.radius
      );
      _dummyObj.rotation.set(t * 0.6 + s.phase, t * 0.4, 0);
      _dummyObj.scale.setScalar(s.scale);
      _dummyObj.updateMatrix();
      particles.setMatrixAt(i, _dummyObj.matrix);
    }
    particles.instanceMatrix.needsUpdate = true;
  });

  // Helper: composite 5-part server rack tower grounded at Y=0
  const makeServerRack = (x: number, z: number, ry = 0) => {
    const rack = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.6, 0.9), metalDark);
    body.position.y = 1.8;
    body.castShadow = !isSoftwareGl;
    const trimL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.7, 0.96), metalBrushed);
    trimL.position.set(-0.56, 1.85, 0);
    const trimR = trimL.clone();
    trimR.position.x = 0.56;
    const crown = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.14, 1.06), metalBrushed);
    crown.position.y = 3.67;
    rack.add(body, trimL, trimR, crown);
    for (let i = 0; i < 6; i++) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.06, 0.04), i % 2 === 0 ? glowMat : violetMat);
      strip.position.set(0, 0.65 + i * 0.48, 0.46);
      rack.add(strip);
    }
    rack.position.set(x, 0, z);
    rack.rotation.y = ry;
    return rack;
  };

  if (themeId === 'lab_ai' || themeId === 'lab_holographic') {
    // Central Composite Holographic Neural Core Pedestal
    const pedestal = new THREE.Group();
    const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.4, 0.25, 32), metalDark);
    baseRing.position.y = 0.125;
    const midCol = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.6, 0.55, 24), metalBrushed);
    midCol.position.y = 0.525;
    const emitter = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.08, 32), glowMat);
    emitter.position.y = 0.84;
    pedestal.add(baseRing, midCol, emitter);

    // Floating holographic rings & icosahedral neural brain
    const holoGroup = new THREE.Group();
    holoGroup.position.y = 2.7;
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.78, 1), glassMat);
    core.renderOrder = 2;
    const wire = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.85, 1),
      new THREE.MeshBasicMaterial({ color: accent, wireframe: true, transparent: true, opacity: 0.65 })
    );
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.025, 12, 64), glowMat);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.018, 12, 64), violetMat);
    ring2.rotation.x = Math.PI / 3;
    holoGroup.add(core, wire, ring1, ring2);
    pedestal.add(holoGroup);
    root.add(pedestal);

    animators.push((t, _dt, act) => {
      holoGroup.rotation.y = t * 0.28 * act;
      ring1.rotation.x = Math.PI / 2 + Math.sin(t * 0.5) * 0.25;
      ring2.rotation.z = -t * 0.35 * act;
      holoGroup.position.y = 2.7 + Math.sin(t * 1.1) * 0.14;
    });

    // Architectural glass lab walls & flanking server racks (AI Lab)
    if (themeId === 'lab_ai') {
      for (const side of [-1, 1]) {
        root.add(makeServerRack(side * 6.4, -4.5, side * -0.4));
        root.add(makeServerRack(side * 8.2, -2.5, side * -0.6));
        const glassWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, 4.6, 9), glassMat);
        glassWall.position.set(side * 5.2, 2.3, -6.5);
        glassWall.rotation.y = side * 0.25;
        glassWall.renderOrder = 1;
        root.add(glassWall);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.24, 4.8, 0.24), metalBrushed);
        frame.position.set(side * 5.2, 2.4, -2.0);
        root.add(frame);
      }
      // Curved workstation desk arcs
      for (const side of [-1, 1]) {
        const desk = new THREE.Group();
        const top = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 1.0), metalBrushed);
        top.position.y = 0.85;
        const legL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.85, 0.8), metalDark);
        legL.position.set(-1.1, 0.425, 0);
        const legR = legL.clone();
        legR.position.x = 1.1;
        const screen = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.72, 0.05), glassMat);
        screen.position.set(0, 1.5, -0.15);
        desk.add(top, legL, legR, screen);
        desk.position.set(side * 4.2, 0, 1.2);
        desk.rotation.y = side * -0.5;
        root.add(desk);
      }
    } else {
      // Extra concentric orbital rings for Holographic Intelligence Workspace
      const outerOrbit = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.03, 12, 80), glowMat);
      outerOrbit.rotation.x = Math.PI / 2;
      outerOrbit.position.y = 0.18;
      root.add(outerOrbit);
      const orbit2 = new THREE.Mesh(new THREE.TorusGeometry(5.2, 0.015, 12, 80), violetMat);
      orbit2.rotation.x = Math.PI / 2;
      orbit2.position.y = 1.6;
      root.add(orbit2);
      animators.push((t, _dt, act) => {
        orbit2.rotation.z = t * 0.18 * act;
      });
    }
  } else if (themeId === 'lab_molecular') {
    // Giant rotating double-helix DNA structure
    const helix = new THREE.Group();
    helix.position.set(0, 0.6, -1.5);
    const sphereGeo = new THREE.SphereGeometry(0.19, 16, 16);
    const rungGeo = new THREE.CylinderGeometry(0.04, 0.04, 2.2, 8);
    const steps = 22;
    for (let i = 0; i < steps; i++) {
      const y = i * 0.28;
      const a = i * 0.45;
      const x1 = Math.cos(a) * 1.1;
      const z1 = Math.sin(a) * 1.1;
      const n1 = new THREE.Mesh(sphereGeo, glowMat);
      n1.position.set(x1, y, z1);
      const n2 = new THREE.Mesh(sphereGeo, violetMat);
      n2.position.set(-x1, y, -z1);
      const rung = new THREE.Mesh(rungGeo, metalBrushed);
      rung.position.set(0, y, 0);
      rung.rotation.z = Math.PI / 2;
      rung.rotation.y = -a;
      helix.add(n1, n2, rung);
    }
    root.add(helix);

    // Glass containment cylinder
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 6.8, 32, 1, true), glassMat);
    tube.position.set(0, 3.4, -1.5);
    tube.renderOrder = 3;
    root.add(tube);

    const capBase = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.5, 0.45, 32), metalDark);
    capBase.position.set(0, 0.225, -1.5);
    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.35, 0.35, 32), metalBrushed);
    capTop.position.set(0, 6.9, -1.5);
    root.add(capBase, capTop);

    // Flanking orbital molecular clusters
    for (const side of [-1, 1]) {
      const mol = new THREE.Group();
      const center = new THREE.Mesh(new THREE.SphereGeometry(0.45, 20, 20), metalBrushed);
      mol.add(center);
      for (let j = 0; j < 4; j++) {
        const ang = (j / 4) * Math.PI * 2;
        const sat = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 14), j % 2 === 0 ? glowMat : violetMat);
        sat.position.set(Math.cos(ang) * 1.1, Math.sin(ang * 2) * 0.4, Math.sin(ang) * 1.1);
        mol.add(sat);
      }
      mol.position.set(side * 5.2, 2.6, -2.5);
      root.add(mol);
      animators.push((t, _dt, act) => {
        mol.rotation.y = t * 0.35 * side * act;
        mol.rotation.x = Math.sin(t * 0.5) * 0.2;
      });
    }
    animators.push((t, _dt, act) => {
      helix.rotation.y = t * 0.32 * act;
    });
  } else if (themeId === 'lab_supercomputer') {
    // Perspective AI Data Center Corridor
    for (let i = 0; i < 6; i++) {
      const z = -1.0 - i * 2.7;
      root.add(makeServerRack(-4.1, z, Math.PI / 2));
      root.add(makeServerRack(4.1, z, -Math.PI / 2));
    }
    // Overhead optical fiber light arches
    for (let i = 0; i < 5; i++) {
      const arch = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.14, 0.16), i % 2 === 0 ? glowMat : violetMat);
      arch.position.set(0, 4.4, -2.0 - i * 3.1);
      root.add(arch);
    }
    // Glowing central floor conduit
    const conduit = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 18), glowMat);
    conduit.position.set(0, 0.02, -7.5);
    root.add(conduit);
    animators.push((t, _dt, act) => {
      glowMat.emissiveIntensity = 1.1 + Math.sin(t * 2.2 * act) * 0.35;
    });
  } else if (themeId === 'lab_library') {
    // Soaring Academic Research Library Rotunda
    const bookGeo = new THREE.BoxGeometry(2.6, 0.55, 0.55);
    const shelfMat = new THREE.MeshStandardMaterial({
      color: darkMode ? 0x1e293b : 0x94a3b8,
      roughness: 0.65,
      metalness: 0.2,
    });
    for (let aIdx = 0; aIdx < 8; aIdx++) {
      const ang = (aIdx / 8) * Math.PI * 2;
      if (Math.sin(ang) > 0.65) continue; // Keep camera sightline open
      const col = new THREE.Group();
      for (let h = 0; h < 6; h++) {
        const shelf = new THREE.Mesh(bookGeo, shelfMat);
        shelf.position.y = 0.45 + h * 0.82;
        col.add(shelf);
      }
      const lightBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 4.9, 0.08), glowMat);
      lightBar.position.set(1.38, 2.55, 0.25);
      col.add(lightBar);
      col.position.set(Math.cos(ang) * 7.8, 0, Math.sin(ang) * 7.8 - 2.0);
      col.lookAt(0, 0, -2.0);
      root.add(col);
    }
    const tableBase = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.0, 0.8, 32), metalDark);
    tableBase.position.set(0, 0.4, -2.0);
    const globe = new THREE.Mesh(
      new THREE.SphereGeometry(1.05, 24, 24),
      new THREE.MeshBasicMaterial({ color: accent, wireframe: true, transparent: true, opacity: 0.55 })
    );
    globe.position.set(0, 2.5, -2.0);
    root.add(tableBase, globe);
    animators.push((t, _dt, act) => {
      globe.rotation.y = t * 0.18 * act;
    });
  } else if (themeId === 'lab_space') {
    // Futuristic Orbital Space Research Station
    const ringHull = new THREE.Mesh(new THREE.TorusGeometry(6.4, 0.35, 16, 64), metalBrushed);
    ringHull.position.set(0, 3.0, -5.5);
    const ringInner = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.06, 12, 64), glowMat);
    ringInner.position.set(0, 3.0, -5.5);
    root.add(ringHull, ringInner);

    // Distant planetary limb sphere
    const planet = new THREE.Mesh(
      new THREE.SphereGeometry(9.5, 48, 32),
      new THREE.MeshPhysicalMaterial({
        color: darkMode ? 0x0f172a : 0x60a5fa,
        emissive: accent,
        emissiveIntensity: darkMode ? 0.18 : 0.1,
        roughness: 0.7,
        metalness: 0.1,
      })
    );
    planet.position.set(0, -6.2, -20);
    root.add(planet);

    // Observation deck console
    const consoleMesh = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.9, 1.1), metalDark);
    consoleMesh.position.set(0, 0.45, 0.6);
    const consoleScreen = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.08, 0.8), glowMat);
    consoleScreen.position.set(0, 0.92, 0.6);
    root.add(consoleMesh, consoleScreen);

    animators.push((t, _dt, act) => {
      planet.rotation.y = t * 0.025 * act;
      ringHull.rotation.z = t * 0.03 * act;
    });
  }

  return { root, animators, fogColor };
}

export const ResearchLab3D: React.FC<ResearchLab3DProps> = ({
  themeId,
  appearance,
  isDark,
  isAgentActive = false,
  onFallbackTo2D,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const appearanceRef = useRef(appearance);
  const activityRef = useRef(isAgentActive);
  const mouseRef = useRef({ x: 0, y: 0 });
  const [webglFailed, setWebglFailed] = useState(false);

  appearanceRef.current = appearance;
  activityRef.current = isAgentActive;

  useEffect(() => {
    const mount = containerRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl && appearanceRef.current.graphicsQuality !== 'low',
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglFailed(true);
      onFallbackTo2D?.();
      return;
    }

    const qualityMap = {
      auto: isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5),
      low: 0.75,
      medium: 1.0,
      high: Math.min(window.devicePixelRatio || 1, 1.5),
      ultra: Math.min(window.devicePixelRatio || 1, 2.0),
    };

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08 * appearanceRef.current.brightness;
    renderer.setPixelRatio(qualityMap[appearanceRef.current.graphicsQuality] ?? 1);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = !isSoftwareGl && !['low'].includes(appearanceRef.current.graphicsQuality);
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = appearanceRef.current.reflectionIntensity;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 3.2, 9.2);
    camera.lookAt(0, 2.0, -2.5);

    // Balanced warm/cool 3-point studio lighting rig
    const hemi = new THREE.HemisphereLight(isDark ? 0x38bdf8 : 0xe0f2fe, isDark ? 0x0f172a : 0x64748b, 0.75);
    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.55);
    keyLight.position.set(6, 10, 7);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    const rimLight = new THREE.DirectionalLight(new THREE.Color(appearanceRef.current.accentColor), 1.1);
    rimLight.position.set(-7, 6, -6);
    scene.add(hemi, keyLight, rimLight);

    const particleCount = Math.round(
      (appearanceRef.current.particleDensity / 100) * (isSoftwareGl ? 60 : 180)
    );
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const { root, animators, fogColor } = buildLabEnvironment(
      themeId,
      appearanceRef.current.accentColor,
      isDark,
      isSoftwareGl,
      particleCount,
      maxAniso
    );
    scene.background = new THREE.Color(fogColor);
    scene.fog = new THREE.FogExp2(fogColor, 0.048);
    scene.add(root);

    if (!isSoftwareGl) {
      try {
        renderer.compile(scene, camera);
      } catch {
        // ignore shader pre-warm quirks
      }
    }

    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!appearanceRef.current.mouseInteraction) return;
      mouseRef.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouseRef.current.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    let frameId = 0;
    let disposed = false;
    let elapsed = 0;
    let lastTime = performance.now();
    let hidden = document.hidden;
    const onVisibility = () => {
      hidden = document.hidden;
      lastTime = performance.now();
    };
    document.addEventListener('visibilitychange', onVisibility);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 8);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 8);
      } else {
        frameId = window.setTimeout(cb, 90);
      }
    }

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const ap = appearanceRef.current;

      if (!hidden) {
        if (ap.animationsEnabled) {
          elapsed += dt * ap.animationSpeed;
        }
        const act = activityRef.current ? 1.65 : 1.0;
        for (const fn of animators) fn(elapsed, dt, act);

        // Live updates to lighting, reflections, brightness
        renderer.toneMappingExposure = 1.08 * ap.brightness;
        scene.environmentIntensity = ap.reflectionIntensity;
        keyLight.intensity = 1.55 * ap.lightingIntensity;
        rimLight.intensity = 1.1 * ap.lightingIntensity;

        // Smooth camera parallax + subtle orbital drift
        const targetX =
          (ap.cameraMovement ? Math.sin(elapsed * 0.22) * 1.1 : 0) +
          (ap.mouseInteraction ? mouseRef.current.x * 1.4 : 0);
        const targetY =
          3.1 +
          (ap.cameraMovement ? Math.cos(elapsed * 0.18) * 0.25 : 0) -
          (ap.mouseInteraction ? mouseRef.current.y * 0.55 : 0);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, targetX, 3.2, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, targetY, 3.2, dt);
        camera.lookAt(0, 2.0, -2.5);

        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('visibilitychange', onVisibility);
      disposeObjectTree(root);
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [themeId, isDark, onFallbackTo2D]);

  if (webglFailed) return null;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden"
    />
  );
};
