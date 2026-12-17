import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { Diagram3DSpec } from '../../shared/types';

interface Props {
  spec: Diagram3DSpec;
  widthPx: number;
  heightPx: number;
}

function buildDiagramScene(kind: Diagram3DSpec['kind']): THREE.Group {
  const group = new THREE.Group();

  if (kind === 'hardware_board') {
    // PCB board + stacked exploded camera module (inspired by hello.mov Raspberry Pi demo)
    const pcbGeo = new THREE.BoxGeometry(2.6, 0.14, 1.8);
    const pcbMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.45, metalness: 0.15 });
    const pcb = new THREE.Mesh(pcbGeo, pcbMat);
    pcb.position.set(0, -0.55, 0);
    group.add(pcb);

    // CPU & GPIO pins
    const cpu = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.1, 0.65),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.3 }),
    );
    cpu.position.set(-0.2, -0.43, 0.1);
    group.add(cpu);

    const pins = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.14, 0.24),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.25 }),
    );
    pins.position.set(0, -0.42, -0.68);
    group.add(pins);

    // Ribbon cable rising vertically to exploded camera PCB
    const ribbon = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 1.05, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 }),
    );
    ribbon.position.set(0.65, 0.12, 0.2);
    group.add(ribbon);

    const camBoard = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.1, 1.1),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.4 }),
    );
    camBoard.position.set(0.35, 0.72, 0.2);
    camBoard.rotation.z = -0.18;
    group.add(camBoard);

    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.28, 0.24, 24),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.7, roughness: 0.2 }),
    );
    lens.position.set(0.38, 0.86, 0.2);
    lens.rotation.z = -0.18;
    group.add(lens);
  } else if (kind === 'blueprint_aircraft') {
    const mat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true });
    const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.18, 3.1, 14), mat);
    fuselage.rotation.z = Math.PI / 2;
    group.add(fuselage);

    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.05, 3.0), mat);
    wing.position.set(0.1, 0.05, 0);
    group.add(wing);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.65, 0.06), mat);
    tail.position.set(-1.3, 0.35, 0);
    group.add(tail);

    const hStab = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.04, 1.1), mat);
    hStab.position.set(-1.3, 0.1, 0);
    group.add(hStab);
  } else if (kind === 'geometry_prism') {
    const prismGeo = new THREE.ConeGeometry(1.25, 1.85, 3);
    const wire = new THREE.LineSegments(
      new THREE.EdgesGeometry(prismGeo),
      new THREE.LineBasicMaterial({ color: 0xf97316 }),
    );
    const fill = new THREE.Mesh(
      prismGeo,
      new THREE.MeshStandardMaterial({ color: 0xfb923c, transparent: true, opacity: 0.24 }),
    );
    group.add(fill);
    group.add(wire);
  } else {
    // flowchart_nodes
    const nodeMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.35 });
    const positions = [
      [-1.1, 0.45, 0],
      [0, 0, 0],
      [1.1, -0.45, 0],
    ];
    for (const [x, y, z] of positions) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.45), nodeMat);
      box.position.set(x, y, z);
      group.add(box);
    }
    const lineMat = new THREE.LineBasicMaterial({ color: 0x93c5fd });
    const pts = positions.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat));
  }

  return group;
}

export function Diagram3DWidget({ spec, widthPx, heightPx }: Props) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      return;
    }

    renderer.setSize(widthPx, heightPx);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, widthPx / Math.max(1, heightPx), 0.1, 100);
    camera.position.set(2.4, 1.85, 3.3);
    camera.lookAt(0, 0, 0);

    scene.add(new THREE.AmbientLight(0xffffff, 1.1));
    const dir = new THREE.DirectionalLight(0xffffff, 1.5);
    dir.position.set(3, 5, 4);
    scene.add(dir);

    const model = buildDiagramScene(spec.kind);
    scene.add(model);

    let animId = 0;
    const renderLoop = () => {
      model.rotation.y += 0.008;
      renderer?.render(scene, camera);
      animId = requestAnimationFrame(renderLoop);
    };
    renderLoop();

    return () => {
      cancelAnimationFrame(animId);
      renderer?.dispose();
      el.innerHTML = '';
    };
  }, [spec.kind, widthPx, heightPx]);

  return (
    <div
      style={{
        position: 'relative',
        width: widthPx,
        height: heightPx,
        borderRadius: 14,
        background: spec.kind === 'blueprint_aircraft' ? 'rgba(9, 25, 58, 0.82)' : 'rgba(15, 23, 42, 0.56)',
        border: '1px solid rgba(255,255,255,0.22)',
        backdropFilter: 'blur(10px)',
        boxShadow: '0 16px 40px rgba(0,0,0,0.35)',
        overflow: 'hidden',
        animation: 'clicky-float-in 240ms ease-out',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: 8,
          left: 12,
          right: 12,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          color: '#f8fafc',
          fontSize: 12,
          fontWeight: 600,
          zIndex: 2,
        }}
      >
        <span>{spec.title}</span>
        <span style={{ fontSize: 10, color: '#93c5fd', textTransform: 'uppercase', letterSpacing: 0.6 }}>3D View</span>
      </div>

      <div ref={mountRef} style={{ width: widthPx, height: heightPx }} />

      {spec.callouts.map((c, idx) => (
        <div
          key={`${c.label}-${idx}`}
          style={{
            position: 'absolute',
            left: `${Math.round(c.xNorm * 100)}%`,
            top: `${Math.round(c.yNorm * 100)}%`,
            transform: 'translate(-50%, -50%)',
            background: 'rgba(15, 23, 42, 0.9)',
            color: '#f8fafc',
            border: '1px solid rgba(56, 189, 248, 0.55)',
            borderRadius: 999,
            padding: '2px 8px',
            fontSize: 11,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
          }}
        >
          {c.label}
        </div>
      ))}
    </div>
  );
}
