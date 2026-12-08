// 密码箱：业务层单测 + 原生 HTTP 面（走假的 credentials 后端）
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = path.join(os.tmpdir(), `patent-vault-test-${Date.now()}`)
fs.mkdirSync(dir, { recursive: true })
process.env.PATENT_AGENT_DB_PATH = path.join(dir, 'vault.db')
process.env.PATENT_AGENT_CONFIG_DIR = dir

const db = await import(new URL('../plugin/lib/db.js', import.meta.url).href)
const vault = await import(new URL('../plugin/lib/vault.js', import.meta.url).href)
const store = await import(new URL('../plugin/lib/store.js', import.meta.url).href)

/** Mimics ctx.credentials: values live only in this map. */
const backend = (() => {
  const values = new Map()
  return {
    values,
    async resolve(ref) {
      return values.has(ref) ? { value: values.get(ref), source: 'store' } : undefined
    },
    async describe(ref) {
      const has = values.has(ref)
      const v = values.get(ref) ?? ''
      return { configured: has, writable: true, source: has ? 'store' : undefined, masked: has ? `${v.slice(0, 3)}••••${v.slice(-2)}` : undefined }
    },
    async set(ref, value) { values.set(ref, value) },
    async unset(ref) { values.delete(ref) },
  }
})()

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 300)}`)
}

/* ------------------------------------------------------------- unit layer */

check('未绑定凭据服务时 available=false', vault.available() === false, vault.available())
let unavailable = null
try { vault.createEntry({ label: 'x' }) } catch (error) { unavailable = error }
vault.bind(backend)
check('绑定后 available=true', vault.available() === true)

const entry = vault.createEntry({ label: '代理所邮箱', kind: 'mail', purpose: '发交接包' })
check('条目元数据落库且 ref 为 POSIX 标识符', /^PATENT_AGENT_ENT_[0-9A-F]{8}$/.test(entry.ref), entry)

await vault.put(entry.id, 'agency-pass-123456')
check('值写进凭据服务而不是 SQLite', backend.values.get(entry.ref) === 'agency-pass-123456', [...backend.values.keys()])
const rawDb = fs.readFileSync(process.env.PATENT_AGENT_DB_PATH)
check('数据库文件里搜不到这个值', !rawDb.includes(Buffer.from('agency-pass-123456')), rawDb.length)

const listed = await vault.listEntries()
check('列表只给掩码，不给值', listed.length === 1 && listed[0].configured === true && listed[0].masked.includes('••'), listed[0])
check('列表 JSON 里没有明文', !JSON.stringify(listed).includes('agency-pass-123456'), listed)

const hit = await vault.resolveValue(entry.id, { tool: 'handoff.send', purpose: '发送交接包' })
check('resolveValue 拿到值并记录审计', hit.value === 'agency-pass-123456', hit)
check('最后使用时间被更新', Boolean(db.getVaultEntry(entry.id).last_used_at), db.getVaultEntry(entry.id))

const access = db.listVaultAccess(10)
check('审计记录了调用方与用途', access.some(row => row.tool === 'handoff.send' && row.purpose === '发送交接包'), access)
check('审计里不含值', !JSON.stringify(access).includes('agency-pass-123456'), access)

const leaked = vault.redact({ note: '连接串是 agency-pass-123456 请保密', nested: ['agency-pass-123456'] })
check('输出净化替换掉已解析过的值',
  !JSON.stringify(leaked).includes('agency-pass-123456') && JSON.stringify(leaked).includes('«secret»'), leaked)

const byLabel = await vault.resolveByLabel('代理所邮箱', { tool: 'test' })
check('按别名解析（工具参数只带别名）', byLabel.value === 'agency-pass-123456', byLabel)
check('未知别名返回 null', (await vault.resolveByLabel('不存在', { tool: 'test' })) === null)

check('providerKey 支持 apiKeyRef', (await vault.providerKey({ apiKeyRef: entry.ref })) === 'agency-pass-123456')
check('providerKey 回落到 legacy apiKey', (await vault.providerKey({ apiKey: 'test-key-legacy-000000' })) === 'test-key-legacy-000000')
check('providerKey 无 key 返回 null', (await vault.providerKey({})) === null)

/* -------------------------------------------------------------- http layer */

const { apply } = await import(new URL('../plugin/index.js', import.meta.url).href)
let route = null
apply({
  effect(callback) { return callback() },
  get(name) {
    if (name === 'webServer') return { register(spec) { route = spec; return () => { route = null } } }
    if (name === 'tools') return { register() { return () => {} } }
    if (name === 'credentials') return backend
    return undefined
  },
})

function invoke(method, pathName, body) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body), 'utf8')
    const req = {
      method,
      url: '/api/patent-agent' + pathName,
      headers: { 'content-type': 'application/json' },
      async *[Symbol.asyncIterator]() { if (payload.length) yield payload },
    }
    const res = {
      statusCode: 0,
      headers: {},
      writeHead(status, headers) { this.statusCode = status; this.headers = headers ?? {} },
      write() {},
      end(buffer) {
        const text = Buffer.isBuffer(buffer) ? buffer.toString('utf8') : String(buffer ?? '')
        let data = null
        try { data = JSON.parse(text) } catch { data = text }
        resolve({ status: this.statusCode, data })
      },
      on() {},
    }
    Promise.resolve(route.handler(req, res)).catch(reject)
  })
}

const list = await invoke('GET', '/vault')
check('GET /vault 返回 available 与条目', list.status === 200 && list.data.available === true && list.data.entries.length === 1, list.data)
check('GET /vault 响应里没有明文', !JSON.stringify(list.data).includes('agency-pass-123456'), list.data)

const created = await invoke('POST', '/vault', { label: '专利库账号', kind: 'account', purpose: '检索', value: 'lib-secret-987654' })
check('POST /vault 建条目并存值', created.status === 200 && created.data.ok === true, created.data)
check('创建响应不回显值', !JSON.stringify(created.data).includes('lib-secret-987654'), created.data)

const rotated = await invoke('POST', '/vault/rotate', { id: created.data.entry.id, value: 'lib-secret-NEW-000' })
check('rotate 生效', rotated.status === 200 && backend.values.get(created.data.entry.ref) === 'lib-secret-NEW-000', rotated.data)

const audit = await invoke('GET', '/vault/audit')
check('GET /vault/audit 有记录且无值', audit.status === 200 && audit.data.access.length > 0 && !JSON.stringify(audit.data).includes('lib-secret'), audit.data.access?.length)

// legacy provider key migration
await store.update(state => {
  state.providers.push({ id: 'prov_legacy1', name: '旧接口', baseURL: 'https://api.example.com/v1', model: 'm', apiKey: 'test-key-legacy-abcdef', createdAt: new Date().toISOString() })
  state.activeProviderId = 'prov_legacy1'
})
const migrated = await invoke('POST', '/vault/migrate', {})
check('迁移把 config.json 的 key 挪进密码箱', migrated.status === 200 && migrated.data.moved.length === 1, migrated.data)
const state = await store.read()
const provider = state.providers.find(item => item.id === 'prov_legacy1')
check('配置里只剩 apiKeyRef，没有明文 key', Boolean(provider.apiKeyRef) && !provider.apiKey, provider)
const configText = fs.readFileSync(path.join(dir, 'config.json'), 'utf8')
check('config.json 文本里搜不到明文 key', !configText.includes('test-key-legacy-abcdef'), configText.slice(0, 120))
check('迁移后仍能解析出原 key', (await vault.providerKey(provider)) === 'test-key-legacy-abcdef')

const stateView = await invoke('GET', '/state')
check('/state 显示 hasKey 且标记在密码箱', stateView.data.providers[0].hasKey === true && stateView.data.providers[0].keyInVault === true, stateView.data.providers[0])
check('/state 不含明文 key', !JSON.stringify(stateView.data).includes('test-key-legacy-abcdef'), stateView.data.providers[0])

const removed = await invoke('POST', '/vault/delete', { id: created.data.entry.id })
check('删除条目同时清除凭据', removed.status === 200 && removed.data.removed === true && !backend.values.has(created.data.entry.ref), removed.data)

const after = await invoke('GET', '/vault')
check('删除后列表只剩单元层与迁移各一条', after.data.entries.length === 2, after.data.entries.length)

/* 服务晚挂载：bind(null) 后靠 resolver 仍可用 */
vault.setResolver(null)
vault.bind(null)
check('清空绑定且没有解析器时不可用', vault.available() === false, vault.available())
vault.setResolver(() => backend)
check('惰性解析器让"晚挂载"服务可用', vault.available() === true, vault.available())
const lateHit = await vault.resolveByLabel('代理所邮箱', { tool: 'late' })
check('惰性解析后仍能取值', lateHit?.value === 'agency-pass-123456', lateHit)
vault.setResolver(() => null)
check('解析器返回空时回落为不可用', vault.available() === false, vault.available())

db.close()
fs.rmSync(dir, { recursive: true, force: true })
const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
