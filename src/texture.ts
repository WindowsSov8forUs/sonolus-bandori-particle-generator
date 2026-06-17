import { blit, createImage, crop, rotate, setWhiteWithAlpha, toPng, unpremultiplyRgbWithAlpha, type AlphaMode } from './image.js'
import type { ImageAsset, ParticleData, Rect } from './types.js'

export async function buildParticleTexture(
    data: ParticleData,
    skinTexParSet2: ImageAsset,
    directionalTexParSet1: ImageAsset,
    directionalSprites: ReadonlyMap<string, Rect>,
): Promise<Buffer> {
    const texture = createImage(data.width, data.height)

    writeSprite(texture, data, 0, fromDirectional(directionalTexParSet1, spriteRect(directionalSprites, 'Tex_parSet_1_7')))
    writeSprite(texture, data, 1, fromDirectional(directionalTexParSet1, spriteRect(directionalSprites, 'Tex_parSet_1_3')))
    writeSprite(texture, data, 2, fromSkinWhite(skinTexParSet2, { x: 768, y: 256, w: 256, h: 256 }, 'max'))
    writeSprite(texture, data, 3, fromSkinWhite(skinTexParSet2, { x: 256, y: 512, w: 256, h: 256 }, 'b'))
    writeSprite(texture, data, 4, fromSkinWhite(skinTexParSet2, { x: 512, y: 512, w: 256, h: 256 }, 'avgFloor'))
    writeSprite(texture, data, 5, fromDirectional(directionalTexParSet1, spriteRect(directionalSprites, 'Tex_parSet_1_8')))
    writeSprite(texture, data, 6, fromSkinWhite(skinTexParSet2, { x: 768, y: 768, w: 256, h: 256 }, 'r'))
    writeSprite(texture, data, 7, unpremultiplyRgbWithAlpha(crop(skinTexParSet2, { x: 512, y: 256, w: 256, h: 256 }), 'g', 'round'))
    writeSprite(texture, data, 8, setWhiteWithAlpha(rotate(crop(skinTexParSet2, { x: 0, y: 256, w: 256, h: 256 }), -90), 'bt601'))
    writeSprite(texture, data, 9, fromDirectional(directionalTexParSet1, cropInside(spriteRect(directionalSprites, 'Tex_parSet_1_14'), { x: 9, y: 9, w: 238, h: 238 })))
    writeSprite(texture, data, 10, setWhiteWithAlpha(crop(rotate(crop(skinTexParSet2, { x: 0, y: 0, w: 256, h: 256 }), -90), { x: 18, y: 0, w: 220, h: 256 }), 'max'))
    writeSprite(texture, data, 11, fromDirectional(directionalTexParSet1, spriteRect(directionalSprites, 'Tex_parSet_1_5')))
    writeSprite(texture, data, 12, setWhiteWithAlpha(rotate(crop(directionalTexParSet1, spriteRect(directionalSprites, 'Tex_parSet_1_12')), -90), 'luma'))

    return toPng(texture)
}

function fromDirectional(texture: ImageAsset, rect: Rect): ImageAsset {
    return setWhiteWithAlpha(crop(texture, rect), 'luma')
}

function fromSkinWhite(texture: ImageAsset, rect: Rect, mode: AlphaMode): ImageAsset {
    return setWhiteWithAlpha(crop(texture, rect), mode)
}

function writeSprite(texture: ImageAsset, data: ParticleData, index: number, image: ImageAsset): void {
    const rect = data.sprites[index]
    if (!rect) throw new Error(`particle data missing sprite ${index}`)
    if (image.width !== rect.w || image.height !== rect.h) {
        throw new Error(`sprite ${index} size mismatch: image ${image.width}x${image.height}, data ${rect.w}x${rect.h}`)
    }
    blit(image, texture, rect.x, rect.y)
}

function spriteRect(sprites: ReadonlyMap<string, Rect>, name: string): Rect {
    const rect = sprites.get(name)
    if (!rect) throw new Error(`directional .sprites missing ${name}`)
    if (rect.w !== 256 || rect.h !== 256) {
        throw new Error(`directional .sprites ${name} must be 256x256, got ${rect.w}x${rect.h}`)
    }
    return rect
}

function cropInside(rect: Rect, inner: Rect): Rect {
    if (inner.x < 0 || inner.y < 0 || inner.w <= 0 || inner.h <= 0 || inner.x + inner.w > rect.w || inner.y + inner.h > rect.h) {
        throw new Error(`invalid inner crop ${inner.x},${inner.y},${inner.w},${inner.h} inside ${rect.w}x${rect.h}`)
    }
    return {
        x: rect.x + inner.x,
        y: rect.y + inner.y,
        w: inner.w,
        h: inner.h,
    }
}
