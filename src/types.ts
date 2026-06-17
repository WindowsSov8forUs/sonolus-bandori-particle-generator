export type Server = 'jp' | 'cn' | 'en' | 'tw' | 'kr'

export type ImageAsset = {
    data: Buffer
    width: number
    height: number
    channels: 4
}

export type TapeffectSource = {
    id: string
    server: Server
    title: string
}

export type DirectionalPlan = {
    baseId: string
    source: TapeffectSource
}

export type GenerationPlan = {
    skin: TapeffectSource
    skinTextureSource: TapeffectSource
    directional: DirectionalPlan
}

export type Rect = {
    x: number
    y: number
    w: number
    h: number
}

export type ParticleData = {
    width: number
    height: number
    interpolation: boolean
    sprites: Rect[]
    effects: unknown[]
}
