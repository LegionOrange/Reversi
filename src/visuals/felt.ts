import {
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

/** Configure the three maps as one seamless, physically scaled cloth surface. */
export function configureFeltTextures(textures: FeltTextureSet): FeltTextureSet {
  for (const texture of Object.values(textures)) {
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.repeat.set(FELT_TEXTURE_REPEAT, FELT_TEXTURE_REPEAT);
    texture.anisotropy = 8;
    texture.needsUpdate = true;
  }
  textures.albedo.colorSpace = SRGBColorSpace;
  textures.normal.colorSpace = NoColorSpace;
  textures.roughness.colorSpace = NoColorSpace;
  return textures;
}

/**
 * Wool felt is dielectric and almost fully rough. Fine normal relief and a soft
 * sheen describe the fibers; the albedo stays quiet so the cloth never becomes
 * a marble-like color pattern.
 */
export function createFeltMaterial(textures: FeltTextureSet, detail: FeltDetail) {
  const normalStrength = detail === "high" ? 1.8 : detail === "medium" ? 1.4 : 0.85;
  const common = {
    map: textures.albedo,
    normalMap: textures.normal,
    normalScale: new Vector2(normalStrength, normalStrength),
    roughnessMap: textures.roughness,
    color: "#ffffff",
    roughness: 1,
    metalness: 0,
    envMapIntensity: detail === "high" ? 0.18 : detail === "medium" ? 0.15 : 0.1,
  };
  if (detail === "low") return new MeshStandardMaterial(common);

  return new MeshPhysicalMaterial({
    ...common,
    clearcoat: 0,
    ior: 1.45,
    specularIntensity: 0.18,
    sheen: detail === "high" ? 0.34 : 0.27,
    sheenColor: "#789184",
    sheenRoughness: 0.9,
  });
}
