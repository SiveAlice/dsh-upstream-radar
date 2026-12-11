// 隔离冒烟：用临时目录 + 假宿主跑一遍 Host 半，验证全新安装路径。
import { mkdtemp, mkdir, writeFile, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const root = await mkdtemp(join(tmpdir(), 'radar-smoke-'))
const dataDir = join(root, 'data')
const profileDir = join(root, 'profile')
await mkdir(dataDir, { recursive: true })
await mkdir(join(profileDir, 'node_modules'), { recursive: true })
await writeFile(join(profileDir, 'package.json'), JSON.stringify({ dependencies: {} }), 'utf8')

process.env.DSH_RADAR_DIR = dataDir
process.env.DSH_PROFILE_DIR = profileDir
process.env.DSH_RADAR_SOURCES = join(root, 'missing-sources.json')

let resource = null
let postHandler = null
const webServer = {
  register(route) {
    if (route.resource) resource = route.resource
    if (route.handler) postHandler = route.handler
  },
}
const ctx = {
  webServer,
  effect(fn) { return fn() },
  get(name) {
    if (name === 'webServer') return webServer
    if (name === 'agents') return { list: () => [], get: () => undefined }
    return undefined
  },
}

const { apply } = await import('../index.js')
apply(ctx, {})

async function state() {
  const response = await resource({ url: 'http://x/api/upstream-radar/state' })
  return response.json()
}

async function post(payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  let out = ''
  const res = {
    statusCode: 0,
    headers: {},
    setHeader(key, value) { this.headers[key] = value },
    end(chunk) { out += chunk ?? '' },
  }
  async function* req() { yield body }
  const iterator = req()
  iterator[Symbol.asyncIterator] = iterator[Symbol.asyncIterator].bind(iterator)
  await postHandler({ [Symbol.asyncIterator]: () => iterator }, res)
  return JSON.parse(out)
}

const checks = []
const expect = (label, condition, detail = '') => {
  checks.push({ label, ok: Boolean(condition), detail })
  if (!condition) console.log(`FAIL ${label} ${detail}`)
}

const s1 = await state()
expect('数据目录落在临时目录', s1.paths.dir === dataDir, s1.paths.dir)
expect('全新安装 firstRun=true', s1.firstRun === true)
expect('无清单时降级可见', (s1.degraded ?? []).some(item => item.capability === 'manifest'), JSON.stringify(s1.degraded))

const check = await post({ type: 'check' })
expect('空清单巡检不崩', check.ok === true && check.run.total === 0, JSON.stringify(check.run))

const done = await post({ type: 'setupDone' })
expect('setupDone 可写', done.ok === true)
const s2 = await state()
expect('完成设置后 firstRun=false', s2.firstRun === false)

const mark = await post({ type: 'markDone', keys: ['nope'] })
expect('markDone 空 key 安全', mark.ok === true && mark.count === 0)

const settingsRaw = await readFile(join(dataDir, 'settings.json'), 'utf8')
expect('设置写入临时目录', settingsRaw.includes('firstRunAt'))

const legacy = process.env.DSH_SMOKE_LEGACY || ''
if (legacy) try {
  const before = (await stat(legacy)).mtimeMs
  await new Promise(resolve => setTimeout(resolve, 50))
  const after = (await stat(legacy)).mtimeMs
  expect('没有写真实数据目录', before === after, `${before} vs ${after}`)
} catch {
  console.log('（跳过：指定的真实数据目录不存在）')
} else {
  console.log('（跳过：未设置 DSH_SMOKE_LEGACY）')
}

const failed = checks.filter(item => !item.ok)
console.log(`smoke: ${checks.length - failed.length}/${checks.length} passed`)
process.exit(failed.length ? 1 : 0)
