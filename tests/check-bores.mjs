// Regression test for the three bundled examples. Run after install.ps1:
// node tests/check-bores.mjs
// Samples the exported STL only. This does not certify STEP, CAM, thread,
// countersink, tolerances, material, workholding, or machine safety.
import { readFile } from 'node:fs/promises';
import { loadSculta } from '../tools/node_modules/sculta-3d/lib/index.mjs';

const cases = [
  ['01-rivet-standoff-m3/sos_m3_20', 1, [[2, 0, 0, 1.25]]],
  [
    '02-flange-adapter/flange_dn25',
    5,
    [
      [2, 0, 0, 12.5],
      [2, 32.5, 0, 3.3],
      [2, -32.5, 0, 3.3],
      [2, 0, 32.5, 3.3],
      [2, 0, -32.5, 3.3],
    ],
  ],
  // M4 specification is ambiguous. Only test the four straight bores here.
  [
    '03-cnc-bracket/l_bracket_m4',
    4,
    [
      [2, 42, 10, 2.25],
      [2, 42, -10, 2.25],
      [0, 10, 36, 2.25],
      [0, -10, 36, 2.25],
    ],
  ],
];

// For axis Z use (X,Y), for axis X use (Y,Z). A projected triangle
// containing the sample point means that a line through the hole hits a face.
function intersections(bytes, axis, x, y) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = v.getUint32(80, true);
  if (!n || v.byteLength !== 84 + n * 50) throw new Error('Expected binary STL');
  const hits = new Set();
  for (let i = 0; i < n; i++) {
    const at = (j, k) => v.getFloat32(96 + i * 50 + j * 12 + ((axis + k) % 3) * 4, true);
    const ax = at(0, 1),
      ay = at(0, 2);
    const bx = at(1, 1) - ax,
      by = at(1, 2) - ay;
    const cx = at(2, 1) - ax,
      cy = at(2, 2) - ay;
    const det = bx * cy - by * cx;
    if (Math.abs(det) < 1e-12) continue;
    const u = ((x - ax) * cy - (y - ay) * cx) / det;
    const w = ((y - ay) * bx - (x - ax) * by) / det;
    if (u >= -1e-8 && w >= -1e-8 && u + w <= 1 + 1e-8) {
      hits.add(Number(((1 - u - w) * at(0, 0) + u * at(1, 0) + w * at(2, 0)).toFixed(6)));
    }
  }
  return Array.from(hits).sort((a, b) => a - b);
}

const engine = await loadSculta();
for (const [name, expectedGenus, holes] of cases) {
  const session = engine.createSession();
  try {
    const source = await readFile(new URL('../templates/' + name + '.sculta', import.meta.url), 'utf8');
    const obs = session.eval(source, { strict: true, unit: 'mm' });
    if (!obs.ok) throw new Error(obs.error || obs.text);
    const part = obs.parts[name.split('/').pop()];
    const issues = [];
    if (
      part.components !== 1 ||
      !part.watertight ||
      part.boundary_edges !== 0 ||
      part.non_manifold_edges !== 0 ||
      part.non_manifold_verts !== 0
    )
      issues.push('invalid solid topology');
    if (part.genus !== expectedGenus) issues.push('genus ' + part.genus + ', expected ' + expectedGenus);
    if (!session.lint({ profile: 'mechanical' }).clean) issues.push('mechanical lint findings');
    const bytes = session.exportBytes('stl');
    // Protect against a missing feature or an oversized hole also passing every clearance ray.
    // This is a coarse geometry bound for these sample models, not a dimensional tolerance.
    for (const [axis, x, y, r] of holes) {
      // One centre line plus eight samples at 95% nominal radius.
      for (let i = -1; i < 8; i++) {
        const a = 0.137 + (i * Math.PI) / 4;
        const d = i < 0 ? 0 : r * 0.95;
        const hits = intersections(bytes, axis, x + d * Math.cos(a), y + d * Math.sin(a));
        if (hits.length) {
          issues.push(
            'blocked ' +
              'XYZ'[axis] +
              ' bore at (' +
              x +
              ',' +
              y +
              '), sample ' +
              (i + 1) +
              ', intersections (mm) ' +
              hits.join(', '),
          );
          break;
        }
        if (
          i >= 0 &&
          !intersections(bytes, axis, x + r * 1.05 * Math.cos(a), y + r * 1.05 * Math.sin(a)).length
        ) {
          issues.push('no surrounding wall at (' + x + ',' + y + '), sample ' + i);
          break;
        }
      }
    }
    if (issues.length) throw new Error(issues.join(' | '));
    console.log('PASS', name, holes.length, 'bores, clearance and wall samples only');
  } catch (err) {
    console.error('FAIL', name, err.message);
    process.exitCode = 1;
  } finally {
    session.free();
  }
}
