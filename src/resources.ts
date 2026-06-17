import { fetchImageAsset, fetchManifest, fetchText, requireManifestFile } from './bestdori.js'
import type { ImageAsset, Rect, TapeffectSource } from './types.js'

export type ParticleResources = {
    skinTexParSet2: ImageAsset
    directionalTexParSet1: ImageAsset
    directionalSprites: Map<string, Rect>
}

export async function getParticleResources(skinTextureSource: TapeffectSource, directional: TapeffectSource): Promise<ParticleResources> {
    const [skinManifest, directionalManifest] = await Promise.all([
        fetchManifest(skinTextureSource.server, skinTextureSource.id),
        fetchManifest(directional.server, directional.id),
    ])
    const directionalSpritesFile = requireManifestFile(directionalManifest, '.sprites')

    return {
        skinTexParSet2: await fetchImageAsset(skinTextureSource.server, skinTextureSource.id, requireManifestFile(skinManifest, 'Tex_parSet_2.png')),
        directionalTexParSet1: await fetchImageAsset(directional.server, directional.id, requireManifestFile(directionalManifest, 'tex_parSet_1.png')),
        directionalSprites: parseSprites(await fetchText(directional.server, directional.id, directionalSpritesFile), directional.id),
    }
}

type UnitySprite = {
    Base?: {
        m_Name?: unknown
        m_Rect?: {
            x?: unknown
            y?: unknown
            width?: unknown
            height?: unknown
        }
    }
}

function parseSprites(text: string, sourceName: string): Map<string, Rect> {
    const json = JSON.parse(text) as unknown
    if (!Array.isArray(json)) throw new Error(`${sourceName} .sprites is not an array`)

    const output = new Map<string, Rect>()
    for (const value of json) {
        const sprite = value as UnitySprite
        const name = sprite.Base?.m_Name
        const rect = sprite.Base?.m_Rect
        if (typeof name !== 'string' || !rect) throw new Error(`${sourceName} .sprites has invalid sprite entry`)

        const parsedRect = parseRect(rect, `${sourceName} ${name}`)
        output.set(name, parsedRect)
    }
    return output
}

function parseRect(rect: NonNullable<UnitySprite['Base']>['m_Rect'], context: string): Rect {
    const x = rect?.x
    const y = rect?.y
    const w = rect?.width
    const h = rect?.height
    if (typeof x !== 'number' || typeof y !== 'number' || typeof w !== 'number' || typeof h !== 'number') {
        throw new Error(`${context} has invalid rect`)
    }
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) {
        throw new Error(`${context} has invalid rect`)
    }
    return {
        x: Math.trunc(x),
        y: Math.trunc(y),
        w: Math.trunc(w),
        h: Math.trunc(h),
    }
}
