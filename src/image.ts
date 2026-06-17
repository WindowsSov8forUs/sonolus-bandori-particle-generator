import sharp from 'sharp'
import type { ImageAsset, Rect } from './types.js'

export type AlphaMode = 'r' | 'g' | 'b' | 'max' | 'avg' | 'avgFloor' | 'avgRound' | 'avgCeil' | 'bt601' | 'bt709' | 'luma'
export type RgbRoundingMode = 'round' | 'floor' | 'ceil'

export async function imageFromBuffer(buffer: Buffer): Promise<ImageAsset> {
    const metadata = await sharp(buffer).metadata()
    if (!metadata.width || !metadata.height) throw new Error('image metadata missing width/height')

    const data = await sharp(buffer).ensureAlpha().raw().toBuffer()
    return {
        data,
        width: metadata.width,
        height: metadata.height,
        channels: 4,
    }
}

export function createImage(width: number, height: number): ImageAsset {
    return {
        data: Buffer.alloc(width * height * 4),
        width,
        height,
        channels: 4,
    }
}

export function crop(image: ImageAsset, rect: Rect): ImageAsset {
    assertRect(image, rect)
    const output = createImage(rect.w, rect.h)
    for (let y = 0; y < rect.h; y++) {
        const sourceStart = ((rect.y + y) * image.width + rect.x) * 4
        const targetStart = y * rect.w * 4
        image.data.copy(output.data, targetStart, sourceStart, sourceStart + rect.w * 4)
    }
    return output
}

export function rotate(image: ImageAsset, angle: -90 | 90 | 180): ImageAsset {
    const width = angle === 180 ? image.width : image.height
    const height = angle === 180 ? image.height : image.width
    const output = createImage(width, height)

    for (let y = 0; y < image.height; y++) {
        for (let x = 0; x < image.width; x++) {
            const [targetX, targetY] =
                angle === 90
                    ? [image.height - 1 - y, x]
                    : angle === -90
                      ? [y, image.width - 1 - x]
                      : [image.width - 1 - x, image.height - 1 - y]
            copyPixel(image, x, y, output, targetX, targetY)
        }
    }

    return output
}

export function setWhiteWithAlphaFromLuma(image: ImageAsset): ImageAsset {
    return setWhiteWithAlpha(image, 'luma')
}

export function setWhiteWithAlpha(image: ImageAsset, mode: AlphaMode, threshold = 0): ImageAsset {
    const output = createImage(image.width, image.height)
    for (let index = 0; index < image.data.length; index += 4) {
        const alpha = alphaFromPixel(image, index, mode)
        const outputAlpha = alpha <= threshold ? 0 : alpha
        output.data[index] = outputAlpha === 0 ? 0 : 255
        output.data[index + 1] = outputAlpha === 0 ? 0 : 255
        output.data[index + 2] = outputAlpha === 0 ? 0 : 255
        output.data[index + 3] = outputAlpha
    }
    return output
}

export function unpremultiplyRgbWithAlpha(image: ImageAsset, mode: AlphaMode, rounding: RgbRoundingMode = 'round'): ImageAsset {
    const output = createImage(image.width, image.height)
    for (let index = 0; index < image.data.length; index += 4) {
        const alpha = alphaFromPixel(image, index, mode)
        if (alpha === 0) {
            output.data[index] = 0
            output.data[index + 1] = 0
            output.data[index + 2] = 0
        } else {
            output.data[index] = Math.min(255, roundRgb((image.data[index]! * 255) / alpha, rounding))
            output.data[index + 1] = Math.min(255, roundRgb((image.data[index + 1]! * 255) / alpha, rounding))
            output.data[index + 2] = Math.min(255, roundRgb((image.data[index + 2]! * 255) / alpha, rounding))
        }
        output.data[index + 3] = alpha
    }
    return output
}

export function setColorWithAlphaFromChannel(image: ImageAsset, color: [number, number, number], channel: 0 | 1 | 2): ImageAsset {
    const output = createImage(image.width, image.height)
    for (let index = 0; index < image.data.length; index += 4) {
        const alpha = image.data[index + channel]!
        output.data[index] = alpha === 0 ? 0 : color[0]
        output.data[index + 1] = alpha === 0 ? 0 : color[1]
        output.data[index + 2] = alpha === 0 ? 0 : color[2]
        output.data[index + 3] = alpha
    }
    return output
}

export function blit(source: ImageAsset, target: ImageAsset, left: number, top: number): void {
    const rect = { x: 0, y: 0, w: source.width, h: source.height }
    if (left < 0 || top < 0 || left + source.width > target.width || top + source.height > target.height) {
        throw new Error(`blit exceeds target bounds: ${left},${top},${source.width},${source.height} of ${target.width}x${target.height}`)
    }

    for (let y = 0; y < rect.h; y++) {
        const sourceStart = y * source.width * 4
        const targetStart = ((top + y) * target.width + left) * 4
        source.data.copy(target.data, targetStart, sourceStart, sourceStart + source.width * 4)
    }
}

export function toPng(image: ImageAsset): Promise<Buffer> {
    return sharp(image.data, {
        raw: {
            width: image.width,
            height: image.height,
            channels: 4,
        },
    })
        .png({ compressionLevel: 9 })
        .toBuffer()
}

function assertRect(image: ImageAsset, rect: Rect): void {
    if (rect.x < 0 || rect.y < 0 || rect.w <= 0 || rect.h <= 0 || rect.x + rect.w > image.width || rect.y + rect.h > image.height) {
        throw new Error(`invalid crop rect: ${rect.x},${rect.y},${rect.w},${rect.h} of ${image.width}x${image.height}`)
    }
}

function copyPixel(source: ImageAsset, sourceX: number, sourceY: number, target: ImageAsset, targetX: number, targetY: number): void {
    const sourceIndex = (sourceY * source.width + sourceX) * 4
    const targetIndex = (targetY * target.width + targetX) * 4
    for (let channel = 0; channel < 4; channel++) {
        target.data[targetIndex + channel] = source.data[sourceIndex + channel]!
    }
}

function alphaFromPixel(image: ImageAsset, index: number, mode: AlphaMode): number {
    const r = image.data[index]!
    const g = image.data[index + 1]!
    const b = image.data[index + 2]!
    switch (mode) {
        case 'r':
            return r
        case 'g':
            return g
        case 'b':
            return b
        case 'max':
            return Math.max(r, g, b)
        case 'avg':
        case 'avgRound':
            return Math.round((r + g + b) / 3)
        case 'avgFloor':
            return Math.floor((r + g + b) / 3)
        case 'avgCeil':
            return Math.ceil((r + g + b) / 3)
        case 'bt601':
            return Math.round(0.299 * r + 0.587 * g + 0.114 * b)
        case 'bt709':
        case 'luma':
            return Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b)
    }
}

function roundRgb(value: number, mode: RgbRoundingMode): number {
    switch (mode) {
        case 'round':
            return Math.round(value)
        case 'floor':
            return Math.floor(value)
        case 'ceil':
            return Math.ceil(value)
    }
}
