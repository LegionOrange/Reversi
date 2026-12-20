import {
  LinearMipmapLinearFilter,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  Vector2,
} from "three";

export const FELT_TEXTURE_REPEAT = 3;

export type FeltTextureSet = {
  albedo: Texture;
  normal: Texture;
  roughness: Texture;
};

export type FeltDetail = "high" | "medium" | "low";
export type FeltMaterialSettings = {
  normal?: number;
  sheen?: number;
};

/** Configure the three maps as one seamless, physically scaled cloth surface. */
export function configureFeltTextures(textures: FeltTextureSet, anisotropy = 8): FeltTextureSet {
  for (const texture of Object.values(textures)) {
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.repeat.set(FELT_TEXTURE_REPEAT, FELT_TEXTURE_REPEAT);
    texture.anisotropy = anisotropy;
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.needsUpdate = true;
  }
  textures.albedo.colorSpace = SRGBColorSpace;
  textures.normal.colorSpace = NoColorSpace;
  textures.roughness.colorSpace = NoColorSpace;
  return textures;
}

/**
 * Wool felt is dielectric and almost fully rough. The stronger height-derived
 * normals carry the fiber relief; restrained sheen supplies grazing-angle fuzz.
 */
export function createFeltMaterial(
  textures: FeltTextureSet,
  detail: FeltDetail,
  settings: FeltMaterialSettings = {},
) {
  const normalMultiplier = settings.normal ?? 1;
  const sheenMultiplier = settings.sheen ?? 1;
  const normalStrength = (detail === "high" ? 1.8 : detail === "medium" ? 1.35 : 0.7) * normalMultiplier;
  const common = {
    map: textures.albedo,
    normalMap: textures.normal,
    normalScale: new Vector2(normalStrength, normalStrength),
    roughnessMap: textures.roughness,
    color: "#ffffff",
    roughness: 1,
    metalness: 0,
    envMapIntensity: detail === "high" ? 0.28 : detail === "medium" ? 0.22 : 0.12,
  };
  if (detail === "low") return new MeshStandardMaterial(common);

  return new MeshPhysicalMaterial({
    ...common,
    clearcoat: 0,
    ior: 1.45,
    specularIntensity: 0.18,
    sheen: (detail === "high" ? 0.95 : 0.72) * sheenMultiplier,
    sheenColor: "#3b8c5a",
    sheenRoughness: 0.88,
  });
}