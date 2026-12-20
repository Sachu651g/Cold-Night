import React, { useEffect, useRef, useState } from 'react';
import * as T from 'three';

const CP_POS = {
  'cp-north': [-4.1, 0, -2.0],
  'cp-library': [-4.1, 0, 0.4],
  'cp-gym': [-4.1, 0, 2.8],
};
const SH_POS = {
  'sh-hearth': [3.9, 0, -1.2],
  'sh-maple': [3.9, 0, 1.5],
};

/**
 * Interactive 3D schematic of the 3 collection points, 2 shelters, smoothly lerped
 * blanket/jacket stock stacks, and animated pickup/delivery courier routes driven
 * strictly by real DynamoDB state + active confirmed transition simulation.
 */
export function InventoryScene3D({ board, flashError, activeSim }) {
  const host = useRef(null);
  const stateRef = useRef({ board, flashError, activeSim });
  stateRef.current = { board, flashError, activeSim };
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer;
    try {
      renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
      renderer.setClearColor('#d5e2de');
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    } catch {
      setFallback(true);
      return;
    }

    const scene = new T.Scene();
    scene.background = new T.Color('#d5e2de');
    scene.fog = new T.FogExp2('#d5e2de', 0.025);
    scene.add(new T.HemisphereLight(0xeef8ff, 0x5d7065, 1.9));
    const sun = new T.DirectionalLight(0xffe7c4, 2.1);
    sun.position.set(-7, 12, 9);
    scene.add(sun);

    const mat = (color, roughness = 0.8) => new T.MeshStandardMaterial({ color, roughness });
    const snow = mat('#eff5ef');
    const slate = mat('#4b625a');
    const blanketMat = mat('#2f7865');
    const jacketMat = mat('#c97a37');
    const windowMat = new T.MeshStandardMaterial({ color: '#ffe0a3', emissive: '#c47b2b', emissiveIntensity: 0.65 });

    // Ground slab
    const slab = new T.Mesh(new T.BoxGeometry(12.2, 0.35, 8.2), slate);
    slab.position.set(-0.1, -0.25, 0.35);
    scene.add(slab);
    const topSnow = new T.Mesh(new T.BoxGeometry(11.9, 0.1, 7.9), snow);
    topSnow.position.set(-0.1, -0.03, 0.35);
    scene.add(topSnow);

    // 3 Collection Points with smoothly lerped Blanket & Jacket stacks
    const cpStacks = {};
    Object.entries(CP_POS).forEach(([id, [x, , z]]) => {
      const base = new T.Mesh(new T.BoxGeometry(1.7, 0.22, 1.4), mat('#627e74'));
      base.position.set(x, 0.11, z);
      scene.add(base);
      const canopy = new T.Mesh(new T.BoxGeometry(1.85, 0.09, 1.55), mat('#2d4740'));
      canopy.position.set(x, 1.55, z);
      scene.add(canopy);
      const cap = new T.Mesh(new T.BoxGeometry(1.9, 0.06, 1.6), snow);
      cap.position.set(x, 1.62, z);
      scene.add(cap);
      [[-0.72, -0.58], [0.72, -0.58], [-0.72, 0.58], [0.72, 0.58]].forEach(([px, pz]) => {
        const post = new T.Mesh(new T.BoxGeometry(0.08, 1.35, 0.08), mat('#5f4030'));
        post.position.set(x + px, 0.85, z + pz);
        scene.add(post);
      });
      const bStack = new T.Mesh(new T.BoxGeometry(0.58, 1, 0.66), blanketMat);
      bStack.position.set(x - 0.34, 0.72, z);
      scene.add(bStack);
      const jStack = new T.Mesh(new T.BoxGeometry(0.58, 1, 0.66), jacketMat);
      jStack.position.set(x + 0.34, 0.72, z);
      scene.add(jStack);
      cpStacks[id] = { bStack, jStack, bh: 1, jh: 1 };
    });

    // 2 Shelters with dynamic coverage glow beacon
    const shBeacons = {};
    Object.entries(SH_POS).forEach(([id, [x, , z]]) => {
      const wall = new T.Mesh(new T.BoxGeometry(1.9, 1.0, 1.6), mat('#b78b64'));
      wall.position.set(x, 0.52, z);
      scene.add(wall);
      const roof = new T.Mesh(new T.ConeGeometry(1.48, 0.85, 4), mat('#324d45'));
      roof.position.set(x, 1.42, z);
      roof.rotation.y = Math.PI / 4;
      scene.add(roof);
      const win = new T.Mesh(new T.BoxGeometry(0.05, 0.36, 0.55), windowMat);
      win.position.set(x - 0.96, 0.55, z);
      scene.add(win);
      const orb = new T.Mesh(new T.OctahedronGeometry(0.2, 0), new T.MeshBasicMaterial({ color: '#d48d3a' }));
      orb.position.set(x, 2.25, z);
      scene.add(orb);
      shBeacons[id] = orb;
    });

    const routeGroup = new T.Group();
    scene.add(routeGroup);

    const camera = new T.PerspectiveCamera(36, 1, 0.1, 100);
    camera.position.set(0, 8.8, 11.4);
    camera.lookAt(0, 0.4, 0.25);

    el.appendChild(renderer.domElement);

    const size = () => {
      const w = el.clientWidth || 1;
      const h = el.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(size);
    ro.observe(el);
    size();

    let raf = 0;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let lastSig = '';
    const routeMap = new Map();
    const packets = [];

    function rebuildRoutes(b) {
      while (routeGroup.children.length) {
        const ch = routeGroup.children.pop();
        ch.geometry?.dispose();
        ch.material?.dispose();
      }
      routeMap.clear();
      packets.length = 0;
      if (!b) return;
      b.pickups.forEach((pk, idx) => {
        const s = CP_POS[pk.collectionPointId];
        const e = SH_POS[pk.shelterId];
        if (!s || !e) return;
        const midX = (s[0] + e[0]) * 0.5;
        const midZ = (s[2] + e[2]) * 0.5 + (pk.supplemental ? 0.55 : -0.35 + (idx % 3) * 0.35);
        const curve = new T.QuadraticBezierCurve3(
          new T.Vector3(s[0] + 0.9, 0.26, s[2]),
          new T.Vector3(midX, pk.supplemental ? 1.45 : 0.72, midZ),
          new T.Vector3(e[0] - 0.95, 0.26, e[2])
        );
        const color = pk.status === 'DELIVERED' ? '#168663' : pk.status === 'CLAIMED' ? '#2c7e9e' : '#d48d3a';
        const tubeMat = new T.MeshBasicMaterial({ color, transparent: true, opacity: pk.status === 'OPEN' ? 0.55 : 0.88 });
        const tube = new T.Mesh(new T.TubeGeometry(curve, 32, pk.supplemental ? 0.05 : 0.042, 8, false), tubeMat);
        routeGroup.add(tube);

        const pktMat = new T.MeshBasicMaterial({ color });
        const pkt = new T.Mesh(new T.SphereGeometry(0.145, 14, 10), pktMat);
        pkt.visible = pk.status === 'CLAIMED' || pk.status === 'DELIVERED';
        routeGroup.add(pkt);

        const haloMat = new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.32, depthWrite: false });
        const halo = new T.Mesh(new T.SphereGeometry(0.27, 12, 8), haloMat);
        halo.visible = false;
        routeGroup.add(halo);

        routeMap.set(pk.id, { curve, tubeMat, pkt, pktMat, halo, haloMat, status: pk.status });
        packets.push({ id: pk.id, mesh: pkt, halo, curve, offset: idx * 0.27, done: pk.status === 'DELIVERED' });
      });
    }

    let prevT = performance.now();
    const render = (t) => {
      const dt = Math.min(80, t - prevT);
      prevT = t;
      const lerpFactor = reduced ? 1 : 1 - Math.exp(-dt / 180);
      const { board: b, flashError: err, activeSim: sim } = stateRef.current;

      if (b) {
        b.collectionPoints.forEach((cp) => {
          const st = cpStacks[cp.id];
          if (!st) return;
          const targetB = Math.max(0.06, (cp.blankets / 24) * 1.12);
          const targetJ = Math.max(0.06, (cp.jackets / 14) * 1.0);
          st.bh += (targetB - st.bh) * lerpFactor;
          st.jh += (targetJ - st.jh) * lerpFactor;
          st.bStack.scale.y = st.bh;
          st.bStack.position.y = 0.22 + st.bh * 0.5;
          st.jStack.scale.y = st.jh;
          st.jStack.position.y = 0.22 + st.jh * 0.5;
        });

        b.shelters.forEach((sh) => {
          const orb = shBeacons[sh.id];
          if (!orb) return;
          const done = sh.stillNeededBlankets === 0 && sh.stillNeededJackets === 0;
          const color = err || sim?.kind === 'reject'
            ? '#c2412c'
            : sim?.kind === 'deliver' && sim.shelterId === sh.id
              ? '#16b37d'
              : sh.surplusBlankets > 0 || sh.surplusJackets > 0
                ? '#c97a37'
                : done
                  ? '#168663'
                  : '#2c7e9e';
          orb.material.color.set(color);
          const pulse = sim?.shelterId === sh.id && !reduced ? 1.2 + Math.sin(t * 0.01) * 0.2 : 1;
          orb.scale.setScalar(pulse);
          if (!reduced) {
            orb.position.y = 2.22 + Math.sin(t * 0.003) * 0.08;
            orb.rotation.y = t * 0.0014;
          }
        });

        const sig = b.pickups.map((p) => `${p.id}:${p.status}:${p.owner}`).join('|');
        if (sig !== lastSig) {
          lastSig = sig;
          rebuildRoutes(b);
        }
      }

      packets.forEach((pk) => {
        const entry = routeMap.get(pk.id);
        if (!entry) return;
        const isSim = sim && sim.pickupId === pk.id;
        if (isSim && sim.kind === 'deliver') {
          const u = Math.min(1, Math.max(0, sim.progress));
          pk.curve.getPointAt(u, pk.mesh.position);
          pk.mesh.position.y += Math.sin(u * Math.PI) * 0.35;
          pk.mesh.visible = true;
          pk.halo.visible = true;
          pk.halo.position.copy(pk.mesh.position);
          entry.pktMat.color.set('#16b37d');
          entry.haloMat.color.set('#16b37d');
          entry.tubeMat.color.set('#16b37d');
          entry.tubeMat.opacity = 1;
        } else if (isSim && sim.kind === 'reject') {
          const u = Math.min(0.45, Math.max(0.05, sim.progress * 0.45));
          pk.curve.getPointAt(u, pk.mesh.position);
          pk.mesh.visible = true;
          pk.halo.visible = true;
          pk.halo.position.copy(pk.mesh.position);
          entry.pktMat.color.set('#c2412c');
          entry.haloMat.color.set('#c2412c');
          entry.tubeMat.color.set('#c2412c');
        } else if (isSim && sim.kind === 'claim') {
          pk.curve.getPointAt(0.08, pk.mesh.position);
          pk.mesh.visible = true;
          pk.halo.visible = true;
          pk.halo.position.copy(pk.mesh.position);
          entry.pktMat.color.set('#2c7e9e');
          entry.haloMat.color.set('#2c7e9e');
        } else {
          pk.halo.visible = false;
          if (!reduced && (entry.status === 'CLAIMED' || entry.status === 'DELIVERED')) {
            const u = pk.done ? 0.98 : (t * 0.00038 + pk.offset) % 1;
            pk.curve.getPointAt(u, pk.mesh.position);
          }
        }
      });

      renderer.render(scene, camera);
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  if (fallback) {
    return <p className="inv-fallback">3D WebGL unavailable — live backend inventory cards shown below.</p>;
  }
  return (
    <div className="inv-scene-wrap">
      <div className="inv-scene-legend">
        <span><i className="leg-b" /> Blankets</span>
        <span><i className="leg-j" /> Jackets</span>
        <span><i className="leg-o" /> Open</span>
        <span><i className="leg-c" /> Claimed</span>
        <span><i className="leg-d" /> Delivered</span>
      </div>
      {activeSim && (
        <div className={`inv-sim-banner inv-sim-${activeSim.kind}`} role="status">
          <strong>{activeSim.label}</strong>
          <div className="inv-sim-track"><i style={{ width: `${Math.round(activeSim.progress * 100)}%` }} /></div>
        </div>
      )}
      <div className="inv-scene-viewport" ref={host} aria-label="3D inventory simulation of 3 collection points and 2 shelters" />
    </div>
  );
}
