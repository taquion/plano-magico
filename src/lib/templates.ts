import {
  FloorMaterial,
  FloorPlanProject,
  FurnitureKind,
  OpeningType,
  RenderStyle,
  DrawingStyle,
} from "@/types/plan";
import { assetUrl } from "@/lib/assets";

export interface FurnitureCatalogItem {
  kind: FurnitureKind;
  label: string;
  category: "Sala" | "Recámara" | "Cocina y Comedor" | "Baño" | "General";
  width: number;
  depth: number;
  color: string;
}

export const FURNITURE_CATALOG: FurnitureCatalogItem[] = [
  { kind: "sofa", label: "Sofá 3 plazas", category: "Sala", width: 2.2, depth: 0.92, color: "#D4C5B2" },
  { kind: "armchair", label: "Sillón individual", category: "Sala", width: 0.9, depth: 0.88, color: "#C9B39B" },
  { kind: "coffee_table", label: "Mesa de centro", category: "Sala", width: 1.2, depth: 0.65, color: "#9C7A54" },
  { kind: "tv_console", label: "Mueble de TV", category: "Sala", width: 1.8, depth: 0.45, color: "#7B634B" },
  { kind: "dining_table", label: "Comedor 6 pers.", category: "Cocina y Comedor", width: 1.8, depth: 0.95, color: "#A9825A" },
  { kind: "kitchen_island", label: "Isla de cocina", category: "Cocina y Comedor", width: 2.1, depth: 0.9, color: "#EAE5DD" },
  { kind: "stove", label: "Estufa", category: "Cocina y Comedor", width: 0.78, depth: 0.65, color: "#C5C8CC" },
  { kind: "sink", label: "Tarja de cocina", category: "Cocina y Comedor", width: 0.85, depth: 0.6, color: "#D4DAE0" },
  { kind: "fridge", label: "Refrigerador", category: "Cocina y Comedor", width: 0.82, depth: 0.78, color: "#CFD4D8" },
  { kind: "bed_queen", label: "Cama Matrimonial", category: "Recámara", width: 1.6, depth: 2.0, color: "#DFD5C7" },
  { kind: "bed_king", label: "Cama King Size", category: "Recámara", width: 2.0, depth: 2.05, color: "#D7C9B8" },
  { kind: "bed_single", label: "Cama Individual", category: "Recámara", width: 1.05, depth: 1.95, color: "#E3DACF" },
  { kind: "nightstand", label: "Buró", category: "Recámara", width: 0.52, depth: 0.45, color: "#A6845F" },
  { kind: "wardrobe", label: "Clóset / Ropería", category: "Recámara", width: 1.8, depth: 0.6, color: "#B89A78" },
  { kind: "toilet", label: "Inodoro (WC)", category: "Baño", width: 0.44, depth: 0.68, color: "#F4F6F7" },
  { kind: "vanity", label: "Lavabo con mueble", category: "Baño", width: 0.9, depth: 0.52, color: "#ECEAE4" },
  { kind: "shower", label: "Regadera", category: "Baño", width: 1.0, depth: 1.0, color: "#D8E5EA" },
  { kind: "bathtub", label: "Tina de baño", category: "Baño", width: 1.7, depth: 0.78, color: "#EAF1F4" },
  { kind: "desk", label: "Escritorio", category: "General", width: 1.4, depth: 0.7, color: "#A98967" },
  { kind: "plant", label: "Planta decorativa", category: "General", width: 0.55, depth: 0.55, color: "#6F8F6B" },
  { kind: "stairs", label: "Escalera", category: "General", width: 1.1, depth: 2.6, color: "#C9BFB1" },
];

export const FLOOR_MATERIALS: Record<
  FloorMaterial,
  { label: string; fill: string; patternColor: string; accent: string }
> = {
  wood: {
    label: "Madera Encino",
    fill: "#EFE2CF",
    patternColor: "rgba(143, 102, 62, 0.22)",
    accent: "#C8A47E",
  },
  marble: {
    label: "Mármol Crema",
    fill: "#F4F2ED",
    patternColor: "rgba(155, 148, 138, 0.24)",
    accent: "#DFDCD4",
  },
  tile: {
    label: "Cerámica / Loseta",
    fill: "#ECEAE6",
    patternColor: "rgba(128, 124, 118, 0.22)",
    accent: "#D5D1C8",
  },
  concrete: {
    label: "Concreto Pulido",
    fill: "#E2E0DC",
    patternColor: "rgba(110, 108, 104, 0.2)",
    accent: "#C6C3BD",
  },
  carpet: {
    label: "Alfombra Suave",
    fill: "#EAE4DC",
    patternColor: "rgba(150, 134, 118, 0.18)",
    accent: "#D4C8B9",
  },
  terracotta: {
    label: "Barro Terracota",
    fill: "#E8CEC0",
    patternColor: "rgba(176, 101, 68, 0.24)",
    accent: "#C98566",
  },
  grass: {
    label: "Jardín / Pasto",
    fill: "#DDE8D4",
    patternColor: "rgba(92, 135, 76, 0.24)",
    accent: "#98B888",
  },
};

export const WALL_COLOR_PRESETS = [
  { name: "Blanco Yeso", hex: "#F7F4EE" },
  { name: "Crema Arena", hex: "#EDE3D2" },
  { name: "Gris Piedra", hex: "#D7D4CE" },
  { name: "Terracota Suave", hex: "#D9A991" },
  { name: "Verde Salvia", hex: "#C6D3C3" },
  { name: "Azul Niebla", hex: "#C8D6DE" },
];

export const OPENING_LABELS: Record<OpeningType, { label: string; defaultWidth: number }> = {
  door: { label: "Puerta abatible", defaultWidth: 0.9 },
  double_door: { label: "Puerta doble", defaultWidth: 1.5 },
  sliding_door: { label: "Puerta corrediza", defaultWidth: 1.8 },
  window: { label: "Ventana", defaultWidth: 1.4 },
  arch: { label: "Arco / Paso libre", defaultWidth: 1.2 },
};

export const DRAWING_STYLES: Record<
  DrawingStyle,
  { label: string; description: string }
> = {
  cad_tecnico: {
    label: "Plano Arquitectónico CAD",
    description: "Líneas limpias en tinta negra sobre papel técnico con marco y escala.",
  },
  tinta_arquitectonica: {
    label: "Tinta y Estilógrafo",
    description: "Trazo artístico arquitectónico en tinta sepia cálida con sombras sutiles.",
  },
  plano_azul: {
    label: "Plano Azul (Blueprint)",
    description: "Estilo cianotipo clásico en azul arquitectónico con trazos luminosos.",
  },
  acuarela_suave: {
    label: "Acuarela de Interiores",
    description: "Conserva la calidez del color original delineado a mano en tinta fina.",
  },
  boceto_lapiz: {
    label: "Boceto a Lápiz Grafito",
    description: "Dibujo arquitectónico a mano alzada sobre papel algodón.",
  },
};

export const RENDER_STYLES: Record<
  RenderStyle,
  {
    label: string;
    description: string;
    palette: { bgTop: string; bgBottom: string; wallLit: string; wallShade: string; accent: string };
  }
> = {
  moderno_calido: {
    label: "Moderno Cálido",
    description: "Maderas claras, blancos cremosos y luz natural envolvente.",
    palette: {
      bgTop: "#F6EFE6",
      bgBottom: "#E5D8C5",
      wallLit: "#FBF8F3",
      wallShade: "#DFD5C8",
      accent: "#C26D4A",
    },
  },
  mexicano_contemporaneo: {
    label: "Mexicano Contemporáneo",
    description: "Aplanados en chukum/arena, madera de parota y acentos en barro.",
    palette: {
      bgTop: "#F4E8DC",
      bgBottom: "#DFC8B4",
      wallLit: "#F3E7D8",
      wallShade: "#D6BDA6",
      accent: "#B85D3B",
    },
  },
  minimalista: {
    label: "Minimalista Escandinavo",
    description: "Superficies puras, tonos piedra y claridad espacial.",
    palette: {
      bgTop: "#F4F5F6",
      bgBottom: "#E1E4E7",
      wallLit: "#FFFFFF",
      wallShade: "#D9DDE1",
      accent: "#2C5E6B",
    },
  },
  clasico: {
    label: "Clásico Elegante",
    description: "Molduras suaves, mármol crema y contrastes sofisticados.",
    palette: {
      bgTop: "#F3EFE8",
      bgBottom: "#DDD5C7",
      wallLit: "#FAF7F2",
      wallShade: "#CFC6B8",
      accent: "#7E5C42",
    },
  },
  industrial: {
    label: "Industrial Loft",
    description: "Concreto aparente, aceros oscuros y calidez en mobiliario.",
    palette: {
      bgTop: "#E7E8E9",
      bgBottom: "#CACCCF",
      wallLit: "#E4E2DE",
      wallShade: "#B9B7B2",
      accent: "#3F464C",
    },
  },
  japandi: {
    label: "Japandi Sereno",
    description: "Equilibrio zen entre madera natural, lino y calma visual.",
    palette: {
      bgTop: "#F2EFE9",
      bgBottom: "#DFD9CE",
      wallLit: "#F7F4ED",
      wallShade: "#D5CFC3",
      accent: "#6B7C68",
    },
  },
};

export interface ProjectTemplate {
  id: string;
  name: string;
  subtitle: string;
  create: () => FloorPlanProject;
}

export function createPlantaBajaMamaProject(): FloorPlanProject {
  const now = "2026-01-01T00:00:00.000Z";
  return {
    id: "proj_planta_baja_mama",
    name: "Planta Baja — Plano Real (30.49 m²)",
    description: "Reconstrucción arquitectónica exacta del plano de MagicPlan con medidas reales, CAD editable y recorrido 3D.",
    unit: "m",
    visualStyle: "presentation",
    defaultCeilingHeight: 2.65,
    rooms: [
      {
        id: "room_habitacion_norte",
        name: "Habitación",
        x: 0,
        y: 0,
        width: 3.36,
        height: 2.65,
        wallThickness: 0.16,
        ceilingHeight: 2.65,
        floorMaterial: "wood",
        wallColor: "#F7F4EE",
        notes: "Recámara principal de 8.90 m² con dos camas individuales y ventana al norte.",
      },
      {
        id: "room_estancia_cocina",
        name: "Habitación (Estancia / Cocina)",
        x: 0,
        y: 2.65,
        width: 3.36,
        height: 4.34,
        wallThickness: 0.16,
        ceilingHeight: 2.65,
        floorMaterial: "tile",
        wallColor: "#F7F4EE",
        notes: "Zona principal con comedor para 2, refrigerador y cocina lineal (18.08 m² con pasillo de acceso).",
      },
      {
        id: "room_acceso",
        name: "Acceso / Pasillo",
        x: 0,
        y: 6.99,
        width: 1.68,
        height: 2.09,
        wallThickness: 0.16,
        ceilingHeight: 2.65,
        floorMaterial: "tile",
        wallColor: "#F7F4EE",
        notes: "Entrada principal conectada directamente a la estancia (3.51 m²).",
      },
      {
        id: "room_bano",
        name: "Baño",
        x: 1.68,
        y: 6.99,
        width: 1.68,
        height: 2.09,
        wallThickness: 0.12,
        ceilingHeight: 2.6,
        floorMaterial: "marble",
        wallColor: "#F7F4EE",
        notes: "Baño completo de 3.51 m² con regadera cuadrada, WC y lavabo.",
      },
    ],
    walls: [],
    openings: [
      { id: "op_win_norte", type: "window", x: 0.64, y: 0, width: 0.96, rotation: 0 },
      { id: "op_sliding_mid", type: "sliding_door", x: 1.68, y: 2.65, width: 1.96, rotation: 0 },
      { id: "op_paso_acceso", type: "arch", x: 0.84, y: 6.99, width: 1.56, rotation: 0 },
      { id: "op_puerta_bano", type: "door", x: 2.08, y: 6.99, width: 0.74, rotation: 0 },
      { id: "op_puerta_principal", type: "door", x: 0.92, y: 9.08, width: 0.94, rotation: 0, flip: true },
    ],
    furniture: [
      { id: "fm_bed1", kind: "bed_single", label: "Cama 1", x: 2.26, y: 0.62, width: 1.92, depth: 0.92, rotation: 90, color: "#DFD5C7" },
      { id: "fm_bed2", kind: "bed_single", label: "Cama 2", x: 2.26, y: 2.02, width: 1.92, depth: 0.92, rotation: 90, color: "#DFD5C7" },
      { id: "fm_fridge", kind: "fridge", label: "Refri ❄", x: 2.98, y: 3.06, width: 0.64, depth: 0.64, rotation: 90, color: "#CFD4D8" },
      { id: "fm_cab1", kind: "sink", label: "Cocina / Barra 1", x: 2.98, y: 4.3, width: 1.32, depth: 0.6, rotation: 90, color: "#8C8C8C" },
      { id: "fm_cab2", kind: "stove", label: "Cocina / Barra 2", x: 2.98, y: 5.82, width: 1.38, depth: 0.6, rotation: 90, color: "#8C8C8C" },
      { id: "fm_table", kind: "dining_table", label: "Mesa Comedor", x: 0.56, y: 4.65, width: 0.72, depth: 1.12, rotation: 0, color: "#C8A47E" },
      { id: "fm_vanity", kind: "vanity", label: "Lavabo", x: 3.06, y: 7.46, width: 0.62, depth: 0.45, rotation: 90, color: "#ECEAE4" },
      { id: "fm_shower", kind: "shower", label: "Regadera", x: 2.86, y: 8.58, width: 0.88, depth: 0.88, rotation: 0, color: "#D8E5EA" },
      { id: "fm_toilet", kind: "toilet", label: "WC", x: 2.06, y: 8.66, width: 0.42, depth: 0.66, rotation: 180, color: "#F4F6F7" },
    ],
    measurements: [],
    underlay: null,
    photos: [
      {
        id: "photo_planta_mama",
        title: "Plano Original MagicPlan (Planta baja)",
        roomId: "room_estancia_cocina",
        dataUrl: assetUrl("/samples/planta-baja-mama.jpg"),
        createdAt: now,
        notes: "Referencia original: Habitación 8.90 m², Estancia 18.08 m², Baño 3.51 m².",
        pinX: 1.68,
        pinY: 4.8,
        annotations: [
          { id: "ann_m1", x1: 0.25, y1: 0.21, x2: 0.77, y2: 0.21, label: "Ancho 3.36 m", color: "#1B5A68" },
          { id: "ann_m2", x1: 0.79, y1: 0.21, x2: 0.79, y2: 0.78, label: "Largo 9.08 m", color: "#C26A47" },
        ],
      },
      {
        id: "photo_sala_demo",
        title: "Referencia de Acabados Cálidos",
        roomId: "room_habitacion_norte",
        dataUrl: assetUrl("/samples/bedroom.jpg"),
        createdAt: now,
        notes: "Propuesta de iluminación y madera encino para recámara.",
        annotations: [],
      },
    ],
    generations: [],
    updatedAt: now,
  };
}

export function createDefaultApartmentProject(): FloorPlanProject {
  return createPlantaBajaMamaProject();
}

export function createLargeHouseExampleProject(): FloorPlanProject {
  const now = "2026-01-01T00:00:00.000Z";
  return {
    id: "proj_casa_ejemplo",
    name: "Casa Ejemplo — 6 Espacios",
    description: "Plano completo editable con medidas reales, mobiliario y fotografías.",
    unit: "m",
    visualStyle: "presentation",
    defaultCeilingHeight: 2.7,
    rooms: [
      {
        id: "room_sala",
        name: "Sala",
        x: 0,
        y: 0,
        width: 4.8,
        height: 4.0,
        wallThickness: 0.16,
        ceilingHeight: 2.7,
        floorMaterial: "wood",
        wallColor: "#F7F4EE",
        notes: "Ventanal amplio hacia el jardín con luz de mañana.",
      },
      {
        id: "room_comedor",
        name: "Comedor",
        x: 4.8,
        y: 0,
        width: 3.6,
        height: 4.0,
        wallThickness: 0.16,
        ceilingHeight: 2.7,
        floorMaterial: "wood",
        wallColor: "#F7F4EE",
        notes: "Espacio integrado con acceso directo a la cocina.",
      },
      {
        id: "room_cocina",
        name: "Cocina",
        x: 8.4,
        y: 0,
        width: 3.4,
        height: 4.0,
        wallThickness: 0.16,
        ceilingHeight: 2.7,
        floorMaterial: "tile",
        wallColor: "#EDE3D2",
        notes: "Cocina integral con barra y buena ventilación.",
      },
      {
        id: "room_recamara",
        name: "Recámara Principal",
        x: 0,
        y: 4.0,
        width: 4.8,
        height: 3.8,
        wallThickness: 0.16,
        ceilingHeight: 2.7,
        floorMaterial: "wood",
        wallColor: "#EDE3D2",
        notes: "Cama matrimonial, burós y clóset amplio.",
      },
      {
        id: "room_bano",
        name: "Baño",
        x: 4.8,
        y: 4.0,
        width: 2.6,
        height: 3.8,
        wallThickness: 0.15,
        ceilingHeight: 2.6,
        floorMaterial: "marble",
        wallColor: "#F7F4EE",
        notes: "Regadera con cancel de vidrio templado.",
      },
      {
        id: "room_terraza",
        name: "Terraza / Patio",
        x: 7.4,
        y: 4.0,
        width: 4.4,
        height: 3.8,
        wallThickness: 0.15,
        ceilingHeight: 2.7,
        floorMaterial: "terracotta",
        wallColor: "#D9A991",
        notes: "Área exterior con piso de barro y plantas.",
      },
    ],
    walls: [],
    openings: [
      { id: "op_1", type: "window", x: 2.4, y: 0, width: 2.2, rotation: 0 },
      { id: "op_2", type: "window", x: 6.6, y: 0, width: 1.6, rotation: 0 },
      { id: "op_3", type: "arch", x: 4.8, y: 2.0, width: 2.2, rotation: 90 },
      { id: "op_4", type: "arch", x: 8.4, y: 2.0, width: 1.5, rotation: 90 },
      { id: "op_5", type: "door", x: 3.6, y: 4.0, width: 0.9, rotation: 0 },
      { id: "op_6", type: "door", x: 6.0, y: 4.0, width: 0.85, rotation: 0 },
      { id: "op_7", type: "sliding_door", x: 9.6, y: 4.0, width: 2.0, rotation: 0 },
      { id: "op_8", type: "window", x: 0, y: 5.9, width: 1.6, rotation: 90 },
    ],
    furniture: [
      { id: "f_1", kind: "sofa", label: "Sofá", x: 2.4, y: 1.35, width: 2.2, depth: 0.92, rotation: 0, color: "#D4C5B2" },
      { id: "f_2", kind: "coffee_table", label: "Mesa centro", x: 2.4, y: 2.45, width: 1.2, depth: 0.65, rotation: 0, color: "#9C7A54" },
      { id: "f_3", kind: "armchair", label: "Sillón", x: 0.9, y: 2.45, width: 0.88, depth: 0.85, rotation: 90, color: "#C9B39B" },
      { id: "f_4", kind: "plant", label: "Olivo", x: 0.65, y: 0.65, width: 0.55, depth: 0.55, rotation: 0, color: "#6F8F6B" },
      { id: "f_5", kind: "dining_table", label: "Comedor", x: 6.6, y: 2.0, width: 1.8, depth: 0.95, rotation: 0, color: "#A9825A" },
      { id: "f_6", kind: "stove", label: "Estufa", x: 11.2, y: 1.2, width: 0.78, depth: 0.65, rotation: 90, color: "#C5C8CC" },
      { id: "f_7", kind: "sink", label: "Tarja", x: 11.2, y: 2.3, width: 0.85, depth: 0.6, rotation: 90, color: "#D4DAE0" },
      { id: "f_8", kind: "fridge", label: "Refri", x: 11.15, y: 3.3, width: 0.82, depth: 0.78, rotation: 90, color: "#CFD4D8" },
      { id: "f_9", kind: "bed_queen", label: "Cama Matrimonial", x: 2.2, y: 5.95, width: 1.65, depth: 2.0, rotation: 0, color: "#DFD5C7" },
      { id: "f_10", kind: "nightstand", label: "Buró", x: 1.0, y: 5.3, width: 0.5, depth: 0.45, rotation: 0, color: "#A6845F" },
      { id: "f_11", kind: "nightstand", label: "Buró", x: 3.4, y: 5.3, width: 0.5, depth: 0.45, rotation: 0, color: "#A6845F" },
      { id: "f_12", kind: "wardrobe", label: "Clóset", x: 4.35, y: 6.2, width: 1.8, depth: 0.58, rotation: 90, color: "#B89A78" },
      { id: "f_13", kind: "shower", label: "Regadera", x: 6.75, y: 7.15, width: 1.0, depth: 1.0, rotation: 0, color: "#D8E5EA" },
      { id: "f_14", kind: "toilet", label: "WC", x: 5.3, y: 7.2, width: 0.44, depth: 0.68, rotation: 0, color: "#F4F6F7" },
      { id: "f_15", kind: "vanity", label: "Lavabo", x: 5.4, y: 5.4, width: 0.9, depth: 0.52, rotation: 90, color: "#ECEAE4" },
      { id: "f_16", kind: "plant", label: "Planta", x: 11.2, y: 7.2, width: 0.6, depth: 0.6, rotation: 0, color: "#6F8F6B" },
    ],
    measurements: [],
    underlay: null,
    photos: [
      {
        id: "photo_sala_demo",
        title: "Vista de la Sala Principal",
        roomId: "room_sala",
        dataUrl: assetUrl("/samples/living-room.jpg"),
        createdAt: now,
        notes: "Fotografía de referencia con iluminación natural y ventanal de madera.",
        pinX: 2.4,
        pinY: 2.0,
        annotations: [],
      },
    ],
    generations: [],
    updatedAt: now,
  };
}

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: "planta_baja_mama",
    name: "Planta Baja — Plano Real (30.49 m²)",
    subtitle: "Habitación 8.90 m², Estancia/Cocina 18.08 m² y Baño 3.51 m² con muebles exactos.",
    create: createPlantaBajaMamaProject,
  },
  {
    id: "casa_ejemplo",
    name: "Casa Ejemplo (6 espacios)",
    subtitle: "Sala, comedor, cocina, recámara, baño y terraza con muebles y fotos.",
    create: createLargeHouseExampleProject,
  },
  {
    id: "blanco",
    name: "Lienzo en Blanco",
    subtitle: "Empieza desde cero dibujando habitaciones, muros o subiendo un plano.",
    create: () => ({
      id: `proj_${Date.now()}`,
      name: "Mi Nuevo Plano",
      description: "Proyecto arquitectónico desde cero.",
      unit: "m",
      visualStyle: "presentation",
      defaultCeilingHeight: 2.7,
      rooms: [],
      walls: [],
      openings: [],
      furniture: [],
      measurements: [],
      underlay: null,
      photos: [],
      generations: [],
      updatedAt: new Date().toISOString(),
    }),
  },
  {
    id: "suite_recamara",
    name: "Suite Recámara + Baño",
    subtitle: "Remodelación de recámara principal (4.5 × 4.0 m) con baño vestidor.",
    create: () => ({
      id: `proj_suite_${Date.now()}`,
      name: "Remodelación Recámara Principal",
      description: "Suite con baño integrado.",
      unit: "m",
      visualStyle: "presentation",
      defaultCeilingHeight: 2.7,
      rooms: [
        {
          id: "r_suite_1",
          name: "Recámara",
          x: 0,
          y: 0,
          width: 4.5,
          height: 4.0,
          wallThickness: 0.16,
          ceilingHeight: 2.7,
          floorMaterial: "wood",
          wallColor: "#F7F4EE",
        },
        {
          id: "r_suite_2",
          name: "Baño Completo",
          x: 4.5,
          y: 0,
          width: 2.5,
          height: 4.0,
          wallThickness: 0.15,
          ceilingHeight: 2.6,
          floorMaterial: "marble",
          wallColor: "#F7F4EE",
        },
      ],
      walls: [],
      openings: [
        { id: "os_1", type: "window", x: 2.25, y: 0, width: 2.0, rotation: 0 },
        { id: "os_2", type: "door", x: 4.5, y: 2.8, width: 0.85, rotation: 90 },
        { id: "os_3", type: "door", x: 1.1, y: 4.0, width: 0.9, rotation: 0 },
      ],
      furniture: [
        { id: "fs_1", kind: "bed_king", label: "Cama King", x: 2.25, y: 1.9, width: 2.0, depth: 2.05, rotation: 0, color: "#D7C9B8" },
        { id: "fs_2", kind: "wardrobe", label: "Clóset", x: 3.1, y: 3.65, width: 2.0, depth: 0.6, rotation: 0, color: "#B89A78" },
        { id: "fs_3", kind: "shower", label: "Regadera", x: 6.3, y: 0.7, width: 1.1, depth: 1.1, rotation: 0, color: "#D8E5EA" },
        { id: "fs_4", kind: "vanity", label: "Lavabo", x: 6.45, y: 2.2, width: 1.0, depth: 0.52, rotation: 90, color: "#ECEAE4" },
        { id: "fs_5", kind: "toilet", label: "WC", x: 6.5, y: 3.35, width: 0.44, depth: 0.68, rotation: 90, color: "#F4F6F7" },
      ],
      measurements: [],
      underlay: null,
      photos: [
        {
          id: "photo_suite_bed",
          title: "Referencia de Recámara",
          roomId: "r_suite_1",
          dataUrl: assetUrl("/samples/bedroom.jpg"),
          createdAt: new Date().toISOString(),
          notes: "Estilo cálido con madera y lino.",
          pinX: 2.25,
          pinY: 2.0,
          annotations: [],
        },
      ],
      generations: [],
      updatedAt: new Date().toISOString(),
    }),
  },
  {
    id: "cocina_isla",
    name: "Cocina Integral con Isla",
    subtitle: "Cocina y comedor abierto (6.0 × 4.5 m) lista para personalizar.",
    create: () => ({
      id: `proj_cocina_${Date.now()}`,
      name: "Diseño de Cocina con Isla",
      description: "Cocina abierta integrada al comedor.",
      unit: "m",
      visualStyle: "presentation",
      defaultCeilingHeight: 2.7,
      rooms: [
        {
          id: "r_coc_1",
          name: "Cocina Integral",
          x: 0,
          y: 0,
          width: 4.2,
          height: 4.5,
          wallThickness: 0.16,
          ceilingHeight: 2.7,
          floorMaterial: "tile",
          wallColor: "#F7F4EE",
        },
        {
          id: "r_coc_2",
          name: "Comedor",
          x: 4.2,
          y: 0,
          width: 3.8,
          height: 4.5,
          wallThickness: 0.16,
          ceilingHeight: 2.7,
          floorMaterial: "wood",
          wallColor: "#F7F4EE",
        },
      ],
      walls: [],
      openings: [
        { id: "oc_1", type: "window", x: 2.1, y: 0, width: 1.8, rotation: 0 },
        { id: "oc_2", type: "arch", x: 4.2, y: 2.25, width: 3.0, rotation: 90 },
        { id: "oc_3", type: "sliding_door", x: 6.1, y: 0, width: 2.2, rotation: 0 },
      ],
      furniture: [
        { id: "fc_1", kind: "kitchen_island", label: "Isla Central", x: 2.3, y: 2.3, width: 2.1, depth: 0.95, rotation: 90, color: "#EAE5DD" },
        { id: "fc_2", kind: "stove", label: "Estufa", x: 0.45, y: 1.8, width: 0.78, depth: 0.65, rotation: 90, color: "#C5C8CC" },
        { id: "fc_3", kind: "fridge", label: "Refrigerador", x: 0.48, y: 3.4, width: 0.82, depth: 0.78, rotation: 90, color: "#CFD4D8" },
        { id: "fc_4", kind: "sink", label: "Tarja", x: 2.1, y: 0.42, width: 0.85, depth: 0.6, rotation: 0, color: "#D4DAE0" },
        { id: "fc_5", kind: "dining_table", label: "Comedor", x: 6.1, y: 2.25, width: 1.9, depth: 0.95, rotation: 90, color: "#A9825A" },
      ],
      measurements: [],
      underlay: null,
      photos: [],
      generations: [],
      updatedAt: new Date().toISOString(),
    }),
  },
];
