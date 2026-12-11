import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import * as THREE from 'three';
import { useTheme } from '../context/ThemeContext.jsx';

const STAGE_ROUTES = new Set(['/', '/login']);

const SKY_PALETTES = {
  dawn: {
    top: new THREE.Color('#1e1b4b'),
    mid: new THREE.Color('#c2410c'),
    bottom: new THREE.Color('#fbbf24'),
    fog: new THREE.Color('#431407'),
    ridge: '#291720',
  },
  day: {
    top: new THREE.Color('#0284c7'),
    mid: new THREE.Color('#7dd3fc'),
    bottom: new THREE.Color('#fef3c7'),
    fog: new THREE.Color('#bae6fd'),
    ridge: '#1e3a5f',
  },
  dusk: {
    top: new THREE.Color('#1e1b4b'),
    mid: new THREE.Color('#9a3412'),
    bottom: new THREE.Color('#f97316'),
    fog: new THREE.Color('#3b0764'),
    ridge: '#1f1633',
  },
  night: {
    top: new THREE.Color('#020617'),
    mid: new THREE.Color('#0f172a'),
    bottom: new THREE.Color('#1e293b'),
    fog: new THREE.Color('#020617'),
    ridge: '#0b1120',
  },
};

function createGlowTexture(innerColor, outerColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.35, outerColor);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

function createMoonTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 0, 256, 128);

  const craters = [
    [45, 38, 12],
    [110, 62, 18],
    [175, 42, 10],
    [210, 82, 14],
    [72, 92, 9],
    [145, 28, 8],
    [190, 58, 7],
  ];
  for (const [cx, cy, r] of craters) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.fill();
  }
  return new THREE.CanvasTexture(canvas);
}

/**
 * Three.js WebGL 3D Celestial & Mountain Pass Backdrop.
 * - Stage mode on Landing (/) & Login (/login): vivid foreground 3D terrain & sky.
 * - Ambient mode on inner routes: softly fades into a fixed background layer.
 * - Theme behavior:
 *   - Light: Static Sun + creative revolving mini-planet/star & corona rings.
 *   - Dark: Static Moon & static crisp starfield.
 *   - Auto: Sun/Moon move across real SunCalc sunrise/sunset sky arc with dawn/dusk colors.
 */
export default function CelestialBackdrop() {
  const { pathname } = useLocation();
  const { themePreference, isDark, solarTimes } = useTheme();
  const mountRef = useRef(null);
  const [webglUnsupported, setWebglUnsupported] = useState(false);

  const isStage = STAGE_ROUTES.has(pathname);

  // Keep live reactive state in a ref so the 60fps Three.js loop reads updates smoothly without re-mounting WebGL
  const stateRef = useRef({
    themePreference,
    isDark,
    isStage,
    solarTimes,
    mouseX: 0,
    mouseY: 0,
  });

  useEffect(() => {
    stateRef.current.themePreference = themePreference;
    stateRef.current.isDark = isDark;
    stateRef.current.isStage = isStage;
    stateRef.current.solarTimes = solarTimes;
  }, [themePreference, isDark, isStage, solarTimes]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'low-power' });
    } catch {
      setWebglUnsupported(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2('#0f172a', 0.015);

    const camera = new THREE.PerspectiveCamera(
      48,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      200
    );
    camera.position.set(0, 3.2, 14);
    camera.lookAt(0, 1.5, -18);

    // 1. Sky Dome Shader
    const skyUniforms = {
      uTopColor: { value: SKY_PALETTES.day.top.clone() },
      uMidColor: { value: SKY_PALETTES.day.mid.clone() },
      uBottomColor: { value: SKY_PALETTES.day.bottom.clone() },
    };
    const skyGeo = new THREE.SphereGeometry(90, 32, 24);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: skyUniforms,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uBottomColor;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y, -0.1, 1.0);
          vec3 col = mix(uBottomColor, uMidColor, smoothstep(-0.05, 0.25, h));
          col = mix(col, uTopColor, smoothstep(0.2, 0.78, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyDome);

    // 2. Lights
    const ambientLight = new THREE.AmbientLight('#ffffff', 0.55);
    scene.add(ambientLight);
    const celestialLight = new THREE.DirectionalLight('#fde68a', 1.35);
    celestialLight.position.set(8, 12, -14);
    scene.add(celestialLight);

    // 3. Sun Group (Static in Light mode, moving arc in Auto Day; with revolving companion star + corona rings!)
    const sunGroup = new THREE.Group();
    const sunSphere = new THREE.Mesh(
      new THREE.SphereGeometry(2.1, 32, 32),
      new THREE.MeshBasicMaterial({ color: '#fef08a' })
    );
    sunGroup.add(sunSphere);

    const sunGlowTex = createGlowTexture('rgba(254,240,138,0.9)', 'rgba(249,115,22,0.28)');
    const sunHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: sunGlowTex, transparent: true, blending: THREE.AdditiveBlending })
    );
    sunHalo.scale.set(12, 12, 1);
    sunGroup.add(sunHalo);

    // Rotating 3D Corona Torus Rings
    const coronaRing1 = new THREE.Mesh(
      new THREE.TorusGeometry(3.2, 0.035, 12, 64),
      new THREE.MeshBasicMaterial({ color: '#fb923c', transparent: true, opacity: 0.45 })
    );
    coronaRing1.rotation.x = Math.PI / 2.6;
    sunGroup.add(coronaRing1);

    const coronaRing2 = new THREE.Mesh(
      new THREE.TorusGeometry(4.1, 0.025, 12, 64),
      new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.3 })
    );
    coronaRing2.rotation.x = Math.PI / 3.2;
    coronaRing2.rotation.y = 0.4;
    sunGroup.add(coronaRing2);

    // Creative Revolving Companion Star / Mini-Planet orbiting the Sun
    const orbitPivot = new THREE.Group();
    orbitPivot.rotation.z = 0.28;
    orbitPivot.rotation.x = 0.35;
    const companionStar = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 1),
      new THREE.MeshStandardMaterial({
        color: '#fb923c',
        emissive: '#f97316',
        emissiveIntensity: 0.7,
        flatShading: true,
      })
    );
    companionStar.position.set(4.1, 0, 0);
    orbitPivot.add(companionStar);
    sunGroup.add(orbitPivot);

    sunGroup.position.set(9.5, 7.6, -28);
    scene.add(sunGroup);

    // 4. Moon & Starfield Group (Static in Dark mode, arc in Auto Night)
    const nightGroup = new THREE.Group();
    const moonGroup = new THREE.Group();
    const moonTex = createMoonTexture();
    const moonSphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.75, 32, 32),
      new THREE.MeshStandardMaterial({ map: moonTex, roughness: 0.85, metalness: 0.05 })
    );
    moonGroup.add(moonSphere);

    const moonGlowTex = createGlowTexture('rgba(226,232,240,0.65)', 'rgba(96,165,250,0.16)');
    const moonHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: moonGlowTex, transparent: true, blending: THREE.AdditiveBlending })
    );
    moonHalo.scale.set(9.5, 9.5, 1);
    moonGroup.add(moonHalo);
    moonGroup.position.set(9.2, 7.5, -28);
    nightGroup.add(moonGroup);

    // 3D Starfield (static positions in Dark mode)
    const starCount = 420;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.45; // Upper sky dome
      const r = 56 + Math.random() * 14;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi) + 2;
      starPos[i * 3 + 2] = -Math.abs(r * Math.sin(phi) * Math.sin(theta)) - 8;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: '#f8fafc',
      size: 0.36,
      transparent: true,
      opacity: 0.9,
      sizeAttenuation: true,
    });
    const starsPoints = new THREE.Points(starGeo, starMat);
    nightGroup.add(starsPoints);
    scene.add(nightGroup);

    // 5. Low-Poly 3D Mountain Pass Terrain + Winding Highway Ribbon
    const terrainGeo = new THREE.PlaneGeometry(86, 40, 48, 22);
    terrainGeo.rotateX(-Math.PI / 2);
    const posAttr = terrainGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      // Carve a scenic mountain pass valley down the center (x near 0) with tall ridges on sides & horizon
      const valley = Math.min(1, Math.pow(Math.abs(x) / 14, 1.6));
      const ridgeWave =
        Math.sin(x * 0.24 + z * 0.18) * 2.2 +
        Math.cos(x * 0.14 - z * 0.22) * 1.8 +
        Math.sin(x * 0.52) * 0.6;
      const horizonBoost = z < -10 ? Math.abs(z + 10) * 0.28 : 0;
      posAttr.setY(i, Math.max(-1.2, valley * (4.2 + ridgeWave) + horizonBoost - 1.6));
    }
    terrainGeo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.9,
      metalness: 0.08,
      flatShading: true,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.position.set(0, -1.6, -12);
    scene.add(terrainMesh);

    // Winding Motorcycle Trail Ribbon through the pass
    const roadCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.5, -1.35, 8),
      new THREE.Vector3(1.8, -1.35, 1),
      new THREE.Vector3(-2.4, -1.25, -7),
      new THREE.Vector3(2.0, -1.0, -16),
      new THREE.Vector3(-0.8, -0.45, -26),
    ]);
    const roadGeo = new THREE.TubeGeometry(roadCurve, 64, 0.11, 8, false);
    const roadMat = new THREE.MeshBasicMaterial({
      color: '#f97316',
      transparent: true,
      opacity: 0.78,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    scene.add(roadMesh);

    // Pointer parallax & resize listeners
    const onPointerMove = (e) => {
      stateRef.current.mouseX = (e.clientX / window.innerWidth - 0.5) * 2;
      stateRef.current.mouseY = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('resize', onResize);

    // Animation loop
    let animId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = clock.getDelta();
      const { themePreference: pref, isDark: dark, isStage: stage, solarTimes: solar, mouseX, mouseY } =
        stateRef.current;

      // Determine active sky palette
      let paletteKey = dark ? 'night' : 'day';
      if (pref === 'auto' && solar?.solarPhase) {
        paletteKey = solar.solarPhase;
      }
      const targetPal = SKY_PALETTES[paletteKey] || SKY_PALETTES.day;

      skyUniforms.uTopColor.value.lerp(targetPal.top, 0.04);
      skyUniforms.uMidColor.value.lerp(targetPal.mid, 0.04);
      skyUniforms.uBottomColor.value.lerp(targetPal.bottom, 0.04);
      scene.fog.color.lerp(targetPal.fog, 0.04);
      terrainMat.color.lerp(new THREE.Color(targetPal.ridge), 0.04);

      const showSun = !dark;
      sunGroup.visible = showSun;
      nightGroup.visible = dark;

      if (showSun) {
        if (pref === 'auto') {
          // Dynamic solar arc according to SunCalc local sunrise -> sunset
          const p = solar?.dayProgress ?? 0.5;
          const angle = (1 - p) * Math.PI;
          sunGroup.position.x = Math.cos(angle) * 16;
          sunGroup.position.y = Math.sin(angle) * 11.5 - 0.8;
          sunGroup.position.z = -28;
        } else {
          // Light mode: Sun stays completely STATIC
          sunGroup.position.set(9.2, 7.2, -28);
        }

        // Creative rotating corona & revolving star around our Sun (active in Day / Light)
        orbitPivot.rotation.y += dt * 0.55;
        companionStar.rotation.y += dt * 1.4;
        companionStar.rotation.x += dt * 0.8;
        coronaRing1.rotation.z += dt * 0.16;
        coronaRing2.rotation.z -= dt * 0.12;

        celestialLight.color.lerp(
          new THREE.Color(paletteKey === 'dawn' || paletteKey === 'dusk' ? '#fb923c' : '#fef3c7'),
          0.05
        );
        celestialLight.intensity = paletteKey === 'day' ? 1.4 : 1.05;
      } else {
        if (pref === 'auto') {
          // Auto Night: Moon follows night arc between sunset and next sunrise
          const np = solar?.nightProgress ?? 0.5;
          const angle = (1 - np) * Math.PI;
          moonGroup.position.x = Math.cos(angle) * 15;
          moonGroup.position.y = Math.sin(angle) * 10.5 - 0.5;
          moonGroup.position.z = -28;
          starMat.opacity = 0.72 + Math.sin(clock.elapsedTime * 1.2) * 0.18;
        } else {
          // Dark mode: Moon & Stars are completely STATIC
          moonGroup.position.set(9.2, 7.2, -28);
          starMat.opacity = 0.92;
        }
        celestialLight.color.lerp(new THREE.Color('#93c5fd'), 0.05);
        celestialLight.intensity = 0.55;
      }

      // Smooth camera transition between Stage (Landing/Login) & Ambient (inside app)
      const targetCamY = stage ? 3.0 : 4.6;
      const targetCamZ = stage ? 13.5 : 16.5;
      const parallaxStrength = stage ? 0.65 : 0.25;
      camera.position.x += (mouseX * parallaxStrength - camera.position.x) * 0.04;
      camera.position.y += (targetCamY - mouseY * 0.35 - camera.position.y) * 0.04;
      camera.position.z += (targetCamZ - camera.position.z) * 0.04;
      camera.lookAt(0, stage ? 1.4 : 2.1, -18);

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      skyGeo.dispose();
      skyMat.dispose();
      terrainGeo.dispose();
      terrainMat.dispose();
      roadGeo.dispose();
      roadMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      sunGlowTex.dispose();
      moonGlowTex.dispose();
      moonTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglUnsupported) {
    return (
      <div
        aria-hidden="true"
        className={`fixed inset-0 z-0 pointer-events-none transition-opacity duration-700 ${
          isStage ? 'opacity-90' : 'opacity-30'
        } ${
          isDark
            ? 'bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950'
            : 'bg-gradient-to-b from-sky-200 via-amber-100 to-slate-50'
        }`}
      />
    );
  }

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className={`fixed inset-0 z-0 pointer-events-none transition-opacity duration-700 ${
        isStage
          ? 'opacity-100'
          : isDark
          ? 'opacity-40'
          : 'opacity-30'
      }`}
    />
  );
}
