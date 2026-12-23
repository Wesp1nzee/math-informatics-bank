import {
  CatmullRomCurve3,
  Float32BufferAttribute,
  Mesh,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from "three";

// Closed centre lines sampled over one period. The third is a (2,5) torus knot.
function surface(index: number) {
  const points = Array.from({ length: 192 }, (_, i) => {
    const t = (Math.PI * 2 * i) / 192;
    const { sin, cos } = Math;
    if (index === 0)
      return new Vector3(
        sin(t) + 2 * sin(2 * t),
        cos(t) - 2 * cos(2 * t),
        -1.09 * sin(3 * t),
      );
    if (index === 1) return new Vector3(3 * sin(t), 1.86 * sin(2 * t), 1.18 * cos(t));
    const r = 2 + 0.95 * cos(5 * t);
    return new Vector3(r * cos(2 * t), r * sin(2 * t), sin(5 * t));
  });
  const radius = [0.87, 0.93, 0.58][index];
  const curve = new CatmullRomCurve3(points, true);
  const geo = new TubeGeometry(curve, 320, radius, 56, true);
  // Approximate self-shadow once in object space, independently of frame rate.
  const { position, normal } = geo.attributes;
  const ao = new Float32Array(position.count);
  const p = new Vector3(),
    n = new Vector3(),
    delta = new Vector3();
  const centres = curve.getSpacedPoints(72);
  for (let i = 0; i < ao.length; i++) {
    p.fromBufferAttribute(position, i);
    n.fromBufferAttribute(normal, i);
    let sum = 0;
    for (const centre of centres) {
      delta.subVectors(centre, p);
      const d = delta.length();
      sum += Math.max(0, delta.dot(n) + radius * 0.55) / (d * d * d);
    }
    ao[i] = Math.exp(-sum * 0.18);
  }
  geo.setAttribute("occlusion", new Float32BufferAttribute(ao, 1));
  geo.center();
  return geo;
}

// A procedural studio reflection. The lights are evaluated in view space,
// so highlights travel over the surface as the knot turns.
const vertexShader = `
attribute float occlusion;
varying vec3 N;
varying float ao;
void main(){
  ao=occlusion;
  N=normalMatrix*normal;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const fragmentShader = `
varying vec3 N;
varying float ao;
float band(float x,float w,float blur){return 1.-smoothstep(w,w+blur,abs(x));}
void main(){
 vec3 n=normalize(N);
 vec3 r=reflect(vec3(0.,0.,-1.),n);
 float h=r.y+.26*r.x+.19*sin(4.*r.x+1.3*r.z);
 float f=pow(1.-n.z,2.);
 vec3 blue=vec3(.195,.105,.94);
 vec3 lilac=vec3(.70,.685,1.);
 vec3 ink=vec3(.033,.016,.205);
 vec3 c=mix(blue,lilac,smoothstep(-.55,.9,n.y-.48*n.x));
 c=mix(c,ink,band(h+.39,.08,.54)*.97);
 c=mix(c,vec3(.33,.22,1.),band(h+.76,.06,.26));
 c=mix(c,vec3(.79,.81,1.),band(h+.96,.015,.19));
 c=mix(c,vec3(.97,.98,1.),band(h-.68,.105,.38));
 c=mix(c,blue,band(h-1.13,.05,.22)*.86);
 c=mix(c,vec3(.96,.96,1.),band(h+.1,.012,.09)*smoothstep(.0,.8,-r.x));
 c=mix(c,vec3(.09,.04,.48),band(r.x-.78+.18*r.y,.05,.2)*.75);
 c+=vec3(.53,.51,.44)*band(r.x+.65+.35*r.y,.018,.105)*smoothstep(-.24,.42,r.y);
 c+=vec3(.36,.38,.43)*band(h+.62,.005,.038)*smoothstep(-.6,.6,r.x);
 c=mix(c,vec3(.68,.75,1.),f*.86);
 c=mix(ink,c,ao);
 gl_FragColor=vec4(c,1.);
}`;

export function mountSculpture(canvas: HTMLCanvasElement, index: number) {
  const renderer = new WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  const scene = new Scene();
  const camera = new OrthographicCamera(-4.3, 4.3, 4.3, -4.3, 0.1, 30);
  camera.position.z = 12;
  const mesh = new Mesh(
    surface(index),
    new ShaderMaterial({ vertexShader, fragmentShader }),
  );
  scene.add(mesh);
  const hero = canvas.closest("section")!;
  let frame = 0,
    visible = false,
    previous = 0,
    time = 0;
  let x = 0,
    y = 0,
    dx = 0,
    dy = 0,
    turn = 0,
    drag: number | undefined,
    scroll = 0;
  function paint(now: number) {
    const elapsed = Math.min(60, now - previous);
    frame = requestAnimationFrame(paint);
    if (elapsed < 32) return;
    previous = now;
    time += elapsed * 0.0006;
    x += (dx - x) * 0.09;
    y += (dy - y) * 0.09;
    mesh.rotation.set(
      0.16 + y + 0.095 * Math.sin(time) + scroll * 0.85,
      -0.22 + x + 0.14 * Math.sin(0.69 * time),
      [0.39, -0.49, 0.12][index] + scroll * 0.6 + 0.065 * Math.sin(time),
    );
    renderer.render(scene, camera);
    if (!canvas.hasAttribute("data-ready")) canvas.setAttribute("data-ready", "");
  }
  function resize() {
    const size = Math.min(
      1050,
      Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 1.65)),
    );
    renderer.setSize(size, size, false);
  }
  function move(e: PointerEvent) {
    if (drag !== undefined) {
      turn += (e.clientX - drag) * 0.011;
      drag = e.clientX;
    }
    dx = turn + (e.clientX / innerWidth - 0.7) * 0.56;
    dy = (e.clientY / innerHeight - 0.4) * 0.43;
  }
  function down(e: PointerEvent) {
    canvas.setPointerCapture(e.pointerId);
    drag = e.clientX;
  }
  function up() {
    drag = undefined;
  }
  function onScroll() {
    scroll = Math.min(1, window.scrollY / hero.offsetHeight);
  }
  function update() {
    cancelAnimationFrame(frame);
    if (visible && !document.hidden) frame = requestAnimationFrame(paint);
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  });
  observer.observe(canvas);
  resize();
  onScroll();
  document.addEventListener("visibilitychange", update);
  window.addEventListener("resize", resize);
  window.addEventListener("scroll", onScroll);
  hero.addEventListener("pointermove", move);
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("lostpointercapture", up);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    document.removeEventListener("visibilitychange", update);
    window.removeEventListener("resize", resize);
    window.removeEventListener("scroll", onScroll);
    hero.removeEventListener("pointermove", move);
    canvas.removeEventListener("pointerdown", down);
    canvas.removeEventListener("lostpointercapture", up);
    mesh.geometry.dispose();
    mesh.material.dispose();
    renderer.dispose();
  };
}
