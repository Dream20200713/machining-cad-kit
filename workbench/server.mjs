import { createServer } from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { spawn } from 'node:child_process';
import { openStore, check, field, Problem } from './store.mjs';
import { seed } from './demo.mjs';

const token = () => randomBytes(32).toString('hex');
const saltHash = (password, salt) =>
  scryptSync(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
function passwordHash(password) {
  check(
    typeof password === 'string' && password.trim().length >= 12 && password.length <= 128,
    '密码须为 12 至 128 个字符',
  );
  const salt = token();
  return salt + ':' + saltHash(password, salt).toString('hex');
}
function match(password, hash) {
  const [salt, expected] = (hash || '').split(':');
  const computed = saltHash(password, salt || 'dummy');
  return expected?.length === 64 && timingSafeEqual(computed, Buffer.from(expected, 'hex'));
}
async function body(req) {
  const chunks = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    check(size <= 12 * 1024 * 1024, '提交内容过大', 413);
    chunks.push(part);
  }
  try {
    const p = JSON.parse(Buffer.concat(chunks).toString());
    if (p && typeof p === 'object' && !Array.isArray(p)) return p;
  } catch {}
  throw new Problem('请求格式不正确');
}

export function createWorkbench({ path, demo = false }) {
  const store = openStore(demo ? ':memory:' : path);
  const { one, transaction, findUser, addUser, log } = store;
  const example = demo && transaction(() => seed(store));
  const empty = () => !one('SELECT 1 FROM users');
  let setupKey = empty() || demo ? token() : null;
  const sessions = new Map();
  let failures = [];
  const assets = new Map(
    ['index.html', 'app.mjs', 'style.css', 'calculations.mjs'].map((name) => [
      name === 'index.html' ? '/' : '/' + name,
      {
        data: readFileSync(new URL('./public/' + name, import.meta.url)),
        type: name.endsWith('css') ? 'text/css' : name.endsWith('html') ? 'text/html' : 'text/javascript',
      },
    ]),
  );

  const server = createServer(async (req, res) => {
    const host = '127.0.0.1:' + server.address().port;
    const send = (data, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(data));
    };
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'",
    );
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    try {
      check(req.headers.host === host, '仅允许本机访问', 403);
      const url = req.url;
      if (req.method === 'GET' && assets.has(url)) {
        const asset = assets.get(url);
        res.writeHead(200, { 'Content-Type': asset.type + '; charset=utf-8' });
        return res.end(asset.data);
      }
      const writing = req.method === 'POST';
      check(writing || req.method === 'GET', '请求方法无效', 405);
      if (writing) {
        check(
          req.headers.origin === 'http://' + host && req.headers['content-type'] === 'application/json',
          '请从工作台提交',
          403,
        );
      }
      const p = writing ? await body(req) : {};
      const cookie = 'kit_' + server.address().port;
      const key = (req.headers.cookie || '')
        .split(/;\s*/)
        .find((s) => s.startsWith(cookie + '='))
        ?.slice(cookie.length + 1);
      const now = Date.now();
      for (const [k, s] of sessions) if (s.until <= now) sessions.delete(k);
      const login = sessions.get(key);
      let user = login && findUser(login.name);
      if (!user?.active) user = null;
      const setSession = (account) => {
        sessions.delete(key);
        const sid = token();
        if (account) sessions.set(sid, { name: account.name, until: now + 8 * 3600_000 });
        res.setHeader(
          'Set-Cookie',
          cookie + '=' + sid + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + (account ? 28800 : 0),
        );
      };
      const snapshot = (selected) => ({ ...store.state(user), demo, selected });
      if (!writing && url === '/api/state') return send(user ? snapshot() : { setup: empty(), demo });
      if (writing && url === '/api/setup') {
        check(setupKey && setupKey === p.key, '请使用当前终端中的一次性启动链接', 403);
        user = example || transaction(() => addUser(null, p, passwordHash(p.password)));
        setupKey = null;
        setSession(user);
        return send(snapshot());
      }
      if (writing && url === '/api/login') {
        failures = failures.filter((t) => now - t < 60_000);
        check(failures.length < 10, '尝试过多，请稍后再试', 429);
        const name = field(p.name, '账号', 40);
        const account = one('SELECT * FROM users WHERE name=?', name);
        if (
          typeof p.password !== 'string' ||
          p.password.length > 128 ||
          !match(p.password, account?.hash) ||
          !account?.active
        ) {
          failures.push(now);
          log({ name }, '登录失败');
          throw new Problem('账号或密码错误，或账号已停用', 401);
        }
        user = findUser(name);
        log(user, '登录');
        setSession(user);
        return send(snapshot());
      }
      check(user, '请重新登录', 401);
      if (!writing && /^\/api\/file\/\d+$/.test(url)) {
        const file = store.download(user, Number(url.split('/').at(-1)));
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(file.name),
        });
        return res.end(file.bytes);
      }
      check(writing && /^\/api\/[a-z]+$/.test(url), '页面不存在', 404);
      const action = url.slice(5);
      if (action === 'logout') {
        log(user, '退出');
        setSession(null);
        return send({ demo });
      }
      if (action === 'staff') {
        check(user.role === '管理员', '无操作权限', 403);
        transaction(() => addUser(user, p, passwordHash(p.password)));
        return send(snapshot());
      }
      if (action === 'password') {
        const hash = one('SELECT hash FROM users WHERE name=?', user.name).hash;
        check(match(String(p.old ?? '').slice(0, 128), hash), '当前密码不正确');
        store.db.prepare('UPDATE users SET hash=? WHERE name=?').run(passwordHash(p.password), user.name);
        for (const [k, s] of sessions) if (s.name === user.name) sessions.delete(k);
        setSession(user);
        log(user, '修改密码');
        return send(snapshot());
      }
      if (['verify', 'retire'].includes(action)) check(Number.isSafeInteger(p.id), '无效条目');
      const selected = transaction(() => store.modify(user, action, p));
      if (action === 'toggle')
        for (const [k, s] of sessions) if (s.name === p.name.trim()) sessions.delete(k);
      return send(snapshot(selected));
    } catch (e) {
      if (!(e instanceof Problem)) console.error('处理失败', e.code || e.name);
      send({ error: e instanceof Problem ? e.message : '请求失败，请核对数据或查看控制台' }, e.status || 500);
    }
  });
  server.on('close', () => store.db.close());
  return { server, setupKey };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const demo = process.argv.includes('--demo');
  const dir = resolve(
    process.env.KIT_DATA_DIR || fileURLToPath(new URL('../.factory-data/', import.meta.url)),
  );
  if (!demo) mkdirSync(dir, { recursive: true, mode: 0o700 });
  const { server, setupKey } = createWorkbench({ path: resolve(dir, 'factory.sqlite'), demo });
  server.on('error', (e) => {
    console.error('启动失败', e.code, '请检查端口或设置 KIT_PORT');
    process.exitCode = 1;
  });
  server.listen(Number(process.env.KIT_PORT || (demo ? 8788 : 8787)), '127.0.0.1', () => {
    const link = 'http://127.0.0.1:' + server.address().port + '/' + (setupKey ? '#' + setupKey : '');
    console.log(demo ? '演示库 · 关闭即清空' : '本机数据目录 ' + dir);
    console.log(setupKey ? '一次性启动链接，请勿分享' : '工作台地址', link);
    if (process.platform === 'win32' && process.argv.includes('--open'))
      spawn(
        resolve(process.env.SystemRoot, 'System32', 'rundll32.exe'),
        ['url.dll,FileProtocolHandler', link],
        { windowsHide: true },
      ).on('error', () => console.error('自动打开失败，请使用上方链接'));
  });
}
