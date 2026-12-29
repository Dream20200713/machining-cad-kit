import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { quote, inspect, quantity, compareCosts } from '../workbench/public/calculations.mjs';
import { openStore } from '../workbench/store.mjs';
import { createWorkbench } from '../workbench/server.mjs';

const prices = {
  blank: '100',
  price: '20',
  seconds: '60',
  machine: '120',
  laborSeconds: '30',
  labor: '60',
  outside: '0.30',
  tool: '0.20',
  setup: '100',
  loss: '0',
  margin: '20',
  tiers: '100, 50，100',
};
test('按批核算：材料、机时、人工、外协与刀具，按毛利率反算', () => {
  const rows = quote(prices, 100);
  assert.deepEqual(rows, [
    { qty: 50, starts: 50, cost: 35000, unit: 875, total: 43750, profit: 8750 },
    { qty: 100, starts: 100, cost: 60000, unit: 750, total: 75000, profit: 15000 },
  ]);
  assert.equal(quote({ ...prices, loss: '10', tiers: '' }, 10)[0].starts, 12);
  assert.equal(
    quote(
      { ...prices, blank: '0.1', seconds: '0', labor: '0', outside: '0', tool: '0', setup: '0', tiers: '' },
      1000,
    )[0].cost,
    200,
  );
});
test('拒绝异常数值及不合理批量', () => {
  for (const n of ['NaN', '-1', 0, '1.2', '3e4', 1000001, '']) assert.throws(() => quantity(n));
  for (const p of [
    { loss: 100 },
    { margin: 100 },
    { seconds: '1.999' },
    { tiers: '1,2,3,4,5,6,7,8,9' },
    { tool: -1 },
  ])
    assert.throws(() => quote({ ...prices, ...p }, 100));
});
test('尺寸边界和三个原首件样例', () => {
  for (const [lower, upper, measured] of [
    [5.35, 5.45, 5.43],
    [4.35, 4.45, 4.36],
    [19.9, 20.1, 20.08],
    [-0.01, 0, -0.01],
    [0, 0.01, 0.01],
  ])
    assert.equal(inspect({ lower, upper, measured }), '范围内');
  assert.equal(inspect({ lower: 0, upper: 1, measured: '1.000001' }), '超过上限');
  assert.throws(() => inspect({ lower: 1, upper: 0, measured: 0 }));
  assert.throws(() => inspect({ lower: '', upper: 0, measured: 0 }));
});
const customer = 'C1';
const order = {
  customer,
  code: 'TEST-1',
  rev: 'A',
  number: 'F1',
  part: '法兰',
  source: 'local-01',
  material: '6061',
  qty: '100',
  spec: '孔径 25',
  change: '首版',
  file: { name: 'test.pdf', data: Buffer.from('%PDF-TEST').toString('base64') },
};
const review = { dimensions: true, tolerances: true, process: true, materialCheck: true, note: 'test' };
const check = {
  kind: '首件',
  feature: '孔径',
  machine: 'A1',
  gauge: 'G1',
  batch: 'B1',
  lower: '24.99',
  upper: '25.01',
  measured: '25.02',
};

function fixture(t) {
  const s = openStore(':memory:');
  t.after(() => s.db.close());
  const admin = s.addUser(null, { name: '经理' }, 'disabled');
  const employee = (name, role, client = customer) =>
    s.addUser(admin, { name, role, customer: client }, 'disabled');
  const sales = employee('小李', '业务'),
    eng = employee('小林', '工程'),
    qc = employee('小杨', '质检'),
    other = employee('外部', '工程', 'C2');
  const get = () => s.state(admin).orders[0];
  const change = (u, a, data = {}) =>
    s.transaction(() => s.modify(u, a, { id: get()?.id, version: get()?.version, ...data }));
  change(sales, 'order', order);
  return { s, admin, sales, eng, qc, other, get, change };
}
test('客户隔离、岗位限制、审批与并发', (t) => {
  const { s, sales, eng, qc, other, change, get } = fixture(t);
  assert.equal(s.state(other).orders.length, 0);
  assert.throws(() => change(other, 'review', review), /不存在/);
  assert.throws(() => change(sales, 'review', review), /权限/);
  assert.throws(() => change(eng, 'review', { ...review, process: false }), /复核项/);
  assert.throws(() => change(qc, 'inspect', check), /图版/);
  change(eng, 'review', review);
  assert.throws(() => change(eng, 'quote', { ...prices, version: 1 }), /更新/);
  assert.throws(() => change(qc, 'quote', prices), /权限/);
  change(sales, 'quote', { ...prices, route: '示例' });
  assert.equal(s.state(qc).orders[0].quotes.length, 0);
  assert.equal(get().quotes.length, 1);
});
test('文件与图版：操作回滚、旧版撤回、旧报价不能归档新版', (t) => {
  const { s, sales, eng, admin, other, qc, change, get } = fixture(t);
  const id = get().revisions[0].file.id;
  assert.throws(() => s.download(other, id));
  assert.throws(() => s.download(sales, id));
  assert.equal(s.download(eng, id).name, 'test.pdf');
  assert.throws(() =>
    change(sales, 'order', { ...order, code: 'BAD', file: { name: 'test.exe', data: 'QQ==' } }),
  );
  assert.equal(s.state(admin).orders.length, 1);
  change(eng, 'review', review);
  change(eng, 'quote', { ...prices, route: '示例' });
  change(eng, 'revise', { ...order, rev: 'B', file: null });
  assert.throws(() => s.download(admin, id), /撤回/);
  assert.equal(get().revisions[1].review, undefined);
  assert.throws(() => change(eng, 'review', review), /另一名/);
  change(admin, 'review', review);
  change(qc, 'inspect', { ...check, measured: '25' });
  assert.throws(() => change(eng, 'close', { actual: '100', note: '---' }), /报价/);
});
test('首件超差 → 同批隔离 → 两次复测 → 归档后只读', (t) => {
  const { eng, admin, qc, change, get } = fixture(t);
  change(eng, 'review', review);
  change(eng, 'quote', { ...prices, route: '示例' });
  assert.throws(() => change(qc, 'inspect', { ...check, kind: '巡检' }), /首件/);
  change(qc, 'inspect', check);
  assert.throws(() => change(qc, 'inspect', check), /超差/);
  assert.throws(() => change(eng, 'revise', { ...order, rev: 'B' }), /超差/);
  const retest = { ...check, kind: '复测', original: 1, note: '处置单 N-01' };
  assert.throws(() => change(qc, 'inspect', retest), /另一名/);
  assert.throws(() => change(admin, 'inspect', { ...retest, upper: '25.1' }), /限值/);
  change(admin, 'inspect', retest);
  assert.throws(() => change(eng, 'close', { actual: '620', note: '完工' }), /超差/);
  change(qc, 'inspect', { ...retest, original: 2, measured: '25.01' });
  assert.deepEqual(
    get().checks.map((x) => x.resolved),
    [2, 3, undefined],
  );
  change(eng, 'close', { actual: '620', note: '完工' });
  assert.equal(get().actual, 62000);
  change(eng, 'print');
  assert.throws(() => change(qc, 'print'), /权限/);
  assert.throws(() => change(eng, 'revise', order), /归档/);
});
test('知识复核、停用、跨客户访问', (t) => {
  const { s, eng, admin, other, change } = fixture(t);
  change(eng, 'entry', { customer, kind: '设备', title: '机台 1', body: '行程待验证' });
  assert.throws(() => change(eng, 'verify', { id: 1 }), /另一名/);
  assert.throws(() => change(other, 'verify', { id: 1 }), /不存在/);
  assert.equal(s.state(other).library.length, 0);
  change(admin, 'verify', { id: 1 });
  assert.equal(s.state(eng).library[0].status, '已审核');
  change(admin, 'retire', { id: 1 });
  assert.equal(s.state(eng).library[0].status, '已停用');
});

async function launch(t, opts) {
  const { server, setupKey } = createWorkbench(opts);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const close = async () => {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
  };
  t.after(close);
  async function call(action, json, cookie = '', status = 200, from = origin) {
    const res = await fetch(origin + '/api/' + action, {
      headers: { 'Content-Type': 'application/json', origin: from, cookie },
      method: json ? 'POST' : 'GET',
      body: json ? JSON.stringify(json) : undefined,
    });
    const data = await res.json();
    assert.equal(res.status, status, JSON.stringify(data).slice(0, 150));
    return { data, cookie: res.headers.get('set-cookie')?.split(';')[0] };
  }
  return { call, setupKey, close };
}
test('HTTP：初始密钥、会话、跨站请求、停用、重启持久化', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'factory-test-'));
  const path = join(dir, 'test.sqlite');
  const { call, setupKey, close } = await launch(t, { path });
  try {
    const user = { name: '主管', password: 'test-only-password' };
    await call('setup', user, '', 403);
    const { cookie } = await call('setup', { ...user, key: setupKey });
    await call('setup', { ...user, key: setupKey }, '', 403);
    await call('order', order, '', 401);
    await call('order', order, cookie, 403, 'https://example.org');
    await call('order', order, cookie);
    const p = { ...user, name: '检验员', role: '质检', customer };
    await call('staff', p, cookie);
    const inspector = await call('login', p);
    await call('staff', p, inspector.cookie, 403);
    await call('toggle', { name: p.name, active: 1 }, cookie);
    assert.equal((await call('state', null, inspector.cookie)).data.user, undefined);
    await call('login', p, '', 401);
    await call('logout', {}, cookie);
    await call('order', order, cookie, 401);
    await close();
    const next = await launch(t, { path });
    assert.equal(next.setupKey, null);
    const restored = await next.call('login', user);
    assert.equal(restored.data.orders[0].code, order.code);
    assert(!JSON.stringify(restored.data).includes(user.password));
    await next.close();
  } finally {
    await close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test('演示模式只使用独立内存库', async (t) => {
  const { call, setupKey } = await launch(t, { demo: true });
  const { data } = await call('setup', { key: setupKey });
  assert.equal(data.demo, true);
  assert.equal(data.orders.length, 5);
});

test('复盘只取归档图版的最后一次估算，按订单等权计入', () => {
  const make = (cost) => ({
    actual: 1000,
    closed: {},
    revisions: [{ rev: 'B', qty: 1 }],
    quotes: [
      { rev: 'B', rows: [{ qty: 1, cost: 2000 }] },
      { rev: 'B', rows: [{ qty: 1, cost }] },
    ],
  });
  const result = compareCosts([make(900), make(1200), { closed: null }]);
  assert.deepEqual(
    result.rows.map((r) => r.error),
    [20, -10],
  );
  assert.equal(result.average, 15);
  assert.equal(compareCosts([]).average, null);
});
