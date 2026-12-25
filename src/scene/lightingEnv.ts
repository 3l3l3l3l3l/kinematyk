import * as THREE from 'three';

export type LightingPreset = 'hall' | 'studio' | 'dark';

/**
 * Builds a procedural factory skylight environment scene for PMREMGenerator.
 * Linear overhead ceiling light strips create crisp elongated KeyShot-style reflections
 * on curved painted armor, brushed aluminum, and copper welding nozzles.
 */
export function buildIndustrialEnvRT(
  pmrem: THREE.PMREMGenerator,
  preset: LightingPreset,
): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();

  const wallCol = preset === 'dark' ? 0x1e293b : preset === 'studio' ? 0xf1f5f9 : 0xdde3ea;
  const floorCol = preset === 'dark' ? 0x0f172a : 0x9aa6b4;
  const stripCol = preset === 'dark' ? 0xc7d2fe : 0xffffff;
  const stripInt = preset === 'dark' ? 1.8 : preset === 'studio' ? 3.2 : 2.6;

  // Enclosing hall box
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(16, 16, 9),
    new THREE.MeshBasicMaterial({ color: wallCol, side: THREE.BackSide }),
  );
  envScene.add(box);

  // Darker floor bounce panel
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 16),
    new THREE.MeshBasicMaterial({ color: floorCol }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -4.4;
  envScene.add(floor);

  // Overhead industrial skylight strips (produce crisp curved specular highlights!)
  const stripMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(stripCol).multiplyScalar(stripInt),
  });
  for (const sx of [-4.2, 0, 4.2]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 11.5), stripMat);
    strip.rotation.x = Math.PI / 2;
    strip.position.set(sx, 4.42, 0);
    envScene.add(strip);
  }

  // Warm side accent softbox
  const sideWarm = new THREE.Mesh(
    new THREE.PlaneGeometry(7.5, 2.2),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(preset === 'dark' ? 0x64748b : 0xfff5e4).multiplyScalar(preset === 'dark' ? 1.1 : 1.7),
    }),
  );
  sideWarm.rotation.y = -Math.PI / 2;
  sideWarm.position.set(7.9, 1.4, 0);
  envScene.add(sideWarm);

  // Cool opposite fill softbox
  const sideCool = new THREE.Mesh(
    new THREE.PlaneGeometry(7.5, 2.8),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(preset === 'dark' ? 0x3b82f6 : 0xdbeafe).multiplyScalar(preset === 'dark' ? 0.9 : 1.5),
    }),
  );
  sideCool.rotation.y = Math.PI / 2;
  sideCool.position.set(-7.9, 1.2, 0);
  envScene.add(sideCool);

  const rt = pmrem.fromScene(envScene, 0.03);
  envScene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return rt;
}
