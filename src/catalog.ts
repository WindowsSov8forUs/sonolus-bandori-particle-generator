import { fetchManifest } from './bestdori.js'
import { bestdoriRoot, servers, skinId } from './constants.js'
import { fetchWithRetry } from './fetch.js'
import type { DirectionalPlan, GenerationPlan, Server, TapeffectSource } from './types.js'

type BestdoriAssetsInfo = {
    ingameskin?: {
        tapeffect?: Record<string, unknown>
    }
}

type BestdoriInfoEntry = {
    assetBundleName?: string
    skinName?: (string | null)[]
}

export async function getGenerationPlans(sample: boolean): Promise<GenerationPlan[]> {
    const sources = await getTapeffectSources()
    const baselineSkin = sources.find((source) => source.id === skinId)
    if (!baselineSkin) throw new Error(`${skinId} not found in Bestdori tapeffect catalog`)
    await assertSourceAvailable(baselineSkin)
    await assertHasTexParSet2(baselineSkin)

    const skins = await getAvailableSkins(sources, baselineSkin)
    const directionals = await getCanonicalDirectionals(sources)
    const selectedDirectionals = sample ? directionals.slice(0, 1) : directionals
    const selectedSkins = sample ? skins.filter((skin) => skin.skin.id === skinId).slice(0, 1) : skins

    return selectedSkins.flatMap((skin) =>
        selectedDirectionals.map((directional) => ({
            ...skin,
            directional,
        })),
    )
}

export async function getGenerationPlanSummary(sample: boolean): Promise<string[]> {
    const plans = await getGenerationPlans(sample)
    const skinIds = new Set(plans.map((plan) => plan.skin.id))
    const directionalIds = new Set(plans.map((plan) => plan.directional.baseId))
    return [
        `skin: ${skinIds.size} source(s)`,
        `directionalflickskin: ${directionalIds.size} canonical source(s)`,
        ...plans.map((plan) => `${particleName(plan)} <= skinTex ${skinTextureSourceLabel(plan)}, directional ${plan.directional.source.id} (${plan.directional.source.server})`),
        `total: ${plans.length} particle pack(s)`,
    ]
}

export function particleName(plan: GenerationPlan): string {
    return `bandori-${plan.skin.id}-${plan.directional.baseId}`.toLowerCase()
}

async function getTapeffectSources(): Promise<TapeffectSource[]> {
    const [assetInfos, noteInfo, directionalInfo] = await Promise.all([
        Promise.all(servers.map((server) => fetchJson<BestdoriAssetsInfo>(`/api/explorer/${server}/assets/_info.json`))),
        fetchJson<Record<string, BestdoriInfoEntry>>('/api/skin/notes.all.3.json'),
        fetchJson<Record<string, BestdoriInfoEntry>>('/api/skin/directionalFlicks.all.3.json'),
    ])
    const byServer = collectByServer(assetInfos)
    return [...byServer.entries()]
        .map(([id, server]) => ({
            id,
            server,
            title: getTitle(directionalBaseId(id) ? directionalInfo : noteInfo, id),
        }))
        .sort((a, b) => serverPriority(a.server) - serverPriority(b.server) || sourcePriority(a.id) - sourcePriority(b.id) || a.id.localeCompare(b.id))
}

async function getCanonicalDirectionals(sources: TapeffectSource[]): Promise<DirectionalPlan[]> {
    const groups = new Map<string, TapeffectSource[]>()
    for (const source of sources) {
        const baseId = directionalBaseId(source.id)
        if (!baseId) continue
        const group = groups.get(baseId) ?? []
        group.push(source)
        groups.set(baseId, group)
    }

    const plans: DirectionalPlan[] = []
    for (const [baseId, group] of groups) {
        const source = await chooseDirectionalSource(baseId, group)
        if (source) plans.push({ baseId, source })
    }

    return plans
        .sort((a, b) => directionalPriority(a.baseId) - directionalPriority(b.baseId) || a.baseId.localeCompare(b.baseId))
}

async function getAvailableSkins(sources: TapeffectSource[], baselineSkin: TapeffectSource): Promise<Array<Pick<GenerationPlan, 'skin' | 'skinTextureSource'>>> {
    const skinSources = sources.filter((source) => isSkinSource(source.id))
    const skins: Array<Pick<GenerationPlan, 'skin' | 'skinTextureSource'>> = []

    for (const skin of skinSources) {
        const manifest = await getSourceManifest(skin)
        if (!manifest) continue
        skins.push({
            skin,
            skinTextureSource: hasManifestFile(manifest, 'Tex_parSet_2.png') ? skin : baselineSkin,
        })
    }

    return skins.sort((a, b) => skinPriority(a.skin.id) - skinPriority(b.skin.id) || a.skin.id.localeCompare(b.skin.id, undefined, { numeric: true }))
}

async function chooseDirectionalSource(baseId: string, sources: TapeffectSource[]): Promise<TapeffectSource | undefined> {
    const normal = sources.find((source) => source.id === `${baseId}normal`)
    if (normal && (await isSourceAvailable(normal))) return normal

    const light = sources.find((source) => source.id === `${baseId}light`)
    if (light && (await isSourceAvailable(light))) return light

    return undefined
}

function directionalBaseId(id: string): string | undefined {
    if (!id.startsWith('directionalflickskin')) return undefined
    if (id.endsWith('normal')) return id.slice(0, -'normal'.length)
    if (id.endsWith('light')) return id.slice(0, -'light'.length)
    return undefined
}

function isSkinSource(id: string): boolean {
    return id.startsWith('skin')
}

function collectByServer(assetInfos: BestdoriAssetsInfo[]): Map<string, Server> {
    const output = new Map<string, Server>()
    for (let index = 0; index < servers.length; index++) {
        const server = servers[index]!
        const names = Object.keys(assetInfos[index]?.ingameskin?.tapeffect ?? {})
        for (const name of names) {
            if (!output.has(name)) output.set(name, server)
        }
    }
    return output
}

function getTitle(info: Record<string, BestdoriInfoEntry>, id: string): string {
    const lookupId = infoLookupId(id)
    const entry = Object.values(info).find((value) => value.assetBundleName === lookupId || value.assetBundleName === id)
    return entry?.skinName?.find((name): name is string => typeof name === 'string' && name.length > 0) ?? fallbackTitle(id)
}

function infoLookupId(id: string): string {
    const baseId = directionalBaseId(id)
    if (baseId) return baseId.replace(/^directionalflick/, '')
    return id
}

function fallbackTitle(id: string): string {
    return clean(id)
        .split('_')
        .filter((part) => part.length > 0)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ')
}

function clean(name: string): string {
    const baseId = directionalBaseId(name) ?? name
    if (baseId.startsWith('directionalflickskin_')) return baseId.slice(21)
    if (baseId.startsWith('directionalflickskin')) return baseId.slice(20)
    if (baseId.startsWith('skin_')) return baseId.slice(5)
    if (baseId.startsWith('skin')) return baseId.slice(4)
    return baseId
}

function serverPriority(server: Server): number {
    return servers.indexOf(server)
}

function sourcePriority(id: string): number {
    if (id === skinId || id === 'directionalflickskin00normal') return 0
    if (/^skin\d+$/i.test(id)) return 1
    if (/^directionalflickskin\d+(?:normal|light)$/i.test(id)) return 1
    return 2
}

function skinPriority(id: string): number {
    if (id === skinId) return 0
    if (/^skin\d+$/i.test(id)) return 1
    return 2
}

function directionalPriority(baseId: string): number {
    if (baseId === 'directionalflickskin00') return 0
    if (/^directionalflickskin\d+$/i.test(baseId)) return 1
    return 2
}

async function fetchJson<T>(path: string): Promise<T> {
    const response = await fetchWithRetry(`${bestdoriRoot}${path}`)
    if (!response.ok) throw new Error(`fetch failed ${response.status}: ${path}`)
    return (await response.json()) as T
}

async function assertSourceAvailable(source: TapeffectSource): Promise<void> {
    if (!(await isSourceAvailable(source))) throw new Error(`${source.id} manifest not available on ${source.server}`)
}

async function isSourceAvailable(source: TapeffectSource): Promise<boolean> {
    return (await getSourceManifest(source)) !== undefined
}

async function getSourceManifest(source: TapeffectSource): Promise<string[] | undefined> {
    try {
        return await fetchManifest(source.server, source.id)
    } catch (error) {
        if (error instanceof Error && error.message.includes('manifest fetch failed 404:')) return undefined
        throw error
    }
}

async function assertHasTexParSet2(source: TapeffectSource): Promise<void> {
    const manifest = await fetchManifest(source.server, source.id)
    if (!hasManifestFile(manifest, 'Tex_parSet_2.png')) throw new Error(`${source.id} manifest missing Tex_parSet_2.png on ${source.server}`)
}

function hasManifestFile(files: readonly string[], fileName: string): boolean {
    const normalized = fileName.toLowerCase()
    return files.some((file) => file.toLowerCase() === normalized)
}

function skinTextureSourceLabel(plan: GenerationPlan): string {
    const source = `${plan.skinTextureSource.id} (${plan.skinTextureSource.server})`
    return plan.skinTextureSource.id === plan.skin.id ? source : `${plan.skin.id} <= ${source}`
}
