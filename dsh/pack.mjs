import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'

const [, , flag, destination, ...extra] = process.argv
assert.ok(flag === '--output' && destination && !extra.length, 'Use npm run pack:dsh -- --output <new directory>')

const releasePath = process.env.DSH_COHORT_MANIFEST ?? ''
assert.ok(isAbsolute(releasePath), 'Set DSH_COHORT_MANIFEST to the absolute path of the pinned OpenKanban #374 release manifest')
const releaseBytes = readFileSync(releasePath)
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
assert.equal(sha256(releaseBytes), '289562d340a6de8ba1d1482832c3e6a7c99d4326652d5f0e700b0fdaffd6a276',
  'Expected the pinned OpenKanban #374 DSH 0.3.0-rc.2 release manifest')

const { sdk } = JSON.parse(releaseBytes)
const manifest = JSON.parse(readFileSync(new URL('package.json', import.meta.url)))
delete manifest.scripts['pack:dsh']
delete manifest.scripts.prepack
for (const name of Object.keys(manifest.peerDependencies)) {
  if (!name.startsWith('@deepseek-ai/')) continue
  const { version } = sdk[name]
  manifest.peerDependencies[name] = `>=${version} <=${version}`
}

const output = resolve(destination)
mkdirSync(output)
const payload = mkdtempSync(join(tmpdir(), 'qrbridge-pack-'))
try {
  for (const file of manifest.files) {
    cpSync(new URL(file, import.meta.url), join(payload, file), { recursive: true })
  }
  writeFileSync(join(payload, 'package.json'), JSON.stringify(manifest, null, 2) + '\n')
  const [{ filename }] = JSON.parse(execFileSync('npm', ['pack', '--json', '--pack-destination', output], { cwd: payload }))
  const archive = join(output, filename)
  const manifestBytes = execFileSync('tar', ['-xOf', archive, 'package/package.json'])
  assert.deepEqual(JSON.parse(manifestBytes), manifest)
  const digest = sha256(readFileSync(archive))
  const identified = join(output, `${filename.slice(0, -4)}-sha256-${digest.slice(0, 8)}.tgz`)
  renameSync(archive, identified)
  console.log(JSON.stringify({ archive: identified, version: manifest.version, sha256: digest, manifestSha256: sha256(manifestBytes) }))
} finally {
  rmSync(payload, { recursive: true, force: true })
}
