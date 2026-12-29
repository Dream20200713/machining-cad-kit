// 只用于 --demo 的内存库，所有价格、客户、机台和记录均为虚构演示。
export function seed(store) {
  const { addUser, modify } = store;
  const customer = '示范精工';
  const admin = addUser(null, { name: '演示主管' }, 'disabled');
  const staff = (role) => addUser(admin, { name: '示例' + role, role, customer }, 'disabled');
  const sales = staff('业务'),
    engineer = staff('工程'),
    qc = staff('质检');
  const add = (code, number, part, material, qty, spec, rev = 'A') =>
    modify(sales, 'order', {
      code,
      customer,
      number,
      part,
      material,
      qty,
      spec,
      rev,
      source: '演示档案 / ' + number,
      change: '首次登记',
    });
  function act(user, action, id, props) {
    return modify(user, action, {
      ...props,
      id,
      version: store.one('SELECT version FROM orders WHERE id=?', id).version,
    });
  }
  function review(id) {
    act(engineer, 'review', id, {
      dimensions: true,
      tolerances: true,
      process: true,
      materialCheck: true,
      note: '演示复核记录，仅用于测试。',
    });
  }
  function draft(id) {
    act(sales, 'quote', id, {
      blank: '180',
      price: '26',
      machine: '90',
      seconds: '75',
      laborSeconds: '20',
      labor: '42',
      tool: '0.40',
      outside: '1.20',
      setup: '240',
      loss: '2',
      margin: '25',
      tiers: '100,500,1000',
      route: '示例成本假设，需按实际询价及工时复核。',
    });
  }
  function fai(id, measured) {
    act(qc, 'inspect', id, {
      kind: '首件',
      machine: 'VMC-02',
      batch: 'LOT-01',
      feature: '外径',
      lower: '84.95',
      upper: '85.05',
      measured,
      gauge: 'M-009',
    });
  }
  const old = add('MO-1021', 'FL-025', '定位法兰', '6061-T6', 500, '历史订单，仅作成本对照。');
  review(old);
  draft(old);
  fai(old, '85.02');
  act(engineer, 'close', old, { actual: '5120', note: '历史演示批次' });
  add(
    'MO-1022',
    'BR-004',
    'L 型安装支架',
    '6061-T6',
    80,
    '4 × Ø4.5 直通孔。\n沉头形式、角度及深度待客户确认，暂缓复核。',
  );
  const held = add(
    'MO-1023',
    'FL-032',
    '连接法兰',
    '6061-T6',
    200,
    '外径 Ø85 ±0.05 mm，其他特征另见受控图纸。',
  );
  review(held);
  draft(held);
  fai(held, '85.08');
  add(
    'MO-1024',
    'SOS-M3-20',
    '压铆螺母柱',
    'SUS304',
    1000,
    '六角对边和毛坯余量待确认。\n底孔模型未建螺纹牙型。',
  );
  const id = add(
    'MO-1025',
    'FL-025',
    '定位法兰',
    '6061-T6',
    300,
    '外径 Ø85 mm，中心通孔 Ø25 mm，止口 Ø44 mm。\n4 × Ø6.6 均布于 Ø65 分度圆，板厚 10 mm。\n尺寸判定和表面处理以受控图纸为准。',
    'B',
  );
  review(id);
  draft(id);
  for (const [kind, title, body] of [
    [
      '设备',
      'VMC-02 · 立式加工中心',
      '示例机台档案。控制系统、有效行程、夹具及能力验证记录由设备负责人维护。',
    ],
    ['工艺', 'FL-025 法兰复核要点', '对照受控图纸检查止口方向、通孔与孔距。附上剖面和回读记录。'],
    ['异常', '外径超差复核', '保留原记录，登记批次及量具编号，交质量负责人评估影响范围。'],
  ]) {
    modify(engineer, 'entry', { customer, kind, title, body });
    modify(admin, 'verify', { id: store.one('SELECT max(id) AS id FROM library').id });
  }
  return admin;
}
