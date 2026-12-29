import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { InputError, quantity, quote, inspect, scaled, costFields } from './public/calculations.mjs';

export class Problem extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
export const check = (ok, message, status) => {
  if (!ok) throw new Problem(message, status);
};
const stale = '记录已更新，请刷新后重试';
export function field(value, name, max = 80, optional = false) {
  check(
    typeof value === 'string' &&
      !/[\0-\x08\x0B-\x1F\x7F]/.test(value) &&
      value.trim().length <= max &&
      (optional || value.trim()),
    '请检查' + name + '（最多 ' + max + ' 字）',
  );
  return value.trim();
}
const roles = ['工程', '质检', '业务'];
const allow = (user, ...permitted) =>
  check(user.role === '管理员' || permitted.includes(user.role), '无操作权限', 403);
function scope(user, customer) {
  check(user.role === '管理员' || user.customer === customer, '记录不存在', 404);
}
function independent(user, author) {
  check(author !== user.name, '请由另一名有权限的员工复核', 403);
}

function drawing(p) {
  return {
    rev: field(p.rev, '图版', 30),
    part: field(p.part, '零件名称'),
    number: field(p.number, '图号'),
    material: field(p.material, '材质'),
    qty: quantity(p.qty),
    source: field(p.source, '受控图纸位置', 200),
    spec: field(p.spec, '尺寸与要求', 3000),
    change: field(p.change, '变更说明', 500),
  };
}
function readFile(file) {
  if (file == null) return null;
  const name = field(file.name, '文件名', 150);
  check(!/[\\/:*?"<>|]/.test(name) && typeof file.data === 'string', '文件名或内容无效');
  const bytes = Buffer.from(file.data, 'base64');
  check(
    bytes.length && bytes.length <= 8 * 1024 * 1024 && bytes.toString('base64') === file.data,
    '附件须在 8 MiB 以内',
  );
  const head = bytes.subarray(0, 32).toString('latin1');
  check(
    (/\.pdf$/i.test(name) && head.startsWith('%PDF-')) ||
      (/\.(step|stp)$/i.test(name) && head.trimStart().startsWith('ISO-10303-21;')) ||
      (/\.png$/i.test(name) && head.startsWith('\x89PNG\r\n\x1a\n')) ||
      (/\.jpe?g$/i.test(name) && head.startsWith('\xff\xd8\xff')),
    '请核对 PDF、STEP、PNG 或 JPEG 的格式与扩展名',
  );
  return { name, bytes, sha: createHash('sha256').update(bytes).digest('hex') };
}

export function openStore(path) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout=3000; PRAGMA foreign_keys=ON;');
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  check(one('PRAGMA user_version').user_version <= 1, '数据版本高于程序版本，请升级工作台');
  db.exec('BEGIN;' + schema + 'PRAGMA user_version=1; COMMIT;');

  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const value = fn();
      db.exec('COMMIT');
      return value;
    } catch (err) {
      db.exec('ROLLBACK');
      if (err instanceof InputError) throw new Problem(err.message);
      throw err;
    }
  }
  function log(user, action, customer = '', code = '', note = '') {
    run(
      'INSERT INTO events(actor,action,customer,code,note) VALUES(?,?,?,?,?)',
      user.name,
      action,
      customer,
      code,
      note,
    );
  }
  const findUser = (name) => one('SELECT name,role,customer,active FROM users WHERE name=?', name);
  function addUser(user, p, hash) {
    const name = field(p.name, '姓名', 40);
    check(hash && !findUser(name), '该账号已存在', 409);
    const initial = !one('SELECT 1 FROM users');
    if (!initial) {
      check(user, stale, 409);
      allow(user);
      check(roles.includes(p.role), '请选择员工岗位');
    }
    const customer = initial ? '' : field(p.customer, '授权客户');
    const role = initial ? '管理员' : p.role;
    run('INSERT INTO users(name,role,customer,hash) VALUES(?,?,?,?)', name, role, customer, hash);
    log(user ?? { name }, '建立账号', customer, '', name + ' · ' + role);
    return findUser(name);
  }

  function loadOrder(user, id) {
    const row = one('SELECT * FROM orders WHERE id=?', id);
    check(row, '订单不存在', 404);
    scope(user, row.customer);
    return { ...row, ...JSON.parse(row.payload), payload: undefined };
  }
  function download(user, id) {
    const row = one('SELECT orderId,name,bytes FROM files WHERE id=?', id);
    check(row, '记录不存在', 404);
    const o = loadOrder(user, row.orderId);
    allow(user, '工程', '质检');
    const r = o.revisions.at(-1);
    check(r.file?.id === id, '旧版已撤回，请使用当前受控图纸', 409);
    log(user, '下载当前附件', o.customer, o.code, r.rev);
    return row;
  }

  function state(user) {
    const admin = user.role === '管理员';
    const scoped = (table, order = '') =>
      all(
        'SELECT * FROM ' + table + (admin ? '' : ' WHERE customer=?') + order,
        ...(admin ? [] : [user.customer]),
      );
    const orders = scoped('orders', ' ORDER BY id DESC').map(({ payload, ...row }) => {
      const o = { ...row, ...JSON.parse(payload) };
      if (user.role === '质检') {
        o.quotes = [];
        delete o.actual;
      }
      return o;
    });
    return {
      user,
      orders,
      library: scoped('library', ' ORDER BY id DESC'),
      staff: admin ? all('SELECT name,role,customer,active FROM users ORDER BY rowid') : [],
      events: admin ? all('SELECT * FROM events ORDER BY id DESC LIMIT 300') : [],
    };
  }

  function editLibrary(user, action, p) {
    if (action === 'entry') {
      allow(user, '业务', '工程', '质检');
      const customer = field(p.customer, '客户');
      scope(user, customer);
      const kind = field(p.kind, '类别');
      check(['设备', '刀具', '材料', '工艺', '异常', '经验'].includes(kind), '无效类别');
      const title = field(p.title, '标题');
      run(
        'INSERT INTO library(customer,kind,title,body,author) VALUES(?,?,?,?,?)',
        customer,
        kind,
        title,
        field(p.body, '内容', 4000),
        user.name,
      );
      log(user, '提交知识', customer, '', title);
      return;
    }
    allow(user, '工程');
    const item = one('SELECT * FROM library WHERE id=?', p.id);
    check(item, '记录不存在', 404);
    scope(user, item.customer);
    if (action === 'verify') {
      independent(user, item.author);
      check(item.status === '待审核', stale, 409);
    } else check(item.status !== '已停用', stale, 409);
    const status = action === 'verify' ? '已审核' : '已停用';
    run('UPDATE library SET status=?,reviewer=? WHERE id=?', status, user.name, p.id);
    log(user, '知识' + status, item.customer, '', item.title);
  }

  function modify(user, action, p) {
    if (action === 'toggle') {
      allow(user);
      const staff = findUser(field(p.name, '账号'));
      check(staff && staff.name !== user.name && staff.active === p.active, stale, 409);
      run('UPDATE users SET active=1-active WHERE name=?', staff.name);
      log(user, staff.active ? '停用账号' : '恢复账号', staff.customer, '', staff.name);
      return;
    }
    if (['entry', 'verify', 'retire'].includes(action)) return editLibrary(user, action, p);
    const fresh = action === 'order';
    let o;
    if (fresh) {
      allow(user, '业务', '工程');
      const customer = field(p.customer, '客户'),
        code = field(p.code, '订单号', 50);
      scope(user, customer);
      check(
        !one('SELECT id FROM orders WHERE customer=? AND code=?', customer, code),
        '同一客户订单号已存在',
        409,
      );
      const id = run('INSERT INTO orders(customer,code) VALUES(?,?)', customer, code).lastInsertRowid;
      o = { id, customer, code, version: 0, revisions: [], quotes: [], checks: [] };
    } else {
      check(Number.isSafeInteger(p.id), '缺少订单号');
      o = loadOrder(user, p.id);
      check(o.version === p.version, stale, 409);
      if (action === 'print') {
        allow(user, '工程', '业务');
        const rev = o.revisions.at(-1).rev;
        check(
          o.quotes.some((q) => q.rev === rev),
          '当前图版缺少报价记录',
          409,
        );
        log(user, '生成打印草稿', o.customer, o.code, rev);
        return o.id;
      }
      check(!o.closed, '订单已归档', 409);
    }
    const { customer, code, id, version, ...data } = o;
    const stamp = { author: user.name, at: new Date().toISOString() };
    const current = data.revisions.at(-1);
    const onRev = { ...stamp, rev: current?.rev };
    const pending = data.checks.filter((x) => x.result !== '范围内' && !x.resolved);
    switch (action) {
      case 'order':
      case 'revise': {
        allow(user, '业务', '工程');
        check(!pending.length, '请先处置旧版超差记录', 409);
        const rev = { ...stamp, ...drawing(p) };
        check(!data.revisions.some((r) => r.rev === rev.rev), '图版编号重复', 409);
        const file = readFile(p.file);
        if (file) {
          const fid = run(
            'INSERT INTO files(orderId,name,bytes) VALUES(?,?,?)',
            id,
            file.name,
            file.bytes,
          ).lastInsertRowid;
          rev.file = { id: fid, name: file.name, sha: file.sha };
        }
        data.revisions.push(rev);
        log(user, fresh ? '登记订单' : '改版并撤回旧版', customer, code, rev.rev);
        break;
      }
      case 'review': {
        allow(user, '工程');
        independent(user, current.author);
        check(!current.review, '该图版已复核', 409);
        check(
          ['dimensions', 'tolerances', 'process', 'materialCheck'].every((k) => p[k] === true),
          '请完成全部复核项',
        );
        current.review = { ...stamp, note: field(p.note, '复核依据', 1000) };
        log(user, '图版复核', customer, code, current.rev);
        break;
      }
      case 'quote': {
        allow(user, '业务', '工程');
        const input = {};
        for (const k of [...Object.keys(costFields), 'tiers'])
          input[k] = field(p[k] ?? '', k, 100, k === 'tiers');
        const rows = quote(input, current.qty);
        data.quotes.push({ ...onRev, input, rows, route: field(p.route, '工艺与成本依据', 1000) });
        log(user, '保存报价草稿', customer, code, current.rev);
        break;
      }
      case 'inspect': {
        allow(user, '质检');
        check(current.review, '请先完成图版复核', 409);
        const item = {
          ...onRev,
          seq: data.checks.length + 1,
          gauge: field(p.gauge, '量具编号'),
          batch: field(p.batch, '批次号'),
          machine: field(p.machine, '机台'),
          kind: field(p.kind, '检验类别'),
          feature: field(p.feature, '特征'),
          lower: field(p.lower, '下限'),
          upper: field(p.upper, '上限'),
          measured: field(p.measured, '实测值'),
        };
        const held = pending.find((x) => x.batch === item.batch);
        check(['首件', '巡检', '复测'].includes(item.kind), '无效检验类别');
        if (item.kind === '复测') {
          check(held && p.original === held.seq, '请选择待处置的超差记录');
          independent(user, held.author);
          for (const k of ['feature', 'lower', 'upper', 'machine'])
            check(item[k] === held[k], '复测必须对应原机台、特征和限值');
          item.original = held.seq;
          item.note = field(p.note, '处置原因、依据和授权人', 1000);
          held.resolved = item.seq; // 指向下一条，复测仍超差会形成新的待处理项
        } else {
          check(!held, '本批次有超差待复测', 409);
          if (item.kind === '巡检')
            check(
              data.checks.some(
                (x) =>
                  x.rev === current.rev &&
                  x.batch === item.batch &&
                  x.machine === item.machine &&
                  x.kind === '首件',
              ),
              '该机台本批次尚未记录首件',
            );
        }
        item.result = inspect(item);
        data.checks.push(item);
        log(
          user,
          item.kind + ' · ' + item.result,
          customer,
          code,
          item.rev + ' / ' + item.batch + ' / #' + item.seq,
        );
        break;
      }
      case 'close': {
        allow(user, '工程');
        check(
          current.review &&
            !pending.length &&
            data.checks.some((x) => x.rev === current.rev && x.result === '范围内'),
          '归档前须完成图版复核、检验与超差处置',
          409,
        );
        check(
          data.quotes.some((x) => x.rev === current.rev),
          '当前图版缺少报价记录',
          409,
        );
        data.actual = scaled(p.actual, 2, '整批实际成本', 999999999);
        check(data.actual > 0, '请填写整批实际成本');
        data.closed = { ...stamp, note: field(p.note, '归档依据', 500) };
        log(user, '归档订单', customer, code, current.rev);
        break;
      }
      default:
        throw new Problem('未知操作', 404);
    }
    run('UPDATE orders SET payload=?,version=? WHERE id=?', JSON.stringify(data), version + 1, id);
    return id;
  }
  return { db, one, transaction, log, findUser, addUser, download, state, modify };
}

const schema =
  [
    'CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY,role TEXT NOT NULL, customer TEXT NOT NULL,hash TEXT NOT NULL, active INTEGER DEFAULT 1)',
    "CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY,customer TEXT NOT NULL,code TEXT NOT NULL,version INTEGER DEFAULT 0,payload TEXT DEFAULT '{}',UNIQUE(customer,code))",
    'CREATE TABLE IF NOT EXISTS files(id INTEGER PRIMARY KEY,orderId INTEGER REFERENCES orders(id),name TEXT NOT NULL,bytes BLOB NOT NULL)',
    "CREATE TABLE IF NOT EXISTS library(id INTEGER PRIMARY KEY,customer TEXT,kind TEXT,title TEXT,body TEXT,author TEXT,status TEXT DEFAULT '待审核',reviewer TEXT,at TEXT DEFAULT CURRENT_TIMESTAMP)",
    'CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,actor TEXT,action TEXT,customer TEXT,code TEXT,note TEXT,at TEXT DEFAULT CURRENT_TIMESTAMP)',
  ].join(';') + ';';
