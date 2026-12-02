import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RotateCw, User } from 'lucide-react';
import {
  getCharacterCatalogEntry,
  resolveSafeCharacterId,
} from '../../../shared/characters';
import type { Language } from '../../game/i18n/translations';
import { PlayerCharacter } from '../../game/entities/PlayerCharacter';

interface CharacterPreview3DProps {
  characterId: string;
  lang: Language;
  reducedMotion?: boolean;
  dragHintLabel: string;
  genderLabel: string;
}

function createPreviewContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(6, 12, 8, 0.52)');
    grad.addColorStop(0.55, 'rgba(6, 12, 8, 0.22)');
    grad.addColorStop(1, 'rgba(6, 12, 8, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const CharacterPreview3D: React.FC<CharacterPreview3DProps> = ({
  characterId,
  lang,
  reducedMotion = false,
  dragHintLabel,
  genderLabel,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const characterRef = useRef<PlayerCharacter | null>(null);
  const targetYawRef = useRef<number>(0.36);
  const draggingRef = useRef<boolean>(false);
  const lastPointerXRef = useRef<number>(0);
  const angularVelRef = useRef<number>(0);
  const reducedMotionRef = useRef<boolean>(reducedMotion);
  reducedMotionRef.current = reducedMotion;

  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const safeId = resolveSafeCharacterId(characterId);
  const entry = getCharacterCatalogEntry(safeId);
  const name = lang === 'ar' ? entry.nameAr : entry.nameEn;
  const archetype = lang === 'ar' ? entry.archetypeAr : entry.archetypeEn;
  const subtitle = lang === 'ar' ? entry.subtitleAr : entry.subtitleEn;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'default',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    setWebglUnavailable(false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = false;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const width = Math.max(180, container.clientWidth || 260);
    const height = Math.max(220, container.clientHeight || 280);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.85;

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    camera.position.set(0, 1.38, 3.35);
    camera.lookAt(0, 1.04, 0);

    const hemiLight = new THREE.HemisphereLight(0xf6f8ef, 0x1a2c22, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.0);
    keyLight.position.set(2.4, 3.6, 3.1);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x8ecae6, 0.8);
    fillLight.position.set(-2.6, 1.8, 1.5);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xe5a93c, 1.0);
    rimLight.position.set(-1.1, 2.5, -2.8);
    scene.add(rimLight);

    // Grounded stone & gold pedestal plinth
    const pedestalGeo = new THREE.CylinderGeometry(0.68, 0.76, 0.14, 28);
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: 0x192a21,
      roughness: 0.72,
      metalness: 0.18,
    });
    const pedestalMesh = new THREE.Mesh(pedestalGeo, pedestalMat);
    pedestalMesh.position.set(0, -0.07, 0);
    scene.add(pedestalMesh);

    const trimGeo = new THREE.TorusGeometry(0.69, 0.02, 8, 32);
    trimGeo.rotateX(Math.PI / 2);
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xe5a93c,
      roughness: 0.32,
      metalness: 0.8,
    });
    const trimMesh = new THREE.Mesh(trimGeo, trimMat);
    trimMesh.position.set(0, 0.005, 0);
    scene.add(trimMesh);

    const shadowTex = createPreviewContactShadowTexture();
    const character = new PlayerCharacter(shadowTex, safeId);
    character.setShadowOptions(false, false);
    character.root.position.set(0, 0, 0);
    character.root.rotation.y = targetYawRef.current;
    scene.add(character.root);
    characterRef.current = character;

    let rafId = 0;
    let contextLost = false;
    let prevTime = performance.now();

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const resize = () => {
      const nextW = Math.max(160, container.clientWidth);
      const nextH = Math.max(180, container.clientHeight);
      if (nextW > 0 && nextH > 0) {
        camera.aspect = nextW / nextH;
        camera.updateProjectionMatrix();
        renderer.setSize(nextW, nextH, false);
      }
    };
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => resize())
        : null;
    ro?.observe(container);

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      if (contextLost) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;

      if (!draggingRef.current) {
        if (Math.abs(angularVelRef.current) > 0.001) {
          targetYawRef.current += angularVelRef.current * dt;
          angularVelRef.current *= Math.exp(-6 * dt);
        } else if (!reducedMotionRef.current) {
          targetYawRef.current += dt * 0.28;
        }
      }
      character.root.rotation.y = targetYawRef.current;
      character.updateAnimation(dt, 0, true, 0, 'idle', 0, false, 0);
      renderer.render(scene, camera);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      character.root.removeFromParent();
      character.dispose();
      characterRef.current = null;
      pedestalMesh.removeFromParent();
      pedestalGeo.dispose();
      pedestalMat.dispose();
      trimMesh.removeFromParent();
      trimGeo.dispose();
      trimMat.dispose();
      shadowTex.dispose();
      envTarget.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // Intentionally initialize renderer once per mount; character changes hot-swap via setCharacter()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (characterRef.current && characterRef.current.getCharacterId() !== safeId) {
      characterRef.current.setCharacter(safeId);
      characterRef.current.setShadowOptions(false, false);
    }
  }, [safeId]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    lastPointerXRef.current = e.clientX;
    angularVelRef.current = 0;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture issues in synthetic tests
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const dx = e.clientX - lastPointerXRef.current;
    lastPointerXRef.current = e.clientX;
    const deltaYaw = dx * 0.012;
    targetYawRef.current += deltaYaw;
    angularVelRef.current = deltaYaw * 24;
  };

  const handlePointerUp = () => {
    draggingRef.current = false;
  };

  return (
    <div
      className="relative rounded-2xl bg-gradient-to-b from-[#13241b] via-[#0d1913] to-[#08100c] border border-[#2c4637] overflow-hidden flex flex-col justify-between min-h-[270px] sm:min-h-[320px] select-none"
      data-testid="character-preview-3d"
    >
      <div className="px-3.5 pt-3 flex items-center justify-between gap-2 z-10 pointer-events-none">
        <span className="text-[11px] font-display font-bold uppercase tracking-wider text-[#e5a93c]">
          {archetype} · {genderLabel}
        </span>
        <span className="inline-flex items-center gap-1 text-[11px] text-[#9eb2a0]">
          <RotateCw className="w-3 h-3" />
          {dragHintLabel}
        </span>
      </div>

      {webglUnavailable ? (
        <div
          className="flex-1 flex flex-col items-center justify-center p-5 text-center gap-2"
          data-testid="character-preview-fallback"
        >
          <div
            className="w-16 h-16 rounded-full border-2 flex items-center justify-center shadow-inner"
            style={{
              borderColor: entry.accentHex,
              backgroundColor: '#16271e',
            }}
          >
            <User className="w-8 h-8" style={{ color: entry.accentHex }} />
          </div>
          <div className="font-display text-base font-bold text-[#f2f6ef]">
            {name}
          </div>
        </div>
      ) : (
        <div
          ref={mountRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full h-[210px] sm:h-[250px] cursor-grab active:cursor-grabbing"
        />
      )}

      <div className="px-3.5 pb-3.5 pt-2 border-t border-white/10 bg-[#09120d]/85 z-10">
        <div
          className="font-display text-base font-bold text-[#f5f8f2] truncate"
          data-testid="character-preview-name"
        >
          {name}
        </div>
        <div className="text-xs text-[#a5b9a8] mt-0.5 line-clamp-2">
          {subtitle}
        </div>
      </div>
    </div>
  );
};
