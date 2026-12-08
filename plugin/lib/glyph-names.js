/** 字形名 → Unicode（PDF 的 /Differences 与 CFF 的 String INDEX 共用） */

const GLYPH_NAMES = {
  space: ' ', exclam: '!', quotedbl: '"', numbersign: '#', dollar: '$', percent: '%',
  ampersand: '&', quotesingle: "'", parenleft: '(', parenright: ')', asterisk: '*',
  plus: '+', comma: ',', hyphen: '-', period: '.', slash: '/', colon: ':', semicolon: ';',
  less: '<', equal: '=', greater: '>', question: '?', at: '@', bracketleft: '[',
  backslash: '\\', bracketright: ']', asciicircum: '^', underscore: '_', grave: '`',
  braceleft: '{', bar: '|', braceright: '}', asciitilde: '~',
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7',
  eight: '8', nine: '9',
  quoteleft: '\u2018', quoteright: '\u2019', quotedblleft: '\u201C', quotedblright: '\u201D',
  bullet: '\u2022', endash: '\u2013', emdash: '\u2014', ellipsis: '\u2026', middot: '\u00B7',
  degree: '\u00B0', copyright: '\u00A9', registered: '\u00AE', trademark: '\u2122',
  nbspace: ' ', sfthyphen: '-',
}

/** 字形名转字符：/uni4E2D、/u4E2D、ASCII 名、单字符名 */
export function glyphNameToUnicode(name) {
  const key = String(name ?? '')
  if (/^uni([0-9A-Fa-f]{4})+$/.test(key)) {
    return (key.slice(3).match(/.{4}/g) ?? []).map(hex => String.fromCharCode(parseInt(hex, 16))).join('')
  }
  if (/^u([0-9A-Fa-f]{4,6})$/.test(key)) return String.fromCodePoint(parseInt(key.slice(1), 16))
  if (GLYPH_NAMES[key] !== undefined) return GLYPH_NAMES[key]
  if (key.length === 1) return key
  if (/^[A-Za-z]$/.test(key)) return key
  return ''
}
