import React, { useEffect, useRef, useState } from 'react';
import * as T from 'three';
import { DispatchScene } from './DispatchScene.jsx';
import { canvasStage } from './canvasStage.js';

const V = (x, y, z) => new T.Vector3(x, y, z);

export const CINEMA_SHOTS = {
  Intro: { p: [-9.8, 3.6, 13.8], t: [-0.25, 0.72, -0.25], tau: 520, n: '00', name: 'Winter campus' },
  Overview: { p: [9.4, 6.2, 11.4], t: [-0.15, 0.35, -0.1], tau: 340, n: '01', name: 'Relief network' },
  Pickups: { p: [-6.9, 3.55, 6.8], t: [-3.1, 0.75, -0.15], tau: 310, n: '02', name: 'Campus gate & hall' },
  'Claim Test': { p: [-0.05, 5.1, 7.6], t: [-0.12, 0.42, 0.55], tau: 290, n: '03', name: 'Pickup canopy' },
  Activity: { p: [7.6, 3.8, 4.9], t: [2.85, 0.65, -1.15], tau: 320, n: '04', name: 'Shelter handoff' },
  Planning: { p: [-1.4, 12.2, 8.6], t: [-0.35, 0.25, 0.1], tau: 330, n: '05', name: 'Spatial route desk' },
  Analytics: { p: [6.8, 10.6, -7.2], t: [0.35, 0.3, -0.15], tau: 360, n: '06', name: 'Corridor & replay' },
};

const FOCUS_POINTS = {
  campus: { p: [-3.25, 0.14, -0.45], cam: [-6.9, 3.8, 7.2], r: 1.55 },
  gate: { p: [-4.55, 0.14, 1.55], cam: [-7.8, 3.0, 6.6], r: 1.0 },
  canopy: { p: [-0.12, 0.14, 0.58], cam: [-0.05, 4.9, 7.2], r: 1.15 },
  extra: { p: [1.35, 0.14, 1.1], cam: [2.2, 8.2, 7.4], r: 1.4 },
  shelter: { p: [3.12, 0.14, -1.62], cam: [7.4, 3.9, 4.7], r: 1.45 },
};

function buildWorld() {
  const scene = new T.Scene();
  scene.background = new T.Color('#c8dad5');
  scene.fog = new T.FogExp2('#c8dad5', 0.024);

  // Soft winter twilight + warm hearth illumination
  scene.add(new T.HemisphereLight(0xdaf0f7, 0x5c6e63, 1.85));
  const sun = new T.DirectionalLight(0xffe7c2, 2.35);
  sun.position.set(-8, 11.5, 9);
  scene.add(sun);
  const rim = new T.DirectionalLight(0x9bc7da, 1.15);
  rim.position.set(7, 5.5, -8);
  scene.add(rim);

  const canopyLight = new T.PointLight(0xffcb78, 2.2, 5.8, 1.6);
  canopyLight.position.set(-0.12, 1.38, 0.58);
  scene.add(canopyLight);

  const shelterLight = new T.PointLight(0xffb964, 2.4, 6.5, 1.5);
  shelterLight.position.set(2.9, 1.15, -0.8);
  scene.add(shelterLight);

  const gateLight = new T.PointLight(0xffcf87, 1.4, 4.5, 1.6);
  gateLight.position.set(-4.55, 1.28, 1.55);
  scene.add(gateLight);

  const mat = (color, roughness = 0.78, metalness = 0) =>
    new T.MeshStandardMaterial({ color, roughness, metalness });

  const snow = mat('#edf3ec', 0.88);
  const slate = mat('#4b625a', 0.86);
  const deepSlate = mat('#2f443e', 0.9);
  const ice = mat('#b6ccc3', 0.65);
  const wood = mat('#aa7856', 0.82);
  const darkWood = mat('#64412e', 0.86);
  const coal = mat('#263a35', 0.84);
  const sandstone = mat('#d6b489', 0.8);
  const campusWall = mat('#688d82', 0.8);
  const shelterWall = mat('#b88b63', 0.78);
  const rope = mat('#e5d5ab', 0.85);
  const windowMat = new T.MeshStandardMaterial({
    color: '#ffe0a3',
    emissive: '#c87e2d',
    emissiveIntensity: 0.72,
    roughness: 0.25,
  });

  function mesh(g, m, x, y, z, parent = scene) {
    const o = new T.Mesh(g, m);
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  }
  const box = (w, h, d, m, x, y, z, parent) =>
    mesh(new T.BoxGeometry(w, h, d), m, x, y, z, parent);
  const cylinder = (rt, rb, h, num, m, x, y, z, parent) =>
    mesh(new T.CylinderGeometry(rt, rb, h, num), m, x, y, z, parent);

  // Soft contact shadow decal (cheap & clean on laptops)
  const sc = document.createElement('canvas');
  sc.width = sc.height = 64;
  const sctx = sc.getContext('2d');
  const grad = sctx.createRadialGradient(32, 32, 1, 32, 32, 31);
  grad.addColorStop(0, 'rgba(28, 45, 40, 0.45)');
  grad.addColorStop(0.55, 'rgba(46, 68, 60, 0.22)');
  grad.addColorStop(1, 'rgba(46, 68, 60, 0)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 64, 64);
  const blobTex = new T.CanvasTexture(sc);
  const shadowMat = new T.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false });
  function contactShadow(x, z, w, h, y = 0.03) {
    const p = mesh(new T.PlaneGeometry(w, h), shadowMat, x, y, z);
    p.rotation.x = -Math.PI / 2;
    return p;
  }

  function polygon(points, height, material, y) {
    const shape = new T.Shape();
    points.forEach(([x, z], i) => (i ? shape.lineTo(x, -z) : shape.moveTo(x, -z)));
    shape.closePath();
    const geo = new T.ExtrudeGeometry(shape, {
      depth: height,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.14,
      bevelSegments: 2,
      steps: 1,
    });
    const o = mesh(geo, material, 0, y, 0);
    o.rotation.x = -Math.PI / 2;
    return o;
  }

  // Distant winter horizon & subtle pale moon (original cold-slate aesthetic)
  const ground = mesh(new T.PlaneGeometry(260, 260), mat('#c8dad5', 0.98), 0, -1.25, 0);
  ground.rotation.x = -Math.PI / 2;
  contactShadow(0.3, 0.2, 18.2, 12.6, -1.21);

  const moon = mesh(
    new T.SphereGeometry(2.15, 24, 18),
    new T.MeshBasicMaterial({ color: '#f5f2e6', fog: false }),
    10.5,
    8.2,
    -18
  );
  moon.userData.layer = 0;

  // Distant low mountain ridges for depth on wide shots
  [
    [-11, -14, 7.5, 4.2, '#9db4ae'],
    [-2, -16, 10.5, 5.4, '#8fa8a1'],
    [9, -15, 8.8, 4.6, '#9cb2ac'],
    [-16, -7, 6.2, 3.2, '#a8bdb7'],
  ].forEach(([x, z, r, h, col]) => {
    const peak = cylinder(0, r, h, 7, mat(col, 0.96), x, h * 0.34 - 1.25, z);
    peak.userData.layer = 0;
    const cap = cylinder(0, r * 0.48, h * 0.45, 7, snow, x, h * 0.56 - 1.25, z);
    cap.userData.layer = 0;
  });

  // Main campus island footprint
  const footprint = [
    [-5.8, -2.9], [-3.2, -4.1], [0.6, -3.9], [5.2, -3.4], [6.1, -0.7],
    [5.5, 3.1], [2.2, 3.9], [-2.9, 3.8], [-5.9, 2.5], [-6.2, 0.1],
  ];
  polygon(footprint, 0.58, deepSlate, -0.76).userData.layer = 0;
  polygon(footprint, 0.2, ice, -0.2).userData.layer = 1;
  polygon(footprint.map(([x, z]) => [x * 0.985, z * 0.985]), 0.09, snow, -0.07).userData.layer = 2;

  function strip(curve, width, material, y) {
    const pts = curve.getPoints(96);
    const pos = [];
    const idx = [];
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const n = Math.hypot(dx, dz) || 1;
      pos.push(p.x - (dz / n) * width * 0.5, y, p.z + (dx / n) * width * 0.5);
      pos.push(p.x + (dz / n) * width * 0.5, y, p.z - (dx / n) * width * 0.5);
      if (i > 0) {
        const k = i * 2;
        idx.push(k - 2, k, k - 1, k - 1, k, k + 1);
      }
    });
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const o = new T.Mesh(g, material);
    scene.add(o);
    return o;
  }

  const makeCurve = (arr) => new T.CatmullRomCurve3(arr.map(([x, z]) => V(x, 0.11, z)));
  const road = makeCurve([[-5.1, 1.85], [-3.8, 1.4], [-2.5, 0.78], [-0.35, 0.55], [1.3, 0.35], [2.75, -0.35], [3.4, -1.12]]);
  strip(road, 0.92, mat('#869d92', 0.94), 0.08).userData.layer = 3;
  strip(road, 0.72, new T.MeshBasicMaterial({ color: '#b4c5bc', side: T.DoubleSide }), 0.088).userData.layer = 4;
  for (let i = 1; i < 24; i += 2) {
    const p = road.getPointAt(i / 24);
    const v = road.getTangentAt(i / 24);
    const dash = box(0.16, 0.012, 0.025, snow, p.x, 0.097, p.z);
    dash.rotation.y = -Math.atan2(v.z, v.x);
    dash.userData.layer = 5;
  }

  // Campus Gate Arch at the west entry
  function buildGateArch(x, z, rot) {
    const g = new T.Group();
    g.position.set(x, 0.06, z);
    g.rotation.y = rot;
    scene.add(g);
    contactShadow(x, z, 2.0, 1.2);
    for (const s of [-0.62, 0.62]) {
      box(0.28, 0.36, 0.28, slate, s, 0.18, 0, g);
      box(0.2, 1.08, 0.2, darkWood, s, 0.88, 0, g);
      box(0.32, 0.08, 0.32, ice, s, 0.38, 0, g);
    }
    // Curved/double crossbeam with snow cap
    box(1.78, 0.12, 0.22, darkWood, 0, 1.46, 0, g);
    box(1.52, 0.09, 0.16, wood, 0, 1.28, 0, g);
    box(1.86, 0.07, 0.28, snow, 0, 1.54, 0, g);
    // Hanging warm lantern inside arch
    cylinder(0.012, 0.012, 0.16, 6, coal, 0, 1.18, 0, g);
    box(0.13, 0.15, 0.13, windowMat, 0, 1.05, 0, g);
    cylinder(0.11, 0.14, 0.05, 6, coal, 0, 1.14, 0, g);
  }
  buildGateArch(-4.48, 1.62, -0.35);

  // Multi-story Campus Collection Hall with dormer & glowing windows
  function buildCampusHall(x, z, rot) {
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    scene.add(g);
    const w = 2.24;
    const d = 1.62;
    contactShadow(x + 0.18, z + 0.12, w * 2.05, d * 2.05);
    // Foundation & main body
    box(w + 0.16, 0.18, d + 0.16, coal, 0, 0.11, 0, g);
    box(w, 1.18, d, campusWall, 0, 0.78, 0, g);
    // Timber horizontal belt & vertical pilasters
    box(w + 0.05, 0.055, d + 0.05, coal, 0, 0.79, 0, g);
    for (const px of [-w / 2, w / 2]) {
      for (const pz of [-d / 2, d / 2]) {
        box(0.08, 1.2, 0.08, coal, px, 0.78, pz, g);
      }
    }
    // Gabled roof + snow blankets
    const rShape = new T.Shape();
    rShape.moveTo(-w / 2 - 0.18, 0);
    rShape.lineTo(0, 0.72);
    rShape.lineTo(w / 2 + 0.18, 0);
    rShape.closePath();
    const rGeo = new T.ExtrudeGeometry(rShape, { depth: d + 0.34, bevelEnabled: false });
    mesh(rGeo, coal, 0, 1.32, -d / 2 - 0.17, g);
    const slope = Math.atan2(0.72, w / 2 + 0.18);
    const slant = Math.hypot(0.72, w / 2 + 0.18);
    for (const side of [-1, 1]) {
      const cap = box(slant, 0.085, d + 0.44, snow, side * (w / 4 + 0.09), 1.7, 0, g);
      cap.rotation.z = -side * slope;
    }
    // Dormer window
    box(0.48, 0.36, 0.44, campusWall, 0, 1.56, d / 2 - 0.08, g);
    box(0.26, 0.22, 0.04, windowMat, 0, 1.56, d / 2 + 0.15, g);
    box(0.58, 0.07, 0.52, snow, 0, 1.76, d / 2 - 0.08, g);
    // Door + steps
    box(0.38, 0.68, 0.08, darkWood, 0, 0.49, d / 2 + 0.025, g);
    box(0.2, 0.34, 0.03, windowMat, 0, 0.6, d / 2 + 0.068, g);
    box(0.72, 0.12, 0.4, ice, 0, 0.1, d / 2 + 0.2, g);
    box(0.64, 0.08, 0.26, snow, 0, 0.18, d / 2 + 0.12, g);
    // Ground & upper story warm mullioned windows
    for (const wy of [0.56, 1.05]) {
      for (const sign of [-1, 1]) {
        box(0.34, 0.31, 0.05, coal, sign * w * 0.31, wy, d / 2 + 0.032, g);
        box(0.25, 0.22, 0.03, windowMat, sign * w * 0.31, wy, d / 2 + 0.06, g);
        box(0.024, 0.22, 0.022, coal, sign * w * 0.31, wy, d / 2 + 0.078, g);
        box(0.26, 0.024, 0.022, coal, sign * w * 0.31, wy, d / 2 + 0.078, g);
      }
    }
    // Side window glow
    box(0.04, 0.28, 0.36, windowMat, w / 2 + 0.02, 0.62, 0.15, g);
    box(0.04, 0.28, 0.36, windowMat, -w / 2 - 0.02, 0.62, 0.15, g);
  }
  buildCampusHall(-3.28, -0.52, -0.18);

  // Hearth House Shelter with wraparound porch, firewood & chimney smoke
  const smokePuffs = [];
  function buildShelter(x, z, rot) {
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    scene.add(g);
    const w = 2.05;
    const d = 1.48;
    contactShadow(x + 0.22, z + 0.12, w * 2.1, d * 2.1);
    box(w + 0.22, 0.16, d + 0.42, coal, 0, 0.1, 0.14, g);
    box(w, 0.98, d, shelterWall, 0, 0.66, 0, g);
    for (let i = 0; i < 9; i++) {
      box(w + 0.02, 0.012, 0.016, darkWood, 0, 0.24 + i * 0.095, d / 2 + 0.008, g);
    }
    // Pitched roof with wide warm overhang
    const rShape = new T.Shape();
    rShape.moveTo(-w / 2 - 0.22, 0);
    rShape.lineTo(0, 0.72);
    rShape.lineTo(w / 2 + 0.22, 0);
    rShape.closePath();
    const rGeo = new T.ExtrudeGeometry(rShape, { depth: d + 0.56, bevelEnabled: false });
    mesh(rGeo, deepSlate, 0, 1.09, -d / 2 - 0.16, g);
    const slope = Math.atan2(0.72, w / 2 + 0.22);
    const slant = Math.hypot(0.72, w / 2 + 0.22);
    for (const side of [-1, 1]) {
      const cap = box(slant, 0.085, d + 0.66, snow, side * (w / 4 + 0.11), 1.47, 0.12, g);
      cap.rotation.z = -side * slope;
    }
    // Porch posts
    for (const px of [-w / 2 + 0.08, w / 2 - 0.08]) {
      box(0.065, 0.98, 0.065, darkWood, px, 0.63, d / 2 + 0.28, g);
    }
    // Hearth door + glowing windows
    box(0.36, 0.7, 0.07, coal, 0, 0.48, d / 2 + 0.026, g);
    box(0.21, 0.36, 0.032, windowMat, 0, 0.58, d / 2 + 0.068, g);
    for (const sign of [-1, 1]) {
      box(0.34, 0.38, 0.05, coal, sign * w * 0.32, 0.68, d / 2 + 0.034, g);
      box(0.26, 0.28, 0.028, windowMat, sign * w * 0.32, 0.68, d / 2 + 0.064, g);
      box(0.024, 0.28, 0.022, coal, sign * w * 0.32, 0.68, d / 2 + 0.085, g);
      box(0.26, 0.024, 0.022, coal, sign * w * 0.32, 0.68, d / 2 + 0.085, g);
    }
    // Stone chimney
    box(0.28, 0.68, 0.28, slate, -0.52, 1.56, -0.26, g);
    box(0.34, 0.07, 0.34, snow, -0.52, 1.92, -0.26, g);
    // Firewood stack
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const log = cylinder(0.04, 0.04, 0.22, 6, darkWood, w / 2 + 0.14, 0.22 + row * 0.075, -0.15 + col * 0.09, g);
        log.rotation.z = Math.PI / 2;
      }
    }
    // Chimney smoke puffs (gentle vertical rise)
    for (let i = 0; i < 5; i++) {
      const puffMat = new T.MeshBasicMaterial({ color: '#eef4f1', transparent: true, opacity: 0.35, depthWrite: false });
      const puff = mesh(new T.SphereGeometry(0.11 + i * 0.025, 10, 8), puffMat, -0.52, 2.02 + i * 0.28, -0.26, g);
      smokePuffs.push({ mesh: puff, phase: i / 5, baseY: 2.0, baseX: -0.52, baseZ: -0.26 });
    }
  }
  buildShelter(3.12, -1.62, 0.23);

  // Upgraded Pickup Canopy Pavilion + stacked wrapped blanket pallet
  function buildPickupCanopy(x, z) {
    const g = new T.Group();
    g.position.set(x, 0.075, z);
    scene.add(g);
    contactShadow(x, z, 1.95, 1.55);

    // Pallet base & slats
    box(1.16, 0.12, 0.8, darkWood, 0, 0.06, 0, g);
    for (const sz of [-0.26, 0, 0.26]) box(1.24, 0.07, 0.18, wood, 0, 0.15, sz, g);

    // Wrapped winter blanket stacks + twine straps
    ['#97704b', '#ded4ab', '#4c8070', '#a9c7b7'].forEach((col, i) => {
      box(0.94, 0.105, 0.58, mat(col), 0, 0.24 + i * 0.108, -0.008, g);
      box(0.93, 0.024, 0.018, mat(i === 2 ? '#9eb7a0' : '#efe3be'), 0, 0.255 + i * 0.108, 0.292, g);
    });
    for (const rx of [-0.27, 0.27]) box(0.06, 0.46, 0.61, rope, rx, 0.43, 0, g);

    // 4 timber canopy posts + pitched snow roof + hanging lantern
    for (const px of [-0.74, 0.74]) {
      for (const pz of [-0.56, 0.56]) {
        box(0.075, 1.18, 0.075, darkWood, px, 0.59, pz, g);
        box(0.14, 0.1, 0.14, slate, px, 0.05, pz, g);
      }
    }
    const roof = new T.Group();
    roof.position.set(0, 1.18, 0);
    g.add(roof);
    const leftSlope = box(0.98, 0.07, 1.46, coal, -0.45, 0.18, 0, roof);
    leftSlope.rotation.z = 0.29;
    const rightSlope = box(0.98, 0.07, 1.46, coal, 0.45, 0.18, 0, roof);
    rightSlope.rotation.z = -0.29;
    const leftSnow = box(1.0, 0.06, 1.48, snow, -0.45, 0.23, 0, roof);
    leftSnow.rotation.z = 0.29;
    const rightSnow = box(1.0, 0.06, 1.48, snow, 0.45, 0.23, 0, roof);
    rightSnow.rotation.z = -0.29;
    // Hanging warm work lamp
    cylinder(0.012, 0.012, 0.2, 6, coal, 0, 1.24, 0, g);
    box(0.15, 0.12, 0.15, windowMat, 0, 1.11, 0, g);
    cylinder(0.14, 0.18, 0.05, 6, coal, 0, 1.18, 0, g);
  }
  buildPickupCanopy(-0.12, 0.58);

  // Pathway lanterns
  function lamp(x, z) {
    cylinder(0.026, 0.044, 0.74, 8, coal, x, 0.37, z);
    cylinder(0.14, 0.17, 0.048, 8, coal, x, 0.8, z);
    cylinder(0.08, 0.092, 0.11, 8, windowMat, x, 0.72, z);
    contactShadow(x + 0.05, z, 0.48, 0.45);
  }
  [[-3.85, 0.67], [-2.05, 0.79], [1.33, 0.25], [2.65, -0.36], [3.63, -0.7], [-1.15, 1.25]].forEach(([x, z]) => lamp(x, z));

  // Wooden split-rail fence
  for (let i = 0; i < 9; i++) {
    const x = -2.95 + i * 0.3;
    const z = -1.9 + i * 0.065;
    box(0.046, 0.34, 0.046, wood, x, 0.17, z);
    if (i < 8) {
      for (const y of [0.11, 0.24]) {
        const bar = box(0.32, 0.05, 0.036, wood, x + 0.15, y, z + 0.032);
        bar.rotation.y = -0.21;
      }
    }
  }

  // Snow-frosted pine trees (including foreground framing trees for Intro depth)
  function pine(x, z, h) {
    contactShadow(x + 0.1, z + 0.08, h * 1.15, h * 0.96);
    cylinder(0.038, 0.065, h * 0.52, 7, darkWood, x, h * 0.26, z);
    [0.34, 0.52, 0.72].forEach((l, i) => {
      const hm = h * (0.54 - i * 0.075);
      const y = h * l + 0.07;
      const r = h * (0.3 - i * 0.054);
      cylinder(0, r, hm, 8, mat(['#355a4e', '#406b5c', '#487667'][i]), x, y, z);
      cylinder(0, r * 0.56, hm * 0.58, 8, snow, x, y + hm * 0.215, z);
    });
  }
  [
    [-4.95, -1.55, 1.9], [-5.25, -0.65, 1.38], [-4.35, -2.4, 1.05], [-2.3, -2.9, 1.52],
    [-1.65, -2.75, 1.18], [-0.85, -2.55, 0.78], [0.1, -3.05, 1.25], [4.25, -2.4, 1.6],
    [4.95, -1.7, 1.12], [4.55, 2.0, 1.58], [4.85, 1.2, 1.0], [3.95, 2.55, 1.1],
    [-4.85, 2.55, 1.05], [-3.75, 2.85, 1.48], [-2.85, 3.05, 1.05], [2.4, 2.95, 0.92],
    [1.75, 3.15, 0.68], [-5.45, 3.15, 1.65],
  ].forEach((args) => pine(...args));

  // Routes: Volunteer A -> Canopy, Volunteer B -> Canopy, Primary Canopy -> Shelter, Extra Adaptive Canopy -> Shelter
  const curveA = makeCurve([[-4.75, 2.25], [-3.2, 1.75], [-2.15, 1.18], [-0.12, 0.58]]);
  const curveB = makeCurve([[4.45, 2.3], [2.88, 1.92], [1.42, 1.25], [-0.12, 0.58]]);
  const handoff = makeCurve([[-0.12, 0.58], [0.92, 0.42], [2.06, 0.05], [3.05, -0.98]]);
  const extraRoute = makeCurve([[-0.12, 0.58], [0.78, 1.45], [2.25, 1.12], [3.22, -0.82]]);

  const routes = [curveA, curveB, handoff, extraRoute].map((cp, i) => {
    const m = new T.MeshBasicMaterial({
      color: i === 3 ? '#7f6d45' : '#51796e',
      side: T.DoubleSide,
      transparent: true,
      opacity: i === 2 ? 0.18 : i === 3 ? 0.0 : 0.56,
      depthWrite: false,
    });
    const stripMesh = strip(cp, i === 3 ? 0.044 : 0.058, m, i === 3 ? 0.104 : 0.112);
    stripMesh.userData.layer = 5;
    const packet = mesh(
      new T.SphereGeometry(0.11, 16, 12),
      new T.MeshBasicMaterial({ color: '#2e7294' }),
      0,
      0.24,
      0
    );
    packet.visible = false;
    return { cp, m, mesh: stripMesh, packet };
  });

  // Focus beacon ring for Replay Scrubber & active section highlights
  const beaconMat = new T.MeshBasicMaterial({
    color: '#f4cc8a',
    side: T.DoubleSide,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const beacon = mesh(new T.RingGeometry(0.85, 1.02, 48), beaconMat, -0.12, 0.135, 0.58);
  beacon.rotation.x = -Math.PI / 2;
  beacon.userData.layer = 5;

  // Spatial status beacons (Pickup Canopy + Hearth House Shelter)
  const canopyOrbMat = new T.MeshBasicMaterial({ color: '#f4b457', transparent: true, opacity: 0.85 });
  const canopyOrb = mesh(new T.OctahedronGeometry(0.16, 0), canopyOrbMat, -0.12, 2.05, 0.58);
  const canopyBeamMat = new T.MeshBasicMaterial({ color: '#f4b457', transparent: true, opacity: 0.18, depthWrite: false, side: T.DoubleSide });
  const canopyBeam = mesh(new T.CylinderGeometry(0.025, 0.14, 0.72, 12, 1, true), canopyBeamMat, -0.12, 1.66, 0.58);

  const shelterOrbMat = new T.MeshBasicMaterial({ color: '#7fa195', transparent: true, opacity: 0.45 });
  const shelterOrb = mesh(new T.OctahedronGeometry(0.17, 0), shelterOrbMat, 3.12, 2.45, -1.62);

  // Elevated 3D telemetry arc (Canopy -> Shelter) that glows on verified/delivered/replay
  const arcCurve = new T.QuadraticBezierCurve3(V(-0.12, 1.55, 0.58), V(1.5, 3.15, -0.35), V(3.12, 1.95, -1.62));
  const arcGeo = new T.TubeGeometry(arcCurve, 44, 0.028, 8, false);
  const arcMat = new T.MeshBasicMaterial({ color: '#168663', transparent: true, opacity: 0.16, depthWrite: false });
  const arcMesh = new T.Mesh(arcGeo, arcMat);
  arcMesh.userData.layer = 5;
  scene.add(arcMesh);

  // Gentle falling winter snow (WebGL only; canvasStage ignores Points)
  const snowCount = 260;
  const snowPos = new Float32Array(snowCount * 3);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = (Math.random() - 0.5) * 20;
    snowPos[i * 3 + 1] = Math.random() * 9 + 0.5;
    snowPos[i * 3 + 2] = (Math.random() - 0.5) * 16;
  }
  const snowGeo = new T.BufferGeometry();
  snowGeo.setAttribute('position', new T.BufferAttribute(snowPos, 3));
  const snowPoints = new T.Points(
    snowGeo,
    new T.PointsMaterial({ color: '#f4faf7', size: 0.085, transparent: true, opacity: 0.72, depthWrite: false })
  );
  scene.add(snowPoints);

  return { scene, routes, beacon, canopyOrb, canopyBeam, shelterOrb, arcMat, smokePuffs, snowPoints, snowPos };
}

export function CinemaStage({
  shotKey,
  run,
  outcomes,
  verified,
  delivered,
  hasExtra,
  delayHighlight,
  focusTarget,
  replayFrame,
  className = '',
}) {
  const host = useRef(null);
  const engine = useRef(null);
  const live = useRef({ shotKey, run, outcomes, verified, delivered, hasExtra, delayHighlight, focusTarget, replayFrame });
  live.current = { shotKey, run, outcomes, verified, delivered, hasExtra, delayHighlight, focusTarget, replayFrame };
  const [mode, setMode] = useState('loading');

  useEffect(() => {
    engine.current?.wake();
  }, [shotKey, run, outcomes, verified, delivered, hasExtra, delayHighlight, focusTarget, replayFrame]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer;
    let model;
    let renderMode = 'webgl';
    try {
      if (new URLSearchParams(location.search).get('render') === 'software') {
        throw new Error('Software preview requested');
      }
      renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
      renderer.setClearColor('#c8dad5');
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
    } catch {
      try {
        renderer = canvasStage();
        renderMode = 'software';
      } catch {
        setMode('illustration');
        return;
      }
    }
    try {
      renderer.domElement.setAttribute('aria-hidden', 'true');
      model = buildWorld();
      el.appendChild(renderer.domElement);
    } catch {
      renderer.dispose();
      setMode('illustration');
      return;
    }

    let frame = 0;
    let last = performance.now();
    let deliveredSince = 0;
    let resultSince = 0;
    let prior = '';
    let previousRun = false;
    let previousResult = null;
    let lease = null;
    let visible = true;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const { scene, routes, beacon, canopyOrb, canopyBeam, shelterOrb, arcMat, smokePuffs, snowPoints, snowPos } = model;
    const camera = new T.PerspectiveCamera(36, 1, 0.1, 160);
    const startShot = CINEMA_SHOTS[live.current.shotKey] ?? CINEMA_SHOTS.Overview;
    const target = V(...startShot.t);
    camera.position.set(...startShot.p);

    const goal = V(0, 0, 0);
    const focus = V(0, 0, 0);
    const rotated = V(0, 0, 0);
    const offset = V(0, 0, 0);
    const drag = { x: 0, active: false };
    const cam = { yaw: 0, pointX: 0, pointY: 0, pointerYaw: 0, name: live.current.shotKey, lastFocus: null };
    const yAxis = V(0, 1, 0);

    function draw(t) {
      frame = 0;
      if (!visible || document.hidden) return;
      const dt = Math.min(250, t - last);
      last = t;
      const state = live.current;
      const preset = CINEMA_SHOTS[state.shotKey] ?? CINEMA_SHOTS.Overview;
      const fp = state.focusTarget ? FOCUS_POINTS[state.focusTarget] : null;

      if (cam.name !== state.shotKey || cam.lastFocus !== state.focusTarget) {
        cam.name = state.shotKey;
        cam.lastFocus = state.focusTarget;
        cam.yaw = 0;
        cam.pointerYaw = 0;
      }

      if (state.delivered && prior !== 'delivered') deliveredSince = t;
      prior = state.delivered ? 'delivered' : state.run ? 'running' : 'ready';
      if (state.outcomes && previousResult !== state.outcomes) resultSince = t;
      previousResult = state.outcomes;
      if (state.run && !previousRun) lease = t;
      previousRun = state.run;

      const reduced = media.matches;
      const d = reduced ? 1 : 1 - Math.exp(-dt / preset.tau);
      const phone = el.clientWidth < 600;
      const zoom = phone ? 1.32 : 1;

      if (fp && (state.shotKey === 'Analytics' || state.shotKey === 'Activity')) {
        focus.set(...fp.p);
        goal.set(...fp.cam);
      } else {
        focus.set(...preset.t);
        goal.set(...preset.p);
      }
      offset.copy(goal).sub(focus).multiplyScalar(zoom);
      if (!reduced) {
        cam.pointerYaw += (cam.pointX * 0.1 - cam.pointerYaw) * (1 - Math.exp(-dt / 220));
        offset.y += cam.pointY * 0.28;
      }
      rotated.copy(offset).applyAxisAngle(yAxis, cam.yaw + (reduced ? 0 : cam.pointerYaw)).add(focus);
      camera.position.lerp(rotated, d);
      target.lerp(focus, d);
      camera.lookAt(target);

      // Routes reflect REAL API state (or read-only replay frame if active)
      const rf = state.replayFrame;
      let hasPackets = false;
      routes.forEach(({ m, cp, packet }, i) => {
        if (i === 3) {
          // Adaptive / extra route or delayed-plan highlight
          const active = state.hasExtra || state.delayHighlight || (rf && rf.extraQty > 0);
          m.opacity = active ? (rf?.extraState === 'DELIVERED' ? 0.94 : 0.72) : 0;
          m.color.set(
            state.delayHighlight
              ? '#c97834'
              : rf?.extraState === 'DELIVERED'
                ? '#168663'
                : '#b5843c'
          );
          packet.visible = !reduced && state.delayHighlight && state.shotKey === 'Planning';
          if (packet.visible) {
            hasPackets = true;
            const r = ((t * 0.00055) % 1);
            cp.getPointAt(r, packet.position);
            packet.position.y = 0.24 + Math.sin(Math.PI * r) * 0.22;
            packet.material.color.set('#c97834');
          }
          return;
        }
        const code = state.outcomes?.[i]?.status;
        const accepted = code === 200;
        const conflict = code === 409;
        const replayDone = i === 2 && rf?.originalState === 'DELIVERED';
        const replayClaimed = i === 2 && (rf?.originalState === 'CLAIMED' || rf?.originalState === 'DELIVERED');
        const color = i === 2
          ? (state.delivered || replayDone ? '#168663' : state.verified || replayClaimed ? '#3f8c73' : '#557f71')
          : accepted ? '#168663' : conflict ? '#b45d36' : state.run ? '#2f729f' : '#648d7d';
        m.color.set(color);
        m.opacity = i === 2
          ? (state.delivered || replayDone ? 0.95 : state.verified || replayClaimed ? 0.78 : 0.22)
          : (accepted || conflict ? 0.88 : state.run ? 0.78 : 0.44);

        const running = i !== 2 && state.run;
        const settling = i !== 2 && code != null && t - resultSince < 950;
        const final = i === 2 && state.delivered && t - deliveredSince < 1500;
        packet.visible = !reduced && (running || settling || final);
        if (packet.visible) {
          hasPackets = true;
          const r = running
            ? ((t - lease + 120 * i) % 1200) / 1200
            : final
              ? Math.min(1, (t - deliveredSince) / 1150)
              : Math.min(1, (t - resultSince) / 860);
          cp.getPointAt(r, packet.position);
          packet.position.y = 0.25 + Math.sin(Math.PI * r) * 0.24;
          packet.material.color.set(running ? '#347aa3' : color);
        }
      });

      // Focus beacon ring
      if (fp) {
        beacon.position.set(fp.p[0], 0.145, fp.p[2]);
        const pulse = reduced ? 1 : 1 + Math.sin(t * 0.0045) * 0.08;
        beacon.scale.set(fp.r * pulse, fp.r * pulse, 1);
        beacon.material.opacity = 0.72;
        beacon.material.color.set(state.focusTarget === 'extra' ? '#d48d3a' : '#f4cc8a');
      } else {
        beacon.material.opacity = 0;
      }

      // Live spatial status beacons & elevated telemetry arc driven by real backend state
      const isDeliv = state.delivered || rf?.originalState === 'DELIVERED';
      const isClaim = state.verified || rf?.originalState === 'CLAIMED' || isDeliv;
      const canopyColor = isDeliv ? '#16a374' : isClaim ? '#2b8f74' : state.run ? '#3171a2' : '#f4b457';
      canopyOrb.material.color.set(canopyColor);
      canopyBeam.material.color.set(canopyColor);
      canopyBeam.material.opacity = state.run ? 0.34 : isClaim ? 0.24 : 0.16;
      shelterOrb.material.color.set(isDeliv ? '#16a374' : state.delayHighlight ? '#d48d3a' : '#7ea195');
      shelterOrb.material.opacity = isDeliv ? 0.92 : state.delayHighlight ? 0.78 : 0.35;
      arcMat.color.set(state.delayHighlight ? '#d48d3a' : isDeliv ? '#16a374' : '#3171a2');
      arcMat.opacity = isDeliv ? 0.72 : isClaim ? 0.42 : state.delayHighlight ? 0.56 : 0.12;
      if (!reduced) {
        canopyOrb.position.y = 2.02 + Math.sin(t * 0.003) * 0.09;
        canopyOrb.rotation.y = t * 0.0014;
        shelterOrb.position.y = 2.42 + Math.sin(t * 0.0026 + 1.2) * 0.08;
        shelterOrb.rotation.y = -t * 0.0012;
      }

      // Gentle falling snow & rising chimney smoke (WebGL only, pauses on reduced motion)
      if (!reduced && renderMode === 'webgl') {
        for (let i = 0; i < snowPos.length; i += 3) {
          snowPos[i + 1] -= dt * 0.00055;
          snowPos[i] += Math.sin(t * 0.0004 + i) * dt * 0.00012;
          if (snowPos[i + 1] < -0.4) {
            snowPos[i + 1] = 9.0;
          }
        }
        snowPoints.geometry.attributes.position.needsUpdate = true;
        smokePuffs.forEach(({ mesh: pm, phase, baseY, baseX, baseZ }) => {
          const p = (t * 0.00022 + phase) % 1;
          pm.position.set(baseX + Math.sin(p * Math.PI * 2) * 0.12, baseY + p * 1.45, baseZ + p * 0.22);
          pm.scale.setScalar(0.65 + p * 0.95);
          pm.material.opacity = (1 - p) * 0.34;
        });
      }

      renderer.render(scene, camera);
      const moving =
        camera.position.distanceToSquared(rotated) > 1.6e-4 ||
        target.distanceToSquared(focus) > 1.6e-4 ||
        (!reduced && Math.abs(cam.pointerYaw - cam.pointX * 0.1) > 0.002);
      el.dataset.cameraSettled = moving ? 'false' : 'true';
      if (moving || hasPackets || (!reduced && renderMode === 'webgl')) {
        frame = requestAnimationFrame(draw);
      }
    }

    function wake() {
      if (!frame && visible && !document.hidden) {
        last = performance.now();
        frame = requestAnimationFrame(draw);
      }
    }
    function size() {
      const { clientWidth: w, clientHeight: h } = el;
      if (w && h) {
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        wake();
      }
    }
    const resize = new ResizeObserver(size);
    resize.observe(el);
    const intersect = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) wake();
    });
    intersect.observe(el);

    const pointer = (e) => {
      const r = el.getBoundingClientRect();
      cam.pointX = ((e.clientX - r.left) / r.width) * 2 - 1;
      cam.pointY = ((e.clientY - r.top) / r.height) * 2 - 1;
      if (drag.active) {
        cam.yaw += (e.clientX - drag.x) * 0.008;
        drag.x = e.clientX;
      }
      wake();
    };
    const start = (e) => {
      if (e.button !== 0) return;
      drag.active = true;
      drag.x = e.clientX;
      el.setPointerCapture(e.pointerId);
    };
    const end = () => {
      drag.active = false;
      cam.pointX = 0;
      cam.pointY = 0;
      wake();
    };
    const lost = (e) => {
      e.preventDefault();
      setMode('illustration');
    };

    engine.current = {
      wake,
      turn: (x) => {
        cam.yaw = x == null ? 0 : cam.yaw + x;
        wake();
      },
    };
    size();
    wake();
    setMode(renderMode);

    el.addEventListener('pointermove', pointer);
    el.addEventListener('pointerdown', start);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', end);
    media.addEventListener('change', wake);
    document.addEventListener('visibilitychange', wake);
    renderer.domElement.addEventListener('webglcontextlost', lost);

    return () => {
      resize.disconnect();
      intersect.disconnect();
      cancelAnimationFrame(frame);
      el.removeEventListener('pointermove', pointer);
      el.removeEventListener('pointerdown', start);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
      el.removeEventListener('pointerleave', end);
      media.removeEventListener('change', wake);
      document.removeEventListener('visibilitychange', wake);
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      const cleanup = new Set();
      scene.traverse((o) => {
        if (o.geometry) cleanup.add(o.geometry);
        if (o.material) {
          cleanup.add(o.material);
          if (o.material.map) cleanup.add(o.material.map);
        }
      });
      cleanup.forEach((x) => x.dispose());
      renderer.dispose();
      renderer.domElement.remove();
      engine.current = null;
    };
  }, []);

  return (
    <div
      className={`cinema-stage ${className}`}
      data-renderer={mode}
      data-shot={shotKey}
      aria-label="Interactive ColdNight 3D world"
    >
      <div className="cinema-viewport" ref={host} style={{ display: mode === 'illustration' ? 'none' : undefined }} />
      {mode === 'illustration' && (
        <div className="cinema-fallback">
          <DispatchScene run={run} outcomes={outcomes} verified={verified} delivered={delivered} />
        </div>
      )}
      {(mode === 'webgl' || mode === 'software') && (
        <div className="cinema-orbit-controls" role="group" aria-label="Camera angle controls">
          <button type="button" aria-label="Rotate scene left" onClick={() => engine.current?.turn(-0.32)}>↶</button>
          <button type="button" aria-label="Reset scene angle" onClick={() => engine.current?.turn(null)}>Reset</button>
          <button type="button" aria-label="Rotate scene right" onClick={() => engine.current?.turn(0.32)}>↷</button>
        </div>
      )}
    </div>
  );
}
