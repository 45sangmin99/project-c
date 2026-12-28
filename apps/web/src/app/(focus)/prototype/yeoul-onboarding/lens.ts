import {
  DepthTexture,
  HalfFloatType,
  MathUtils,
  NoBlending,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { DISPLAY } from './camera';

// 투명한 픽셀은 실제 잠금화면 DOM이다. 심도, 노출, 주변부 감광은 3D 공간에만 적용한다.
const FRAGMENT = `
  uniform sampler2D photo, depth;
  uniform vec2 pixel, framing;
  uniform float focus, aperture, nearClip, farClip;
  varying vec2 p;
  void main() {
    vec4 center = texture2D(photo,p);
    if (center.a < .001) {
      gl_FragColor=vec4(0.);
      return;
    }
    float z = texture2D(depth,p).r;
    float distanceM = nearClip*farClip/(farClip-z*(farClip-nearClip));
    float radius = min(4., aperture*abs(1.-focus/distanceM));
    vec4 sum = center;
    if (radius>.38) {
      for (int i=0; i<12; i++) {
        float theta=float(i)*2.39996;
        vec2 offset=vec2(cos(theta),sin(theta))*sqrt((float(i)+.5)/12.);
        sum+=texture2D(photo,p+offset*radius*pixel);
      }
    }
    vec3 color = sum.rgb/max(.01,sum.a);
    vec2 edge=(p*2.-1.)*framing;
    color *= 1.-.138*dot(edge,edge);
    // 밝은 창 주변에는 계조를 남기고 암부에는 푸른 반사광을 남긴다.
    color = max(color-.009,0.);
    color = color*(1.16+color*.49)/(1.+color*.64);
    color *= vec3(1.045,1.,.95);
    color += vec3(.0015,.003,.006);
    gl_FragColor = vec4(color,center.a);
    #include <colorspace_fragment>
    gl_FragColor.rgb *= center.a;
  }
`;

export function createLens(
  renderer: WebGLRenderer,
  camera: PerspectiveCamera,
): {
  prepare(scene: Scene): void;
  render(scene: Scene, time: number): void;
  dispose(): void;
} {
  const target = new WebGLRenderTarget(1, 1, {
    type: renderer.extensions.has('EXT_color_buffer_float')
      ? HalfFloatType
      : UnsignedByteType,
    depthTexture: new DepthTexture(1, 1),
    samples: 2,
  });
  const uniforms = {
    photo: { value: target.texture },
    depth: { value: target.depthTexture },
    pixel: { value: new Vector2() },
    framing: { value: new Vector2() },
    focus: { value: 0 },
    aperture: { value: 0 },
    nearClip: { value: camera.near },
    farClip: { value: camera.far },
  };
  const shader = new ShaderMaterial({
    uniforms,
    blending: NoBlending,
    depthWrite: false,
    depthTest: false,
    vertexShader:
      'varying vec2 p; void main(){p=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: FRAGMENT,
  });
  const output = new FullScreenQuad(shader);
  return {
    prepare(scene) {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
    },
    render(scene: Scene, time: number) {
      const { width, height } = renderer.domElement;
      target.setSize(width, height);
      uniforms.pixel.value.set(1 / width, 1 / height);
      // 포스터에서 잘라낸 구도와 같은 렌즈 감광으로 재생을 시작한다.
      const entry = 1 - MathUtils.smoothstep(time, 0, 1.6);
      const span = Math.tan(MathUtils.degToRad(camera.fov / 2));
      uniforms.framing.value.set(
        MathUtils.lerp(1, (camera.aspect * span) / 1.56, entry),
        MathUtils.lerp(1, span / 0.96, entry),
      );
      const grab =
        MathUtils.smoothstep(time, 3.77, 4.63) -
        MathUtils.smoothstep(time, 5.35, 5.98);
      const seated = MathUtils.smoothstep(time, 6.13, 6.95);
      const focus = MathUtils.lerp(
        MathUtils.lerp(2.4, 0.72, MathUtils.smoothstep(time, 2.8, 4.2)),
        0.56,
        grab,
      );
      uniforms.focus.value = MathUtils.lerp(
        focus,
        DISPLAY.x - camera.position.x,
        seated,
      );
      uniforms.aperture.value = 0.45 + grab * 1.72 + seated * 4;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      output.render(renderer);
    },
    dispose() {
      target.dispose();
      output.dispose();
      shader.dispose();
    },
  };
}
