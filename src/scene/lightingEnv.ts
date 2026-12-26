import * as THREE from 'three';

export type LightingPreset = 'hall' | 'studio' | 'dark';

/**
 * Builds a procedural industrial bay skylight & softbox environment for PMREMGenerator.
 * Crisp overhead high-bay LED strips and opposing warm/cool bounce panels produce
 * realistic elongated reflections on powder-coated armor, brushed steel, and anodized joints.
 */
export function buildIndustrialEnvRT(
  pmrem: THREE.PMREMGenerator,
  preset: LightingPreset,
): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();

  const wallCol = preset === 'dark' ? 0x11161d : preset === 'studio' ? 0xcfd6df : 0x2d343e;
  const ceilCol = preset === 'dark' ? 0x0b0f14 : preset === 'studio' ? 0xdde3ea : 0x242b34;
  const floorCol = preset === 'dark' ? 0x0d1117 : preset === 'studio' ? 0x8e99a6 : 0x20252c;
  const stripCol = preset === 'dark' ? 0xdbeafe : preset === 'studio' ? 0xf8fafc : 0xfff8ee;
  const stripInt = preset === 'dark' ? 2.0 : preset === 'studio' ? 2.3 : 2.6;

  // Enclosing industrial hall shell
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(16, 9, 16),
    new THREE.MeshBasicMaterial({ color: wallCol, side: THREE.BackSide }),
  );
  envScene.add(box);

  // Ceiling structural deck (slightly darker between skylight fixtures for sharp metallic contrast)
  const ceil = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 16),
    new THREE.MeshBasicMaterial({ color: ceilCol }),
  );
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = 4.46;
  envScene.add(ceil);

  // Grounded concrete floor bounce
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 16),
    new THREE.MeshBasicMaterial({ color: floorCol }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -4.46;
  envScene.add(floor);

  // Linear high-bay LED ceiling light strips (sharp specular ribbons on curved robot castings)
  const stripMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(stripCol).multiplyScalar(stripInt),
  });
  for (const sx of [-4.4, -1.4, 1.4, 4.4]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 11.8), stripMat);
    strip.rotation.x = Math.PI / 2;
    strip.position.set(sx, 4.42, 0);
    envScene.add(strip);
  }

  // Secondary cross light batten for crisp rim wrap on spherical wrists & flanges
  const crossStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(10.5, 0.55),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xe6f0ff).multiplyScalar(preset === 'dark' ? 1.5 : 2.3),
    }),
  );
  crossStrip.rotation.x = Math.PI / 2;
  crossStrip.position.set(0, 4.4, -4.8);
  envScene.add(crossStrip);

  // Warm key softbox panel (right/front-side industrial bay windows)
  const sideWarm = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 2.5),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(preset === 'dark' ? 0x64748b : 0xffeed6).multiplyScalar(
        preset === 'dark' ? 0.85 : preset === 'studio' ? 1.45 : 1.75,
      ),
    }),
  );
  sideWarm.rotation.y = -Math.PI / 2;
  sideWarm.position.set(7.92, 1.45, 0.4);
  envScene.add(sideWarm);

  // Cool opposite fill/rim softbox panel
  const sideCool = new THREE.Mesh(
    new THREE.PlaneGeometry(7.8, 2.8),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(preset === 'dark' ? 0x3b82f6 : 0xc8def8).multiplyScalar(
        preset === 'dark' ? 0.85 : preset === 'studio' ? 1.45 : 1.75,
      ),
    }),
  );
  sideCool.rotation.y = Math.PI / 2;
  sideCool.position.set(-7.92, 1.25, -0.4);
  envScene.add(sideCool);

  // Subtle rear highlight strip so brushed steel cylinders never fall flat
  const rearStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(8.5, 1.3),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xdbeafe).multiplyScalar(preset === 'dark' ? 1.0 : 1.4),
    }),
  );
  rearStrip.position.set(0, 1.8, -7.92);
  envScene.add(rearStrip);

  const rt = pmrem.fromScene(envScene, 0.025);
  envScene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return rt;
}
