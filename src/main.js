import * as THREE from 'three';
import './style.css';

const canvas = document.querySelector('#scene');
const mediaInput = document.querySelector('#media-input');
const mediaStatus = document.querySelector('#media-status');
const coordinateX = document.querySelector('#coordinate-x');
const coordinateY = document.querySelector('#coordinate-y');

const scene = new THREE.Scene();
scene.background = new THREE.Color('#090c14');
scene.fog = new THREE.FogExp2('#090c14', 0.045);

const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
camera.position.set(0, 0, 8.5);

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
} catch {
  mediaStatus.textContent = 'WebGL is unavailable in this browser.';
  mediaInput.disabled = true;
  throw new Error('Unable to initialize WebGL.');
}

renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;

scene.add(new THREE.AmbientLight('#a9c5d6', 1.4));

const keyLight = new THREE.PointLight('#78e4d1', 42, 20);
keyLight.position.set(-3.5, 2.5, 4);
scene.add(keyLight);

const fillLight = new THREE.PointLight('#9179ff', 28, 18);
fillLight.position.set(3.5, -1.5, 3);
scene.add(fillLight);

const sculpture = new THREE.Group();
sculpture.position.set(-1.35, 0.05, 0);
scene.add(sculpture);

const core = new THREE.Mesh(
  new THREE.IcosahedronGeometry(1.05, 3),
  new THREE.MeshStandardMaterial({
    color: '#58cdbb',
    emissive: '#123d3a',
    emissiveIntensity: 0.6,
    metalness: 0.45,
    roughness: 0.28,
    wireframe: true,
    transparent: true,
    opacity: 0.65,
  }),
);
sculpture.add(core);

const innerCore = new THREE.Mesh(
  new THREE.IcosahedronGeometry(0.78, 2),
  new THREE.MeshStandardMaterial({
    color: '#b5fff1',
    emissive: '#236e61',
    emissiveIntensity: 0.45,
    metalness: 0.35,
    roughness: 0.2,
    flatShading: true,
  }),
);
sculpture.add(innerCore);

const rings = [];
for (const [radius, tilt, color] of [
  [1.4, 0.35, '#6ddcca'],
  [1.63, -0.62, '#a28aff'],
]) {
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(radius, 0.008, 8, 160),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.52 }),
  );
  ring.rotation.set(tilt, 0.2, 0.25);
  sculpture.add(ring);
  rings.push(ring);
}

const starPositions = new Float32Array(360 * 3);
for (let i = 0; i < starPositions.length; i += 3) {
  starPositions[i] = (Math.random() - 0.5) * 17;
  starPositions[i + 1] = (Math.random() - 0.5) * 9;
  starPositions[i + 2] = (Math.random() - 0.5) * 8 - 1;
}
const starGeometry = new THREE.BufferGeometry();
starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
const stars = new THREE.Points(
  starGeometry,
  new THREE.PointsMaterial({ color: '#d8e6ff', size: 0.018, transparent: true, opacity: 0.7 }),
);
scene.add(stars);

function createPlaceholderTexture() {
  const art = document.createElement('canvas');
  art.width = 960;
  art.height = 640;
  const context = art.getContext('2d');
  const gradient = context.createLinearGradient(0, 0, art.width, art.height);
  gradient.addColorStop(0, '#162d38');
  gradient.addColorStop(0.48, '#416b72');
  gradient.addColorStop(1, '#a28372');
  context.fillStyle = gradient;
  context.fillRect(0, 0, art.width, art.height);

  const glow = context.createRadialGradient(620, 280, 20, 600, 300, 360);
  glow.addColorStop(0, 'rgba(201, 255, 231, .75)');
  glow.addColorStop(1, 'rgba(201, 255, 231, 0)');
  context.fillStyle = glow;
  context.fillRect(0, 0, art.width, art.height);

  context.strokeStyle = 'rgba(245, 255, 251, .56)';
  context.lineWidth = 2;
  context.beginPath();
  context.arc(600, 300, 165, 0, Math.PI * 2);
  context.stroke();
  context.font = '500 22px sans-serif';
  context.letterSpacing = '5px';
  context.fillStyle = 'rgba(255, 255, 255, .84)';
  context.fillText('YOUR MEDIA, IN MOTION', 58, 566);

  const texture = new THREE.CanvasTexture(art);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const mediaMaterial = new THREE.MeshBasicMaterial({
  map: createPlaceholderTexture(),
  side: THREE.DoubleSide,
});
const mediaPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.55, 1.7), mediaMaterial);
mediaPlane.position.set(1.55, 0.08, 0);
scene.add(mediaPlane);

const frame = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.PlaneGeometry(2.59, 1.74)),
  new THREE.LineBasicMaterial({ color: '#d6e5e9', transparent: true, opacity: 0.48 }),
);
frame.position.copy(mediaPlane.position);
frame.position.z += 0.015;
scene.add(frame);

const pointer = new THREE.Vector2();
const targetPointer = new THREE.Vector2();
let activeVideo;
let activeObjectUrl;

function resize() {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return;
  camera.aspect = width / height;
  camera.position.z = width < 680 ? 10 : 8.5;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}

function releaseMedia() {
  if (activeVideo) {
    activeVideo.pause();
    activeVideo.removeAttribute('src');
    activeVideo.load();
    activeVideo = undefined;
  }
  if (activeObjectUrl) {
    URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = undefined;
  }
  mediaMaterial.map?.dispose();
  mediaPlane.scale.set(1, 1, 1);
}

mediaInput.addEventListener('change', () => {
  const file = mediaInput.files?.[0];
  if (!file) return;
  if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
    mediaStatus.textContent = 'Choose an image or video file.';
    mediaInput.value = '';
    return;
  }

  releaseMedia();
  const mediaUrl = new URL(URL.createObjectURL(file));
  if (mediaUrl.protocol !== 'blob:' || mediaUrl.origin !== window.location.origin) {
    URL.revokeObjectURL(mediaUrl.href);
    mediaStatus.textContent = 'Could not load this media file.';
    return;
  }
  activeObjectUrl = mediaUrl.href;
  const objectUrl = mediaUrl.href;

  if (file.type.startsWith('video/')) {
    const video = document.createElement('video');
    video.src = objectUrl;
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.addEventListener('loadedmetadata', () => {
      if (objectUrl !== activeObjectUrl) return;
      const aspect = video.videoWidth / video.videoHeight;
      mediaPlane.scale.set(aspect > 1.5 ? 1 : aspect / 1.5, aspect > 1.5 ? 1.5 / aspect : 1, 1);
      mediaStatus.textContent = `Playing ${file.name}`;
    }, { once: true });
    video.addEventListener('error', () => {
      if (objectUrl !== activeObjectUrl) return;
      mediaStatus.textContent = 'Could not load this video.';
      releaseMedia();
    }, { once: true });
    activeVideo = video;
    const texture = new THREE.VideoTexture(video);
    texture.colorSpace = THREE.SRGBColorSpace;
    mediaMaterial.map = texture;
    mediaMaterial.needsUpdate = true;
    video.play().catch(() => {
      if (objectUrl === activeObjectUrl) mediaStatus.textContent = 'Unable to play this video.';
    });
  } else {
    const image = new Image();
    image.onload = () => {
      if (objectUrl !== activeObjectUrl) return;
      const texture = new THREE.Texture(image);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.needsUpdate = true;
      mediaMaterial.map = texture;
      mediaMaterial.needsUpdate = true;
      const aspect = image.naturalWidth / image.naturalHeight;
      mediaPlane.scale.set(aspect > 1.5 ? 1 : aspect / 1.5, aspect > 1.5 ? 1.5 / aspect : 1, 1);
      mediaStatus.textContent = `Displaying ${file.name}`;
    };
    image.onerror = () => {
      if (objectUrl !== activeObjectUrl) return;
      mediaStatus.textContent = 'Could not load this image.';
      releaseMedia();
    };
    image.src = objectUrl;
  }
});

canvas.addEventListener('pointermove', (event) => {
  const bounds = canvas.getBoundingClientRect();
  targetPointer.x = ((event.clientX - bounds.left) / bounds.width - 0.5) * 2;
  targetPointer.y = ((event.clientY - bounds.top) / bounds.height - 0.5) * 2;
  coordinateX.textContent = targetPointer.x.toFixed(2);
  coordinateY.textContent = targetPointer.y.toFixed(2);
});

canvas.addEventListener('pointerleave', () => targetPointer.set(0, 0));
window.addEventListener('resize', resize);
resize();

const timer = new THREE.Timer();
timer.connect(document);
function animate() {
  timer.update();
  const elapsed = timer.getElapsed();
  pointer.lerp(targetPointer, 0.035);
  sculpture.rotation.y = elapsed * 0.12 + pointer.x * 0.12;
  sculpture.rotation.x = Math.sin(elapsed * 0.22) * 0.08 + pointer.y * 0.08;
  core.rotation.y = -elapsed * 0.08;
  innerCore.rotation.y = elapsed * 0.06;
  rings[0].rotation.z = elapsed * 0.08;
  rings[1].rotation.x = -0.62 + Math.sin(elapsed * 0.16) * 0.04;
  mediaPlane.position.y = 0.08 + Math.sin(elapsed * 0.65) * 0.035;
  frame.position.y = mediaPlane.position.y;
  stars.rotation.y = elapsed * 0.006;
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}
animate();
