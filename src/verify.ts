import { gunzipSync } from 'node:zlib'
import fs from 'fs-extra'
import path from 'node:path'
import sharp from 'sharp'

export async function verifyOutput(outputRoot: string, expectedNames: readonly string[]): Promise<void> {
    const entries = await fs.readdir(outputRoot)
    const actual = new Set(entries)
    for (const name of expectedNames) {
        if (!actual.has(name)) throw new Error(`missing output: ${name}`)
        await verifyParticle(path.join(outputRoot, name))
    }

    for (const name of actual) {
        if (!expectedNames.includes(name)) throw new Error(`unexpected output: ${name}`)
    }
}

async function verifyParticle(outputDir: string): Promise<void> {
    for (const file of ['item.json', 'data', 'texture', 'thumbnail']) {
        if (!(await fs.pathExists(path.join(outputDir, file)))) throw new Error(`${outputDir} missing ${file}`)
    }

    const data = JSON.parse(gunzipSync(await fs.readFile(path.join(outputDir, 'data'))).toString('utf8')) as {
        width?: number
        height?: number
        sprites?: unknown[]
        effects?: unknown[]
    }
    if (data.width !== 1024 || data.height !== 1024 || data.sprites?.length !== 13 || data.effects?.length !== 55) {
        throw new Error(`${outputDir} has invalid particle data`)
    }

    const texture = await sharp(path.join(outputDir, 'texture')).metadata()
    if (texture.width !== 1024 || texture.height !== 1024 || texture.format !== 'png') {
        throw new Error(`${outputDir} has invalid texture metadata`)
    }

    const thumbnail = await sharp(path.join(outputDir, 'thumbnail')).metadata()
    if (thumbnail.width !== 480 || thumbnail.height !== 480 || thumbnail.format !== 'png') {
        throw new Error(`${outputDir} has invalid thumbnail metadata`)
    }
}
