// Builds one small 3D file with both arms (nodes "follower" and "leader") for
// the live view on the task pages. Usage: node model.mjs <SO101 folder> <out.glb>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DOMParser } from '@xmldom/xmldom';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
const [src, out] = process.argv.slice(2);
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene();
const meshes = {};
function mesh(file) {
  if (meshes[file]) return meshes[file];
  const b = readFileSync(join(src, 'assets', file)), n = b.readUInt32LE(80), pos = new Float32Array(n * 9);
  for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) pos[i * 9 + k] = b.readFloatLE(84 + i * 50 + 12 + k * 4);
  const prim = doc.createPrimitive().setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(pos).setBuffer(buf));
  return (meshes[file] = doc.createMesh(file.replace('.stl', '')).addPrimitive(prim));
}
const nums = (s) => (s || '0 0 0').trim().split(/\s+/).map(Number);
function place(node, el) {
  const [r, p, y] = nums(el?.getAttribute('rpy')).map((a) => a / 2);
  const [cr, sr, cp, sp, cy, sy] = [Math.cos(r), Math.sin(r), Math.cos(p), Math.sin(p), Math.cos(y), Math.sin(y)];
  return node.setTranslation(nums(el?.getAttribute('xyz'))).setRotation([sr * cp * cy - cr * sp * sy, cr * sp * cy + sr * cp * sy, cr * cp * sy - sr * sp * cy, cr * cp * cy + sr * sp * sy]);
}
const kids = (el, tag) => Array.from(el.childNodes).filter((n) => n.nodeName === tag);
for (const [kind, file] of [['follower', 'so101_new_calib.urdf'], ['leader', 'so101_leader_new_calib.urdf']]) {
  const robot = new DOMParser().parseFromString(readFileSync(join(src, file), 'utf8'), 'text/xml').documentElement;
  const link = {};
  for (const l of kids(robot, 'link')) {
    const name = l.getAttribute('name');
    link[name] = doc.createNode(`${kind}-${name}`);
    for (const v of kids(l, 'visual')) {
      const f = kids(kids(v, 'geometry')[0], 'mesh')[0].getAttribute('filename').split('/').pop();
      link[name].addChild(place(doc.createNode(`${kind}-${name}-${/sts3215/.test(f) ? 'motor' : f.replace('.stl', '')}`), kids(v, 'origin')[0]).setMesh(mesh(f)));
    }
  }
  for (const j of kids(robot, 'joint')) {
    const parent = link[kids(j, 'parent')[0].getAttribute('link')], child = link[kids(j, 'child')[0].getAttribute('link')];
    // fixed offset, then a node that only turns about its own z
    const turn = doc.createNode(`${kind}-turn-${j.getAttribute('name')}`).addChild(child);
    parent.addChild(place(doc.createNode(''), kids(j, 'origin')[0]).addChild(turn));
  }
  scene.addChild(doc.createNode(kind).addChild(link.base_link));
}
await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.16, error: 0.0015 }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 13 }));
let tris = 0;
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += p.getIndices().getCount() / 3;
await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).write(out, doc);
console.log('triangles', tris);
