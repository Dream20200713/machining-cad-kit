// 工程量用十进制字符串输入，金额输出为整数分。浏览器预览和服务端保存共用。
export class InputError extends Error {}

export function scaled(value, digits, label, max = 1_000_000, signed = false) {
  const s = String(value).trim();
  const m = /^(-?)(\d{1,10})(?:\.(\d+))?$/.exec(s);
  if (!m || (!signed && m[1]) || (m[3]?.length ?? 0) > digits)
    throw new InputError(label + '格式不正确，最多 ' + digits + ' 位小数');
  const n = Number(m[2] + (m[3] ?? '').padEnd(digits, '0'));
  if (!Number.isSafeInteger(n) || n > max * 10 ** digits) throw new InputError(label + '超出范围');
  return m[1] ? -n : n;
}

export function quantity(value) {
  const n = scaled(value, 0, '数量');
  if (!n) throw new InputError('数量须为正整数');
  return n;
}

export function inspect({ lower, upper, measured }) {
  const [lo, hi, v] = [lower, upper, measured].map((x) => scaled(x, 6, '尺寸', 1_000_000, true));
  if (lo > hi) throw new InputError('下限不能大于上限');
  return v < lo ? '低于下限' : v > hi ? '超过上限' : '范围内';
}

export const costFields = {
  blank: '毛坯重 (g/件)',
  price: '材料 (元/kg)',
  seconds: '机时 (秒/件)',
  machine: '机时费 (元/h)',
  laborSeconds: '人工 (秒/件)',
  labor: '人工费 (元/h)',
  tool: '刀具 (元/件)',
  outside: '外协 (元/件)',
  setup: '调机费 (元/批)',
  loss: '报废率 (%)',
  margin: '目标毛利率 (%)',
};

export function quote(input, count) {
  const v = {};
  for (const [k, label] of Object.entries(costFields)) {
    const digits = k === 'blank' ? 3 : 2;
    const max = ['loss', 'margin'].includes(k) ? 99.99 : 1_000_000;
    v[k] = BigInt(scaled(input[k], digits, label, max));
  }
  const tiers = String(input.tiers || '').trim();
  const counts = new Set([quantity(count)]);
  if (tiers) for (const t of tiers.split(/[，,\s]+/)) counts.add(quantity(t));
  if (counts.size > 8) throw new InputError('含订单数最多 8 档');
  const ceil = (a, b) => (a + b - 1n) / b;
  const safe = (n) => {
    if (n > 999_999_999_999_99n) throw new InputError('金额过大，请核对单位');
    return Number(n);
  };
  // 通分到 1/9,000,000 分，避免先取整使微小零件的材料费消失。
  const base = 9_000_000n;
  const per =
    v.blank * v.price * 9n +
    (v.seconds * v.machine + v.laborSeconds * v.labor) * 25n +
    (v.tool + v.outside) * base;
  if (!per && !v.setup) throw new InputError('请填写实际成本');
  return [...counts]
    .sort((a, b) => a - b)
    .map((qty) => {
      const n = BigInt(qty);
      const starts = ceil(n * 10000n, 10000n - v.loss);
      const cost = ceil(per * starts, base) + v.setup;
      const unit = ceil(cost * 10000n, n * (10000n - v.margin));
      return {
        qty,
        starts: Number(starts),
        cost: safe(cost),
        unit: safe(unit),
        total: safe(unit * n),
        profit: safe(unit * n - cost),
      };
    });
}

export function compareCosts(orders) {
  const rows = orders
    .filter((o) => o.closed && o.actual > 0)
    .map((o) => {
      const r = o.revisions.at(-1);
      const draft = o.quotes.findLast((q) => q.rev === r.rev);
      const { cost } = draft.rows.find((row) => row.qty === r.qty);
      return {
        id: o.id,
        customer: o.customer,
        code: o.code,
        rev: r.rev,
        part: r.part,
        qty: r.qty,
        cost,
        actual: o.actual,
        error: ((cost - o.actual) / o.actual) * 100,
      };
    });
  rows.sort((a, b) => Math.abs(b.error) - Math.abs(a.error));
  const average = rows.length ? rows.reduce((s, x) => s + Math.abs(x.error), 0) / rows.length : null;
  return { rows, average };
}
