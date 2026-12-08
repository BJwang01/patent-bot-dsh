// EPO OPS 适配器：CQL 组装、JSON 解析、token 缓存、错误路径（全部离线，假 fetch）
const epo = await import(new URL('../plugin/lib/priorart-epo.js', import.meta.url).href)

const results = []
function check(name, ok, detail) {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 400)}`)
}

/* ------------------------------------------------------------ CQL 组装 */

const cql = epo.buildCql({ keywordsEn: ['timesync', 'backoff'], keywords: ['传感节点'], ipc: ['H04J31/0216'] })
check('CQL 含标题/摘要字段', cql.includes('ti="timesync"') && cql.includes('ab="timesync"'), cql)
check('CQL 把关键词分组（两两一组）', cql.includes('and') || cql.includes('('), cql)
check('CQL 含分类号过滤', cql.includes('cl="H04J31"'), cql)
check('没有关键词时给兜底查询', epo.buildCql({}) === 'ti="patent"', epo.buildCql({}))
check('引号会被剔除（防注入）', !epo.buildCql({ keywordsEn: ['a"b'] }).includes('"a"b"'), epo.buildCql({ keywordsEn: ['a"b'] }))

/* ------------------------------------------------------------ JSON 解析 */

const fixture = {
  'ops:world-patent-data': {
    'ops:biblio-search': {
      '@total-result-count': '123',
      'ops:search-result': {
        'exchange-documents': [
          {
            'exchange-document': {
              '@country': 'CN', '@doc-number': '112345678', '@kind': 'A',
              'bibliographic-data': {
                'invention-title': [{ '@lang': 'en', $: 'Weak-network time sync method' }],
                abstract: [{ '@lang': 'en', p: [{ $: 'A method for passivating exponential backoff grooves.' }] }],
                parties: { applicants: { applicant: [{ 'applicant-name': { name: { $: 'ACME Corp' } } }] } },
                'classifications-ipcr': { 'classification-ipcr': [{ text: { $: 'H04J31/0216' } }] },
                'publication-reference': { 'document-id': [{ date: { $: '20210101' } }] },
              },
            },
          },
          { 'exchange-document': { '@country': 'CN', '@doc-number': 'bad', '@kind': 'A' } },
        ],
      },
    },
  },
}

const hits = epo.parseOps(fixture)
check('解析出一条（非法号被丢弃）', hits.length === 1, hits)
check('公开号拼接正确', hits[0].doc_id === 'CN112345678A', hits[0])
check('标题/摘要/申请人/IPC/日期齐全',
  hits[0].title.includes('Weak-network') && hits[0].abstract.includes('exponential backoff')
  && hits[0].applicants === 'ACME Corp' && hits[0].ipc === 'H04J31/0216' && hits[0].pub_date === '2021-01-01',
  hits[0])
check('带 Espacenet 链接', hits[0].url.includes('espacenet.com'), hits[0].url)
check('空结构返回空数组', epo.parseOps({}).length === 0 && epo.parseOps(null).length === 0, '')

/* ---------------------------------------------------------- token 缓存 */

let tokenCalls = 0
const fetchToken = async (url, options) => {
  tokenCalls += 1
  const auth = options?.headers?.authorization ?? ''
  if (!auth.startsWith('Basic ')) throw new Error('缺少 Basic 认证')
  return {
    ok: true,
    status: 200,
    async text() { return JSON.stringify({ access_token: 'tok-1', expires_in: 1200 }) },
  }
}

epo.resetToken()
const t1 = await epo.getToken({ key: 'k', secret: 's', fetchImpl: fetchToken })
const t2 = await epo.getToken({ key: 'k', secret: 's', fetchImpl: fetchToken })
check('首次取 token 成功', t1 === 'tok-1', t1)
check('第二次命中缓存（只请求一次）', t2 === 'tok-1' && tokenCalls === 1, tokenCalls)

let authError = null
try { await epo.getToken({ key: '', secret: '', fetchImpl: fetchToken }) } catch (error) { authError = error }
check('缺 key/secret 直接报错', /缺少 EPO OPS/.test(authError?.message ?? ''), authError?.message)

/* ------------------------------------------------------------ 检索路径 */

epo.resetToken()
const okSearch = await epo.search({ keywordsEn: ['timesync'] }, {
  key: 'k', secret: 's', limit: 5,
  fetchImpl: async (url, options) => {
    if (url.includes('/auth/accesstoken')) {
      return { ok: true, status: 200, async text() { return JSON.stringify({ access_token: 'tok-2', expires_in: 1200 }) } }
    }
    return { ok: true, status: 200, async text() { return JSON.stringify(fixture) } }
  },
})
check('检索成功返回 hits 与 total', okSearch.ok === true && okSearch.hits.length === 1 && okSearch.total === 123, okSearch.total)
check('返回使用的 CQL（便于排查）', typeof okSearch.cql === 'string' && okSearch.cql.includes('timesync'), okSearch.cql)

const unauthorized = await epo.search({ keywordsEn: ['x'] }, {
  key: 'k', secret: 's',
  fetchImpl: async url => {
    if (url.includes('/auth/accesstoken')) return { ok: true, status: 200, async text() { return JSON.stringify({ access_token: 'tok-3' }) } }
    return { ok: false, status: 401, async text() { return 'unauthorized' } }
  },
})
check('401 时提示重试（并清缓存）', unauthorized.ok === false && unauthorized.reason === 'AUTH', unauthorized)

const httpError = await epo.search({ keywordsEn: ['x'] }, {
  key: 'k', secret: 's',
  fetchImpl: async url => {
    if (url.includes('/auth/accesstoken')) return { ok: true, status: 200, async text() { return JSON.stringify({ access_token: 'tok-4' }) } }
    return { ok: false, status: 500, async text() { return 'boom' } }
  },
})
check('5xx 返回 HTTP 错误原因', httpError.ok === false && httpError.reason === 'HTTP' && /500/.test(httpError.note), httpError)

const badJson = await epo.search({ keywordsEn: ['x'] }, {
  key: 'k', secret: 's',
  fetchImpl: async url => {
    if (url.includes('/auth/accesstoken')) return { ok: true, status: 200, async text() { return JSON.stringify({ access_token: 'tok-5' }) } }
    return { ok: true, status: 200, async text() { return '<html>not json</html>' } }
  },
})
check('非 JSON 返回 PARSE 错误', badJson.ok === false && badJson.reason === 'PARSE', badJson)

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
