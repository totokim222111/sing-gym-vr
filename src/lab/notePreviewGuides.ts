import * as T from 'three';
import { DUCK_BAR_HALF_WIDTH } from '../game/bodyJudge';

const depth = 78;
const pathLimit = 160;
const tint = { value: new T.Color('#d1f5ff') };

export class PreviewGuides {
  private readonly grid = new T.Mesh(
    new T.PlaneGeometry(2.8, depth).rotateX(-Math.PI / 2).translate(0, .009, -depth / 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { tint },
      vertexShader: `
        varying vec2 floorPoint;
        void main() {
          floorPoint = position.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 tint;
        varying vec2 floorPoint;
        void main() {
          vec2 cell = floorPoint / vec2(${DUCK_BAR_HALF_WIDTH / 3}, 1.25);
          vec2 pixel = max(fwidth(cell), vec2(.0001));
          vec2 distanceToLine = abs(fract(cell + .5) - .5) / pixel;
          vec2 line = (1.0 - smoothstep(.25, 1.0, distanceToLine)) * (1.0 - smoothstep(.25, .6, pixel));
          float fade = 1.0 - smoothstep(2.0, ${depth.toFixed(1)}, -floorPoint.y);
          gl_FragColor = vec4(tint, .11 * max(line.x, line.y) * fade);
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  private readonly positions = new T.BufferAttribute(new Float32Array(pathLimit * 6), 3).setUsage(T.DynamicDrawUsage);
  private readonly paths = new T.LineSegments(new T.BufferGeometry(), new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { tint },
    vertexShader: `
      attribute float strength;
      varying float alpha;
      void main() {
        alpha = strength * (1.0 - smoothstep(4.0, 55.0, -position.z));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 tint;
      varying float alpha;
      void main() {
        gl_FragColor = vec4(tint, .07 * alpha);
        #include <colorspace_fragment>
      }
    `,
  }));
  private count = 0;

  constructor(scene: T.Scene) {
    this.grid.renderOrder = -8;
    this.paths.renderOrder = -7;
    this.paths.frustumCulled = false;
    this.paths.geometry.setAttribute('position', this.positions);
    this.paths.geometry.setAttribute('strength', new T.Float32BufferAttribute(
      Array.from({ length: pathLimit * 2 }, (_, index) => 1 - index % 2), 1));
    scene.add(this.grid, this.paths);
  }

  begin(visible: boolean) {
    this.grid.visible = visible;
    this.count = 0;
  }

  path(x: number, y: number, z: number, tail: number) {
    if (this.count >= this.positions.count || z - tail < .4) return;
    this.positions.setXYZ(this.count++, x, y, z);
    this.positions.setXYZ(this.count++, x, y, tail);
  }

  end() {
    this.paths.visible = this.count > 0;
    if (!this.count) return;
    this.paths.geometry.setDrawRange(0, this.count);
    this.positions.addUpdateRange(0, this.count * 3);
    this.positions.needsUpdate = true;
  }

  dispose() {
    for (const guide of [this.grid, this.paths]) {
      guide.geometry.dispose();
      guide.material.dispose();
    }
  }
}
