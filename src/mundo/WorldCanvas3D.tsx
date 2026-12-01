import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useSimulation } from '../simulacao/SimulationContext';
import { WORLD_3D_ADAPTER_SPEC } from './worldData';
import {
  loadAvailableWorldAssets,
  normalizeGlbModel,
} from './assets/assetLoader';
import { createLowPolyMaterials } from './materials/lowPolyMaterials';
import { buildTerrainAndRiver } from './builders/buildTerrainAndRiver';
import { buildStructures } from './builders/buildStructures';
import { buildNature } from './builders/buildNature';
import { buildCocoPlaceholder } from './builders/buildCocoPlaceholder';
import { buildEnvironment } from './environment/buildEnvironment';
import { ThirdPersonCameraController } from './camera/ThirdPersonCameraController';
import { getTerrainHeight } from './terrain/terrainMath';
import { registerWorldSnapshotProvider } from '../servicos/worldRuntimeBridge';

const _projVec = new THREE.Vector3();
const _cocoTargetVec = new THREE.Vector3();
const _poiTargetVec = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const testCanvas = document.createElement('canvas');
    const gl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

/**
 * Viewport 3D interativo do Bosque dos Vagalumes em Three.js.
 * Substitui o placeholder da Etapa 1 dentro da aba Mundo preservando o HUD do Stitch.
 */
export function WorldCanvas3D() {
  const {
    state,
    selectedPoi,
    togglePaused,
    toggleCircadianPhase,
    setCameraMode,
    setCameraZoom,
    selectPoi,
    triggerCapturePreview,
  } = useSimulation();

  const {
    world,
    explorer,
    isPaused,
    speed,
    circadianPhase,
    cameraMode,
    cameraZoom,
    cameraFilter,
  } = state;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<ThirdPersonCameraController | null>(null);

  // Refs para projeção 3D -> 2D sem causar re-render React por frame
  const cocoBadgeRef = useRef<HTMLDivElement | null>(null);
  const poiPinRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Refs de estado vivo lidos no loop de animação
  const liveStateRef = useRef({
    isPaused,
    speed,
    circadianPhase,
    cameraFilter,
    selectedPoiId: state.selectedPoiId,
    pointsOfInterest: world.pointsOfInterest,
  });

  liveStateRef.current = {
    isPaused,
    speed,
    circadianPhase,
    cameraFilter,
    selectedPoiId: state.selectedPoiId,
    pointsOfInterest: world.pointsOfInterest,
  };

  const selectPoiRef = useRef(selectPoi);
  selectPoiRef.current = selectPoi;

  const setCameraModeRef = useRef(setCameraMode);
  setCameraModeRef.current = setCameraMode;

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    const overlayEl = containerRef.current;
    if (!mountEl || !overlayEl) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(mountEl.clientWidth, 320);
    const height = Math.max(mountEl.clientHeight, 240);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(44, width / height, 0.2, 140);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';

    mountEl.appendChild(renderer.domElement);

    // Construção modular da cena Cartoon Low Poly
    const materials = createLowPolyMaterials(isSoftwareGl);
    const environment = buildEnvironment(scene, renderer, isSoftwareGl);
    const terrainAndRiver = buildTerrainAndRiver(materials);
    const structures = buildStructures(materials);
    const nature = buildNature(materials);
    const coco = buildCocoPlaceholder();

    const extrasGroup = new THREE.Group();
    extrasGroup.name = 'ObjetosGlbDoBosque';

    scene.add(
      terrainAndRiver.group,
      structures.group,
      nature.group,
      coco.group,
      extrasGroup,
    );

    // Carregamento assíncrono dos GLBs reais disponíveis em public/assets/models/
    let loadedAssetsHandle: Awaited<ReturnType<typeof loadAvailableWorldAssets>> | null =
      null;
    let robotMixer: THREE.AnimationMixer | null = null;
    let robotActions: THREE.AnimationAction[] = [];
    let robotActiveActionIdx = 0;
    let isDisposed = false;

    void loadAvailableWorldAssets().then((assets) => {
      if (isDisposed) {
        assets.dispose();
        return;
      }
      loadedAssetsHandle = assets;

      const cabinEntry = assets.loadedGlbs.get('cabin-glb');
      if (cabinEntry) {
        structures.replaceCabinWithGlb(cabinEntry.scene);
      }

      const bridgeEntry = assets.loadedGlbs.get('bridge-glb');
      if (bridgeEntry) {
        structures.replaceBridgeWithGlb(bridgeEntry.scene);
      }

      const robotEntry = assets.loadedGlbs.get('robot-glb');
      if (robotEntry) {
        const robotPivot = normalizeGlbModel(robotEntry.scene, {
          targetSpan: 1.35,
          matchAxis: 'height',
        });
        robotPivot.name = 'RoboCompanheiroGlb';
        const rx = -3.8;
        const rz = -1.8;
        robotPivot.position.set(rx, getTerrainHeight(rx, rz), rz);
        robotPivot.rotation.y = 0.65;
        extrasGroup.add(robotPivot);

        if (robotEntry.animations.length > 0) {
          robotMixer = new THREE.AnimationMixer(robotEntry.scene);
          const preferredNames = [
            'RobotArmature|Robot_Idle',
            'RobotArmature|Robot_Wave',
            'RobotArmature|Robot_Dance',
          ];
          const preferredClips = preferredNames
            .map((name) =>
              robotEntry.animations.find((clip) => clip.name === name),
            )
            .filter((clip): clip is THREE.AnimationClip => Boolean(clip));

          const clipsToRegister =
            preferredClips.length > 0
              ? preferredClips
              : [robotEntry.animations[0]];

          robotActions = clipsToRegister.map((clip) =>
            robotMixer!.clipAction(clip),
          );
          robotActions[0].play();
          robotActiveActionIdx = 0;
        }
      }

      const whiteboardEntry = assets.loadedGlbs.get('whiteboard-glb');
      if (whiteboardEntry) {
        const boardPivot = normalizeGlbModel(whiteboardEntry.scene, {
          targetSpan: 1.45,
          matchAxis: 'height',
        });
        boardPivot.name = 'QuadroDeCampoGlb';
        const wx = -4.4;
        const wz = -5.8;
        boardPivot.position.set(wx, getTerrainHeight(wx, wz), wz);
        boardPivot.rotation.y = 0.45;
        extrasGroup.add(boardPivot);
      }
    });

    // Câmera em terceira pessoa + exploração livre
    coco.getTargetWorldPosition(_cocoTargetVec);
    const cameraController = new ThirdPersonCameraController({
      domElement: renderer.domElement,
      camera,
      initialFocusTarget: _cocoTargetVec,
      onUserPanSwitchToOrbit: () => setCameraModeRef.current('orbit'),
    });
    controllerRef.current = cameraController;

    // Registrar captura real do WebGL canvas para o botão "Capturar Momento 3D"
    const unregisterSnapshot = registerWorldSnapshotProvider(() => {
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL('image/png');
    });

    // Raycasting para clique direto nos marcos 3D
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const clickableTargets: THREE.Object3D[] = [
      structures.group,
      coco.group,
      extrasGroup,
    ];

    const handleCanvasClick = (event: MouseEvent) => {
      if (cameraController.wasDragGesture()) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(clickableTargets, true);
      if (hits.length === 0) return;

      let cursor: THREE.Object3D | null = hits[0].object;
      while (cursor) {
        if (cursor.name === 'CabanaDosTroncos') {
          selectPoiRef.current('poi-cabana');
          return;
        }
        if (cursor.name === 'PonteDoRiacho') {
          selectPoiRef.current('poi-ponte');
          return;
        }
        if (cursor.name === 'RoboCompanheiroGlb') {
          if (robotActions.length > 1) {
            const prevAction = robotActions[robotActiveActionIdx];
            robotActiveActionIdx =
              (robotActiveActionIdx + 1) % robotActions.length;
            const nextAction = robotActions[robotActiveActionIdx];
            nextAction.reset().play();
            prevAction.crossFadeTo(nextAction, 0.35, true);
          }
          return;
        }
        if (cursor.name === 'CocoPersonagemProvisorio') {
          selectPoiRef.current(null);
          setCameraModeRef.current('follow');
          coco.getTargetWorldPosition(_cocoTargetVec);
          cameraController.setMode('follow', _cocoTargetVec);
          return;
        }
        cursor = cursor.parent;
      }
    };
    renderer.domElement.addEventListener('click', handleCanvasClick);

    // ResizeObserver para responsividade fluida desktop/mobile
    const handleResize = () => {
      const nextW = Math.max(mountEl.clientWidth, 320);
      const nextH = Math.max(mountEl.clientHeight, 240);
      camera.aspect = nextW / nextH;
      camera.updateProjectionMatrix();
      renderer.setSize(nextW, nextH);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(mountEl);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Loop de simulação e projeção 3D -> 2D sem alocações por frame
    const clock = new THREE.Clock();
    let simElapsed = 0;
    let frameId = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (isDisposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function updateProjectedOverlays(w: number, h: number) {
      // Projetar card do Coco
      const cocoEl = cocoBadgeRef.current;
      if (cocoEl) {
        _projVec.copy(coco.headAnchorWorld).project(camera);
        if (_projVec.z < 1) {
          const sx = (_projVec.x * 0.5 + 0.5) * w;
          const sy = (-_projVec.y * 0.5 + 0.5) * h;
          cocoEl.style.opacity = '1';
          cocoEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
        } else {
          cocoEl.style.opacity = '0';
        }
      }

      // Projetar POIs da floresta
      const pois = liveStateRef.current.pointsOfInterest;
      for (let i = 0; i < pois.length; i++) {
        const poi = pois[i];
        const pinEl = poiPinRefs.current[poi.id];
        if (!pinEl) continue;

        _projVec
          .set(poi.worldPosition.x, poi.worldPosition.y, poi.worldPosition.z)
          .project(camera);

        if (
          _projVec.z < 1 &&
          _projVec.x >= -1.05 &&
          _projVec.x <= 1.05 &&
          _projVec.y >= -1.05 &&
          _projVec.y <= 1.05
        ) {
          const sx = (_projVec.x * 0.5 + 0.5) * w;
          const sy = (-_projVec.y * 0.5 + 0.5) * h;
          pinEl.style.opacity = '1';
          pinEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
        } else {
          pinEl.style.opacity = '0';
        }
      }
    }

    function tick() {
      if (isDisposed) return;

      const realDelta = Math.min(clock.getDelta(), 0.08);
      const {
        isPaused: paused,
        speed: simSpeed,
        circadianPhase: phase,
        cameraFilter: filter,
        selectedPoiId: pinnedPoiId,
      } = liveStateRef.current;

      const worldDelta = paused ? 0 : realDelta * simSpeed;
      simElapsed += worldDelta;

      const { nightFactor } = environment.update(
        simElapsed,
        realDelta,
        phase,
        filter,
      );
      if (!paused) {
        terrainAndRiver.update(simElapsed);
        nature.update(simElapsed);
        robotMixer?.update(worldDelta);
      }
      structures.update(simElapsed, nightFactor);
      coco.update(simElapsed);

      coco.getTargetWorldPosition(_cocoTargetVec);
      cameraController.update(
        realDelta,
        _cocoTargetVec,
        Boolean(pinnedPoiId),
      );

      renderer.render(scene, camera);
      updateProjectedOverlays(mountEl!.clientWidth, mountEl!.clientHeight);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      isDisposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      unregisterSnapshot();
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('click', handleCanvasClick);
      cameraController.dispose();
      controllerRef.current = null;
      robotMixer?.stopAllAction();
      robotMixer = null;
      loadedAssetsHandle?.dispose();
      coco.dispose();
      nature.dispose();
      structures.dispose();
      terrainAndRiver.dispose();
      environment.dispose();
      materials.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mountEl) {
        mountEl.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Sincronizar modo da câmera vindo dos botões do HUD
  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    if (cameraMode === 'follow' && !selectedPoi) {
      controller.setMode('follow', new THREE.Vector3(-2.4, 0.9, 2.1));
    } else if (cameraMode === 'overview') {
      controller.setMode('overview');
    }
  }, [cameraMode, selectedPoi]);

  // Sincronizar zoom discreto vindo do HUD
  useEffect(() => {
    controllerRef.current?.setZoomPreset(cameraZoom);
  }, [cameraZoom]);

  // Focar câmera suavemente quando um POI é selecionado
  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    if (selectedPoi) {
      _poiTargetVec.set(
        selectedPoi.worldPosition.x,
        selectedPoi.worldPosition.y,
        selectedPoi.worldPosition.z,
      );
      controller.focusOnPoint(_poiTargetVec, 9.5);
    } else if (cameraMode === 'follow') {
      controller.setMode('follow', new THREE.Vector3(-2.4, 0.9, 2.1));
    }
  }, [selectedPoi, cameraMode]);

  return (
    <div
      id={WORLD_3D_ADAPTER_SPEC.mountTargetId}
      ref={containerRef}
      data-r3f-ready="true"
      className="relative w-full aspect-[16/10] lg:aspect-[16/10] rounded-2xl lg:rounded-3xl overflow-hidden bg-surface-container-highest shadow-md lg:shadow-xl select-none"
    >
      {/* Container dedicado exclusivamente ao Canvas WebGL */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
      />

      {/* HUD TOPO ESQUERDA: CÂMERA DE OBSERVAÇÃO (sem backdrop-blur sobre WebGL) */}
      <div className="absolute top-3 left-3 lg:top-4 lg:left-4 z-10 flex items-center gap-2 px-2.5 lg:px-3 py-1 lg:py-1.5 rounded-full bg-surface-container-lowest/92 shadow-sm max-w-[calc(100%-1.5rem)] pointer-events-none">
        <span
          className={`inline-block rounded-full h-2.5 w-2.5 shrink-0 ${
            isPaused ? 'bg-outline' : 'bg-primary'
          }`}
        />
        <span className="font-label-sm text-label-sm text-on-surface uppercase tracking-wider truncate">
          {isPaused ? 'PAUSADO' : 'MUNDO 3D AO VIVO'}
        </span>
        <span className="hidden sm:inline text-outline-variant">•</span>
        <span className="hidden sm:inline font-label-sm text-label-sm text-on-surface-variant font-normal truncate">
          {world.sectorLabel}
        </span>
      </div>

      {/* HUD TOPO DIREITA: AMBIÊNCIA DO SOLSTÍCIO */}
      <div className="hidden md:flex absolute top-4 right-4 z-10 items-center gap-3 px-3.5 py-1.5 rounded-full bg-surface-container-lowest/92 shadow-sm pointer-events-none">
        <div className="flex items-center gap-1 font-label-sm text-label-sm text-tertiary">
          <span className="material-symbols-outlined text-[16px]">
            {circadianPhase === 'night' ? 'dark_mode' : 'wb_twilight'}
          </span>
          <span>
            {circadianPhase === 'night' ? 'Noite dos Vagalumes' : world.seasonLabel}
          </span>
        </div>
        <span className="text-outline-variant">•</span>
        <span className="font-label-sm text-label-sm text-on-surface-variant">
          Luz {circadianPhase === 'night' ? '28%' : `${world.microclimate.lightPercent}%`}
        </span>
        <span className="text-outline-variant">•</span>
        <span className="font-label-sm text-label-sm text-on-surface-variant">
          Vento {world.microclimate.windKmh}km/h
        </span>
      </div>

      {/* PINOS PROJETADOS EM TEMPO REAL DO MUNDO 3D */}
      {world.pointsOfInterest.map((poi) => {
        const isSelected = selectedPoi?.id === poi.id;
        return (
          <div
            key={poi.id}
            ref={(el) => {
              poiPinRefs.current[poi.id] = el;
            }}
            style={{ top: 0, left: 0, opacity: 0 }}
            className="absolute z-10 pointer-events-none will-change-transform"
          >
            <div className="group/pin relative flex items-center pointer-events-auto">
              <button
                type="button"
                onClick={() => selectPoi(poi.id)}
                aria-label={poi.label}
                className={`w-7 h-7 lg:w-8 lg:h-8 rounded-full shadow-md flex items-center justify-center hover:scale-110 transition-transform cursor-pointer ${
                  isSelected
                    ? 'bg-primary text-on-primary ring-2 ring-surface'
                    : 'bg-surface-container-lowest/95 text-secondary'
                }`}
              >
                <span className="material-symbols-outlined text-[16px] lg:text-[18px]">
                  {poi.icon}
                </span>
              </button>
              <div
                className={`absolute left-9 transition-opacity bg-surface-container-lowest/95 px-2.5 py-1 rounded-lg shadow-md whitespace-nowrap pointer-events-none ${
                  isSelected
                    ? 'opacity-100'
                    : 'opacity-0 group-hover/pin:opacity-100'
                }`}
              >
                <span className="font-label-sm text-label-sm text-on-surface font-medium">
                  {poi.label}
                </span>
              </div>
            </div>
          </div>
        );
      })}

      {/* CARD FLUTUANTE DO COCO PROJETADO SOBRE A POSIÇÃO 3D */}
      <div
        ref={cocoBadgeRef}
        style={{ top: 0, left: 0, opacity: 0 }}
        className="absolute z-10 flex flex-col items-center pointer-events-none will-change-transform"
      >
        <button
          type="button"
          onClick={() => {
            selectPoi(null);
            setCameraMode('follow');
          }}
          className="pointer-events-auto bg-surface-container-lowest/95 p-1.5 lg:p-2 rounded-2xl shadow-[0_8px_20px_rgba(0,0,0,0.12)] flex items-center gap-2 max-w-[220px] sm:max-w-xs hover:shadow-xl transition-shadow cursor-pointer text-left"
        >
          <img
            alt="Avatar 3D de Coco"
            src={explorer.avatarUrl}
            className="w-7 h-7 lg:w-9 lg:h-9 rounded-xl object-cover ring-2 ring-primary/20 shrink-0"
          />
          <div className="flex flex-col min-w-0 pr-1">
            <div className="flex items-center gap-1.5">
              <span className="font-title-sm text-title-sm text-primary leading-tight">
                {explorer.name}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-tertiary-fixed text-on-tertiary-fixed-variant font-label-sm text-[10px] whitespace-nowrap">
                Curiosidade {explorer.vitals.curiosityPercent}%
              </span>
            </div>
            <span className="hidden sm:block font-body-sm text-body-sm text-on-surface-variant truncate">
              {explorer.currentAction}
            </span>
          </div>
        </button>
        <div className="w-3 h-2 bg-surface-container-lowest [clip-path:polygon(50%_100%,0_0,100%_0)] shadow-sm" />
      </div>

      {/* POPUP INFORMATIVO DO PINO SELECIONADO */}
      {selectedPoi && (
        <div className="hidden sm:flex absolute bottom-18 left-4 z-20 max-w-xs bg-surface-container-lowest/95 p-3 rounded-2xl shadow-lg border border-outline-variant/40 flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label-md text-label-md text-primary flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px]">
                {selectedPoi.icon}
              </span>
              {selectedPoi.label}
            </span>
            <button
              type="button"
              onClick={() => selectPoi(null)}
              className="text-on-surface-variant hover:text-on-surface cursor-pointer"
              aria-label="Fechar detalhes do ponto"
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          </div>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            {selectedPoi.description}
          </p>
        </div>
      )}

      {/* DICA DISCRETA DE CONTROLE */}
      <div className="hidden xl:flex absolute bottom-16 right-4 z-10 px-2.5 py-1 rounded-lg bg-surface-container-lowest/88 font-label-sm text-[11px] text-on-surface-variant pointer-events-none">
        Arraste para girar • Scroll para zoom • WASD ou botão direito para explorar
      </div>

      {/* HUD BARRA INFERIOR DE CONTROLES DO VIEWPORT */}
      <div className="absolute bottom-2.5 inset-x-3 lg:bottom-4 lg:inset-x-4 z-10 flex items-center justify-between gap-space-sm flex-wrap pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-1.5 p-1 lg:p-1.5 rounded-xl lg:rounded-2xl bg-surface-container-lowest/95 shadow-md">
          <button
            type="button"
            onClick={togglePaused}
            className="flex items-center gap-1 px-2.5 lg:px-3 py-1.5 rounded-lg lg:rounded-xl bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors font-label-sm text-label-sm cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px] text-tertiary">
              {isPaused ? 'play_arrow' : 'pause'}
            </span>
            <span className="hidden sm:inline">
              {isPaused ? 'Retomar' : 'Pausar Simulação'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              selectPoi(null);
              setCameraMode('follow');
            }}
            className={`flex items-center gap-1 px-2.5 lg:px-3 py-1.5 rounded-lg lg:rounded-xl font-label-sm text-label-sm shadow-sm transition-colors cursor-pointer ${
              cameraMode === 'follow' && !selectedPoi
                ? 'bg-primary-container text-on-primary-container'
                : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">
              center_focus_strong
            </span>
            <span>Seguir Coco</span>
          </button>

          <button
            type="button"
            onClick={triggerCapturePreview}
            className="sm:hidden flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-secondary-container text-on-secondary-container font-label-sm text-label-sm shadow-sm cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">
              photo_camera
            </span>
            <span>Capturar</span>
          </button>
        </div>

        <div className="pointer-events-auto hidden sm:flex items-center gap-2 p-1.5 rounded-2xl bg-surface-container-lowest/95 shadow-md">
          <div className="flex items-center bg-surface-container rounded-xl p-0.5">
            {([100, 130, 160] as const).map((zoom) => (
              <button
                key={zoom}
                type="button"
                onClick={() => setCameraZoom(zoom)}
                className={`px-2 py-1 rounded-lg font-label-sm text-label-sm transition-colors cursor-pointer ${
                  cameraZoom === zoom
                    ? 'text-primary bg-surface-container-lowest shadow-sm'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {zoom}%
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              selectPoi(null);
              setCameraMode(cameraMode === 'overview' ? 'follow' : 'overview');
            }}
            title="Alternar Visão Panorâmica / Terceira Pessoa"
            className={`p-2 rounded-xl transition-colors cursor-pointer ${
              cameraMode !== 'follow'
                ? 'bg-primary-container text-on-primary-container'
                : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">360</span>
          </button>

          <button
            type="button"
            onClick={toggleCircadianPhase}
            title="Alternar Dia e Noite"
            className={`p-2 rounded-xl transition-colors cursor-pointer ${
              circadianPhase === 'night'
                ? 'bg-secondary-container text-on-secondary-container'
                : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">
              {circadianPhase === 'night' ? 'light_mode' : 'bedtime'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
