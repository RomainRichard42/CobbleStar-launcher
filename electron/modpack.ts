export type ModpackAsset = {
  name?: string
  browser_download_url?: string
  updated_at?: string
}

export type ModpackSources = {
  modpackFeedUrl?: string
  modpackFallbackUrl?: string
  modpackUrl?: string
  modpackVersion?: string
}

export type ModpackRelease = { url: string; version: string; fallbackPackVersion?: string }

const packFilename = /CobbleStar-(\d+\.\d+\.\d+)\.mrpack/i
const fallbackAssetRoot = 'https://github.com/RomainRichard42/CobbleStar-launcher/releases/download/modpack-latest/'

function semanticVersion(name = '') {
  const matches = [...name.matchAll(/(\d+)\.(\d+)\.(\d+)/g)]
  const match = matches.at(-1)
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null
}

function compareVersions(left: number[], right: number[]) {
  for (let index = 0; index < 3; index += 1) {
    const difference = right[index] - left[index]
    if (difference !== 0) return difference
  }
  return 0
}

export function selectLatestModpackAsset(assets: ModpackAsset[] = []) {
  return [...assets]
    .filter((asset) => asset.name?.toLowerCase().endsWith('.mrpack') && asset.browser_download_url)
    .sort((left, right) => {
      const leftVersion = semanticVersion(left.name)
      const rightVersion = semanticVersion(right.name)
      if (leftVersion && rightVersion) {
        const versionOrder = compareVersions(leftVersion, rightVersion)
        if (versionOrder !== 0) return versionOrder
      } else if (leftVersion) return -1
      else if (rightVersion) return 1

      const dateOrder = Date.parse(right.updated_at ?? '') - Date.parse(left.updated_at ?? '')
      if (Number.isFinite(dateOrder) && dateOrder !== 0) return dateOrder
      return (right.name ?? '').localeCompare(left.name ?? '', undefined, { numeric: true })
    })[0]
}

type RequestPackResource = (url: string, init?: RequestInit) => Promise<Response>

export async function resolveModpack(config: ModpackSources, request: RequestPackResource): Promise<ModpackRelease | null> {
  if (config.modpackFeedUrl) {
    try {
      const response = await request(config.modpackFeedUrl, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'CobbleStar-Launcher' },
        signal: AbortSignal.timeout(6000),
      })
      if (!response.ok) throw new Error(`GitHub ${response.status}`)
      type Release = { draft?: boolean; tag_name?: string; assets?: ModpackAsset[] }
      const payload = await response.json() as Release | Release[]
      for (const release of Array.isArray(payload) ? payload : [payload]) {
        if (release.draft) continue
        const asset = selectLatestModpackAsset(release.assets)
        if (asset?.browser_download_url) return { url: asset.browser_download_url, version: `${release.tag_name ?? 'release'}:${asset.name}:${asset.updated_at ?? ''}` }
      }
    } catch (error) {
      console.warn('[modpack] flux GitHub indisponible', error)
    }
  }

  if (config.modpackFallbackUrl) {
    try {
      const response = await request(config.modpackFallbackUrl, { method: 'HEAD', signal: AbortSignal.timeout(6000) })
      const disposition = response.headers.get('content-disposition') ?? ''
      const filename = /(?:^|;)\s*filename="?(CobbleStar-(\d+\.\d+\.\d+)\.mrpack)"?\s*(?=;|$)/i.exec(disposition)
      if (response.ok && filename) {
        const [, name, fallbackPackVersion] = filename
        return { url: fallbackAssetRoot + name, version: `modpack-latest:${name}:`, fallbackPackVersion }
      }
    } catch (error) {
      console.warn('[modpack] téléchargement de secours indisponible', error)
    }
  }

  return config.modpackUrl ? { url: config.modpackUrl, version: config.modpackVersion || config.modpackUrl } : null
}

export function shouldKeepInstalledModpack(installed: string | undefined, target: ModpackRelease) {
  if (installed === target.version) return true
  if (!installed || !target.fallbackPackVersion) return false

  const current = semanticVersion(packFilename.exec(installed)?.[1] ?? installed)
  const fallback = semanticVersion(target.fallbackPackVersion)
  return current !== null && fallback !== null && compareVersions(current, fallback) <= 0
}
