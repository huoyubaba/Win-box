// src/engine/config/SourceExtensionCatalog.ts
// 站点扩展参数目录与校验器 (Source Extension Catalog)
// 包含扩展 JSON 校验、预置模板与变量规格定义。

export interface ExtTemplate {
  kind: string; // 模板类别
  label: string; // 展示名
  note: string; // 用途说明
  json: string; // 可直接粘贴的 ext JSON
}

export interface ExtCheckResult {
  ok: boolean;
  error?: string;
  message?: string;
  keys?: string[];
}

/** 预置 ext 模板 */
export const EXT_TEMPLATES: ExtTemplate[] = [
  {
    kind: 'basic-site',
    label: '通用站点地址',
    note: '多数 csp_/JS 蜘蛛需要知道目标站点根地址（siteUrl）与可选搜索/列表地址',
    json: JSON.stringify(
      { siteUrl: 'https://example.com', siteApi: '', siteSearch: '', sitePlay: '', ext: '', url: '' },
      null,
      2,
    ),
  },
  {
    kind: 'hiker',
    label: '海阔(多线路 hiker)',
    note: 'XYQHiker / XYQBiu / XBPQ 等"规则源"：给首页/搜索/详情/播放各自的解析规则',
    json: JSON.stringify(
      {
        url: 'https://example.com',
        list: '.video-list li',
        name: '.title',
        pic: 'img@src',
        urlKey: 'a@href',
        search: '.search-list li',
        group: '.group-list a',
        rule: { tab: '', detail: '', play: '' },
      },
      null,
      2,
    ),
  },
  {
    kind: 'csp-cms-ext',
    label: 'CMS 对接站点',
    note: '部分封装型 csp 蜘蛛要求 ext 里给出 CMS 站点 url（与 api 等价作用）',
    json: JSON.stringify({ siteUrl: 'https://cms.example.com', wd: 'keyword', flag: 'dbyun' }, null, 2),
  },
  {
    kind: 'netdisk-login',
    label: '网盘登录配置',
    note: '阿里云盘/夸克/UC/百度等网盘：在 ext 中配置 token，蜘蛛自动使用',
    json: JSON.stringify(
      {
        aliyun: 'your_refresh_token_here',
        quark: 'your_quark_token_here',
        uc: 'your_uc_token_here',
        baidu: 'your_baidu_token_here',
      },
      null,
      2,
    ),
  },
];

/** 校验输入的 ext 是否为合法的 JSON 或空串。空串视作合法（源不需要 ext）。 */
export function validateExtJson(ext: string | null | undefined): ExtCheckResult {
  const t = (ext ?? '').trim();
  if (!t) return { ok: true, keys: [] }; // 空 ext 合法（很多源不需要）
  if (t.length > 20000) return { ok: false, error: 'ext 过长（>20K 字符），请精简或改用 jar/订阅', message: 'ext 过长' };
  // 某些源用普通 URL 作为 ext（如 `http://.../rule.json`）
  if (/^https?:\/\//i.test(t)) {
    return { ok: true, keys: [] };
  }
  // 也有直接填 base64 的
  if (/^[A-Za-z0-9+/=]+$/.test(t) && t.length > 32 && !t.includes('{')) {
    return { ok: true, keys: [] };
  }
  try {
    const v = JSON.parse(t);
    if (v !== null && typeof v === 'object') {
      const keys = Array.isArray(v) ? [] : Object.keys(v as Record<string, unknown>);
      return { ok: true, keys };
    }
    if (typeof v === 'string') return { ok: true, keys: [] };
    const err = 'ext 应为 JSON 对象或字符串，当前是 ' + typeof v;
    return { ok: false, error: err, message: err };
  } catch (e) {
    const err = 'ext 不是合法 JSON：' + (e as Error).message;
    return { ok: false, error: err, message: err };
  }
}

/** 快速判断 ext 是否可当作 JSON 对象用于模板覆盖（构造/替换时用） */
export function extAsObject(ext: string | null | undefined): Record<string, unknown> | null {
  const t = (ext ?? '').trim();
  if (!t) return null;
  try {
    const v = JSON.parse(t);
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    /* fallthrough */
  }
  return null;
}

/** 检查 ext 中是否包含网盘登录配置 */
export function hasNetdiskConfig(ext: string | null | undefined): boolean {
  const obj = extAsObject(ext);
  if (!obj) return false;
  const netdiskKeys = ['aliyun', 'quark', 'uc', 'baidu', 'pan', 'pansou'];
  return netdiskKeys.some((key) => key in obj);
}

/** 从 ext 中提取网盘配置 */
export function extractNetdiskConfig(ext: string | null | undefined): Record<string, string> | null {
  const obj = extAsObject(ext);
  if (!obj) return null;
  const result: Record<string, string> = {};
  const netdiskKeys = ['aliyun', 'quark', 'uc', 'baidu', 'pan', 'pansou'];
  netdiskKeys.forEach((key) => {
    if (key in obj && typeof obj[key] === 'string') {
      result[key] = obj[key];
    }
  });
  return Object.keys(result).length > 0 ? result : null;
}

/** 常见 ext 变量占位符说明（供界面展示参考） */
export const EXT_VARIABLES = [
  { key: '{siteUrl}', desc: '目标站点根地址' },
  { key: '{cateId}', desc: '当前分类 ID' },
  { key: '{catePg}', desc: '当前页码' },
  { key: '{wd}', desc: '搜索关键词' },
  { key: '{playUrl}', desc: '播放源真实播放地址' },
];
