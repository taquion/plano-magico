export type Unit = "m" | "cm" | "ft";

export type WorkspaceTab = "plan2d" | "view3d" | "photos" | "studio" | "video" | "engineering";

export type CanvasVisualStyle = "presentation" | "blueprint";

export type CanvasTool =
  | "select"
  | "pan"
  | "room"
  | "wall"
  | "door"
  | "window"
  | "furniture"
  | "measure"
  | "calibrate"
  | "pin";

export type FloorMaterial =
  | "wood"
  | "marble"
  | "tile"
  | "concrete"
  | "carpet"
  | "terracotta"
  | "grass";

export type WallFinish =
  | "yeso_liso"
  | "chukum_estuco"
  | "azulejo"
  | "concreto_aparente"
  | "ladrillo"
  | "madera_lambrin";

export type CeilingFinish =
  | "yeso_blanco"
  | "vigas_madera"
  | "concreto"
  | "plafon";

export type TrimMaterial =
  | "madera_natural"
  | "aluminio_negro"
  | "aluminio_blanco"
  | "herreria";

export interface RoomMaterialAnalysis {
  floorMaterial: FloorMaterial;
  floorTint: string;
  floorFinishLabel: string;
  wallColor: string;
  wallFinish: WallFinish;
  wallFinishLabel: string;
  ceilingColor: string;
  ceilingFinish: CeilingFinish;
  ceilingFinishLabel: string;
  trimColor: string;
  trimMaterial: TrimMaterial;
  trimLabel: string;
  accentColor: string;
  palette: string[];
  confidence: number;
  sourceTitle?: string;
}

export type OpeningType =
  | "door"
  | "double_door"
  | "sliding_door"
  | "window"
  | "arch";

export type FurnitureKind =
  | "sofa"
  | "armchair"
  | "coffee_table"
  | "dining_table"
  | "bed_queen"
  | "bed_king"
  | "bed_single"
  | "nightstand"
  | "wardrobe"
  | "stove"
  | "sink"
  | "fridge"
  | "kitchen_island"
  | "toilet"
  | "vanity"
  | "shower"
  | "bathtub"
  | "desk"
  | "tv_console"
  | "plant"
  | "stairs";

export type DrawingStyle =
  | "cad_tecnico"
  | "tinta_arquitectonica"
  | "plano_azul"
  | "acuarela_suave"
  | "boceto_lapiz";

export type RenderStyle =
  | "moderno_calido"
  | "minimalista"
  | "mexicano_contemporaneo"
  | "clasico"
  | "industrial"
  | "japandi";

export type LightingPreset = "manana" | "atardecer" | "noche";

export interface Room {
  id: string;
  name: string;
  x: number; // meters
  y: number; // meters
  width: number; // meters
  height: number; // meters
  wallThickness: number; // meters (e.g. 0.15)
  ceilingHeight: number; // meters (e.g. 2.7)
  floorMaterial: FloorMaterial;
  floorTint?: string;
  wallColor: string;
  wallFinish?: WallFinish;
  ceilingColor?: string;
  ceilingFinish?: CeilingFinish;
  trimColor?: string;
  trimMaterial?: TrimMaterial;
  accentColor?: string;
  materialAnalysis?: RoomMaterialAnalysis;
  notes?: string;
}

export interface Wall {
  id: string;
  x1: number; // meters
  y1: number; // meters
  x2: number; // meters
  y2: number; // meters
  thickness: number; // meters
  height: number; // meters
  kind: "exterior" | "interior" | "partition";
}

export interface Opening {
  id: string;
  type: OpeningType;
  x: number; // center x in meters
  y: number; // center y in meters
  width: number; // meters
  rotation: number; // degrees
  flip?: boolean;
  label?: string;
}

export interface FurnitureItem {
  id: string;
  kind: FurnitureKind;
  label: string;
  x: number; // center x in meters
  y: number; // center y in meters
  width: number; // meters
  depth: number; // meters
  rotation: number; // degrees
  color: string;
}

export interface MeasurementLine {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label?: string;
}

export interface UnderlayImage {
  id: string;
  name: string;
  dataUrl: string;
  x: number; // top-left x in meters
  y: number; // top-left y in meters
  widthMeters: number;
  heightMeters: number;
  opacity: number; // 0..1
  rotation: number; // degrees
  visible: boolean;
  locked: boolean;
}

export interface PhotoAnnotation {
  id: string;
  x1: number; // normalized 0..1
  y1: number;
  x2: number;
  y2: number;
  label: string;
  color: string;
}

export interface ProjectPhoto {
  id: string;
  title: string;
  roomId?: string;
  dataUrl: string;
  createdAt: string;
  notes: string;
  pinX?: number; // meters on floor plan
  pinY?: number;
  annotations: PhotoAnnotation[];
}

export interface StudioGeneration {
  id: string;
  mode: "photo-to-drawing" | "drawing-to-render";
  sourceDataUrl: string;
  resultDataUrl: string;
  style: string;
  lighting?: LightingPreset;
  prompt: string;
  engine: "local" | "gemini" | "openai";
  createdAt: string;
}

export interface AIMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  actionsSummary?: string[];
  engine?: "local" | "gemini" | "openai";
  timestamp: string;
}

export interface AISettings {
  provider: "auto" | "local" | "gemini" | "openai";
  geminiApiKey: string;
  openaiApiKey: string;
  snapMeters: number;
  showDimensions: boolean;
  showFurnitureLabels: boolean;
}

export interface FloorPlanProject {
  id: string;
  name: string;
  description: string;
  unit: Unit;
  visualStyle: CanvasVisualStyle;
  defaultCeilingHeight: number;
  rooms: Room[];
  walls: Wall[];
  openings: Opening[];
  furniture: FurnitureItem[];
  measurements: MeasurementLine[];
  underlay: UnderlayImage | null;
  photos: ProjectPhoto[];
  generations: StudioGeneration[];
  updatedAt: string;
}

export type SelectionTarget =
  | { kind: "room"; id: string }
  | { kind: "wall"; id: string }
  | { kind: "opening"; id: string }
  | { kind: "furniture"; id: string }
  | { kind: "measurement"; id: string }
  | { kind: "underlay" }
  | null;

export type CameraMode3D = "orbit" | "walk" | "tour";

export type ExportFormat = "dxf" | "svg" | "obj" | "png" | "pdf" | "json";

export type PlanAction =
  | {
      type: "add_room";
      name: string;
      width: number;
      height: number;
      floorMaterial?: FloorMaterial;
      wallColor?: string;
      placement?: "right" | "below" | "left" | "above" | "auto";
      relativeTo?: string;
    }
  | {
      type: "resize_room";
      targetName?: string;
      width?: number;
      height?: number;
      deltaWidth?: number;
      deltaHeight?: number;
    }
  | {
      type: "rename_room";
      targetName?: string;
      newName: string;
    }
  | {
      type: "delete_room";
      targetName?: string;
    }
  | {
      type: "set_floor_material";
      targetName?: string;
      material: FloorMaterial;
    }
  | {
      type: "set_wall_color";
      targetName?: string;
      color: string;
    }
  | {
      type: "add_wall";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      thickness?: number;
    }
  | {
      type: "add_opening";
      openingType: OpeningType;
      targetRoomName?: string;
      side?: "north" | "south" | "east" | "west";
      width?: number;
      count?: number;
    }
  | {
      type: "add_furniture";
      kind: FurnitureKind;
      targetRoomName?: string;
      label?: string;
      count?: number;
    }
  | {
      type: "auto_furnish_room";
      targetRoomName?: string;
    }
  | {
      type: "remove_last";
    }
  | {
      type: "set_unit";
      unit: Unit;
    }
  | {
      type: "set_visual_style";
      visualStyle: CanvasVisualStyle;
    }
  | {
      type: "set_workspace_tab";
      tab: WorkspaceTab;
    }
  | {
      type: "set_3d_mode";
      mode: CameraMode3D;
    }
  | {
      type: "focus_room_3d";
      targetRoomName: string;
    }
  | {
      type: "set_3d_lighting";
      lighting: LightingPreset;
    }
  | {
      type: "export_file";
      format: ExportFormat;
    }
  | {
      type: "clear_plan";
    }
  | {
      type: "load_template";
      templateId: string;
    }
  | {
      type: "trigger_render";
      style?: RenderStyle;
      lighting?: LightingPreset;
      prompt?: string;
    }
  | {
      type: "trigger_photo_to_drawing";
      style?: DrawingStyle;
    }
  | {
      type: "undo";
    }
  | {
      type: "report_summary";
    };
