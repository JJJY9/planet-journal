// 隐私守卫用的小型扫描器：从 JS 源码中收集通过 wx 对象访问到的 API 名，
// 覆盖直接调用、可选调用、方括号字面量、解构赋值与整个 wx 对象的别名。
// 仅做静态启发式，不依赖完整 AST；所有实现保持纯函数以便单元测试。

const IDENT = '[A-Za-z_$][\\w$]*';

// 去掉注释，避免注释里的 wx.xxx 造成误报；字符串保留以便识别 wx['xxx']。
function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function collectFromTarget(text, target, result) {
  const t = escapeRegExp(target);
  // 1) 成员访问：wx.foo、wx?.foo（不论后面是否紧跟调用，引用即算使用）
  const memberRe = new RegExp('\\b' + t + '\\s*(?:\\?\\.|\\.)\\s*(' + IDENT + ')', 'g');
  let m;
  while ((m = memberRe.exec(text))) result.members.add(m[1]);
  // 2) 方括号字面量：wx['foo']、wx["foo"]、wx[`foo`]
  const bracketLiteralRe = new RegExp('\\b' + t + '\\s*\\[\\s*([\'"`])(' + IDENT + ')\\1\\s*\\]', 'g');
  while ((m = bracketLiteralRe.exec(text))) result.members.add(m[2]);
  // 3) 动态方括号：wx[someVar] —— 无法静态判断访问了哪个 API，单独标记
  const dynamicRe = new RegExp('\\b' + t + '\\s*\\[', 'g');
  while ((m = dynamicRe.exec(text))) {
    const rest = text.slice(m.index + m[0].length);
    if (!/^\s*['"`]/.test(rest)) result.dynamic.push(target + '[...]');
  }
  // 4) 解构：const { foo, bar: baz } = wx
  const destructRe = new RegExp('\\b(?:const|let|var)\\s*\\{([^}]*)\\}\\s*=\\s*' + t + '\\b', 'g');
  while ((m = destructRe.exec(text))) {
    for (const part of m[1].split(',')) {
      const name = part.split(/[:=]/)[0].trim();
      if (new RegExp('^' + IDENT + '$').test(name)) result.members.add(name);
    }
  }
}

// 返回 { members: Set<string>, dynamic: string[] }
export function scanWxAccess(source) {
  const result = { members: new Set(), dynamic: [] };
  const text = stripComments(String(source || ''));
  collectFromTarget(text, 'wx', result);
  // 整个 wx 对象的别名：const w = wx; 或 const w = wx && ...
  const aliasRe = new RegExp('\\b(?:const|let|var)\\s+(' + IDENT + ')\\s*=\\s*wx\\s*(?=[;\\n,)]|$)', 'g');
  const aliases = new Set();
  let m;
  while ((m = aliasRe.exec(text))) aliases.add(m[1]);
  for (const alias of aliases) collectFromTarget(text, alias, result);
  return result;
}

// 在 API 名集合中找出命中 forbidden 列表的项。
export function intersectApis(access, forbidden) {
  const hits = [];
  for (const name of forbidden) {
    if (access.members.has(name)) hits.push(name);
  }
  return hits;
}
