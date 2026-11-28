/* ============================================================
   KNIGHT RIG — the supplied knight.glb has no skeleton and no
   animation, so this builds a simple humanoid human-scale rig,
   auto-skins the mesh to it, and poses him seated by a campfire.

   Skinning strategy:
   • plates (Metal) get a hard weight for the nearest bone segment,
     blending only within a few centimetres of a joint, so armour
     never rubber-stretches across a limb;
   • chainmail and leather blend normally.
   Max 4 influences per vertex, as requested.
   ============================================================ */

import * as THREE from "three";

export const KNIGHT_HEIGHT = 1.78;

function toFloatGeometry(src) {
  // quantized (int16/normalized) attributes truncate on write, so rebuild as float
  const g = new THREE.BufferGeometry();
  for (const name in src.attributes) {
    const a = src.attributes[name];
    const item = a.itemSize;
    const arr = new Float32Array(a.count * item);
    for (let i = 0; i < a.count; i++) {
      arr[i * item] = a.getX(i);
      if (item > 1) arr[i * item + 1] = a.getY(i);
      if (item > 2) arr[i * item + 2] = a.getZ(i);
      if (item > 3) arr[i * item + 3] = a.getW(i);
    }
    g.setAttribute(name, new THREE.Float32BufferAttribute(arr, item));
  }
  if (src.index) g.setIndex(src.index.clone());
  return g;
}

const _ab = new THREE.Vector3();
const _tmp = new THREE.Vector3();
function segDist(p, a, b) {
  _ab.copy(b).sub(a);
  const t = Math.max(0, Math.min(1, _tmp.copy(p).sub(a).dot(_ab) / Math.max(1e-6, _ab.lengthSq())));
  _tmp.copy(a).addScaledVector(_ab, t);
  return _tmp.distanceTo(p);
}

// split a geometry into mesh islands (separate armour pieces)
function islands(geo) {
  const pos = geo.attributes.position;
  const n = pos.count;
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (a) => {
    while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; }
    return a;
  };
  const union = (a, b) => {
    a = find(a); b = find(b);
    if (a !== b) parent[b] = a;
  };
  const idx = geo.index;
  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2);
      union(a, b); union(b, c);
    }
  } else {
    for (let i = 0; i + 2 < n; i += 3) { union(i, i + 1); union(i + 1, i + 2); }
  }
  const map = new Map();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    let g = map.get(r);
    if (!g) { g = []; map.set(r, g); }
    g.push(i);
  }
  return [...map.values()];
}

const R = (d) => (d * Math.PI) / 180;

export function buildSeatedKnight(source, opts = {}) {
  const envMap = opts.envMap || null;
  const shadows = opts.shadows !== false;

  /* ---- bake every part into one common space ---- */
  source.updateMatrixWorld(true);
  const parts = [];
  source.traverse((o) => {
    if (!o.isMesh) return;
    const geo = toFloatGeometry(o.geometry);
    geo.applyMatrix4(o.matrixWorld);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    parts.push({ geo, mat: o.material, name: o.parent?.name || o.name || "part" });
  });
  if (!parts.length) throw new Error("knight has no meshes");

  const box = new THREE.Box3();
  parts.forEach((p) => { p.geo.computeBoundingBox(); box.union(p.geo.boundingBox); });
  const size = new THREE.Vector3();
  box.getSize(size);
  if (!Number.isFinite(size.y) || size.y <= 1e-4) throw new Error("knight has empty bounds");

  const norm = new THREE.Matrix4()
    .makeScale(KNIGHT_HEIGHT / size.y, KNIGHT_HEIGHT / size.y, KNIGHT_HEIGHT / size.y)
    .multiply(new THREE.Matrix4().makeTranslation(
      -(box.min.x + box.max.x) / 2,
      -box.min.y,
      -(box.min.z + box.max.z) / 2
    ));
  parts.forEach((p) => { p.geo.applyMatrix4(norm); p.geo.computeBoundingBox(); });

  /* ---- joints, measured from the mesh ---- */
  const H = KNIGHT_HEIGHT;
  const byName = (n) => parts.find((p) => p.name === n);
  const helmBox = byName("Helmet_low")?.geo.boundingBox || new THREE.Box3(
    new THREE.Vector3(-0.12, 1.46, -0.1), new THREE.Vector3(0.12, 1.78, 0.1)
  );
  const shoulderBox = byName("LeftShoulder_low")?.geo.boundingBox;
  const torsoBox = byName("PlateTourso_low")?.geo.boundingBox;
  const shoulderY = Math.min(
    shoulderBox ? shoulderBox.max.y : H * 0.86,
    torsoBox ? torsoBox.max.y : H * 0.82
  );
  const sx = shoulderBox ? Math.abs(shoulderBox.getCenter(new THREE.Vector3()).x) : H * 0.13;
  const hipY = 0.52 * H;

  const JW = {
    hips: new THREE.Vector3(0, hipY, 0),
    spine: new THREE.Vector3(0, 0.60 * H, 0),
    chest: new THREE.Vector3(0, 0.70 * H, 0),
    neck: new THREE.Vector3(0, shoulderY - 0.02, 0),
    head: new THREE.Vector3(0, helmBox.min.y, 0),
    shoulderL: new THREE.Vector3(sx * 0.82, shoulderY + 0.01, 0),
    armL: new THREE.Vector3(sx, shoulderY - 0.045, 0),
    foreL: new THREE.Vector3(sx * 1.02, 0.60 * H, 0),
    handL: new THREE.Vector3(sx * 0.98, 0.455 * H, 0.015),
    hipL: new THREE.Vector3(0.062 * H, hipY - 0.02, 0),
    kneeL: new THREE.Vector3(0.066 * H, 0.285 * H, 0.015),
    ankleL: new THREE.Vector3(0.066 * H, 0.045 * H, 0.03)
  };
  const mirror = (v) => new THREE.Vector3(-v.x, v.y, v.z);

  const SPEC = [
    ["hips", JW.hips, null],
    ["spine", JW.spine, "hips"],
    ["chest", JW.chest, "spine"],
    ["neck", JW.neck, "chest"],
    ["head", JW.head, "neck"],
    ["shoulderL", JW.shoulderL, "chest"],
    ["armL", JW.armL, "shoulderL"],
    ["foreL", JW.foreL, "armL"],
    ["handL", JW.handL, "foreL"],
    ["shoulderR", mirror(JW.shoulderL), "chest"],
    ["armR", mirror(JW.armL), "shoulderR"],
    ["foreR", mirror(JW.foreL), "armR"],
    ["handR", mirror(JW.handL), "foreR"],
    ["legL", JW.hipL, "hips"],
    ["shinL", JW.kneeL, "legL"],
    ["footL", JW.ankleL, "shinL"],
    ["legR", mirror(JW.hipL), "hips"],
    ["shinR", mirror(JW.kneeL), "legR"],
    ["footR", mirror(JW.ankleL), "shinR"]
  ];

  const byBone = {};
  const bones = [];
  for (const [name, pos, parent] of SPEC) {
    const b = new THREE.Bone();
    b.name = name;
    b.position.copy(pos);
    if (parent) b.position.sub(byBone[parent].world);
    if (parent) byBone[parent].bone.add(b);
    byBone[name] = { bone: b, world: pos.clone() };
    bones.push(b);
  }
  const B = {};
  for (const name in byBone) B[name] = byBone[name].bone;

  const boneIndex = new Map(bones.map((b, i) => [b.name, i]));

  const segs = [];
  for (const [name, , parent] of SPEC) {
    if (parent) segs.push({ name, a: byBone[parent].world, b: byBone[name].world });
  }
  segs.push({ name: "head", a: JW.head, b: new THREE.Vector3(0, H, 0) });
  segs.push({ name: "handL", a: JW.handL, b: JW.handL.clone().add(new THREE.Vector3(0, -0.17, 0.03)) });
  segs.push({ name: "handR", a: mirror(JW.handL), b: mirror(JW.handL).add(new THREE.Vector3(0, -0.17, 0.03)) });
  segs.push({ name: "footL", a: JW.ankleL, b: JW.ankleL.clone().add(new THREE.Vector3(0, -0.03, 0.20)) });
  segs.push({ name: "footR", a: mirror(JW.ankleL), b: mirror(JW.ankleL).add(new THREE.Vector3(0, -0.03, 0.20)) });

  /* ---- skeleton + skinning ---- */
  const group = new THREE.Group();
  group.add(B.hips);
  group.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);

  // Every plate is bound 100% to one bone. Weights only blend inside a narrow
  // band (~5% of the limb length) centred on a joint, so nothing stretches.
  const JOINTS = [];
  for (let i = 0; i < SPEC.length; i++) {
    const [name, pos, parent] = SPEC[i];
    if (!parent) continue;
    const limbLen = byBone[parent].world.distanceTo(pos);
    const kid = SPEC.find(([n, , p]) => p === name);
    const segLen = kid ? pos.distanceTo(kid[1]) : limbLen;
    JOINTS.push({
      pos: pos.clone(),
      dir: pos.clone().sub(byBone[parent].world).normalize(),
      parent: boneIndex.get(parent),
      child: boneIndex.get(name),
      band: Math.max(0.012, 0.05 * ((limbLen + segLen) / 2))
    });
  }

  // Chainmail and leather are soft; every plate piece is rigid.
  const SOFT = /chainmail|leather|skinface/i;
  const nearestBone = (v) => {
    let best = 0;
    let bestD = Infinity;
    for (const sg of segs) {
      const d = segDist(v, sg.a, sg.b);
      const bi = boneIndex.get(sg.name);
      if (d < bestD) { bestD = d; best = bi; }
    }
    return best;
  };

  const meshes = [];
  for (const p of parts) {
    const geo = p.geo;
    const pos = geo.attributes.position;
    const n = pos.count;
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);
    const v = new THREE.Vector3();
    const matName = (Array.isArray(p.mat) ? p.mat[0] : p.mat)?.name || "";
    const soft = SOFT.test(`${p.name} ${matName}`);

    // Each separate plate is bound 100% to one bone — the bone most of its own
    // vertices are closest to — so a plate can never be torn between two bones.
    const islandBone = new Int32Array(n).fill(-1);
    if (!soft) {
      for (const list of islands(geo)) {
        const votes = new Map();
        for (const i of list) {
          v.fromBufferAttribute(pos, i);
          const b = nearestBone(v);
          votes.set(b, (votes.get(b) || 0) + 1);
        }
        let bone = 0;
        let count = -1;
        votes.forEach((c, b) => { if (c > count) { count = c; bone = b; } });
        for (const i of list) islandBone[i] = bone;
      }
    }

    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, i);
      const best = soft ? nearestBone(v) : islandBone[i];

      // narrow blend band at the joint this bone shares with its neighbour,
      // only for the soft parts that actually crease there
      let blend = null;
      if (soft) {
        for (const j of JOINTS) {
          if (j.child !== best && j.parent !== best) continue;
          const along = v.clone().sub(j.pos).dot(j.dir);
          if (Math.abs(along) < j.band) { blend = { j, t: (along + j.band) / (2 * j.band) }; }
          break;
        }
      }

      if (blend) {
        const t = Math.min(1, Math.max(0, blend.t));
        const smooth = t * t * (3 - 2 * t);
        si[i * 4] = blend.j.parent;
        si[i * 4 + 1] = blend.j.child;
        sw[i * 4] = 1 - smooth;
        sw[i * 4 + 1] = smooth;
      } else {
        si[i * 4] = best;
        sw[i * 4] = 1;
      }
    }

    geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));

    const mats = Array.isArray(p.mat) ? p.mat : [p.mat];
    const tuned = mats.map((m) => {
      const c = m.clone();
      c.side = THREE.FrontSide;               // no double-sided lighting seam
      c.metalness = Math.min(c.metalness ?? 1, 0.78);
      if (envMap) { c.envMap = envMap; c.envMapIntensity = 0.6; }
      c.needsUpdate = true;
      return c;
    });

    const mesh = new THREE.SkinnedMesh(geo, Array.isArray(p.mat) ? tuned : tuned[0]);
    mesh.castShadow = shadows;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    group.add(mesh);
    mesh.updateMatrixWorld(true);
    mesh.bind(skeleton);
    meshes.push(mesh);
  }

  /* ---- seated pose (facing +Z, feet and hips on y = 0) ---- */
  B.hips.position.set(0, 0.19, 0);
  B.hips.rotation.set(R(-6), 0, 0);
  B.spine.rotation.set(R(12), 0, 0);
  B.chest.rotation.set(R(3), 0, 0);
  B.neck.rotation.set(R(-4), 0, 0);
  B.head.rotation.set(R(20), 0, 0);
  B.shoulderL.rotation.z = R(-1.5);
  B.shoulderR.rotation.z = R(1.5);

  // near leg (+x, camera side): knee raised, shin vertical, foot flat
  B.legL.rotation.x = R(-139);
  B.shinL.rotation.x = R(139);
  B.footL.rotation.x = R(0);

  // far leg (-x): stretched toward the fire, boot sole flat on the ash
  B.legR.rotation.x = R(-88);
  B.shinR.rotation.x = R(10);
  B.footR.rotation.x = R(78);

  group.updateMatrixWorld(true);

  const L1 = JW.armL.distanceTo(JW.foreL);
  const L2 = JW.foreL.distanceTo(JW.handL);

  const aimBone = (bone, dirWorld) => {
    bone.parent.updateMatrixWorld(true);
    const pq = new THREE.Quaternion();
    bone.parent.getWorldQuaternion(pq);
    const desired = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, -1, 0),
      dirWorld.clone().normalize()
    );
    bone.quaternion.copy(pq.invert().multiply(desired));
  };

  const ik2 = (shoulder, target, l1, l2, pole) => {
    const d = target.clone().sub(shoulder);
    let dist = d.length();
    dist = Math.max(0.001, Math.min(dist, (l1 + l2) * 0.999));
    const dir = d.clone().normalize();
    const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const perp = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
    return shoulder.clone().addScaledVector(dir, a).addScaledVector(perp, h);
  };

  const world = (b) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);
  const kneeNear = world(B.shinL);
  const kneeFar = world(B.shinR);

  // near arm: forearm resting across the raised knee
  const shNear = world(B.armL);
  const tNear = kneeNear.clone().add(new THREE.Vector3(0.035, 0.05, 0.21));
  const eNear = ik2(shNear, tNear, L1, L2, new THREE.Vector3(0.25, -1, 0.35));
  aimBone(B.armL, eNear.clone().sub(shNear));
  group.updateMatrixWorld(true);
  aimBone(B.foreL, tNear.clone().sub(world(B.foreL)));
  B.handL.rotation.set(R(-16), 0, 0);   // loose, hanging over the knee

  // far arm: hand resting near the far knee
  const shFar = world(B.armR);
  const tFar = kneeFar.clone().add(new THREE.Vector3(-0.05, 0.03, 0.06));
  const eFar = ik2(shFar, tFar, L1, L2, new THREE.Vector3(-0.2, -1, 0.25));
  aimBone(B.armR, eFar.clone().sub(shFar));
  group.updateMatrixWorld(true);
  aimBone(B.foreR, tFar.clone().sub(world(B.foreR)));
  B.handR.rotation.set(0, 0, 0);

  group.updateMatrixWorld(true);

  const chestBaseX = B.chest.rotation.x;
  const shoulderBaseZ = [B.shoulderL.rotation.z, B.shoulderR.rotation.z];

  return {
    group,
    meshes,
    bones,
    skeleton,
    B,
    metrics(camp) {
      const box = new THREE.Box3();
      const v = new THREE.Vector3();
      if (camp) camp.updateMatrixWorld(true);
      for (const b of bones) {
        b.getWorldPosition(v);
        if (camp) camp.worldToLocal(v);
        box.expandByPoint(v);
      }
      box.expandByScalar(0.17);   // plate thickness around the joints
      box.max.y += 0.16;          // helmet shell above the head joint
      box.min.y = 0;
      return box;
    },
    breathe(t) {
      // slow chest/shoulder rise — bones exist, so the breathing is real
      const s = Math.sin(t * 1.15) * 0.5 + 0.5;
      B.chest.rotation.x = chestBaseX - s * 0.022;
      B.shoulderL.rotation.z = shoulderBaseZ[0] - s * 0.03;
      B.shoulderR.rotation.z = shoulderBaseZ[1] + s * 0.03;
    },
    dispose() {
      skeleton.dispose();
      for (const m of meshes) {
        m.geometry.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => {
          if (!mat) return;
          for (const k in mat) {
            const val = mat[k];
            if (val && val.isTexture) val.dispose();
          }
          mat.dispose();
        });
      }
    }
  };
}
