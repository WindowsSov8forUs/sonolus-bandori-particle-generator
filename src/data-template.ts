import fs from 'fs-extra'
import type { ParticleData } from './types.js'

const defaultTemplateUrl = new URL('../assets/particle-data-template.json', import.meta.url)

export async function loadParticleDataTemplate(templateUrl: URL | string = defaultTemplateUrl): Promise<ParticleData> {
    const parsed = (await fs.readJson(templateUrl)) as unknown
    assertParticleData(parsed)
    return parsed
}

function assertParticleData(value: unknown): asserts value is ParticleData {
    if (!value || typeof value !== 'object') throw new Error('particle data template is not an object')
    const data = value as Partial<ParticleData>
    if (data.width !== 1024 || data.height !== 1024 || data.interpolation !== true) {
        throw new Error(`unexpected particle data template dimensions: ${data.width}x${data.height}`)
    }
    if (!Array.isArray(data.sprites) || data.sprites.length !== 13) {
        throw new Error(`unexpected particle data sprite count: ${data.sprites?.length}`)
    }
    if (!Array.isArray(data.effects) || data.effects.length !== 55) {
        throw new Error(`unexpected particle data effect count: ${data.effects?.length}`)
    }
}
