import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BrandLogoMark } from './BrandLogo';

interface BrandLogo3DProps {
  size?: number;
  className?: string;
}

// Reusable scratch math helpers (zero per-frame GC allocations)
const _dummy = new THREE.Object3D();

/**
 * Interactive beveled metallic silver 3D "M" monogram rendered in transparent WebGL
 * with cyan (#00D9FF) to violet (#8B5CF6) neural circuit accents and orbital nodes.
 * Falls back gracefully to a crisp SVG/CSS 3D monogram if WebGL is unavailable or fails.
 */
export const BrandLogo3D: React.FC<BrandLogo3DProps> = ({ size = 132, className = '' }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer | null = null;
    let pmrem: THREE.PMREMGenerator | null = null;
    let envRT: THREE.WebGLRenderTarget | null = null;
    let frameId = 0;
    let disposed = false;

    const disposables: Array<{ dispose: () => void }> = [];

    try {
      const probe = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
      if (!probe) {
        setFallback(true);
        return;
      }
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const gpuStr = ext ? String(probe.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
      const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuStr);
      probe.getExtension('WEBGL_lose_context')?.loseContext();

      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.setClearColor(0x000000, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(size, size);
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
      camera.position.set(0, 0.05, 5.2);

      // Studio PBR reflections
      pmrem = new THREE.PMREMGenerator(renderer);
      envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envRT.texture;

      // Balanced studio 3-point lighting with cyan/violet accents
      const key = new THREE.DirectionalLight(0xffffff, 2.2);
      key.position.set(4, 5, 6);
      scene.add(key);

      const hemi = new THREE.HemisphereLight(0xcbe8ff, 0x102640, 1.0);
      scene.add(hemi);

      const cyanRim = new THREE.PointLight(0x00d9ff, 8, 12);
      cyanRim.position.set(-3.2, 1.4, 2.4);
      scene.add(cyanRim);

      const violetRim = new THREE.PointLight(0x8b5cf6, 8, 12);
      violetRim.position.set(3.2, -0.8, 2.4);
      scene.add(violetRim);

      // Root hero group
      const logoGroup = new THREE.Group();
      scene.add(logoGroup);

      // Materials
      const silverMat = new THREE.MeshPhysicalMaterial({
        color: 0xd0d9e4,
        metalness: 0.94,
        roughness: 0.19,
        clearcoat: 0.72,
        clearcoatRoughness: 0.14,
      });
      const darkAnodizedMat = new THREE.MeshStandardMaterial({
        color: 0x102640,
        metalness: 0.78,
        roughness: 0.34,
      });
      const cyanGlowMat = new THREE.MeshStandardMaterial({
        color: 0x00d9ff,
        emissive: 0x00d9ff,
        emissiveIntensity: 1.55,
        metalness: 0.25,
        roughness: 0.2,
      });
      const violetGlowMat = new THREE.MeshStandardMaterial({
        color: 0x8b5cf6,
        emissive: 0x8b5cf6,
        emissiveIntensity: 1.65,
        metalness: 0.25,
        roughness: 0.2,
      });
      const whiteNodeMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x67e8f9,
        emissiveIntensity: 1.4,
        roughness: 0.15,
        metalness: 0.2,
      });
      disposables.push(silverMat, darkAnodizedMat, cyanGlowMat, violetGlowMat, whiteNodeMat);

      // 1. Primary Silhouette: Precision beveled M shape
      const mShape = new THREE.Shape();
      // Outer counter-clockwise M profile centered near origin
      mShape.moveTo(-1.05, -0.88);
      mShape.lineTo(-1.05, 0.88);
      mShape.lineTo(-0.62, 0.88);
      mShape.lineTo(0.0, 0.08);
      mShape.lineTo(0.62, 0.88);
      mShape.lineTo(1.05, 0.88);
      mShape.lineTo(1.05, -0.88);
      mShape.lineTo(0.68, -0.88);
      mShape.lineTo(0.68, 0.34);
      mShape.lineTo(0.0, -0.46);
      mShape.lineTo(-0.68, 0.34);
      mShape.lineTo(-0.68, -0.88);
      mShape.closePath();

      const mGeo = new THREE.ExtrudeGeometry(mShape, {
        depth: 0.34,
        bevelEnabled: true,
        bevelThickness: 0.09,
        bevelSize: 0.055,
        bevelSegments: 4,
      });
      mGeo.center();
      disposables.push(mGeo);

      const mMesh = new THREE.Mesh(mGeo, silverMat);
      logoGroup.add(mMesh);

      // 2. Neural circuit glowing tube inlays along front bevel
      const leftCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.86, -0.82, 0.29),
        new THREE.Vector3(-0.86, 0.72, 0.29),
        new THREE.Vector3(-0.04, -0.14, 0.29),
      ]);
      const rightCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.04, -0.14, 0.29),
        new THREE.Vector3(0.86, 0.72, 0.29),
        new THREE.Vector3(0.86, -0.82, 0.29),
      ]);
      const leftTubeGeo = new THREE.TubeGeometry(leftCurve, 28, 0.036, 10, false);
      const rightTubeGeo = new THREE.TubeGeometry(rightCurve, 28, 0.036, 10, false);
      disposables.push(leftTubeGeo, rightTubeGeo);
      logoGroup.add(new THREE.Mesh(leftTubeGeo, cyanGlowMat));
      logoGroup.add(new THREE.Mesh(rightTubeGeo, violetGlowMat));

      // Mirror back circuit tubes for 360 rotation elegance
      const leftTubeBack = new THREE.Mesh(leftTubeGeo, cyanGlowMat);
      leftTubeBack.position.z = -0.58;
      const rightTubeBack = new THREE.Mesh(rightTubeGeo, violetGlowMat);
      rightTubeBack.position.z = -0.58;
      logoGroup.add(leftTubeBack, rightTubeBack);

      // 3. Central Discovery Lens / Neural Core inside the M valley
      const lensRingGeo = new THREE.TorusGeometry(0.24, 0.042, 16, 48);
      const coreGeo = new THREE.OctahedronGeometry(0.11, 1);
      disposables.push(lensRingGeo, coreGeo);
      const lensRing = new THREE.Mesh(lensRingGeo, cyanGlowMat);
      lensRing.position.set(0, -0.12, 0.22);
      const coreNode = new THREE.Mesh(coreGeo, whiteNodeMat);
      coreNode.position.set(0, -0.12, 0.22);
      logoGroup.add(lensRing, coreNode);

      // 4. Precision Vertex Molecular Nodes
      const nodeGeo = new THREE.SphereGeometry(0.085, 16, 16);
      disposables.push(nodeGeo);
      const vertexSpecs: Array<[number, number, number, THREE.Material]> = [
        [-0.86, 0.78, 0.28, cyanGlowMat],
        [0.86, 0.78, 0.28, violetGlowMat],
        [-0.86, -0.82, 0.28, cyanGlowMat],
        [0.86, -0.82, 0.28, violetGlowMat],
      ];
      for (const [x, y, z, mat] of vertexSpecs) {
        const node = new THREE.Mesh(nodeGeo, mat);
        node.position.set(x, y, z);
        logoGroup.add(node);
      }

      // 5. Sleek Outer Orbital Rings (tilted precision gyro rings)
      const outerRingGeo = new THREE.TorusGeometry(1.52, 0.022, 12, 80);
      const innerRingGeo = new THREE.TorusGeometry(1.36, 0.015, 10, 72);
      disposables.push(outerRingGeo, innerRingGeo);
      const outerRing = new THREE.Mesh(outerRingGeo, darkAnodizedMat);
      outerRing.rotation.set(Math.PI * 0.41, 0.2, 0.3);
      const innerRing = new THREE.Mesh(innerRingGeo, cyanGlowMat);
      innerRing.rotation.set(-Math.PI * 0.36, 0.25, -0.2);
      logoGroup.add(outerRing, innerRing);

      // 6. Instanced Scientific Orbital Particles
      const particleCount = 24;
      const pGeo = new THREE.SphereGeometry(0.032, 8, 8);
      const pMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 });
      const particles = new THREE.InstancedMesh(pGeo, pMat, particleCount);
      disposables.push(pGeo, pMat);
      for (let i = 0; i < particleCount; i++) {
        const a = (i / particleCount) * Math.PI * 2;
        const r = 1.44 + (i % 3) * 0.14;
        _dummy.position.set(Math.cos(a) * r, Math.sin(a * 2) * 0.52, Math.sin(a) * r * 0.65);
        const sc = 0.7 + (i % 4) * 0.18;
        _dummy.scale.setScalar(sc);
        _dummy.updateMatrix();
        particles.setMatrixAt(i, _dummy.matrix);
      }
      particles.computeBoundingSphere();
      logoGroup.add(particles);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        if (!disposed) setFallback(true);
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

      const activeRenderer = renderer;
      const afterDraw = (cb: () => void) => {
        const gl = activeRenderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (st === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 6);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 6);
      };

      const startTime = performance.now();
      const renderFrame = () => {
        if (disposed) return;
        const elapsed = (performance.now() - startTime) * 0.001;
        if (!prefersReducedMotion) {
          logoGroup.rotation.y = Math.sin(elapsed * 0.65) * 0.42 + elapsed * 0.18;
          logoGroup.rotation.x = Math.sin(elapsed * 0.48) * 0.09;
          outerRing.rotation.z += 0.006;
          innerRing.rotation.z -= 0.008;
          coreNode.rotation.y += 0.02;
          coreNode.rotation.x += 0.012;
          particles.rotation.y = -elapsed * 0.14;
        } else {
          logoGroup.rotation.set(0.08, -0.26, 0);
        }
        activeRenderer.render(scene, camera);
        if (prefersReducedMotion) return;
        if (isSoftwareGl) afterDraw(renderFrame);
        else frameId = requestAnimationFrame(renderFrame);
      };

      renderFrame();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        activeRenderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        disposables.forEach((d) => d.dispose());
        envRT?.dispose();
        pmrem?.dispose();
        activeRenderer.dispose();
        if (container.contains(activeRenderer.domElement)) {
          container.removeChild(activeRenderer.domElement);
        }
      };
    } catch {
      setFallback(true);
      disposables.forEach((d) => d.dispose());
      envRT?.dispose();
      pmrem?.dispose();
      renderer?.dispose();
      return undefined;
    }
  }, [size]);

  if (fallback) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`flex items-center justify-center ${className}`}
      >
        <BrandLogoMark
          size={Math.round(size * 0.86)}
          animated
          className="drop-shadow-[0_0_24px_rgba(0,217,255,0.42)]"
        />
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      role="img"
      aria-label="ResearchMind AI 3D Metallic M Logo"
      style={{ width: size, height: size }}
      className={`shrink-0 mx-auto ${className}`}
    />
  );
};
