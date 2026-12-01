import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveModpack, shouldKeepInstalledModpack } from '../dist-electron/modpack.js'

const feed = 'https://api.github.com/repos/RomainRichard42/CobbleStar-launcher/releases/tags/modpack-latest'
const site = 'https://cobblestar-mc.fr/telecharger/modrinth/'
const repository = 'https://github.com/RomainRichard42/CobbleStar-launcher/releases/download/modpack-latest/'
const config = { modpackFeedUrl: feed, modpackFallbackUrl: site }

test('the GitHub feed still resolves the published asset and timestamp normally', async () => {
  const updatedAt = '2026-11-30T20:00:00Z'
  const name = 'CobbleStar-1.1.112.mrpack'
  const pack = await resolveModpack(config, async (url) => {
    assert.equal(url, feed)
    return Response.json({ tag_name: 'modpack-latest', assets: [{ name, updated_at: updatedAt, browser_download_url: repository + name }] })
  })
  assert.deepEqual(pack, { url: repository + name, version: `modpack-latest:${name}:${updatedAt}` })
})

test('with no usable feed the download page resolves a version using HEAD only', async () => {
  const name = 'CobbleStar-1.1.112.mrpack'
  const requests = []
  const pack = await resolveModpack(config, async (url, init) => {
    requests.push([url, init.method ?? 'GET'])
    if (url === feed) return Response.json({ assets: [] })
    return new Response(null, { headers: { 'Content-Disposition': `attachment; filename="${name}"` } })
  })
  assert.deepEqual(requests, [[feed, 'GET'], [site, 'HEAD']])
  assert.deepEqual(pack, { url: repository + name, version: `modpack-latest:${name}:`, fallbackPackVersion: '1.1.112' })
  assert.equal(shouldKeepInstalledModpack(undefined, pack), false)
  assert.equal(shouldKeepInstalledModpack('1.1.29', pack), false)
  assert.equal(shouldKeepInstalledModpack(pack.version, pack), true)
  assert.equal(shouldKeepInstalledModpack(`modpack-latest:${name}:2026-12-01T10:00:00Z`, pack), true)
  assert.equal(shouldKeepInstalledModpack('modpack-latest:CobbleStar-1.1.113.mrpack:2026-12-01T12:00:00Z', pack), true)
})

test('malformed public filenames are rejected and fixed local URLs still work', async () => {
  const wrongFilename = async () => new Response(null, {
    headers: { 'Content-Disposition': 'attachment; filename="https://downloads.invalid/CobbleStar-1.1.112.mrpack"' },
  })
  assert.equal(await resolveModpack({ modpackFallbackUrl: site }, wrongFilename), null)
  const url = 'http://localhost:9000/local.mrpack'
  assert.deepEqual(await resolveModpack({ modpackUrl: url, modpackVersion: 'local' }, async () => assert.fail('Unexpected request')), {
    url, version: 'local',
  })
})
