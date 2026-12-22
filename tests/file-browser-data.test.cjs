'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { mkdtemp, mkdir, realpath, rm, writeFile } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { basename, join } = require('node:path')
const { createFileBrowser } = require('../file-browser-data.cjs')

test('File Browser starts in the remembered canonical folder across instances, with ephemeral grants', async t => {
  const base = await mkdtemp(join(tmpdir(), 'afterglow-files-'))
  t.after(() => rm(base, { recursive: true, force: true }))
  const desktop = join(base, 'Desktop')
  const chosen = join(base, 'Projects', 'Afterglow')
  await mkdir(desktop)
  await mkdir(chosen, { recursive: true })
  await writeFile(join(chosen, 'readme.txt'), 'hello')
  let persistedPath
  const dependencies = {
    mediaType: () => undefined,
    external: async () => '',
    readLastFolder: () => persistedPath,
    writeLastFolder: value => { persistedPath = value },
  }

  const first = createFileBrowser(dependencies)
  const selected = await first.choose(chosen)
  assert.equal(persistedPath, await realpath(chosen))
  assert.equal(Object.hasOwn({ lastFolderPath: persistedPath }, 'key'), false)
  assert.equal((await first.list(selected.key, [])).map(row => row.name).includes('readme.txt'), true)

  const restarted = createFileBrowser(dependencies)
  const restored = await restarted.initial(desktop)
  assert.equal(restored.name, basename(chosen))
  assert.notEqual(restored.key, selected.key, 'root grant is regenerated instead of persisted')
  assert.deepEqual(await restarted.list(restored.key, []), [{ name: 'readme.txt', directory: false }])
  await assert.rejects(restarted.list(restored.key, ['..']), /Invalid folder or file name/)
})

test('File Browser falls back to Desktop when the remembered folder no longer exists', async t => {
  const base = await mkdtemp(join(tmpdir(), 'afterglow-files-'))
  t.after(() => rm(base, { recursive: true, force: true }))
  const desktop = join(base, 'Desktop')
  await mkdir(desktop)
  const browser = createFileBrowser({
    mediaType: () => undefined,
    external: async () => '',
    readLastFolder: () => join(base, 'removed-folder'),
    writeLastFolder: () => {},
  })
  assert.equal(await browser.preferredFolder(desktop), await realpath(desktop))
  assert.equal((await browser.initial(desktop)).name, 'Desktop')
})
