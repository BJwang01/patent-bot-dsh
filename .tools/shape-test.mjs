// 结构化输出协议：形状归一（纯函数，不联网）
const shape = await import(new URL('../plugin/lib/shape.js', import.meta.url).href)

const results = []
const check = (name, ok, detail) => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  <- ' + JSON.stringify(detail ?? '').slice(0, 240)}`)
}

/* ---------------------------------------------------------- asStringArray */
{
  const errors = []
  check('字符串包成单元素数组并记 warning',
    JSON.stringify(shape.asStringArray('一句话', 'x', errors)) === '["一句话"]' && errors.length === 1, errors)

  check('null → 空数组且不报错',
    JSON.stringify(shape.asStringArray(null, 'x', [])) === '[]', '')

  const e2 = []
  check('数组里的数字转字符串、非字符串丢弃并记错',
    JSON.stringify(shape.asStringArray(['a', 2, {}, ''], 'x', e2)) === '["a","2"]' && e2.length >= 1, e2)

  const e3 = []
  check('对象 → 空数组并报错',
    JSON.stringify(shape.asStringArray({ a: 1 }, 'x', e3)) === '[]' && e3.length === 1, e3)
}

/* ------------------------------------------------------ asArrayOfObjects */
{
  const e = []
  check('对象包成单元素数组并记 warning',
    shape.asArrayOfObjects({ a: 1 }, 'x', e).length === 1 && e.length === 1, e)

  const e2 = []
  const list = shape.asArrayOfObjects([{ a: 1 }, 'str', null, { a: 2 }], 'x', e2)
  check('过滤非对象元素', list.length === 2 && e2.length === 2, { list, e2 })

  const e3 = []
  check('必填键缺失时丢弃该条',
    shape.asArrayOfObjects([{ a: 1 }, { b: 2 }], 'x', e3, ['a']).length === 1 && e3.length === 1, e3)
}

/* ------------------------------------------------------------ asObject */
{
  const e = []
  check('数组当对象 → 空对象并报错',
    JSON.stringify(shape.asObject([1, 2], 'x', e)) === '{}' && e.length === 1, e)
  check('正常对象原样返回', shape.asObject({ a: 1 }, 'x', []).a === 1, '')
}

/* ------------------------------------------------------------ asString */
{
  const e = []
  check('数字转字符串并记 warning', shape.asString(12, 'x', e) === '12' && e.length === 1, e)
  check('对象置空并报错', shape.asString({ a: 1 }, 'x', e) === '' && e.length === 2, e)
}

/* -------------------------------------------------------------- asEnum */
{
  const e = []
  check('非法枚举回退默认值并记错', shape.asEnum('随便', ['A', 'B'], 'A', 'x', e) === 'A' && e.length === 1, e)
  check('合法枚举不报错', shape.asEnum('B', ['A', 'B'], 'A', 'x', []) === 'B', '')
}

/* --------------------------------------------------------- shapeResult */
{
  check('有错误即 degraded', shape.shapeResult({}, ['x']).degraded === true, '')
  check('无错误不 degraded', shape.shapeResult({}, []).degraded === false, '')
}

const failed = results.filter(ok => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
