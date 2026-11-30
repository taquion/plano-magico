"use client";

import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import * as THREE from "three";
import { CameraMode3D, FloorMaterial, FloorPlanProject, LightingPreset, TrimMaterial, WallFinish } from "@/types/plan";
import { FLOOR_MATERIALS } from "@/lib/templates";
import { TRIM_MATERIALS, WALL_FINISHES } from "@/lib/materialAnalyzer";
import {
  Camera,
  Compass,
  Download,
  Footprints,
  Mic,
  Moon,
  Pause,
  Play,
  Sparkles,
  Sun,
  Sunrise,
  Video,
} from "lucide-react";

export interface GameEngine3DHandle {
  captureSnapshot: () => string | null;
}

interface GameEngine3DProps {
  project: FloorPlanProject;
  cameraMode: CameraMode3D;
  setCameraMode: (m: CameraMode3D) => void;
  lighting: LightingPreset;
  setLighting: (l: LightingPreset) => void;
  focusRoomName: string | null;
  onSendSnapshotToRender: (dataUrl: string) => void;
  onExportOBJ: () => void;
  onOpenVoiceAI: () => void;
  isVoiceListening: boolean;
}

function createProceduralTexture(material: FloorMaterial, customTint?: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  const spec = FLOOR_MATERIALS[material];

  ctx.fillStyle = customTint || spec.fill;
  ctx.fillRect(0, 0, 256, 256);

  if (material === "wood") {
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = y % 64 === 0 ? "rgba(255,255,255,0.08)" : "rgba(65,38,14,0.07)";
      ctx.fillRect(0, y, 256, 31);
      ctx.strokeStyle = "rgba(105, 68, 36, 0.25)";
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
      for (let g = 0; g < 6; g++) {
        ctx.strokeStyle = "rgba(120, 82, 46, 0.09)";
        ctx.beginPath();
        ctx.moveTo(0, y + g * 5 + 2);
        ctx.lineTo(256, y + g * 5 + 3);
        ctx.stroke();
      }
    }
  } else if (material === "marble") {
    ctx.strokeStyle = "rgba(145, 138, 128, 0.26)";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 254, 254);
    for (let i = 0; i < 9; i++) {
      ctx.strokeStyle = "rgba(160, 152, 142, 0.18)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(i * 30, 0);
      ctx.bezierCurveTo(i * 30 + 20, 80, i * 30 - 30, 170, i * 30 + 15, 256);
      ctx.stroke();
    }
  } else if (material === "tile" || material === "terracotta") {
    ctx.strokeStyle = material === "terracotta" ? "rgba(130, 64, 38, 0.35)" : "rgba(120, 116, 110, 0.3)";
    ctx.lineWidth = 2;
    for (let i = 0; i <= 256; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
  } else if (material === "grass") {
    for (let i = 0; i < 600; i++) {
      ctx.fillStyle = i % 2 === 0 ? "rgba(86, 130, 68, 0.22)" : "rgba(152, 188, 124, 0.2)";
      ctx.fillRect((i * 47) % 256, (i * 83) % 256, 3, 5);
    }
  } else {
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = "rgba(90, 85, 80, 0.07)";
      ctx.fillRect((i * 53) % 256, (i * 97) % 256, 4, 4);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createProceduralWallTexture(finish: WallFinish, baseColor: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = baseColor || "#F5F1E9";
  ctx.fillRect(0, 0, 256, 256);

  if (finish === "chukum_estuco") {
    for (let i = 0; i < 180; i++) {
      ctx.fillStyle = i % 2 === 0 ? "rgba(110, 88, 66, 0.05)" : "rgba(255, 250, 242, 0.08)";
      ctx.beginPath();
      ctx.arc((i * 67) % 256, (i * 91) % 256, 10 + (i % 18), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (finish === "azulejo") {
    ctx.strokeStyle = "rgba(120, 124, 128, 0.34)";
    ctx.lineWidth = 2;
    for (let y = 0; y <= 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    for (let x = 0; x <= 256; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
  } else if (finish === "concreto_aparente") {
    ctx.strokeStyle = "rgba(70, 72, 75, 0.22)";
    ctx.lineWidth = 1.5;
    for (let y = 0; y < 256; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    for (let i = 0; i < 360; i++) {
      ctx.fillStyle = "rgba(60, 60, 62, 0.08)";
      ctx.fillRect((i * 41) % 256, (i * 79) % 256, 3, 3);
    }
  } else if (finish === "ladrillo") {
    ctx.strokeStyle = "rgba(232, 224, 214, 0.55)";
    ctx.lineWidth = 2.5;
    for (let row = 0; row < 8; row++) {
      const y = row * 32;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
      const offset = row % 2 === 0 ? 0 : 32;
      for (let x = offset; x < 256; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 32);
        ctx.stroke();
      }
    }
  } else if (finish === "madera_lambrin") {
    for (let x = 0; x < 256; x += 16) {
      ctx.fillStyle = x % 32 === 0 ? "rgba(92, 58, 28, 0.14)" : "rgba(255, 240, 220, 0.08)";
      ctx.fillRect(x, 0, 14, 256);
      ctx.fillStyle = "rgba(40, 24, 12, 0.34)";
      ctx.fillRect(x + 14, 0, 2, 256);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildFurnitureMesh(item: FloorPlanProject["furniture"][number]): THREE.Group {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(item.color),
    roughness: 0.72,
    metalness: 0.06,
  });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8d6744, roughness: 0.65 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2d2b29, roughness: 0.5, metalness: 0.2 });
  const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xf7f8f9, roughness: 0.25, metalness: 0.05 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xd8eef5,
    transparent: true,
    opacity: 0.42,
    roughness: 0.1,
  });

  const addBox = (
    w: number,
    h: number,
    d: number,
    y: number,
    mat: THREE.Material,
    x = 0,
    z = 0
  ) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  };

  if (item.kind === "sofa" || item.kind === "armchair") {
    addBox(item.width, 0.36, item.depth, 0.24, baseMat); // seat
    addBox(item.width, 0.44, 0.22, 0.56, baseMat, 0, -item.depth / 2 + 0.11); // backrest
    addBox(0.16, 0.34, item.depth, 0.44, baseMat, -item.width / 2 + 0.08, 0); // left arm
    addBox(0.16, 0.34, item.depth, 0.44, baseMat, item.width / 2 - 0.08, 0); // right arm
  } else if (item.kind.startsWith("bed")) {
    addBox(item.width, 0.32, item.depth, 0.24, woodMat); // frame
    addBox(item.width * 0.94, 0.26, item.depth * 0.94, 0.52, ceramicMat); // mattress
    addBox(item.width * 0.94, 0.18, item.depth * 0.68, 0.57, baseMat, 0, item.depth * 0.13); // duvet
    addBox(item.width, 1.05, 0.12, 0.6, woodMat, 0, -item.depth / 2 + 0.06); // headboard
    // Pillows
    const pMat = new THREE.MeshStandardMaterial({ color: 0xfefcf9, roughness: 0.85 });
    addBox(item.width * 0.36, 0.14, 0.38, 0.72, pMat, -item.width * 0.22, -item.depth * 0.31);
    addBox(item.width * 0.36, 0.14, 0.38, 0.72, pMat, item.width * 0.22, -item.depth * 0.31);
  } else if (item.kind === "dining_table" || item.kind === "coffee_table" || item.kind === "desk") {
    const h = item.kind === "coffee_table" ? 0.42 : 0.76;
    addBox(item.width, 0.07, item.depth, h, woodMat);
    const lx = item.width / 2 - 0.09;
    const lz = item.depth / 2 - 0.09;
    for (const [px, pz] of [
      [-lx, -lz],
      [lx, -lz],
      [-lx, lz],
      [lx, lz],
    ]) {
      addBox(0.07, h, 0.07, h / 2, woodMat, px, pz);
    }
    if (item.kind === "dining_table") {
      // Subtle dining chairs
      for (const offset of [-0.55, 0, 0.55]) {
        if (Math.abs(offset) < item.width / 2) {
          addBox(0.42, 0.44, 0.42, 0.22, baseMat, offset, -item.depth / 2 - 0.28);
          addBox(0.42, 0.44, 0.42, 0.22, baseMat, offset, item.depth / 2 + 0.28);
        }
      }
    }
  } else if (item.kind === "stove" || item.kind === "sink" || item.kind === "kitchen_island" || item.kind === "vanity") {
    addBox(item.width, 0.88, item.depth, 0.44, baseMat);
    addBox(item.width + 0.04, 0.05, item.depth + 0.04, 0.9, ceramicMat);
    if (item.kind === "stove") {
      for (const [bx, bz] of [
        [-0.18, -0.14],
        [0.18, -0.14],
        [-0.18, 0.14],
        [0.18, 0.14],
      ]) {
        const burner = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.03, 16), darkMat);
        burner.position.set(bx, 0.94, bz);
        group.add(burner);
      }
    }
  } else if (item.kind === "fridge" || item.kind === "wardrobe") {
    const h = item.kind === "fridge" ? 1.85 : 2.15;
    addBox(item.width, h, item.depth, h / 2, baseMat);
    addBox(0.03, h * 0.4, 0.04, h * 0.62, darkMat, item.width * 0.26, item.depth / 2 + 0.02);
  } else if (item.kind === "shower") {
    addBox(item.width, 0.08, item.depth, 0.04, ceramicMat);
    addBox(item.width, 2.05, 0.04, 1.06, glassMat, 0, item.depth / 2);
    addBox(0.04, 2.05, item.depth, 1.06, glassMat, -item.width / 2, 0);
  } else if (item.kind === "toilet") {
    addBox(0.38, 0.42, 0.44, 0.21, ceramicMat, 0, 0.08);
    addBox(0.4, 0.78, 0.2, 0.4, ceramicMat, 0, -0.2);
  } else if (item.kind === "plant") {
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.13, 0.34, 14),
      new THREE.MeshStandardMaterial({ color: 0xb76342, roughness: 0.85 })
    );
    pot.position.y = 0.17;
    pot.castShadow = true;
    group.add(pot);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.75, 8), woodMat);
    trunk.position.y = 0.62;
    group.add(trunk);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x567a52, roughness: 0.8 });
    for (const [lx, ly, lz, r] of [
      [0, 1.15, 0, 0.34],
      [0.16, 1.0, 0.12, 0.24],
      [-0.15, 0.98, -0.1, 0.25],
    ]) {
      const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), leafMat);
      leaf.position.set(lx, ly, lz);
      leaf.castShadow = true;
      group.add(leaf);
    }
  } else if (item.kind === "stairs") {
    const steps = 10;
    for (let i = 0; i < steps; i++) {
      const stepH = (2.6 / steps) * (i + 1);
      const stepD = item.depth / steps;
      addBox(item.width, stepH, stepD, stepH / 2, woodMat, 0, -item.depth / 2 + stepD * (i + 0.5));
    }
  } else if (item.kind === "tv_console") {
    addBox(item.width, 0.48, item.depth, 0.24, woodMat);
    addBox(item.width * 0.74, 0.72, 0.05, 0.98, darkMat, 0, -0.05);
  } else {
    addBox(item.width, 0.68, item.depth, 0.34, baseMat);
  }

  group.position.set(item.x, 0.06, item.y);
  group.rotation.y = (-item.rotation * Math.PI) / 180;
  return group;
}

export const GameEngine3D = React.forwardRef<GameEngine3DHandle, GameEngine3DProps>(
  function GameEngine3D(props, ref) {
    const {
      project,
      cameraMode,
      setCameraMode,
      lighting,
      setLighting,
      focusRoomName,
      onSendSnapshotToRender,
      onExportOBJ,
      onOpenVoiceAI,
      isVoiceListening,
    } = props;

    const mountRef = useRef<HTMLDivElement | null>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const [tourPlaying, setTourPlaying] = useState(true);
    const [activeRoomLabel, setActiveRoomLabel] = useState<string>("");
    const [showRoof, setShowRoof] = useState(false);

    // Camera state refs for smooth 60fps game loop
    const orbitRef = useRef({
      theta: Math.PI * 0.26,
      phi: Math.PI * 0.32,
      radius: 14.5,
      target: new THREE.Vector3(5.5, 0.8, 3.8),
      dragging: false,
      panning: false,
      lastX: 0,
      lastY: 0,
    });

    const fpsRef = useRef({
      pos: new THREE.Vector3(2.4, 1.65, 2.5),
      yaw: -Math.PI * 0.25,
      pitch: -0.04,
      keys: {} as Record<string, boolean>,
      virtualMove: { forward: 0, strafe: 0, turn: 0 },
    });

    const tourRef = useRef({
      t: 0,
      curve: null as THREE.CatmullRomCurve3 | null,
      playing: true,
    });

    useEffect(() => {
      tourRef.current.playing = tourPlaying;
    }, [tourPlaying]);

    useImperativeHandle(ref, () => ({
      captureSnapshot: () => rendererRef.current?.domElement.toDataURL("image/png") || null,
    }));

    const focusRoom = useCallback(
      (roomName: string) => {
        const room = project.rooms.find(
          (r) => r.name.toLowerCase().includes(roomName.toLowerCase())
        );
        if (!room) return;
        const cx = room.x + room.width / 2;
        const cz = room.y + room.height / 2;
        orbitRef.current.target.set(cx, 0.9, cz);
        orbitRef.current.radius = Math.max(5.5, Math.max(room.width, room.height) * 1.45);
        fpsRef.current.pos.set(cx, 1.65, cz);
        setActiveRoomLabel(room.name);
      },
      [project.rooms]
    );

    useEffect(() => {
      if (focusRoomName) {
        focusRoom(focusRoomName);
      }
    }, [focusRoomName, focusRoom]);

    // Build & animate Three.js Scene
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const scene = new THREE.Scene();

      // Sky & atmosphere based on lighting preset
      const bgHex =
        lighting === "noche" ? 0x141b26 : lighting === "atardecer" ? 0xeec8a8 : 0xeae5dc;
      scene.background = new THREE.Color(bgHex);
      scene.fog = new THREE.Fog(bgHex, 26, 62);

      const width = container.clientWidth || 960;
      const height = container.clientHeight || 600;
      const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 120);
      cameraRef.current = camera;

      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        preserveDrawingBuffer: true,
      });
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = lighting === "noche" ? 1.05 : 1.12;
      container.innerHTML = "";
      container.appendChild(renderer.domElement);
      rendererRef.current = renderer;

      // Ground terrain plane
      const groundGeo = new THREE.PlaneGeometry(90, 90);
      const groundMat = new THREE.MeshStandardMaterial({
        color: lighting === "noche" ? 0x1e2530 : 0xdcd6cb,
        roughness: 0.95,
      });
      const ground = new THREE.Mesh(groundGeo, groundMat);
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -0.02;
      ground.receiveShadow = true;
      scene.add(ground);

      // Subtle architectural base grid
      const grid = new THREE.GridHelper(
        50,
        50,
        lighting === "noche" ? 0x2f3b4f : 0xc7bfb2,
        lighting === "noche" ? 0x222c3c : 0xd5cec2
      );
      grid.position.y = -0.01;
      scene.add(grid);

      // Lighting rig
      const hemiColor = lighting === "noche" ? 0x4b6389 : lighting === "atardecer" ? 0xffdfc2 : 0xfffdf8;
      const hemiGround = lighting === "noche" ? 0x1a1e28 : 0xb8aa98;
      const hemi = new THREE.HemisphereLight(hemiColor, hemiGround, lighting === "noche" ? 0.55 : 0.95);
      scene.add(hemi);

      const sun = new THREE.DirectionalLight(
        lighting === "noche" ? 0x8ea9d9 : lighting === "atardecer" ? 0xffad6b : 0xfff8eb,
        lighting === "noche" ? 0.55 : lighting === "atardecer" ? 1.55 : 1.35
      );
      sun.position.set(
        lighting === "atardecer" ? -14 : 12,
        lighting === "atardecer" ? 10 : 18,
        11
      );
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.camera.near = 1;
      sun.shadow.camera.far = 55;
      sun.shadow.camera.left = -18;
      sun.shadow.camera.right = 18;
      sun.shadow.camera.top = 18;
      sun.shadow.camera.bottom = -18;
      sun.shadow.bias = -0.0006;
      scene.add(sun);

      // Center calculation
      let minX = Infinity,
        maxX = -Infinity,
        minZ = Infinity,
        maxZ = -Infinity;

      const textureCache = new Map<string, THREE.CanvasTexture>();
      const getFloorTex = (m: FloorMaterial, tint?: string) => {
        const key = `f:${m}:${tint || ""}`;
        if (!textureCache.has(key)) textureCache.set(key, createProceduralTexture(m, tint));
        return textureCache.get(key)!;
      };
      const getWallTex = (finish: WallFinish, color: string) => {
        const key = `w:${finish}:${color}`;
        if (!textureCache.has(key)) textureCache.set(key, createProceduralWallTexture(finish, color));
        return textureCache.get(key)!;
      };

      const glassMat = new THREE.MeshPhysicalMaterial({
        color: 0xcbe5f0,
        transparent: true,
        opacity: 0.4,
        roughness: 0.08,
        metalness: 0.1,
      });

      // Helper to build a wall segment with real cut-outs for doors & windows using room's real analyzed finishes!
      const buildWallSegmentWithOpenings = (
        x1: number,
        z1: number,
        x2: number,
        z2: number,
        wallH: number,
        thickness: number,
        wallColor: string,
        wallFinish: WallFinish = "yeso_liso",
        trimMaterial: TrimMaterial = "madera_natural",
        trimColor?: string
      ) => {
        const dx = x2 - x1;
        const dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.05) return;
        const ux = dx / len;
        const uz = dz / len;
        const angle = Math.atan2(dz, dx);

        const wallTex = getWallTex(wallFinish, wallColor).clone();
        wallTex.needsUpdate = true;
        wallTex.repeat.set(Math.max(1, len / 1.8), Math.max(1, wallH / 1.8));
        const wallMat = new THREE.MeshStandardMaterial({
          map: wallTex,
          roughness: WALL_FINISHES[wallFinish].roughness,
          metalness: wallFinish === "azulejo" ? 0.08 : 0.02,
        });

        const trimSpec = TRIM_MATERIALS[trimMaterial];
        const frameMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(trimColor || trimSpec.defaultHex),
          roughness: trimSpec.roughness,
          metalness: trimSpec.metalness,
        });
        const doorLeafMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(trimMaterial === "madera_natural" ? "#A67C52" : trimColor || trimSpec.defaultHex),
          roughness: 0.55,
        });

        // Find openings along this wall segment
        const cuts: Array<{ start: number; end: number; op: FloorPlanProject["openings"][number] }> = [];
        for (const op of project.openings) {
          const px = op.x - x1;
          const pz = op.y - z1;
          const proj = px * ux + pz * uz;
          const perp = Math.abs(px * -uz + pz * ux);
          if (perp <= 0.35 && proj >= -0.1 && proj <= len + 0.1) {
            const start = Math.max(0.05, proj - op.width / 2);
            const end = Math.min(len - 0.05, proj + op.width / 2);
            if (end > start + 0.1) {
              cuts.push({ start, end, op });
            }
          }
        }
        cuts.sort((a, b) => a.start - b.start);

        const addPiece = (s: number, e: number, yBot: number, yTop: number, mat: THREE.Material, thick = thickness) => {
          const segLen = e - s;
          const segH = yTop - yBot;
          if (segLen < 0.02 || segH < 0.02) return;
          const mid = (s + e) / 2;
          const mesh = new THREE.Mesh(new THREE.BoxGeometry(segLen, segH, thick), mat);
          mesh.position.set(x1 + ux * mid, yBot + segH / 2, z1 + uz * mid);
          mesh.rotation.y = -angle;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          scene.add(mesh);
        };

        let cursor = 0;
        for (const cut of cuts) {
          if (cut.start > cursor) {
            addPiece(cursor, cut.start, 0.06, wallH, wallMat);
          }
          if (cut.op.type === "window") {
            const sillH = 0.92;
            const headH = Math.min(wallH - 0.25, 2.25);
            addPiece(cut.start, cut.end, 0.06, sillH, wallMat);
            addPiece(cut.start, cut.end, headH, wallH, wallMat);
            // Glass pane & room-matched trim frame
            addPiece(cut.start, cut.end, sillH, headH, glassMat, 0.03);
            addPiece(cut.start, cut.end, sillH, sillH + 0.06, frameMat, thickness + 0.03);
            addPiece(cut.start, cut.end, headH - 0.06, headH, frameMat, thickness + 0.03);
          } else {
            // Door or Arch header above 2.15m
            const doorH = Math.min(wallH - 0.2, 2.18);
            addPiece(cut.start, cut.end, doorH, wallH, wallMat);
            if (cut.op.type !== "arch") {
              addPiece(cut.start, cut.start + 0.06, 0.06, doorH, frameMat, thickness + 0.02);
              addPiece(cut.end - 0.06, cut.end, 0.06, doorH, frameMat, thickness + 0.02);
              if (cut.op.type === "door" || cut.op.type === "double_door") {
                const leafW = Math.min(0.92, (cut.end - cut.start) * (cut.op.type === "double_door" ? 0.48 : 0.92));
                const pivot = new THREE.Group();
                pivot.position.set(x1 + ux * cut.start, 0.06, z1 + uz * cut.start);
                pivot.rotation.y = -angle - Math.PI * 0.34;
                const leaf = new THREE.Mesh(new THREE.BoxGeometry(leafW, doorH - 0.08, 0.045), doorLeafMat);
                leaf.position.set(leafW / 2, (doorH - 0.08) / 2, 0);
                leaf.castShadow = true;
                pivot.add(leaf);
                scene.add(pivot);
              }
            }
          }
          cursor = Math.max(cursor, cut.end);
        }

        if (cursor < len) {
          addPiece(cursor, len, 0.06, wallH, wallMat);
        }
      };

      // Build Rooms
      const tourPoints: THREE.Vector3[] = [];
      for (const room of project.rooms) {
        minX = Math.min(minX, room.x);
        maxX = Math.max(maxX, room.x + room.width);
        minZ = Math.min(minZ, room.y);
        maxZ = Math.max(maxZ, room.y + room.height);

        const tex = getFloorTex(room.floorMaterial, room.floorTint).clone();
        tex.needsUpdate = true;
        tex.repeat.set(Math.max(1, room.width / 2), Math.max(1, room.height / 2));

        const floorRough = room.floorMaterial === "marble" ? 0.3 : room.floorMaterial === "tile" ? 0.55 : 0.78;
        const floorMesh = new THREE.Mesh(
          new THREE.BoxGeometry(room.width, 0.08, room.height),
          new THREE.MeshStandardMaterial({ map: tex, roughness: floorRough })
        );
        floorMesh.position.set(room.x + room.width / 2, 0.02, room.y + room.height / 2);
        floorMesh.receiveShadow = true;
        scene.add(floorMesh);

        const wh = room.ceilingHeight || project.defaultCeilingHeight || 2.7;
        const t = room.wallThickness || 0.16;
        const wf: WallFinish = room.wallFinish || "yeso_liso";
        const tm: TrimMaterial = room.trimMaterial || "madera_natural";

        buildWallSegmentWithOpenings(room.x, room.y, room.x + room.width, room.y, wh, t, room.wallColor, wf, tm, room.trimColor);
        buildWallSegmentWithOpenings(room.x, room.y + room.height, room.x + room.width, room.y + room.height, wh, t, room.wallColor, wf, tm, room.trimColor);
        buildWallSegmentWithOpenings(room.x, room.y, room.x, room.y + room.height, wh, t, room.wallColor, wf, tm, room.trimColor);
        buildWallSegmentWithOpenings(room.x + room.width, room.y, room.x + room.width, room.y + room.height, wh, t, room.wallColor, wf, tm, room.trimColor);

        // Exposed wood ceiling beams when analyzed/set as vigas_madera
        if (room.ceilingFinish === "vigas_madera") {
          const beamMat = new THREE.MeshStandardMaterial({ color: 0x8b623c, roughness: 0.72 });
          const count = Math.max(2, Math.floor(room.height / 1.1));
          for (let bi = 1; bi <= count; bi++) {
            const bz = room.y + (room.height / (count + 1)) * bi;
            const beam = new THREE.Mesh(new THREE.BoxGeometry(room.width - 0.1, 0.14, 0.12), beamMat);
            beam.position.set(room.x + room.width / 2, wh - 0.08, bz);
            beam.castShadow = true;
            scene.add(beam);
          }
        }

        // Optional ceiling / roof slab
        if (showRoof) {
          const roof = new THREE.Mesh(
            new THREE.BoxGeometry(room.width + t, 0.1, room.height + t),
            new THREE.MeshStandardMaterial({
              color: new THREE.Color(room.ceilingColor || "#F7F4EE"),
              roughness: 0.9,
            })
          );
          roof.position.set(room.x + room.width / 2, wh + 0.05, room.y + room.height / 2);
          scene.add(roof);
        }

        // Interior warm ceiling lamp for night / sunset immersion
        if (lighting === "noche" || lighting === "atardecer") {
          const lamp = new THREE.PointLight(
            0xffd49e,
            lighting === "noche" ? 2.4 : 0.7,
            Math.max(room.width, room.height) * 2.2
          );
          lamp.position.set(room.x + room.width / 2, wh - 0.35, room.y + room.height / 2);
          scene.add(lamp);

          const bulb = new THREE.Mesh(
            new THREE.SphereGeometry(0.1, 12, 12),
            new THREE.MeshBasicMaterial({ color: 0xffe6b8 })
          );
          bulb.position.copy(lamp.position);
          scene.add(bulb);
        }

        tourPoints.push(new THREE.Vector3(room.x + room.width / 2, 1.65, room.y + room.height / 2));
      }

      // Free walls
      for (const wall of project.walls) {
        minX = Math.min(minX, wall.x1, wall.x2);
        maxX = Math.max(maxX, wall.x1, wall.x2);
        minZ = Math.min(minZ, wall.y1, wall.y2);
        maxZ = Math.max(maxZ, wall.y1, wall.y2);
        buildWallSegmentWithOpenings(
          wall.x1,
          wall.y1,
          wall.x2,
          wall.y2,
          wall.height || project.defaultCeilingHeight,
          wall.thickness || 0.16,
          "#F5F1E9"
        );
      }

      // 3D Furniture Objects
      for (const f of project.furniture) {
        scene.add(buildFurnitureMesh(f));
      }

      // Center camera target & build Tour Spline
      if (Number.isFinite(minX)) {
        const cx = (minX + maxX) / 2;
        const cz = (minZ + maxZ) / 2;
        const span = Math.max(6, Math.hypot(maxX - minX, maxZ - minZ));
        orbitRef.current.target.set(cx, 0.9, cz);
        orbitRef.current.radius = span * 1.15;
        if (project.rooms.length > 0) {
          fpsRef.current.pos.set(
            project.rooms[0].x + project.rooms[0].width / 2,
            1.65,
            project.rooms[0].y + project.rooms[0].height / 2
          );
        }
      }

      if (tourPoints.length >= 2) {
        tourRef.current.curve = new THREE.CatmullRomCurve3(tourPoints, true, "catmullrom", 0.5);
      } else {
        tourRef.current.curve = new THREE.CatmullRomCurve3(
          [
            new THREE.Vector3(0, 3, 6),
            new THREE.Vector3(6, 3, 6),
            new THREE.Vector3(6, 3, 0),
            new THREE.Vector3(0, 3, 0),
          ],
          true
        );
      }

      // Pointer & Keyboard Controls
      const dom = renderer.domElement;
      const onPointerDown = (e: PointerEvent) => {
        orbitRef.current.dragging = true;
        orbitRef.current.panning = e.button === 2 || e.shiftKey;
        orbitRef.current.lastX = e.clientX;
        orbitRef.current.lastY = e.clientY;
      };
      const onPointerMove = (e: PointerEvent) => {
        if (!orbitRef.current.dragging) return;
        const dx = e.clientX - orbitRef.current.lastX;
        const dy = e.clientY - orbitRef.current.lastY;
        orbitRef.current.lastX = e.clientX;
        orbitRef.current.lastY = e.clientY;

        if (cameraMode === "walk") {
          fpsRef.current.yaw -= dx * 0.0045;
          fpsRef.current.pitch = Math.max(-0.8, Math.min(0.6, fpsRef.current.pitch - dy * 0.0035));
        } else {
          if (orbitRef.current.panning) {
            const panSpeed = orbitRef.current.radius * 0.0014;
            const right = new THREE.Vector3(
              Math.cos(orbitRef.current.theta),
              0,
              -Math.sin(orbitRef.current.theta)
            );
            const fwd = new THREE.Vector3(
              -Math.sin(orbitRef.current.theta),
              0,
              -Math.cos(orbitRef.current.theta)
            );
            orbitRef.current.target.addScaledVector(right, -dx * panSpeed);
            orbitRef.current.target.addScaledVector(fwd, dy * panSpeed);
          } else {
            orbitRef.current.theta -= dx * 0.006;
            orbitRef.current.phi = Math.max(0.18, Math.min(Math.PI / 2 - 0.06, orbitRef.current.phi - dy * 0.005));
          }
        }
      };
      const onPointerUp = () => {
        orbitRef.current.dragging = false;
      };
      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        if (cameraMode === "orbit") {
          orbitRef.current.radius = Math.max(3, Math.min(36, orbitRef.current.radius * (e.deltaY > 0 ? 1.08 : 0.92)));
        }
      };
      const onKeyDown = (e: KeyboardEvent) => {
        if (document.activeElement?.tagName === "INPUT" || document.activeElement?.tagName === "TEXTAREA") return;
        fpsRef.current.keys[e.key.toLowerCase()] = true;
      };
      const onKeyUp = (e: KeyboardEvent) => {
        fpsRef.current.keys[e.key.toLowerCase()] = false;
      };
      const onContext = (e: MouseEvent) => e.preventDefault();

      dom.addEventListener("pointerdown", onPointerDown);
      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
      dom.addEventListener("wheel", onWheel, { passive: false });
      dom.addEventListener("contextmenu", onContext);
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);

      const ro = new ResizeObserver(() => {
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (w > 0 && h > 0) {
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        }
      });
      ro.observe(container);

      // 60FPS Game Loop
      let rafId = 0;
      const clock = new THREE.Clock();

      const animate = () => {
        rafId = requestAnimationFrame(animate);
        const dt = Math.min(0.05, clock.getDelta());

        if (cameraMode === "orbit") {
          const { theta, phi, radius, target } = orbitRef.current;
          camera.position.set(
            target.x + radius * Math.sin(phi) * Math.sin(theta),
            target.y + radius * Math.cos(phi),
            target.z + radius * Math.sin(phi) * Math.cos(theta)
          );
          camera.lookAt(target);
        } else if (cameraMode === "walk") {
          const fps = fpsRef.current;
          const speed = 3.2 * dt;
          const turnSpeed = 1.8 * dt;
          if (fps.keys["arrowleft"] || fps.keys["q"]) fps.yaw += turnSpeed;
          if (fps.keys["arrowright"] || fps.keys["e"]) fps.yaw -= turnSpeed;
          fps.yaw -= fps.virtualMove.turn * turnSpeed;

          const fwdX = -Math.sin(fps.yaw);
          const fwdZ = -Math.cos(fps.yaw);
          const rightX = Math.cos(fps.yaw);
          const rightZ = -Math.sin(fps.yaw);

          let moveF = fps.virtualMove.forward;
          let moveS = fps.virtualMove.strafe;
          if (fps.keys["w"] || fps.keys["arrowup"]) moveF += 1;
          if (fps.keys["s"] || fps.keys["arrowdown"]) moveF -= 1;
          if (fps.keys["d"]) moveS += 1;
          if (fps.keys["a"]) moveS -= 1;

          fps.pos.x += (fwdX * moveF + rightX * moveS) * speed;
          fps.pos.z += (fwdZ * moveF + rightZ * moveS) * speed;

          camera.position.copy(fps.pos);
          const lookTarget = new THREE.Vector3(
            fps.pos.x + fwdX * Math.cos(fps.pitch),
            fps.pos.y + Math.sin(fps.pitch),
            fps.pos.z + fwdZ * Math.cos(fps.pitch)
          );
          camera.lookAt(lookTarget);

          const current = project.rooms.find(
            (r) =>
              fps.pos.x >= r.x &&
              fps.pos.x <= r.x + r.width &&
              fps.pos.z >= r.y &&
              fps.pos.z <= r.y + r.height
          );
          if (current) setActiveRoomLabel(current.name);
        } else if (cameraMode === "tour" && tourRef.current.curve) {
          if (tourRef.current.playing) {
            tourRef.current.t = (tourRef.current.t + dt * 0.045) % 1;
          }
          const pos = tourRef.current.curve.getPointAt(tourRef.current.t);
          const ahead = tourRef.current.curve.getPointAt((tourRef.current.t + 0.06) % 1);
          camera.position.set(pos.x, 1.85, pos.z);
          camera.lookAt(ahead.x, 1.35, ahead.z);

          const current = project.rooms.find(
            (r) =>
              pos.x >= r.x &&
              pos.x <= r.x + r.width &&
              pos.z >= r.y &&
              pos.z <= r.y + r.height
          );
          if (current) setActiveRoomLabel(current.name);
        }

        renderer.render(scene, camera);
      };
      animate();

      return () => {
        cancelAnimationFrame(rafId);
        ro.disconnect();
        dom.removeEventListener("pointerdown", onPointerDown);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        dom.removeEventListener("wheel", onWheel);
        dom.removeEventListener("contextmenu", onContext);
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("keyup", onKeyUp);
        renderer.dispose();
        textureCache.forEach((t) => t.dispose());
      };
    }, [cameraMode, lighting, project, showRoof]);

    const setVirtual = (field: "forward" | "strafe" | "turn", val: number) => {
      fpsRef.current.virtualMove[field] = val;
    };

    return (
      <div className="canvas-wrapper">
        <div ref={mountRef} style={{ width: "100%", height: "100%" }} />

        {/* Top 3D Game Engine Controls HUD */}
        <div className="canvas-hud-top">
          <div className="hud-group">
            <div className="hud-card" style={{ padding: 4, gap: 4 }}>
              <button
                type="button"
                className={`btn btn-sm ${cameraMode === "orbit" ? "btn-primary" : ""}`}
                style={{ border: "none" }}
                onClick={() => setCameraMode("orbit")}
              >
                <Compass size={14} />
                Órbita 3D
              </button>
              <button
                type="button"
                className={`btn btn-sm ${cameraMode === "walk" ? "btn-primary" : ""}`}
                style={{ border: "none" }}
                onClick={() => setCameraMode("walk")}
              >
                <Footprints size={14} />
                Caminar (FPS)
              </button>
              <button
                type="button"
                className={`btn btn-sm ${cameraMode === "tour" ? "btn-primary" : ""}`}
                style={{ border: "none" }}
                onClick={() => {
                  setCameraMode("tour");
                  setTourPlaying(true);
                }}
              >
                <Video size={14} />
                Tour Automático
              </button>
            </div>

            <div className="hud-card" style={{ padding: 4, gap: 3 }}>
              <button
                type="button"
                className={`btn btn-sm btn-icon ${lighting === "manana" ? "btn-soft" : ""}`}
                onClick={() => setLighting("manana")}
                title="Luz de Mañana"
              >
                <Sun size={14} />
              </button>
              <button
                type="button"
                className={`btn btn-sm btn-icon ${lighting === "atardecer" ? "btn-soft" : ""}`}
                onClick={() => setLighting("atardecer")}
                title="Atardecer Dorado"
              >
                <Sunrise size={14} />
              </button>
              <button
                type="button"
                className={`btn btn-sm btn-icon ${lighting === "noche" ? "btn-soft" : ""}`}
                onClick={() => setLighting("noche")}
                title="Noche con Lámparas"
              >
                <Moon size={14} />
              </button>
              <button
                type="button"
                className={`btn btn-sm ${showRoof ? "btn-soft" : ""}`}
                onClick={() => setShowRoof((v) => !v)}
                style={{ fontSize: 12 }}
              >
                {showRoof ? "Con Techo" : "Sin Techo"}
              </button>
            </div>
          </div>

          <div className="hud-group">
            <button
              type="button"
              className="btn btn-sm"
              onClick={onExportOBJ}
              title="Descargar malla 3D en formato .OBJ"
            >
              <Download size={14} />
              .OBJ 3D
            </button>
            <button
              type="button"
              className="btn btn-sm btn-warm"
              onClick={() => {
                const snap = rendererRef.current?.domElement.toDataURL("image/png");
                if (snap) onSendSnapshotToRender(snap);
              }}
            >
              <Camera size={14} />
              Renderizar Vista
            </button>
            <button
              type="button"
              className={`btn btn-sm ${isVoiceListening ? "btn-warm" : "btn-primary"}`}
              onClick={onOpenVoiceAI}
            >
              <Sparkles size={14} />
              <Mic size={14} />
              {isVoiceListening ? "Escuchando..." : "Voz 3D"}
            </button>
          </div>
        </div>

        {/* Room Jump Pills */}
        {project.rooms.length > 0 && (
          <div
            style={{
              position: "absolute",
              top: 66,
              left: 14,
              display: "flex",
              flexWrap: "wrap",
              gap: 6,
              zIndex: 10,
              maxWidth: "70%",
            }}
          >
            {project.rooms.map((r) => (
              <button
                key={r.id}
                type="button"
                className={`ai-chip ${activeRoomLabel === r.name ? "btn-soft" : ""}`}
                style={{
                  background:
                    activeRoomLabel === r.name
                      ? "var(--accent-primary)"
                      : "rgba(255,255,255,0.92)",
                  color: activeRoomLabel === r.name ? "#fff" : "var(--ink-primary)",
                  borderColor: "var(--border-subtle)",
                }}
                onClick={() => focusRoom(r.name)}
              >
                {r.name}
              </button>
            ))}
          </div>
        )}

        {/* On-Screen Walk Pad for Mom (when in FPS Walk Mode) */}
        {cameraMode === "walk" && (
          <div
            style={{
              position: "absolute",
              bottom: 66,
              right: 18,
              background: "rgba(255,255,255,0.94)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 14,
              padding: 10,
              display: "grid",
              gridTemplateColumns: "42px 42px 42px",
              gap: 5,
              boxShadow: "var(--shadow-md)",
              zIndex: 12,
            }}
          >
            <div />
            <button
              type="button"
              className="btn btn-sm"
              onPointerDown={() => setVirtual("forward", 1)}
              onPointerUp={() => setVirtual("forward", 0)}
              onPointerLeave={() => setVirtual("forward", 0)}
            >
              ↑
            </button>
            <div />
            <button
              type="button"
              className="btn btn-sm"
              onPointerDown={() => setVirtual("turn", -1)}
              onPointerUp={() => setVirtual("turn", 0)}
              onPointerLeave={() => setVirtual("turn", 0)}
            >
              ↺
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onPointerDown={() => setVirtual("forward", -1)}
              onPointerUp={() => setVirtual("forward", 0)}
              onPointerLeave={() => setVirtual("forward", 0)}
            >
              ↓
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onPointerDown={() => setVirtual("turn", 1)}
              onPointerUp={() => setVirtual("turn", 0)}
              onPointerLeave={() => setVirtual("turn", 0)}
            >
              ↻
            </button>
          </div>
        )}

        {/* Bottom 3D Status & Tour Bar */}
        <div className="canvas-hud-bottom">
          <div className="tool-hint-bar">
            {cameraMode === "orbit" &&
              "Motor 3D Three.js · Arrastra para rotar · Shift+Arrastra para mover · Rueda para zoom"}
            {cameraMode === "walk" &&
              `Modo Caminar${activeRoomLabel ? ` — Estás en: ${activeRoomLabel}` : ""} · Usa WASD / Flechas o el control en pantalla`}
            {cameraMode === "tour" &&
              `Tour Cinematográfico${activeRoomLabel ? ` — Recorriendo: ${activeRoomLabel}` : ""}`}
          </div>

          {cameraMode === "tour" && (
            <div className="zoom-controls">
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => setTourPlaying((p) => !p)}
              >
                {tourPlaying ? <Pause size={14} /> : <Play size={14} />}
                {tourPlaying ? "Pausar Tour" : "Reanudar Tour"}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }
);
