import * as THREE from 'three';
import type { CameraMode, CameraZoom } from '../types';
import { getTerrainHeight, resolveCameraCollisions } from '../terrain/terrainMath';

export interface CameraControllerOptions {
  domElement: HTMLElement;
  camera: THREE.PerspectiveCamera;
  initialFocusTarget: THREE.Vector3;
  onUserPanSwitchToOrbit?: () => void;
}

const _desiredCamPos = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

export class ThirdPersonCameraController {
  private readonly domElement: HTMLElement;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly onUserPanSwitchToOrbit?: () => void;

  private currentTarget = new THREE.Vector3();
  private desiredTarget = new THREE.Vector3();

  // Ângulos esféricos para visão em 3ª pessoa (acima e atrás do Coco)
  private currentAzimuth = -2.42;
  private desiredAzimuth = -2.42;

  private currentPolar = 0.62;
  private desiredPolar = 0.62;

  private currentDistance = 7.4;
  private desiredDistance = 7.4;

  private isDragging = false;
  private dragButton = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private lastPointerMovedDistance = 0;

  private keysPressed = new Set<string>();
  private mode: CameraMode = 'follow';

  constructor(options: CameraControllerOptions) {
    this.domElement = options.domElement;
    this.camera = options.camera;
    this.onUserPanSwitchToOrbit = options.onUserPanSwitchToOrbit;

    this.currentTarget.copy(options.initialFocusTarget);
    this.desiredTarget.copy(options.initialFocusTarget);

    this.bindEvents();
    this.applyCameraPosition(1);
  }

  public setMode(mode: CameraMode, cocoFocus?: THREE.Vector3): void {
    this.mode = mode;
    if (mode === 'follow' && cocoFocus) {
      this.desiredTarget.copy(cocoFocus);
      // Enquadramento em 3ª pessoa bem acima e atrás do Coco
      this.desiredAzimuth = -2.42;
      this.desiredPolar = 0.62;
    } else if (mode === 'overview') {
      this.desiredTarget.set(-0.8, getTerrainHeight(-0.8, -0.5) + 0.8, -0.5);
      this.desiredAzimuth = -2.2;
      this.desiredPolar = 0.78;
      this.desiredDistance = 15.5;
    }
  }

  public setZoomPreset(zoom: CameraZoom): void {
    if (zoom === 160) this.desiredDistance = 4.2;
    else if (zoom === 130) this.desiredDistance = 5.6;
    else this.desiredDistance = 7.4;
  }

  public focusOnPoint(point: THREE.Vector3, distance = 8.4): void {
    this.desiredTarget.copy(point);
    this.desiredDistance = THREE.MathUtils.clamp(distance, 3.6, 20);
  }

  public wasDragGesture(): boolean {
    return this.lastPointerMovedDistance > 6;
  }

  public update(
    delta: number,
    followTargetWorld: THREE.Vector3 | null,
    hasPinnedPoi: boolean,
  ): void {
    const dt = Math.min(delta, 0.05);

    // Movimento livre suave com teclado (WASD / Setas)
    const moveForward =
      (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp') ? 1 : 0) -
      (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown') ? 1 : 0);
    const moveRight =
      (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight') ? 1 : 0) -
      (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft') ? 1 : 0);

    if (moveForward !== 0 || moveRight !== 0) {
      if (this.mode === 'follow') {
        this.mode = 'orbit';
        this.onUserPanSwitchToOrbit?.();
      }
      this.camera.getWorldDirection(_forward);
      _forward.y = 0;
      if (_forward.lengthSq() > 0.0001) _forward.normalize();
      _right.crossVectors(_forward, _up).normalize();

      const panSpeed = 9.5 * dt;
      this.desiredTarget.addScaledVector(_forward, moveForward * panSpeed);
      this.desiredTarget.addScaledVector(_right, moveRight * panSpeed);
      this.desiredTarget.x = THREE.MathUtils.clamp(this.desiredTarget.x, -18, 18);
      this.desiredTarget.z = THREE.MathUtils.clamp(this.desiredTarget.z, -18, 18);
      this.desiredTarget.y =
        getTerrainHeight(this.desiredTarget.x, this.desiredTarget.z) + 0.85;
    } else if (this.mode === 'follow' && !hasPinnedPoi && followTargetWorld) {
      this.desiredTarget.copy(followTargetWorld);
    }

    // Damping exponencial suave
    const lambda = 7.5;
    this.currentTarget.x = THREE.MathUtils.damp(
      this.currentTarget.x,
      this.desiredTarget.x,
      lambda,
      dt,
    );
    this.currentTarget.y = THREE.MathUtils.damp(
      this.currentTarget.y,
      this.desiredTarget.y,
      lambda,
      dt,
    );
    this.currentTarget.z = THREE.MathUtils.damp(
      this.currentTarget.z,
      this.desiredTarget.z,
      lambda,
      dt,
    );

    this.currentAzimuth = THREE.MathUtils.damp(
      this.currentAzimuth,
      this.desiredAzimuth,
      lambda,
      dt,
    );
    this.currentPolar = THREE.MathUtils.damp(
      this.currentPolar,
      this.desiredPolar,
      lambda,
      dt,
    );
    this.currentDistance = THREE.MathUtils.damp(
      this.currentDistance,
      this.desiredDistance,
      lambda,
      dt,
    );

    this.applyCameraPosition(dt);
  }

  private applyCameraPosition(_dt: number): void {
    const sinPolar = Math.sin(this.currentPolar);
    const cosPolar = Math.cos(this.currentPolar);
    const sinAz = Math.sin(this.currentAzimuth);
    const cosAz = Math.cos(this.currentAzimuth);

    _desiredCamPos.set(
      this.currentTarget.x + this.currentDistance * sinPolar * sinAz,
      this.currentTarget.y + this.currentDistance * cosPolar,
      this.currentTarget.z + this.currentDistance * sinPolar * cosAz,
    );

    // Colisão básica com terreno e estruturas (cabana / rochas)
    resolveCameraCollisions(_desiredCamPos, 1.15);

    this.camera.position.copy(_desiredCamPos);
    this.camera.lookAt(this.currentTarget);
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.isDragging = true;
    this.dragButton = e.button;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
    this.lastPointerMovedDistance = 0;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.lastPointerMovedDistance = Math.hypot(
      e.clientX - this.pointerDownX,
      e.clientY - this.pointerDownY,
    );

    // Botão direito ou Shift+arrasto faz pan livre pela floresta
    if (this.dragButton === 2 || e.shiftKey) {
      if (this.mode === 'follow') {
        this.mode = 'orbit';
        this.onUserPanSwitchToOrbit?.();
      }
      this.camera.getWorldDirection(_forward);
      _forward.y = 0;
      if (_forward.lengthSq() > 0.0001) _forward.normalize();
      _right.crossVectors(_forward, _up).normalize();

      const panScale = this.currentDistance * 0.0022;
      this.desiredTarget.addScaledVector(_right, -dx * panScale);
      this.desiredTarget.addScaledVector(_forward, dy * panScale);
      this.desiredTarget.x = THREE.MathUtils.clamp(this.desiredTarget.x, -18, 18);
      this.desiredTarget.z = THREE.MathUtils.clamp(this.desiredTarget.z, -18, 18);
      this.desiredTarget.y =
        getTerrainHeight(this.desiredTarget.x, this.desiredTarget.z) + 0.85;
      return;
    }

    // Arrasto padrão: rotação suave em torno do alvo (3ª pessoa / órbita)
    this.desiredAzimuth -= dx * 0.0065;
    this.desiredPolar = THREE.MathUtils.clamp(
      this.desiredPolar - dy * 0.0055,
      0.18,
      1.18,
    );
  };

  private onPointerUp = (): void => {
    this.isDragging = false;
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.desiredDistance = THREE.MathUtils.clamp(
      this.desiredDistance + e.deltaY * 0.01,
      3.4,
      20,
    );
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    this.keysPressed.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysPressed.delete(e.code);
  };

  private bindEvents(): void {
    this.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.domElement.addEventListener('wheel', this.onWheel, { passive: false });
    this.domElement.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  public dispose(): void {
    this.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.domElement.removeEventListener('wheel', this.onWheel);
    this.domElement.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
  }
}
