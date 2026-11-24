import * as THREE from '/vendor/three.module.js';
import { GLTFLoader } from '/vendor/GLTFLoader.js';

// One WebGL context and one skinned model are shared by the panorama and
// expanded room. Existing DOM positions are the source of truth for focus.
export async function mountFann3D({ room, mini, board, isPaused, isAmbientPaused = isPaused }) {
  let renderer, frame = 0, disposed = false;
  const svgNs = 'http://www.w3.org/2000/svg';
  const miniBox = document.createElementNS(svgNs, 'foreignObject');
  for (const [name, value] of Object.entries({x:0, y:644, width:66, height:123, 'pointer-events':'none'})) miniBox.setAttribute(name, value);
  const miniHost = document.createElement('div');
  miniHost.className = 'fann-3d-mini-host';
  miniBox.append(miniHost);
  const roomHost = document.createElement('div');
  roomHost.className = 'fann-3d-room-host';
  room.append(roomHost);
  mini.append(miniBox);

  const fallback = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    room.classList.remove('fann-3d-ready');
    mini.classList.remove('fann-3d-ready');
    delete room.dataset.renderer;
    delete mini.dataset.renderer;
    resizeObserver?.disconnect();
    roomHost.remove();
    miniBox.remove();
    renderer?.dispose();
  };
  let resizeObserver;
  try {
    renderer = new THREE.WebGLRenderer({ alpha:true, antialias:true, powerPreference:'low-power' });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.domElement.className = 'fann-3d-canvas';
    renderer.domElement.addEventListener('webglcontextlost', fallback, {once:true});
    const gltf = await new GLTFLoader().loadAsync('/fann-3d.glb');
    if (disposed) return;
    const idle = gltf.animations.find(a => a.name === 'Fann_Tech_Idle');
    const walk = gltf.animations.find(a => a.name === 'Fann_Tech_Walk_InPlace');
    const talk = gltf.animations.find(a => a.name === 'Fann_Talk');
    if (!idle || !walk || !gltf.scene) throw new Error('Fann model is missing required animation');
    const scene = new THREE.Scene();
    const model = gltf.scene;
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    if (!Number.isFinite(size.y) || size.y <= 0) throw new Error('Invalid Fann model bounds');
    model.position.set(-center.x, -box.min.y, -center.z);
    const actor = new THREE.Group();
    actor.scale.setScalar(1.7 / size.y);
    // The exported rig rotates its original +X forward direction to +Z.
    // An idle character looks away from the viewer towards the screens.
    actor.rotation.y = Math.PI;
    actor.add(model);
    scene.add(actor);
    scene.add(new THREE.HemisphereLight(0xf1fbff, 0x596a76, 2.0));
    const key = new THREE.DirectionalLight(0xffe2ba, 2.4); key.position.set(2, 4, 4); scene.add(key);
    const rim = new THREE.DirectionalLight(0x76dbe6, 1.2); rim.position.set(-3, 2, -3); scene.add(rim);
    const camera = new THREE.OrthographicCamera(-0.76, 0.76, 1.22, -1.22, 0.01, 50);
    camera.position.set(0, 2.4, 5); camera.lookAt(0, 0.85, 0);
    const mixer = new THREE.AnimationMixer(model);
    const idleAction = mixer.clipAction(idle), walkAction = mixer.clipAction(walk);
    const talkAction = talk ? mixer.clipAction(talk) : idleAction;
    idleAction.play();
    let action = idleAction, actionName = 'idle', last = performance.now(), targetHost = null;
    let previousSample = null;
    // A cycle advances approximately 0.71 character heights. Match each
    // animation update to actual CSS travel, including easing and pauses.
    // This is an approximation for this particular in-place walk clip.
    const distancePerCycle = 0.71;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const syncHost = () => {
      const host = board.classList.contains('open') && room.isConnected ? roomHost : miniHost;
      if (host !== targetHost) { host.append(renderer.domElement); targetHost = host; previousSample = null; }
      const rect = host.getBoundingClientRect();
      if (rect.width && rect.height) {
        const w = Math.max(1, Math.round(rect.width)), h = Math.max(1, Math.round(rect.height));
        const sz = renderer.getSize(new THREE.Vector2());
        if (sz.x !== w || sz.y !== h) renderer.setSize(w, h, false);
        const aspect = w / h;
        // Match the earlier full-height standing artwork while keeping the
        // foot of the model anchored near the bottom of both hosts.
        camera.top = 0.86; camera.bottom = -0.86;
        camera.left = -0.86 * aspect; camera.right = 0.86 * aspect;
        camera.updateProjectionMatrix();
      }
    };
    resizeObserver = new ResizeObserver(syncHost);
    resizeObserver.observe(roomHost); resizeObserver.observe(miniHost);
    syncHost();
    const render = now => {
      if (disposed) return;
      frame = requestAnimationFrame(render);
      if (document.hidden) { last = now; previousSample = null; return; }
      syncHost();
      const dt = Math.min(0.08, Math.max(0, (now - last) / 1000)); last = now;
      const talking = room.dataset.conversation === 'open';
      const moving = room.dataset.motion === 'walk' && !reduced.matches && !talking;
      const actorElement = targetHost === roomHost ? room : mini;
      const reference = actorElement.parentElement;
      const rect = targetHost.getBoundingClientRect();
      const referenceRect = reference?.getBoundingClientRect();
      const sample = referenceRect && rect.height > 0 ? {
        x: rect.left + rect.width / 2 - referenceRect.left,
        height: rect.height
      } : null;
      let gaitRate = 0;
      if (sample && previousSample && moving && dt > 0 &&
          Math.abs(sample.height - previousSample.height) < sample.height * 0.02) {
        // Distance is measured relative to the room, so page scrolling does
        // not make an idle character walk. Height changes reset measurement.
        gaitRate = Math.min(3, Math.abs(sample.x - previousSample.x) /
          (sample.height * distancePerCycle * dt) * walk.duration);
      }
      previousSample = sample;
      walkAction.setEffectiveTimeScale(gaitRate);
      const nextName = talking && talk ? 'talk' : moving ? 'walk' : 'idle';
      if (nextName !== actionName) {
        const next = nextName === 'talk' ? talkAction : moving ? walkAction : idleAction;
        if (isAmbientPaused() || reduced.matches) { action.stop(); next.reset().play(); mixer.update(0); }
        else { next.reset().fadeIn(0.18).play(); action.fadeOut(0.18); }
        action = next; actionName = nextName;
      }
      // The GLB's rig root turns its forward axis to +Z in scene space.
      // Face along the screen while walking, and towards it when standing.
      const desired = talking ? 0 : moving ? (room.dataset.direction === 'left' ? -Math.PI / 2 : Math.PI / 2) : Math.PI;
      const diff = Math.atan2(Math.sin(desired - actor.rotation.y), Math.cos(desired - actor.rotation.y));
      // A deliberate click can turn the character even when ambient motion is paused.
      if (talking) {
        if (reduced.matches) actor.rotation.y = desired;
        else actor.rotation.y += diff * Math.min(1, dt * 6);
        if (!isAmbientPaused() && !reduced.matches) mixer.update(dt);
      } else if (!isPaused() && !reduced.matches) { actor.rotation.y += diff * Math.min(1, dt * 6); mixer.update(dt); }
      else if (reduced.matches) actor.rotation.y = Math.PI;
      renderer.render(scene, camera);
      if (!room.classList.contains('fann-3d-ready')) {
        room.classList.add('fann-3d-ready'); mini.classList.add('fann-3d-ready');
        room.dataset.renderer = '3d'; mini.dataset.renderer = '3d';
      }
    };
    frame = requestAnimationFrame(render);
    return { dispose:fallback };
  } catch (error) {
    fallback();
    return null;
  }
}
