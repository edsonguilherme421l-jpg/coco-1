import { useEffect, useRef, useState } from 'react';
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
import { buildDiscoveryBoard } from './builders/buildDiscoveryBoard';
import { buildNature } from './builders/buildNature';
import { buildJazzCorner, JAZZ_CORNER_POSITION } from './builders/buildJazzCorner';
import { buildDrawingTable } from './builders/buildDrawingTable';
import { buildSeedBed } from './builders/buildSeedBed';
import { buildHiddenItems } from './builders/buildHiddenItems';
import {
  HIDDEN_ITEMS,
  buildDrawingDiaryEntry,
  buildDrawingNode,
  buildHiddenItemDiaryEntry,
  buildHiddenItemNode,
  chooseDrawing,
  collectedItemIdsFrom,
  currentDiscoveryCards,
  hiddenItemById,
  hiddenItemToInventoryItem,
  loadFase2bSave,
  markItemCollected,
  nightThoughtForRound,
  saveFase2bSave,
  type DrawingChoice,
  type Fase2bSave,
  type HiddenItemDef,
  type LastDrawingRecord,
} from '../personagem/vida/cocoFase2b';
import { DISCOVERY_CARD_RARITY_LABELS } from '../personagem/vida/cocoVidaPropria';
import {
  buildResearchBoard,
  loadPesquisaSave,
  markBoardBuilt,
  markSubjectChosen,
  pickRandomResearchSubject,
  savePesquisaSave,
  sketchSeedFor,
  sketchThemeFor,
  type PesquisaSave,
  type ResearchBoard,
  type ResearchSubject,
} from '../personagem/vida/cocoPesquisa';
import {
  activeSuperstition,
  applySuperstitionEvent,
  buildSuperstitionDiaryEntry,
  buildSuperstitionNode,
  contradictSuperstition,
  followSuperstitionRitual,
  loadSupersticaoSave,
  saveSupersticaoSave,
  type SupersticaoSave,
  type SuperstitionEvent,
  type SuperstitionRitualMoment,
} from '../personagem/vida/cocoSupersticao';
import {
  buildGerminationDiaryEntry,
  buildGerminationNode,
  canPlant,
  careForPlant,
  harvestPlant,
  loadGerminacaoSave,
  noteStageAdvance,
  plantSeed,
  plantState,
  saveGerminacaoSave,
  stageLabel,
  type GerminacaoSave,
} from '../personagem/vida/cocoGerminacao';
import { CocoSketch } from '../interface/components/CocoSketch';
import { INITIAL_INVENTORY_ITEMS, MAX_INVENTORY_SLOTS } from '../personagem/cocoData';
import { buildCocoPlaceholder, type CocoCharacterSystem } from './builders/buildCocoPlaceholder';
import { buildEnvironment } from './environment/buildEnvironment';
import { ThirdPersonCameraController } from './camera/ThirdPersonCameraController';
import { getRiverCenterX, getTerrainHeight } from './terrain/terrainMath';
import { WorldNavigationMap } from './navigation/worldNavigation';
import { CocoAutonomyEngine } from '../personagem/autonomy/cocoAutonomyEngine';
import {
  CocoMindPersistence,
  PersistentCocoMind,
} from '../personagem/mind/cocoMindPersistence';
import {
  CocoCognitiveEngine,
  GeminiIntelligenceAdapter,
} from '../personagem/cognitive';
import { createSupabaseCocoMindRepository } from '../personagem/mind/supabaseMemoryRepository';
import {
  InMemoryTelemetryPersistence,
  LocalRuleBasedCognitiveAdvisor,
} from '../servicos/aiMemoryHooks';
import {
  registerCallCocoProvider,
  registerWorldSnapshotProvider,
} from '../servicos/worldRuntimeBridge';
import { buildInteractiveEffects } from './interactions/interactiveEffects';
import {
  playCocoCall,
  playInviteChime,
  playLanternClick,
  playLeafRustle,
  playCollectSparkle,
  playPencilScribble,
  playRobotBeeps,
  playSleepyRobotBeep,
  playWaterDrop,
} from './interactions/interactionSounds';
import { createJazzPlayer } from './interactions/jazzPlayer';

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

interface WorldCanvas3DProps {
  expanded?: boolean;
  fullScreen?: boolean;
  detailsOpen?: boolean;
  onToggleDetails?: () => void;
  hideCornerHud?: boolean;
}

/**
 * Viewport 3D interativo do Bosque dos Vagalumes em Three.js.
 */
export function WorldCanvas3D({
  expanded = false,
  fullScreen = false,
  detailsOpen = false,
  onToggleDetails,
  hideCornerHud = false,
}: WorldCanvas3DProps) {
  const {
    state,
    selectedPoi,
    localGraphRepository,
    registerThoughtEncouragedHandler,
    registerCognitiveBridge,
    getSessionRuntime,
    saveSessionRuntime,
    togglePaused,
    toggleCircadianPhase,
    setCameraMode,
    setCameraZoom,
    cycleCameraFilter,
    selectPoi,
    openDiscoveryBoard,
    syncAutonomyState,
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
  const cocoSystemRef = useRef<CocoCharacterSystem | null>(null);
  const callCocoRef = useRef<(() => void) | null>(null);
  const [reactionText, setReactionText] = useState<string | null>(null);
  // Fase 2B: cartão-desenho aberto ao tocar na mesa de desenho.
  const [drawingOverlay, setDrawingOverlay] = useState<LastDrawingRecord | null>(null);
  const setDrawingOverlayRef = useRef(setDrawingOverlay);
  setDrawingOverlayRef.current = setDrawingOverlay;
  const reactionTimerRef = useRef<number | null>(null);
  const showReactionRef = useRef((text: string) => {
    setReactionText(text);
    if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
    reactionTimerRef.current = window.setTimeout(() => setReactionText(null), 4200);
  });

  // Refs para projeção 3D -> 2D sem causar re-render React por frame
  const cocoBadgeRef = useRef<HTMLDivElement | null>(null);
  const poiPinRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Refs de estado vivo lidos no loop de animação
  const liveStateRef = useRef({
    isPaused,
    speed,
    circadianPhase,
    cameraFilter,
    audioEnabled: state.audioEnabled,
    selectedPoiId: state.selectedPoiId,
    pointsOfInterest: world.pointsOfInterest,
  });

  liveStateRef.current = {
    isPaused,
    speed,
    circadianPhase,
    cameraFilter,
    audioEnabled: state.audioEnabled,
    selectedPoiId: state.selectedPoiId,
    pointsOfInterest: world.pointsOfInterest,
  };

  const selectPoiRef = useRef(selectPoi);
  selectPoiRef.current = selectPoi;

  const openDiscoveryBoardRef = useRef(openDiscoveryBoard);
  openDiscoveryBoardRef.current = openDiscoveryBoard;

  const setCameraModeRef = useRef(setCameraMode);
  setCameraModeRef.current = setCameraMode;

  const syncAutonomyStateRef = useRef(syncAutonomyState);
  syncAutonomyStateRef.current = syncAutonomyState;

  const localGraphRepositoryRef = useRef(localGraphRepository);
  localGraphRepositoryRef.current = localGraphRepository;

  const registerThoughtEncouragedRef = useRef(registerThoughtEncouragedHandler);
  registerThoughtEncouragedRef.current = registerThoughtEncouragedHandler;

  const registerCognitiveBridgeRef = useRef(registerCognitiveBridge);
  registerCognitiveBridgeRef.current = registerCognitiveBridge;

  const getSessionRuntimeRef = useRef(getSessionRuntime);
  getSessionRuntimeRef.current = getSessionRuntime;

  const saveSessionRuntimeRef = useRef(saveSessionRuntime);
  saveSessionRuntimeRef.current = saveSessionRuntime;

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
    renderer.shadowMap.type = THREE.PCFShadowMap;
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
    const discoveryBoard = buildDiscoveryBoard(materials);
    const nature = buildNature(materials);
    const interactiveEffects = buildInteractiveEffects();
    const jazzCorner = buildJazzCorner(materials);
    const jazzPlayer = createJazzPlayer(() => {
      // Acabou o tempo do jazz: gramofone desliga junto, sem religar sozinho.
      if (jazzCorner.isPlaying()) jazzCorner.toggle();
    });
    const drawingTable = buildDrawingTable(materials);
    const seedBed = buildSeedBed(materials);
    const hiddenItems = buildHiddenItems(materials);
    const coco = buildCocoPlaceholder();
    cocoSystemRef.current = coco;

    // Lógica de navegação e máquina de estados autônoma separada da renderização
    const navigationMap = new WorldNavigationMap(nature.getNavigationLayout());
    const cognitiveAdvisor = new LocalRuleBasedCognitiveAdvisor();
    const telemetryPersistence = new InMemoryTelemetryPersistence();
    // Mente própria do Coco (ETAPA 1) + persistência opcional Supabase (ETAPA 2B.2).
    // NÃO bloqueia a inicialização do mundo 3D; sem Supabase/autenticação, segue 100% local;
    // NÃO substitui o sistema de autonomia. Salvamento com controle de frequência; sem gravação por frame.
    const cocoMind = new PersistentCocoMind();
    const mindPersistence = new CocoMindPersistence(cocoMind, {
      repositoryFactory: () => createSupabaseCocoMindRepository(),
    });
    cocoMind.setPersistence(mindPersistence);
    // Autonomia e motor cognitivo só são construídos/executados DEPOIS de `mindPersistence.ready`.
    let autonomyEngine: CocoAutonomyEngine | null = null;
    let cognitiveEngine: CocoCognitiveEngine | null = null;

    const extrasGroup = new THREE.Group();
    extrasGroup.name = 'ObjetosGlbDoBosque';

    scene.add(
      terrainAndRiver.group,
      structures.group,
      discoveryBoard.group,
      nature.group,
      jazzCorner.group,
      drawingTable.group,
      seedBed.group,
      hiddenItems.group,
      coco.group,
      extrasGroup,
      interactiveEffects.group,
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

      nature.applyNatureGlbs(assets.loadedGlbs);

      const robotEntry = assets.loadedGlbs.get('robot-glb');
      if (robotEntry) {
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
          robotMixer.update(0.01);
          robotEntry.scene.updateMatrixWorld(true);
        }

        const robotPivot = normalizeGlbModel(robotEntry.scene, {
          targetSpan: 1.35,
          matchAxis: 'height',
        });
        robotPivot.name = 'RoboCompanheiroGlb';
        const rx = -3.8;
        const rz = -1.8;
        const robotGroundY =
          Math.min(
            getTerrainHeight(rx, rz),
            getTerrainHeight(rx + 0.35, rz),
            getTerrainHeight(rx - 0.35, rz),
            getTerrainHeight(rx, rz + 0.35),
            getTerrainHeight(rx, rz - 0.35),
          ) - 0.03;
        robotPivot.position.set(rx, robotGroundY, rz);
        robotPivot.rotation.y = 0.65;
        extrasGroup.add(robotPivot);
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

    // Raycasting para clique/toque direto nos marcos e interativos 3D.
    // Alvos leves: proxies de planta, malha do rio e grupos já existentes —
    // nada de raycast na vegetação instanciada inteira a cada movimento.
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const clickableTargets: THREE.Object3D[] = [
      structures.group,
      discoveryBoard.group,
      coco.group,
      extrasGroup,
      nature.plantHitMesh,
      terrainAndRiver.riverMesh,
      jazzCorner.group,
      drawingTable.group,
      seedBed.group,
      hiddenItems.group,
      terrainAndRiver.group,
    ];

    interface CanvasHit {
      name: string;
      point: THREE.Vector3;
      instanceId?: number;
    }

    const resolveClickableHit = (clientX: number, clientY: number): CanvasHit | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(clickableTargets, true);
      const namedHits: Array<{ hit: THREE.Intersection; name: string }> = [];
      for (const hit of hits) {
        let cursor: THREE.Object3D | null = hit.object;
        while (cursor) {
          if (
            cursor.name === 'CabanaDosTroncos' ||
            cursor.name === 'PonteDoRiacho' ||
            cursor.name === 'QuadroDeDescobertas' ||
            cursor.name === 'RoboCompanheiroGlb' ||
            cursor.name === 'CocoPersonagemProvisorio' ||
            cursor.name === 'PlantaInterativa' ||
            cursor.name === 'RiachoPoligonal' ||
            cursor.name === 'CantinhoDoJazz' ||
            cursor.name === 'MesaDeDesenho' ||
            cursor.name === 'CanteirinhoDoCoco' ||
            cursor.name.startsWith('ItemEscondido:') ||
            cursor.name === 'TerrenoFloresta' ||
            cursor.name === 'LanternaDaCabana'
          ) {
            namedHits.push({ hit, name: cursor.name });
            break;
          }
          cursor = cursor.parent;
        }
      }
      if (namedHits.length === 0) return null;
      // A lanterna fica colada na parede da cabana: se o toque pegou nela
      // logo atrás da parede, ela ganha do clique genérico na cabana.
      const lanternHit = namedHits.find((n) => n.name === 'LanternaDaCabana');
      const nonTerrain = namedHits.filter((n) => n.name !== 'TerrenoFloresta');
      const first = nonTerrain[0] ?? namedHits[0];
      const chosen =
        lanternHit && lanternHit.hit.distance <= first.hit.distance + 1.1
          ? lanternHit
          : first;
      return {
        name: chosen.name,
        point: chosen.hit.point.clone(),
        instanceId: chosen.hit.instanceId,
      };
    };

    const syncThought = (thought: string | null) => {
      if (!thought) return;
      showReactionRef.current(thought);
      if (!autonomyEngine) return;
      const snap = autonomyEngine.getSnapshot();
      syncAutonomyStateRef.current({
        behaviorState: snap.behaviorState,
        behaviorLabel: snap.behaviorLabel,
        currentActionText: snap.currentActionText,
        zoneLabel: snap.zoneLabel,
        vitals: snap.vitals,
        thoughtQuote: thought,
      });
    };

    // Pensamento leve formal acompanha a ação; a fala continua no balão.
    const recordLight = (
      kind: 'called' | 'invite' | 'plant' | 'river' | 'lantern' | 'jazz' | 'robot' | 'moment',
      label?: string,
    ) => {
      if (!cognitiveEngine || !autonomyEngine) return;
      const snap = autonomyEngine.getSnapshot();
      cognitiveEngine.recordLightThought(
        {
          kind,
          label: label ?? snap.currentTargetLabel ?? undefined,
          zoneLabel: snap.zoneLabel,
          behaviorState: snap.behaviorState,
          curiosityPercent: snap.vitals.curiosityPercent,
        },
        { force: true },
      );
    };

    const noticeInteraction = (
      point: THREE.Vector3,
      kind: 'plant' | 'river' | 'lantern',
    ) => {
      if (!autonomyEngine) return;
      const thought = autonomyEngine.noticeWorldInteraction(
        { x: point.x, z: point.z },
        kind,
      );
      if (thought) {
        recordLight(
          kind,
          kind === 'plant'
            ? 'uma plantinha do bosque'
            : kind === 'river'
              ? 'a margem do riacho'
              : 'a lanterna da cabana',
        );
      }
      syncThought(thought);
    };


    // --- Fase 2A: apontar um lugar, jazz e robô amigo ---
    let inviteMarkerHideAtMs = 0;
    let inviteTargetId: string | null = null;
    let robotRepertoireVariant = 0;
    let robotRepertoireTimers: number[] = [];
    let prevCocoTargetId: string | null = null;
    let prevCocoBehavior = '';
    let jazzNotesAccumulator = 0;

    // --- Fase 2B: mesa de desenho, itens escondidos e noite de verdade ---
    let fase2bSave: Fase2bSave = loadFase2bSave();
    const collectedItems = new Set<string>(fase2bSave.collectedItemIds);
    for (const id of collectedItems) hiddenItems.setCollected(id);
    let memoryRepoFor2b: import('../memoria/memoryRepository').MemoryGraphRepository | null = null;
    let drawingTimer: number | null = null;
    let drawingInProgress = false;
    const itemHintAtMs = new Map<string, number>();
    let nightThoughtRound = 0;
    let lastNightThoughtAtMs = 0;
    let lastSleepyBeepAtMs = 0;
    let prevCircadianPhase = liveStateRef.current.circadianPhase;
    let wasDrawingVisit = false;

    // --- Ciclo de pesquisa aleatória: escolhe, vai lá, desenha, quadro ---
    let pesquisaSave: PesquisaSave = loadPesquisaSave();
    let researchPhase: 'idle' | 'going' | 'observing' | 'to-table' = 'idle';
    let researchSubject: ResearchSubject | null = null;
    let pendingBoard: ResearchBoard | null = null;
    let researchObserveUntilMs = 0;
    let nextResearchAtMs = performance.now() + 25000;

    // --- Superstição própria: crença que nasce do que ele vive ---
    let supersticaoSave: SupersticaoSave = loadSupersticaoSave();
    let greetedRobotForResearch = false;
    const lastRitualAtMs = new Map<string, number>();

    /** Acontecimento real pode fazer nascer a crença dele. */
    const noteSuperstitionEvent = (event: SuperstitionEvent) => {
      const result = applySuperstitionEvent(supersticaoSave, event);
      if (!result.born) return false;
      supersticaoSave = result.save;
      saveSupersticaoSave(supersticaoSave);
      const { def } = result.born;
      if (memoryRepoFor2b) {
        memoryRepoFor2b.addNode(buildSuperstitionNode(def));
        memoryRepoFor2b.addDiaryEntry?.(buildSuperstitionDiaryEntry(def));
      }
      cocoMind.createResearchNote({
        title: `Superstição minha: ${def.title}`,
        mainQuestion: 'Será que isso é verdade ou só coincidência?',
        topic: `supersticao-${def.id}`,
        curiosityReason: def.origin,
        status: 'duvida_aberta',
        targetId: null,
        observations: [def.origin],
        hypotheses: [def.rule],
        evidence: [def.origin],
        openGaps: ['Observar se dá certo sem fazer o ritual.'],
        suggestedBy: 'coco',
        hypothesisOrigin: 'coco_observacao',
        evidenceSource: 'observacao_direta',
      });
      coco.getTargetWorldPosition(_cocoTargetVec);
      interactiveEffects.spawnSparkles(
        _cocoTargetVec.clone().setY(_cocoTargetVec.y + 0.7),
      );
      recordLight('moment', def.title.toLowerCase());
      syncThought(def.bornThought);
      return true;
    };

    /** Ritual visível: ele segue a crença e fala dela (com respiro). */
    const performSuperstitionRitual = (moment: SuperstitionRitualMoment) => {
      const active = activeSuperstition(supersticaoSave);
      if (!active || active.def.ritualMoment !== moment) return false;
      const last = lastRitualAtMs.get(active.def.id) ?? 0;
      if (performance.now() - last < 45000) return false;
      lastRitualAtMs.set(active.def.id, performance.now());
      const result = followSuperstitionRitual(supersticaoSave, moment);
      if (!result.thought) return false;
      supersticaoSave = result.save;
      saveSupersticaoSave(supersticaoSave);
      if (active.def.id === 'cumprimentar-o-robo') {
        greetedRobotForResearch = true;
        playRobotBeeps(liveStateRef.current.audioEnabled, 1);
        interactiveEffects.spawnSparkles(new THREE.Vector3(-3.8, 1.5, -1.8));
      }
      coco.getTargetWorldPosition(_cocoTargetVec);
      interactiveEffects.spawnSparkles(
        _cocoTargetVec.clone().setY(_cocoTargetVec.y + 0.7),
      );
      recordLight('moment', active.def.title.toLowerCase());
      syncThought(result.thought);
      return true;
    };

    /** Deu certo sem ritual: a crença enfraquece ou se aposenta. */
    const noteSuperstitionContradiction = (defId: string) => {
      const active = activeSuperstition(supersticaoSave);
      if (!active || active.def.id !== defId) return;
      const result = contradictSuperstition(supersticaoSave);
      supersticaoSave = result.save;
      saveSupersticaoSave(supersticaoSave);
      if (result.thought) syncThought(result.thought);
    };

    // --- Germinação: canteirinho calmo de vida própria ---
    let germinacaoSave: GerminacaoSave = loadGerminacaoSave();
    let nextGardenVisitAtMs = performance.now() + 35000;
    let wasGardenVisit = false;
    let gardenVisualAccumulator = 0;

    const syncSeedBedVisual = () => {
      const state = plantState(germinacaoSave);
      if (!state) {
        seedBed.setPlant(null, '#e8b84b', 0);
        return;
      }
      seedBed.setPlant(state.stage, state.def.bloomColor, state.progress);
    };
    syncSeedBedVisual();

    /**
     * Ele chegou no canteirinho (sozinho ou pelo convite do toque):
     * colhe se tá pronta, planta se a terra tá livre, senão rega e
     * observa. Cuidar ajuda um pouquinho; não cuidar não prejudica.
     */
    const performGardenCare = () => {
      const state = plantState(germinacaoSave);
      const bedPos = seedBed.getWorldPosition(new THREE.Vector3());
      if (state?.readyToHarvest) {
        const result = harvestPlant(germinacaoSave);
        if (!result.harvested) return;
        germinacaoSave = result.save;
        saveGerminacaoSave(germinacaoSave);
        syncSeedBedVisual();
        const { def } = result.harvested;
        if (memoryRepoFor2b) {
          memoryRepoFor2b.addDiaryEntry?.(
            buildGerminationDiaryEntry(def, germinacaoSave.cyclesPlanted, 'colheu'),
          );
        }
        cocoMind.createResearchNote({
          title: `Colheita do canteirinho: ${def.name}`,
          mainQuestion: 'O que a espera ensinou pra próxima semente?',
          topic: `germinacao-${def.id}`,
          curiosityReason: 'Cuidei da plantinha até ela ficar pronta, no tempo dela.',
          status: 'concluida',
          targetId: null,
          observations: [`Colhi ${def.harvestLabel} depois de esperar a planta crescer por etapas.`],
          knownFacts: ['Semente, broto, muda, flor e colheita: cada etapa no seu tempo.'],
          openGaps: ['Qual semente planto depois que a terra descansar?'],
          suggestedBy: 'coco',
          hypothesisOrigin: 'coco_observacao',
          evidenceSource: 'observacao_direta',
        });
        interactiveEffects.spawnPetals(bedPos);
        interactiveEffects.spawnSparkles(bedPos);
        playCollectSparkle(liveStateRef.current.audioEnabled);
        recordLight('plant', `a colheita do ${def.name}`);
        syncThought(result.harvested.thought);
        nextGardenVisitAtMs = performance.now() + 150000;
        return;
      }
      if (!state) {
        if (!canPlant(germinacaoSave)) {
          syncThought('A terra do canteirinho tá descansando depois da colheita. Daqui a pouco planto outra sementinha. 🌱');
          return;
        }
        const result = plantSeed(germinacaoSave);
        if (!result.planted) return;
        germinacaoSave = result.save;
        saveGerminacaoSave(germinacaoSave);
        syncSeedBedVisual();
        const { def } = result.planted;
        if (memoryRepoFor2b) {
          memoryRepoFor2b.addNode(
            buildGerminationNode(def, germinacaoSave.cyclesPlanted),
          );
          memoryRepoFor2b.addDiaryEntry?.(
            buildGerminationDiaryEntry(def, germinacaoSave.cyclesPlanted, 'plantou'),
          );
        }
        cocoMind.createResearchNote({
          title: `Meu canteirinho: ${def.name}`,
          mainQuestion: 'Quanto tempo até brotar, florir e dar pra colher?',
          topic: `germinacao-${def.id}`,
          curiosityReason: 'Plantei uma semente e quero acompanhar cada etapa dela.',
          status: 'em_estudo',
          targetId: null,
          observations: ['Semente plantada no canteirinho da clareira oeste, terra regada sem encharcar.'],
          hypotheses: ['Regar de vez em quando e esperar com calma faz ela crescer forte.'],
          openGaps: ['Quando aparece o primeiro brotinho?'],
          suggestedBy: 'coco',
          hypothesisOrigin: 'coco_observacao',
          evidenceSource: 'observacao_direta',
        });
        seedBed.triggerWatering();
        playWaterDrop(liveStateRef.current.audioEnabled);
        interactiveEffects.spawnSparkles(bedPos);
        recordLight('plant', `a semente de ${def.name}`);
        syncThought(result.planted.thought);
        nextGardenVisitAtMs = performance.now() + 110000;
        return;
      }
      // Planta crescendo: nota etapa nova (se mudou) e rega com calma.
      const advance = noteStageAdvance(germinacaoSave);
      germinacaoSave = advance.save;
      const care = careForPlant(germinacaoSave);
      germinacaoSave = care.save;
      saveGerminacaoSave(germinacaoSave);
      syncSeedBedVisual();
      seedBed.triggerWatering();
      playWaterDrop(liveStateRef.current.audioEnabled);
      if (advance.advanced) {
        interactiveEffects.spawnSparkles(bedPos);
      }
      recordLight('plant', `o ${state.def.name} do canteirinho`);
      syncThought(
        advance.advanced?.thought ??
          care.thought ??
          `Só espiando meu ${state.def.name}: ${stageLabel(state.stage)}. Cresce no tempo dela, sem pressa. 🌱`,
      );
      nextGardenVisitAtMs = performance.now() + 110000;
    };

    /** Toque do jogador no canteiro/planta: convida ele a cuidar. */
    const tapSeedBed = () => {
      if (!autonomyEngine) return;
      const snap = autonomyEngine.getSnapshot();
      if (
        snap.currentTargetId === 'canteirinho-do-coco' &&
        snap.behaviorState === 'observing'
      ) {
        performGardenCare();
        return;
      }
      const state = plantState(germinacaoSave);
      const result = autonomyEngine.inviteVisitSeedBed(
        'Tô cuidando da minha plantinha! Ela gosta de calma. 🌱',
        state
          ? `Você viu minha plantinha? Vou lá cuidar do ${state.def.name}. 🌱`
          : 'Vou lá ver o canteirinho! 🌱',
      );
      if (result.thought) syncThought(result.thought);
    };

    const fase2bInventory = () => [
      ...HIDDEN_ITEMS.filter((item) => collectedItems.has(item.id)).map(
        hiddenItemToInventoryItem,
      ),
      ...INITIAL_INVENTORY_ITEMS,
    ].slice(0, MAX_INVENTORY_SLOTS);

    const syncFase2bToHud = (thought?: string) => {
      if (!autonomyEngine) return;
      const snap = autonomyEngine.getSnapshot();
      syncAutonomyStateRef.current({
        behaviorState: snap.behaviorState,
        behaviorLabel: snap.behaviorLabel,
        currentActionText: snap.currentActionText,
        zoneLabel: snap.zoneLabel,
        vitals: snap.vitals,
        ...(thought ? { thoughtQuote: thought } : {}),
        ...(memoryRepoFor2b
          ? { memoryGraph: memoryRepoFor2b.getState() }
          : {}),
        inventory: fase2bInventory(),
      });
      if (thought) showReactionRef.current(thought);
    };

    const collectHiddenItem = (def: HiddenItemDef) => {
      if (collectedItems.has(def.id)) return;
      collectedItems.add(def.id);
      const marked = markItemCollected(fase2bSave, def.id);
      fase2bSave = marked.save;
      saveFase2bSave(fase2bSave);
      hiddenItems.setCollected(def.id);
      if (memoryRepoFor2b) {
        memoryRepoFor2b.addNode(buildHiddenItemNode(def));
        memoryRepoFor2b.addDiaryEntry?.(buildHiddenItemDiaryEntry(def));
      }
      const pos = hiddenItems.getWorldPosition(def.id, new THREE.Vector3());
      if (pos) interactiveEffects.spawnSparkles(pos);
      playCollectSparkle(liveStateRef.current.audioEnabled);
      syncFase2bToHud(def.collectThought);
      if (def.id === 'castanha-dourada') {
        window.setTimeout(() => {
          if (!isDisposed) noteSuperstitionEvent('castanha-coletada');
        }, 4600);
      }
    };

    const completeDrawing = (choice: DrawingChoice) => {
      drawingInProgress = false;
      // Fim do ciclo de pesquisa: desenho + quadro viram nota do caderno
      // (que já persiste e já vira cartão do álbum com o mesmo desenho).
      if (pendingBoard) {
        const board = pendingBoard;
        pendingBoard = null;
        researchPhase = 'idle';
        researchSubject = null;
        nextResearchAtMs = performance.now() + 150000;
        const note = cocoMind.createResearchNote({
          title: board.title,
          mainQuestion: board.question,
          topic: board.title,
          curiosityReason: 'Curiosidade aleatória dele, pesquisando o bosque por conta própria.',
          status: 'concluida',
          targetId: null,
          observations: board.clues,
          evidence: board.clues,
          knownFacts: [board.conclusion],
          openGaps: [board.openQuestion],
          suggestedBy: 'coco',
          // Semente nova guardada na nota: cartão do álbum usa a mesma.
          sketchSeed: board.seed,
        });
        const built = markBoardBuilt(pesquisaSave, board);
        pesquisaSave = built.save;
        savePesquisaSave(pesquisaSave);
        const cards = currentDiscoveryCards(
          memoryRepoFor2b?.getState().nodes ?? [],
          cocoMind.getResearchNotes(),
        );
        const cardNumber = cards.find((c) => c.sourceId === note.id)?.number;
        const record: LastDrawingRecord = {
          kind: 'nova-descoberta',
          title: board.title,
          description: board.conclusion,
          rarity: board.rarity,
          cardNumber,
          drawnAtIso: new Date().toISOString(),
          sketchTheme: board.theme,
          sketchSeed: board.seed,
          researchBoard: board,
        };
        fase2bSave = { ...fase2bSave, lastDrawing: record };
        saveFase2bSave(fase2bSave);
        const pos = drawingTable.getWorldPosition(new THREE.Vector3());
        interactiveEffects.spawnSparkles(pos);
        setDrawingOverlayRef.current(record);
        syncFase2bToHud(
          `Pesquisa pronta! Desenhei ${board.title} e montei o quadro com as pistas. 🔎🎨`,
        );
        // Deu certo sem o ritual? A crença dele sente o golpe.
        if (!greetedRobotForResearch) {
          window.setTimeout(() => {
            if (!isDisposed) {
              noteSuperstitionContradiction('cumprimentar-o-robo');
            }
          }, 5200);
        }
        greetedRobotForResearch = false;
        return;
      }
      const node = buildDrawingNode(choice);
      if (node && memoryRepoFor2b) {
        memoryRepoFor2b.addNode(node);
      }
      const diary = buildDrawingDiaryEntry(choice);
      if (diary && memoryRepoFor2b) {
        memoryRepoFor2b.addDiaryEntry?.(diary);
      }
      if (choice.kind === 'nova-descoberta' && choice.card) {
        if (!fase2bSave.drawnSourceIds.includes(choice.card.sourceId)) {
          fase2bSave = {
            ...fase2bSave,
            drawnSourceIds: [...fase2bSave.drawnSourceIds, choice.card.sourceId],
          };
        }
      }
      // Número do cartão-desenho no álbum, depois de registrar de verdade.
      let cardNumber: number | undefined;
      if (node && memoryRepoFor2b) {
        const cards = currentDiscoveryCards(
          memoryRepoFor2b.getState().nodes,
          cocoMind.getResearchNotes(),
        );
        cardNumber = cards.find((c) => c.sourceId === node.id)?.number;
      }
      const record: LastDrawingRecord = {
        kind: choice.kind,
        title: choice.title,
        description: choice.description,
        rarity: choice.card?.rarity,
        cardNumber,
        flavor: choice.card?.flavor,
        drawnAtIso: new Date().toISOString(),
        sketchTheme: choice.card?.sketchTheme ?? sketchThemeFor(choice.title),
        sketchSeed:
          choice.card?.sketchSeed ??
          sketchSeedFor(`rabisco-${choice.title}`, choice.title),
      };
      fase2bSave = { ...fase2bSave, lastDrawing: record };
      saveFase2bSave(fase2bSave);
      const pos = drawingTable.getWorldPosition(new THREE.Vector3());
      interactiveEffects.spawnSparkles(pos);
      syncFase2bToHud(choice.thought);
    };

    const startDrawingSession = () => {
      if (drawingInProgress || !memoryRepoFor2b) return;
      drawingInProgress = true;
      const cards = currentDiscoveryCards(
        memoryRepoFor2b.getState().nodes,
        cocoMind.getResearchNotes(),
      );
      const choice = chooseDrawing(cards, fase2bSave.drawnSourceIds);
      playPencilScribble(liveStateRef.current.audioEnabled);
      if (drawingTimer) window.clearTimeout(drawingTimer);
      drawingTimer = window.setTimeout(() => {
        drawingTimer = null;
        if (isDisposed) return;
        const snap = autonomyEngine?.getSnapshot();
        // Se ele saiu da mesa no meio, o desenho não termina — sem cartão.
        if (
          snap?.currentTargetId === 'mesa-de-desenho' &&
          snap.behaviorState === 'observing'
        ) {
          completeDrawing(choice);
        } else {
          drawingInProgress = false;
        }
      }, 4600);
    };

    const startRandomResearch = () => {
      if (!autonomyEngine || researchPhase !== 'idle') return false;
      const subject = pickRandomResearchSubject(pesquisaSave);
      const result = autonomyEngine.startResearchVisit(
        subject.targetId,
        subject.title,
      );
      if (!result.accepted) {
        nextResearchAtMs = performance.now() + 30000;
        return false;
      }
      pesquisaSave = markSubjectChosen(pesquisaSave, subject.id);
      savePesquisaSave(pesquisaSave);
      researchSubject = subject;
      researchPhase = 'going';
      greetedRobotForResearch = false;
      if (result.thought) syncThought(result.thought);
      // Ritual dele antes de pesquisar, se a crença atual pedir.
      window.setTimeout(() => {
        if (!isDisposed) performSuperstitionRitual('antes-da-pesquisa');
      }, 4600);
      return true;
    };

    const finishResearchObservation = () => {
      if (!researchSubject || !autonomyEngine) return;
      const snap = autonomyEngine.getSnapshot();
      const timesBefore = pesquisaSave.boards.filter(
        (b) => b.subjectId === researchSubject!.id,
      ).length;
      pendingBoard = buildResearchBoard(
        researchSubject,
        {
          isNight: liveStateRef.current.circadianPhase === 'night',
          collectedItemIds: [...collectedItems],
          robotFriendship: snap.robotFriendshipLevel,
        },
        timesBefore,
      );
      researchPhase = 'to-table';
      syncThought(
        `Juntei as pistas de ${researchSubject.placeLabel}! Agora vou desenhar e montar o quadro. 🎨`,
      );
      autonomyEngine.inviteDrawAtTable();
    };

    const openDrawingOverlay = () => {
      const last = fase2bSave.lastDrawing;
      setDrawingOverlayRef.current(
        last ?? {
          kind: 'rabisco',
          title: 'Mesa de desenho',
          description:
            'Ele ainda não desenhou nada aqui. Quando descobrir algo novo, o desenho assinado aparece nesta mesa — e vai pro álbum da sacola.',
          drawnAtIso: new Date().toISOString(),
        },
      );
    };

    const tapDrawingTable = () => {
      openDrawingOverlay();
      if (!autonomyEngine) return;
      const result = autonomyEngine.inviteDrawAtTable();
      if (result.thought) syncThought(result.thought);
    };

    const tapHiddenItem = (itemId: string) => {
      const def = hiddenItemById(itemId);
      if (!def || collectedItems.has(def.id)) return;
      const pos = hiddenItems.getWorldPosition(def.id, new THREE.Vector3());
      if (pos) interactiveEffects.spawnSparkles(pos);
      // Convite, não ordem: ele vai se estiver curioso;
      // a coleta acontece quando ele chega pertinho do segredo.
      inviteInvestigate(
        new THREE.Vector3(def.standPoint.x, 0.1, def.standPoint.z),
        'aquele brilhinho escondido',
      );
    };

    const labelForPoint = (point: THREE.Vector3, fallback: string): string => {
      let bestLabel = fallback;
      let bestDist = 3.6;
      for (const target of navigationMap.interestTargets) {
        const d = Math.hypot(
          target.lookAtPoint.x - point.x,
          target.lookAtPoint.z - point.z,
        );
        if (d < bestDist) {
          bestDist = d;
          bestLabel = target.label;
        }
      }
      return bestLabel;
    };

    const inviteInvestigate = (point: THREE.Vector3, label: string) => {
      if (!autonomyEngine) return null;
      const markerPoint = point.clone();
      markerPoint.y = Math.max(markerPoint.y, 0.05);
      interactiveEffects.showInviteMarker(markerPoint);
      const result = autonomyEngine.inviteInvestigatePoint(
        { x: point.x, z: point.z },
        label,
      );
      if (result.accepted) {
        inviteTargetId = autonomyEngine.getSnapshot().currentTargetId;
        inviteMarkerHideAtMs = performance.now() + 45000;
        playInviteChime(liveStateRef.current.audioEnabled);
        interactiveEffects.spawnSparkles(markerPoint.clone().setY(markerPoint.y + 0.4));
      } else {
        inviteTargetId = null;
        // Recusa gentil: marcador some rapidinho, sem insistir.
        inviteMarkerHideAtMs = performance.now() + (result.thought ? 1600 : 0);
        if (!result.thought) interactiveEffects.hideInviteMarker();
      }
      if (result.thought) {
        recordLight(result.accepted ? 'invite' : 'moment', label);
        syncThought(result.thought);
      }
      return result;
    };

    const playRobotRepertoire = () => {
      robotRepertoireVariant += 1;
      playRobotBeeps(liveStateRef.current.audioEnabled, robotRepertoireVariant);
      interactiveEffects.spawnSparkles(new THREE.Vector3(-3.8, 1.5, -1.8));
      if (robotActions.length > 1) {
        // Repertório: acena, dança um pouquinho e volta à pose inicial.
        const waveIdx = Math.min(1, robotActions.length - 1);
        const danceIdx = Math.min(2, robotActions.length - 1);
        const sequence = [waveIdx, danceIdx, 0];
        robotRepertoireTimers.forEach((t) => window.clearTimeout(t));
        robotRepertoireTimers = sequence.map((actionIdx, step) =>
          window.setTimeout(() => {
            if (isDisposed || robotActions.length === 0) return;
            const prevAction = robotActions[robotActiveActionIdx];
            robotActiveActionIdx = actionIdx % robotActions.length;
            const nextAction = robotActions[robotActiveActionIdx];
            nextAction.reset().play();
            if (prevAction !== nextAction) {
              prevAction.crossFadeTo(nextAction, 0.35, true);
            }
          }, step * 1700),
        );
      }
    };

    const toggleJazz = () => {
      const playing = jazzCorner.toggle();
      const audioOn = liveStateRef.current.audioEnabled;
      if (playing) {
        jazzPlayer.start(audioOn);
        const pos = jazzCorner.getWorldPosition(new THREE.Vector3());
        interactiveEffects.spawnMusicNotes(pos);
        if (autonomyEngine) {
          const thought = autonomyEngine.noticeJazzCorner(
            { x: JAZZ_CORNER_POSITION.x, z: JAZZ_CORNER_POSITION.z },
            true,
          );
          if (thought) recordLight('jazz', 'o cantinho do jazz');
          syncThought(thought);
        }
        window.setTimeout(() => {
          if (isDisposed) return;
          if (!performSuperstitionRitual('jazz-comecou')) {
            noteSuperstitionEvent('jazz-tocando');
          }
        }, 4600);
      } else {
        jazzPlayer.stop();
        if (autonomyEngine) {
          autonomyEngine.noticeJazzCorner(
            { x: JAZZ_CORNER_POSITION.x, z: JAZZ_CORNER_POSITION.z },
            false,
          );
        }
      }
      return playing;
    };

    const callCoco = () => {
      selectPoiRef.current(null);
      setCameraModeRef.current('follow');
      coco.getTargetWorldPosition(_cocoTargetVec);
      cameraController.setMode('follow', _cocoTargetVec);
      if (!autonomyEngine) return;
      const result = autonomyEngine.invitePlayerCall({
        x: camera.position.x,
        z: camera.position.z,
      });
      if (result.thought) {
        playCocoCall(liveStateRef.current.audioEnabled);
        if (result.accepted) recordLight('called');
        syncThought(result.thought);
      }
    };
    callCocoRef.current = callCoco;
    const unregisterCallCoco = registerCallCocoProvider(callCoco);

    const handlePointerMove = (event: MouseEvent) => {
      const hit = resolveClickableHit(event.clientX, event.clientY);
      renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
    };

    const handleCanvasClick = (event: MouseEvent) => {
      // Toque que arrastou a câmera não dispara interativo.
      if (cameraController.wasDragGesture()) return;
      const hit = resolveClickableHit(event.clientX, event.clientY);
      if (!hit) return;
      const audioOn = liveStateRef.current.audioEnabled;

      if (hit.name === 'PlantaInterativa' && hit.instanceId !== undefined) {
        const tapped = nature.pokePlant(hit.instanceId);
        if (tapped) {
          interactiveEffects.spawnPetals(tapped.position);
          playLeafRustle(audioOn);
          noticeInteraction(tapped.position, 'plant');
          inviteInvestigate(
            tapped.position,
            labelForPoint(tapped.position, 'uma plantinha do bosque'),
          );
        }
        return;
      }
      if (hit.name === 'RiachoPoligonal') {
        const ripplePoint = hit.point.clone();
        ripplePoint.y += 0.07;
        interactiveEffects.spawnRipple(ripplePoint);
        playWaterDrop(audioOn);
        noticeInteraction(ripplePoint, 'river');
        inviteInvestigate(ripplePoint, 'a margem do riacho');
        return;
      }
      if (hit.name === 'LanternaDaCabana') {
        const turnedOn = structures.toggleLantern();
        playLanternClick(audioOn, turnedOn);
        if (turnedOn) {
          const lanternPos = structures.getLanternWorldPosition(new THREE.Vector3());
          interactiveEffects.spawnSparkles(lanternPos);
        }
        noticeInteraction(hit.point, 'lantern');
        if (turnedOn && liveStateRef.current.circadianPhase === 'night') {
          window.setTimeout(() => {
            if (isDisposed) return;
            if (!performSuperstitionRitual('lanterna-acesa')) {
              noteSuperstitionEvent('lanterna-noite');
            }
          }, 4600);
        }
        return;
      }
      if (hit.name === 'QuadroDeDescobertas') {
        selectPoiRef.current('poi-quadro');
        openDiscoveryBoardRef.current();
        return;
      }
      if (hit.name === 'CabanaDosTroncos') {
        selectPoiRef.current('poi-cabana');
        return;
      }
      if (hit.name === 'PonteDoRiacho') {
        selectPoiRef.current('poi-ponte');
        return;
      }
      if (hit.name === 'CantinhoDoJazz') {
        toggleJazz();
        return;
      }
      if (hit.name === 'MesaDeDesenho') {
        tapDrawingTable();
        return;
      }
      if (hit.name === 'CanteirinhoDoCoco') {
        tapSeedBed();
        return;
      }
      if (hit.name.startsWith('ItemEscondido:')) {
        tapHiddenItem(hit.name.slice('ItemEscondido:'.length));
        return;
      }
      if (hit.name === 'RoboCompanheiroGlb') {
        playRobotRepertoire();
        if (autonomyEngine) {
          const thought = autonomyEngine.noticeRobotInteraction({ x: -3.8, z: -1.8 });
          if (thought) recordLight('robot', 'o Robô da Clareira');
          syncThought(thought);
        }
        window.setTimeout(() => {
          if (!isDisposed) noteSuperstitionEvent('robo-amizade');
        }, 4600);
        return;
      }
      if (hit.name === 'TerrenoFloresta') {
        inviteInvestigate(
          hit.point,
          labelForPoint(hit.point, 'um cantinho do bosque'),
        );
        return;
      }
      if (hit.name === 'CocoPersonagemProvisorio') {
        callCoco();
      }
    };
    renderer.domElement.addEventListener('mousemove', handlePointerMove);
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
    const timer = new THREE.Timer();
    timer.connect(document);
    let simElapsed = 0;
    let vitalsSyncAccumulator = 0;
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

    function tick(timestamp?: number) {
      if (isDisposed) return;

      const engine = autonomyEngine;
      if (!engine) return; // nenhum tick antes de `mindPersistence.ready` + construção

      timer.update(timestamp);
      const realDelta = Math.min(timer.getDelta(), 0.08);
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
      let cocoPose = engine.getSnapshot();
      if (paused) {
        if (cognitiveEngine && !cognitiveEngine.isPaused()) {
          cognitiveEngine.pause();
        }
      } else {
        if (cognitiveEngine && cognitiveEngine.isPaused()) {
          cognitiveEngine.resume();
        }
        terrainAndRiver.update(simElapsed);
        robotMixer?.update(worldDelta);
        cocoPose = engine.step(worldDelta);

        if (cognitiveEngine) {
          void cognitiveEngine.tick(worldDelta, {
            behaviorState: cocoPose.behaviorState,
            zoneLabel: cocoPose.zoneLabel,
            currentTargetId: cocoPose.currentTargetId,
            currentTargetLabel: cocoPose.currentTargetLabel,
            curiosityPercent: cocoPose.vitals.curiosityPercent,
            attentionPercent: cocoPose.vitals.attentionPercent,
          });
        }

        vitalsSyncAccumulator += realDelta;
        if (vitalsSyncAccumulator >= 1.1) {
          vitalsSyncAccumulator = 0;
          syncAutonomyStateRef.current({
            behaviorState: cocoPose.behaviorState,
            behaviorLabel: cocoPose.behaviorLabel,
            currentActionText: cocoPose.currentActionText,
            zoneLabel: cocoPose.zoneLabel,
            vitals: cocoPose.vitals,
          });
        }
      }
      // Balanço das plantas e efeitos seguem o relógio real (até pausado).
      nature.update(simElapsed, realDelta);
      interactiveEffects.update(realDelta);
      jazzCorner.update(simElapsed, realDelta);
      if (jazzCorner.isPlaying()) {
        // Respeita o botão de áudio: desligou, o jazz para; religou, volta.
        if (liveStateRef.current.audioEnabled && !jazzPlayer.isPlaying()) {
          jazzPlayer.start(true);
        } else if (!liveStateRef.current.audioEnabled && jazzPlayer.isPlaying()) {
          jazzPlayer.stop();
        }
        jazzNotesAccumulator += realDelta;
        if (jazzNotesAccumulator >= 1.4) {
          jazzNotesAccumulator = 0;
          interactiveEffects.spawnMusicNotes(
            jazzCorner.getWorldPosition(new THREE.Vector3()),
          );
        }
      }
      if (
        interactiveEffects.isInviteMarkerVisible() &&
        inviteMarkerHideAtMs > 0 &&
        performance.now() > inviteMarkerHideAtMs
      ) {
        interactiveEffects.hideInviteMarker();
        inviteTargetId = null;
      }
      // Chegou no robô por conta própria: repertório de boas-vindas.
      if (
        cocoPose.currentTargetId === 'robo-companheiro' &&
        cocoPose.behaviorState === 'observing' &&
        !(prevCocoTargetId === 'robo-companheiro' && prevCocoBehavior === 'observing')
      ) {
        playRobotRepertoire();
        window.setTimeout(() => {
          if (!isDisposed) noteSuperstitionEvent('robo-amizade');
        }, 4600);
      }
      // Chegou na ponte à noite: ritual dos vagalumes ou crença nascendo.
      if (
        cocoPose.currentTargetId === 'ponte-riacho' &&
        cocoPose.behaviorState === 'observing' &&
        !(prevCocoTargetId === 'ponte-riacho' && prevCocoBehavior === 'observing') &&
        phase === 'night'
      ) {
        window.setTimeout(() => {
          if (isDisposed) return;
          if (!performSuperstitionRitual('chegou-na-ponte-noite')) {
            noteSuperstitionEvent('ponte-noite');
          }
        }, 1200);
      }
      // Investigou o lugar apontado: marcador se despede depois da cena.
      if (
        inviteTargetId &&
        cocoPose.currentTargetId === inviteTargetId &&
        cocoPose.behaviorState === 'observing' &&
        inviteMarkerHideAtMs > performance.now() + 6000
      ) {
        inviteMarkerHideAtMs = performance.now() + 5000;
      }
      prevCocoTargetId = cocoPose.currentTargetId;
      prevCocoBehavior = cocoPose.behaviorState;
      // --- Fase 2B no loop: noite de verdade, itens e desenho ---
      const isNightNow = phase === 'night';
      if (phase !== prevCircadianPhase) {
        prevCircadianPhase = phase;
        engine.setNightMode(isNightNow);
        if (isNightNow && !paused) {
          // Anoiteceu: pensamento quieto de boas-vindas à noite.
          lastNightThoughtAtMs = performance.now();
          syncThought(nightThoughtForRound(nightThoughtRound++));
          window.setTimeout(() => {
            if (!isDisposed) performSuperstitionRitual('anoiteceu');
          }, 4600);
        }
      }
      if (robotMixer) {
        // Robô sonolento à noite: gestos bem devagarinhos.
        robotMixer.timeScale = isNightNow ? 0.32 : 1;
      }
      if (
        isNightNow &&
        !paused &&
        performance.now() - lastSleepyBeepAtMs > 30000
      ) {
        lastSleepyBeepAtMs = performance.now();
        playSleepyRobotBeep(liveStateRef.current.audioEnabled);
      }
      if (
        isNightNow &&
        !paused &&
        cocoPose.behaviorState === 'observing' &&
        performance.now() - lastNightThoughtAtMs > 55000
      ) {
        lastNightThoughtAtMs = performance.now();
        syncThought(nightThoughtForRound(nightThoughtRound++));
      }
      hiddenItems.update(simElapsed, nightFactor);
      const isDrawingNow =
        cocoPose.currentTargetId === 'mesa-de-desenho' &&
        cocoPose.behaviorState === 'observing';
      drawingTable.update(simElapsed, isDrawingNow);
      if (isDrawingNow && !wasDrawingVisit) {
        startDrawingSession();
      }
      wasDrawingVisit = isDrawingNow;
      // Germinação no loop: chegou no canteiro, cuida uma vez por visita.
      seedBed.update(simElapsed);
      gardenVisualAccumulator += realDelta;
      if (gardenVisualAccumulator >= 5) {
        gardenVisualAccumulator = 0;
        syncSeedBedVisual();
      }
      const isGardenNow =
        cocoPose.currentTargetId === 'canteirinho-do-coco' &&
        cocoPose.behaviorState === 'observing';
      if (isGardenNow && !wasGardenVisit && !paused) {
        performGardenCare();
      }
      wasGardenVisit = isGardenNow;
      // Vida própria: de tempos em tempos ele mesmo decide cuidar,
      // sem atropelar pesquisa/desenho e sem virar obrigação.
      if (
        !paused &&
        researchPhase === 'idle' &&
        performance.now() >= nextGardenVisitAtMs &&
        (cocoPose.behaviorState === 'observing' ||
          cocoPose.behaviorState === 'exploring') &&
        cocoPose.currentTargetId !== 'mesa-de-desenho' &&
        cocoPose.currentTargetId !== 'canteirinho-do-coco'
      ) {
        const gardenState = plantState(germinacaoSave);
        const invited = autonomyEngine?.inviteVisitSeedBed(
          'Tô cuidando da minha plantinha! Ela gosta de calma. 🌱',
          gardenState
            ? gardenState.readyToHarvest
              ? 'Minha plantinha tá pronta! Vou colher. 🌻'
              : `Deixa eu ver como tá meu ${gardenState.def.name}... 🌱`
            : 'Acho que vou plantar uma sementinha no canteirinho. 🌱',
        );
        if (invited?.accepted) {
          if (invited.thought) syncThought(invited.thought);
          nextGardenVisitAtMs = performance.now() + 110000;
        } else {
          nextGardenVisitAtMs = performance.now() + 30000;
        }
      }
      // Ciclo de pesquisa aleatória no loop.
      if (!paused && autonomyEngine) {
        const nowMs = performance.now();
        if (
          researchPhase === 'idle' &&
          nowMs >= nextResearchAtMs &&
          (cocoPose.behaviorState === 'observing' ||
            cocoPose.behaviorState === 'exploring') &&
          cocoPose.currentTargetId !== 'mesa-de-desenho' &&
          cocoPose.currentTargetId !== 'canteirinho-do-coco'
        ) {
          startRandomResearch();
        } else if (
          researchPhase === 'going' &&
          researchSubject &&
          cocoPose.currentTargetId === researchSubject.targetId &&
          cocoPose.behaviorState === 'observing'
        ) {
          researchPhase = 'observing';
          researchObserveUntilMs = nowMs + 8000;
          syncThought(
            `Cheguei! Observando ${researchSubject.placeLabel} de perto... 👀`,
          );
        } else if (
          researchPhase === 'observing' &&
          nowMs >= researchObserveUntilMs
        ) {
          finishResearchObservation();
        } else if (
          researchPhase === 'to-table' &&
          !isDrawingNow &&
          cocoPose.behaviorState === 'observing' &&
          cocoPose.currentTargetId !== 'mesa-de-desenho'
        ) {
          // Ele se distraiu no caminho: convida de novo, sem forçar.
          autonomyEngine.inviteDrawAtTable();
          researchPhase = 'to-table';
          researchObserveUntilMs = nowMs + 20000;
        }
      }
      if (!paused) {
        for (const def of HIDDEN_ITEMS) {
          if (collectedItems.has(def.id)) continue;
          const distToItem = Math.hypot(
            def.position.x - cocoPose.x,
            def.position.z - cocoPose.z,
          );
          if (distToItem <= 1.15) {
            // Ele encontrou o segredo (sozinho ou pelo convite do toque).
            collectHiddenItem(def);
          } else if (distToItem <= 2.7) {
            const lastHint = itemHintAtMs.get(def.id) ?? 0;
            if (performance.now() - lastHint > 50000) {
              itemHintAtMs.set(def.id, performance.now());
              syncThought(def.hintThought);
            }
          }
        }
      }
      structures.update(simElapsed, nightFactor);
      const isStudyingAtBoard =
        cocoPose.currentTargetId === 'quadro-de-campo' ||
        liveStateRef.current.selectedPoiId === 'poi-quadro';
      discoveryBoard.update(simElapsed, nightFactor, isStudyingAtBoard);
      coco.update(simElapsed, cocoPose);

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

    // Correção: não iniciar autonomia/tick antes da mente restaurada.
    // `ready` nunca rejeita; falhas/timeout/offline caem em memória local e a autonomia segue após `ready`.
    async function startAutonomyAfterMindReady(): Promise<void> {
      try {
        await mindPersistence.ready;
      } catch {
        /* `ready` nunca rejeita; fallback local preservado */
      }
      if (isDisposed || autonomyEngine) return; // evita duplicação/loop e atualização após desmontagem

      const activeRepo = mindPersistence.getRepository();
      const activeMemoryRepo = activeRepo ?? localGraphRepositoryRef.current;
      const cachedRuntime = getSessionRuntimeRef.current();
      if (!activeRepo && cachedRuntime.mindState) {
        cocoMind.restoreState(cachedRuntime.mindState);
      }

      const notebookPort =
        activeRepo && 'record' in activeRepo && typeof (activeRepo as { record?: unknown }).record === 'function'
          ? (activeRepo as import('../personagem/mind/ports').CocoNotebookPort)
          : undefined;

      cognitiveEngine = new CocoCognitiveEngine({
        mind: cocoMind,
        memoryRepository: activeMemoryRepo,
        intelligencePort: new GeminiIntelligenceAdapter(),
        notebookPort,
        onActivityChanged: (activity) => {
          if (isDisposed || !autonomyEngine) return;
          const snap = autonomyEngine.getSnapshot();
          syncAutonomyStateRef.current({
            behaviorState: snap.behaviorState,
            behaviorLabel: snap.behaviorLabel,
            currentActionText: snap.currentActionText,
            zoneLabel: snap.zoneLabel,
            vitals: snap.vitals,
            cognitiveActivity: activity,
          });
        },
        onThoughtGenerated: (thought, cycleResult) => {
          if (isDisposed || !autonomyEngine || !cognitiveEngine) return;
          const isConversationCycle =
            cycleResult.trigger === 'conversation' ||
            cycleResult.processedEvents.some((ev) => ev.metadata?.isPlayerDialogue === true);
          const snap = autonomyEngine.getSnapshot();
          const mindSnap = cocoMind.getState();
          syncAutonomyStateRef.current({
            behaviorState: snap.behaviorState,
            behaviorLabel: snap.behaviorLabel,
            currentActionText: snap.currentActionText,
            zoneLabel: snap.zoneLabel,
            vitals: snap.vitals,
            ...(isConversationCycle ? {} : { thoughtQuote: thought.text }),
            memoryGraph: activeMemoryRepo.getState(),
            researchNotes: cocoMind.getResearchNotes(),
            openQuestions: mindSnap.interests.openQuestions,
            recentThoughts: cognitiveEngine.getRecentThoughts(),
            activeGoals: mindSnap.goals.filter((g) => g.status === 'active' || g.status === 'pending'),
            activeInvestigations: mindSnap.interests.investigations.filter(
              (inv) => inv.status === 'active' || inv.status === 'paused',
            ),
            cognitiveActivity: cognitiveEngine.getLiveActivity(),
            memoryEvolutionHistory: cognitiveEngine.getEvolutionHistory(),
            operationalHistory: cognitiveEngine.getOperationalHistory(),
          });
        },
        onCycleCompleted: (cycleResult) => {
          if (isDisposed || !autonomyEngine) return;
          if (!activeRepo && cognitiveEngine) {
            saveSessionRuntimeRef.current({
              mindState: cocoMind.getState(),
              cognitiveState: cognitiveEngine.exportState(),
            });
          }
          const hasGraphOrMindChange =
            (cycleResult.createdResearchNoteIds?.length ?? 0) > 0 ||
            (cycleResult.updatedResearchNoteIds?.length ?? 0) > 0 ||
            (cycleResult.concludedResearchNoteIds?.length ?? 0) > 0 ||
            (cycleResult.reopenedResearchNoteIds?.length ?? 0) > 0 ||
            cycleResult.recordedMemoryNodeIds.length > 0 ||
            (cycleResult.updatedMemoryNodeIds?.length ?? 0) > 0 ||
            (cycleResult.createdEdgeIds?.length ?? 0) > 0 ||
            (cycleResult.recalledNodeIds?.length ?? 0) > 0 ||
            cycleResult.completedInvestigationIds.length > 0;
          if (hasGraphOrMindChange && cognitiveEngine) {
            const snap = autonomyEngine.getSnapshot();
            const mindSnap = cocoMind.getState();
            syncAutonomyStateRef.current({
              behaviorState: snap.behaviorState,
              behaviorLabel: snap.behaviorLabel,
              currentActionText: snap.currentActionText,
              zoneLabel: snap.zoneLabel,
              vitals: snap.vitals,
              memoryGraph: activeMemoryRepo.getState(),
              researchNotes: cocoMind.getResearchNotes(),
              openQuestions: mindSnap.interests.openQuestions,
              recentThoughts: cognitiveEngine.getRecentThoughts(),
              activeGoals: mindSnap.goals.filter((g) => g.status === 'active' || g.status === 'pending'),
              activeInvestigations: mindSnap.interests.investigations.filter(
                (inv) => inv.status === 'active' || inv.status === 'paused',
              ),
              cognitiveActivity: cognitiveEngine.getLiveActivity(),
              memoryEvolutionHistory: cognitiveEngine.getEvolutionHistory(),
              operationalHistory: cognitiveEngine.getOperationalHistory(),
              graphPulse: {
                atMs: Date.now(),
                recalledNodeIds: cycleResult.recalledNodeIds ?? [],
                createdNodeIds: cycleResult.recordedMemoryNodeIds,
                updatedNodeIds: cycleResult.updatedMemoryNodeIds ?? [],
                createdEdgeIds: cycleResult.createdEdgeIds ?? [],
              },
            });
          }
        },
      });
      if (cachedRuntime.cognitiveState) {
        cognitiveEngine.restoreState(cachedRuntime.cognitiveState);
      }

      const syncBoardAndMindToHud = () => {
        if (isDisposed || !cognitiveEngine) return;
        const mindSnap = cocoMind.getState();
        if (!activeRepo) {
          saveSessionRuntimeRef.current({
            mindState: mindSnap,
            cognitiveState: cognitiveEngine.exportState(),
          });
        } else {
          void mindPersistence.flushAll();
        }
        const snap = autonomyEngine?.getSnapshot();
        if (!snap) return;
        syncAutonomyStateRef.current({
          behaviorState: snap.behaviorState,
          behaviorLabel: snap.behaviorLabel,
          currentActionText: snap.currentActionText,
          zoneLabel: snap.zoneLabel,
          vitals: snap.vitals,
          memoryGraph: activeMemoryRepo.getState(),
          researchNotes: cocoMind.getResearchNotes(),
          openQuestions: mindSnap.interests.openQuestions,
          recentThoughts: cognitiveEngine.getRecentThoughts(),
          activeGoals: mindSnap.goals.filter((g) => g.status === 'active' || g.status === 'pending'),
          activeInvestigations: mindSnap.interests.investigations.filter(
            (inv) => inv.status === 'active' || inv.status === 'paused',
          ),
          cognitiveActivity: cognitiveEngine.getLiveActivity(),
          memoryEvolutionHistory: cognitiveEngine.getEvolutionHistory(),
          operationalHistory: cognitiveEngine.getOperationalHistory(),
        });
      };

      registerCognitiveBridgeRef.current({
        discuss: async (input) => cognitiveEngine!.discussWithPlayer(input),
        studyNote: async (noteId) => cognitiveEngine!.studyResearchNote(noteId),
        consultBoard: (reason) => {
          cognitiveEngine!.consultDiscoveryBoard(reason);
          syncBoardAndMindToHud();
        },
        recordBoardIdea: (input) => {
          const res = cognitiveEngine!.recordBoardIdea(input);
          syncBoardAndMindToHud();
          return res;
        },
        recordBoardHypothesis: (input) => {
          const res = cognitiveEngine!.recordBoardHypothesis(input);
          syncBoardAndMindToHud();
          return res;
        },
        recordBoardEvidence: (input) => {
          const res = cognitiveEngine!.recordBoardEvidence(input);
          syncBoardAndMindToHud();
          return res;
        },
      });

      registerThoughtEncouragedRef.current((quote) => {
        if (isDisposed || !cognitiveEngine) return;
        cognitiveEngine.perceiveConversation({
          topic: cognitiveEngine.getActiveIntention()?.topicHint ?? 'Bosque dos Vagalumes',
          summary: `O observador incentivou meu pensamento atual: "${quote}".`,
          speaker: 'Observador',
          importance: 70,
        });
      });

      autonomyEngine = new CocoAutonomyEngine({
        navigationMap,
        cognitiveAdvisor,
        telemetryPersistence,
        mind: cocoMind,
        cognitiveBridge: cognitiveEngine,
        initialPosition: { x: -2.4, z: 2.1, headingRad: 0.78 },
        initialVitals: {
          curiosityPercent: explorer.vitals.curiosityPercent,
          attentionPercent: explorer.vitals.attentionPercent,
        },
        onMilestoneEvent: (_event, resolvedThought) => {
          const snap = autonomyEngine?.getSnapshot();
          if (!snap) return;
          syncAutonomyStateRef.current({
            behaviorState: snap.behaviorState,
            behaviorLabel: snap.behaviorLabel,
            currentActionText: snap.currentActionText,
            zoneLabel: snap.zoneLabel,
            vitals: snap.vitals,
            thoughtQuote: resolvedThought,
            memoryGraph: activeMemoryRepo.getState(),
          });
        },
      });

      // Sincroniza grafo restaurado (local ou Supabase) e dispara 1º ciclo cognitivo imediatamente
      const initialSnap = autonomyEngine.getSnapshot();
      const initialMindSnap = cocoMind.getState();
      syncAutonomyStateRef.current({
        behaviorState: initialSnap.behaviorState,
        behaviorLabel: initialSnap.behaviorLabel,
        currentActionText: initialSnap.currentActionText,
        zoneLabel: initialSnap.zoneLabel,
        vitals: initialSnap.vitals,
        memoryGraph: activeMemoryRepo.getState(),
        researchNotes: cocoMind.getResearchNotes(),
        openQuestions: initialMindSnap.interests.openQuestions,
        recentThoughts: cognitiveEngine.getRecentThoughts(),
        activeGoals: initialMindSnap.goals.filter((g) => g.status === 'active' || g.status === 'pending'),
        activeInvestigations: initialMindSnap.interests.investigations.filter(
          (inv) => inv.status === 'active' || inv.status === 'paused',
        ),
        cognitiveActivity: cognitiveEngine.getLiveActivity(),
        memoryEvolutionHistory: cognitiveEngine.getEvolutionHistory(),
        operationalHistory: cognitiveEngine.getOperationalHistory(),
      });
      // Fase 2B: coleta também vive no grafo de memória — mescla os dois
      // pra item coletado nunca reaparecer, mesmo em save antigo.
      memoryRepoFor2b = activeMemoryRepo;
      for (const id of collectedItemIdsFrom(
        fase2bSave,
        activeMemoryRepo.getState().nodes,
      )) {
        if (!collectedItems.has(id)) {
          collectedItems.add(id);
          hiddenItems.setCollected(id);
        }
      }
      autonomyEngine.setNightMode(
        liveStateRef.current.circadianPhase === 'night',
      );
      syncFase2bToHud();
      void cognitiveEngine.runCycle({ kind: 'light', trigger: 'resumption' });

      tick();
    }

    const handlePageHide = () => {
      if (cognitiveEngine && !mindPersistence.getRepository()) {
        saveSessionRuntimeRef.current({
          mindState: cocoMind.getState(),
          cognitiveState: cognitiveEngine.exportState(),
        });
      }
    };
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    void startAutonomyAfterMindReady();

    // Ponte de captura só em dev: permite às capturas de conferência
    // disparar os interativos e projetar pontos 3D pra tela.
    if (import.meta.env.DEV) {
      const project = (x: number, y: number, z: number) => {
        _projVec.set(x, y, z).project(camera);
        const rect = renderer.domElement.getBoundingClientRect();
        return {
          x: rect.left + ((_projVec.x * 0.5 + 0.5) * rect.width),
          y: rect.top + ((-_projVec.y * 0.5 + 0.5) * rect.height),
          behind: _projVec.z >= 1,
        };
      };
      (window as unknown as Record<string, unknown>).__cocoInteractives = {
        project,
        callCoco,
        toggleLantern: () => structures.toggleLantern(),
        isLanternOn: () => structures.isLanternOn(),
        lanternScreenPos: () => {
          const pos = structures.getLanternWorldPosition(new THREE.Vector3());
          return { ...project(pos.x, pos.y, pos.z), world: pos.toArray() };
        },
        cocoScreenPos: () => {
          coco.getTargetWorldPosition(_cocoTargetVec);
          return project(_cocoTargetVec.x, _cocoTargetVec.y + 0.6, _cocoTargetVec.z);
        },
        plantScreenPos: (instanceId: number) => {
          const tapped = nature.pokePlant(instanceId);
          if (!tapped) return null;
          interactiveEffects.spawnPetals(tapped.position);
          return {
            ...project(tapped.position.x, tapped.position.y, tapped.position.z),
            kind: tapped.kind,
            world: tapped.position.toArray(),
          };
        },
        plantSpots: () =>
          nature.getPlantTapSpots().map((spot, id) => ({
            id,
            kind: spot.kind,
            world: spot.position.toArray(),
            screen: project(spot.position.x, spot.position.y, spot.position.z),
          })),
        riverScreenPos: (z: number) => {
          const x = getRiverCenterX(z);
          return { ...project(x, 0.12, z), world: [x, 0.12, z] };
        },
        snapshot: () => autonomyEngine?.getSnapshot() ?? null,
        focusPoint: (x: number, z: number, distance = 9) => {
          cameraController.setMode('orbit');
          cameraController.focusOnPoint(new THREE.Vector3(x, 0.6, z), distance);
        },
        pointAt: (x: number, z: number, label = 'um cantinho do bosque') =>
          inviteInvestigate(new THREE.Vector3(x, 0.1, z), label),
        groundScreenPos: (x: number, z: number) => ({
          ...project(x, 0.1, z),
          world: [x, 0.1, z],
        }),
        toggleJazz,
        isJazzPlaying: () => jazzCorner.isPlaying(),
        jazzScreenPos: () => {
          const pos = jazzCorner.getWorldPosition(new THREE.Vector3());
          return { ...project(pos.x, pos.y, pos.z), world: pos.toArray() };
        },
        robotInteract: () => {
          playRobotRepertoire();
          const thought = autonomyEngine?.noticeRobotInteraction({ x: -3.8, z: -1.8 }) ?? null;
          if (thought) {
            recordLight('robot', 'o Robô da Clareira');
            syncThought(thought);
          }
          window.setTimeout(() => {
            if (!isDisposed) noteSuperstitionEvent('robo-amizade');
          }, 4600);
          return thought;
        },
        robotScreenPos: () => ({
          ...project(-3.8, 1.2, -1.8),
          world: [-3.8, 1.2, -1.8],
        }),
        drawingTableScreenPos: () => {
          const pos = drawingTable.getWorldPosition(new THREE.Vector3());
          return { ...project(pos.x, pos.y, pos.z), world: pos.toArray() };
        },
        tapDrawingTable,
        inviteDraw: () => autonomyEngine?.inviteDrawAtTable() ?? null,
        lastDrawing: () => fase2bSave.lastDrawing,
        startResearch: () => startRandomResearch(),
        researchState: () => ({
          phase: researchPhase,
          subject: researchSubject?.id ?? null,
          boards: pesquisaSave.boards.length,
          lastBoard: pesquisaSave.boards[pesquisaSave.boards.length - 1] ?? null,
        }),
        superstitionState: () => ({
          save: supersticaoSave,
          active: activeSuperstition(supersticaoSave)?.def.id ?? null,
        }),
        triggerSuperstitionEvent: (event: SuperstitionEvent) =>
          noteSuperstitionEvent(event),
        performSuperstitionRitual,
        gardenState: () => ({
          save: germinacaoSave,
          plant: plantState(germinacaoSave),
          canPlant: canPlant(germinacaoSave),
        }),
        tapSeedBed,
        performGardenCare,
        gardenScreenPos: () => {
          const pos = seedBed.getWorldPosition(new THREE.Vector3());
          return { ...project(pos.x, pos.y, pos.z), world: pos.toArray() };
        },
        // Só em dev, pra captura honesta das etapas: adianta o relógio
        // do plantio e a etapa muda pela lógica real do jogo.
        gardenTestSetGrowthMinutes: (minutes: number) => {
          if (!germinacaoSave.cycle) return false;
          const boost = germinacaoSave.cycle.careBoostMinutes;
          germinacaoSave = {
            ...germinacaoSave,
            cycle: {
              ...germinacaoSave.cycle,
              plantedAtIso: new Date(
                Date.now() - Math.max(0, minutes - boost) * 60000,
              ).toISOString(),
              lastCareAtIso: null,
            },
          };
          saveGerminacaoSave(germinacaoSave);
          syncSeedBedVisual();
          return plantState(germinacaoSave)?.stage ?? null;
        },
        collectedItems: () => [...collectedItems],
        hiddenItemScreenPos: (itemId: string) => {
          const pos = hiddenItems.getWorldPosition(itemId, new THREE.Vector3());
          if (!pos) return null;
          return { ...project(pos.x, pos.y, pos.z), world: pos.toArray() };
        },
        tapHiddenItem,
        rippleAt: (x: number, z: number) => {
          const point = new THREE.Vector3(x, 0.12, z);
          interactiveEffects.spawnRipple(point);
          return project(x, 0.12, z);
        },
      };
    }

    return () => {
      isDisposed = true;
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      if (cognitiveEngine && !mindPersistence.getRepository()) {
        saveSessionRuntimeRef.current({
          mindState: cocoMind.getState(),
          cognitiveState: cognitiveEngine.exportState(),
        });
      }
      registerThoughtEncouragedRef.current(null);
      registerCognitiveBridgeRef.current(null);
      cognitiveEngine?.pause();
      mindPersistence.dispose(); // best-effort; flush pendente sem travar
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      timer.dispose();
      unregisterSnapshot();
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('mousemove', handlePointerMove);
      renderer.domElement.removeEventListener('click', handleCanvasClick);
      cameraController.dispose();
      unregisterCallCoco();
      callCocoRef.current = null;
      robotRepertoireTimers.forEach((t) => window.clearTimeout(t));
      if (drawingTimer) window.clearTimeout(drawingTimer);
      jazzPlayer.dispose();
      jazzCorner.dispose();
      drawingTable.dispose();
      seedBed.dispose();
      hiddenItems.dispose();
      interactiveEffects.dispose();
      controllerRef.current = null;
      cocoSystemRef.current = null;
      robotMixer?.stopAllAction();
      robotMixer = null;
      loadedAssetsHandle?.dispose();
      coco.dispose();
      nature.dispose();
      discoveryBoard.dispose();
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

  // Sincronizar modo da câmera vindo dos botões do HUD usando posição viva do Coco
  useEffect(() => {
    const controller = controllerRef.current;
    const cocoSys = cocoSystemRef.current;
    if (!controller) return;
    if (cameraMode === 'follow' && !selectedPoi && cocoSys) {
      cocoSys.getTargetWorldPosition(_cocoTargetVec);
      controller.setMode('follow', _cocoTargetVec);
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
    const cocoSys = cocoSystemRef.current;
    if (!controller) return;
    if (selectedPoi) {
      _poiTargetVec.set(
        selectedPoi.worldPosition.x,
        selectedPoi.worldPosition.y,
        selectedPoi.worldPosition.z,
      );
      controller.focusOnPoint(_poiTargetVec, 8.8);
    } else if (cameraMode === 'follow' && cocoSys) {
      cocoSys.getTargetWorldPosition(_cocoTargetVec);
      controller.setMode('follow', _cocoTargetVec);
    }
  }, [selectedPoi, cameraMode]);

  return (
    <div
      id={WORLD_3D_ADAPTER_SPEC.mountTargetId}
      ref={containerRef}
      data-r3f-ready="true"
      className={`relative w-full overflow-hidden bg-surface-container-highest select-none ${
        fullScreen
          ? 'h-full rounded-none'
          : expanded
            ? 'rounded-2xl lg:rounded-3xl shadow-md lg:shadow-xl aspect-[4/3] sm:aspect-[16/10] lg:aspect-auto lg:h-[70vh] lg:min-h-[460px] lg:max-h-[780px]'
            : 'rounded-2xl lg:rounded-3xl shadow-md lg:shadow-xl aspect-[4/3] sm:aspect-[16/10]'
      }`}
    >
      {/* Container dedicado exclusivamente ao Canvas WebGL */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
      />

      {!hideCornerHud && (
        <>
          {/* HUD TOPO ESQUERDA: MÍNIMO DE ESTADO */}
          <div className="absolute top-3 left-3 z-10 flex items-center gap-2 px-2.5 py-1 rounded-full bg-surface-container-lowest/90 shadow-sm pointer-events-none">
            <span
              className={`inline-block rounded-full h-2 w-2 shrink-0 ${
                isPaused ? 'bg-outline' : 'bg-primary'
              }`}
            />
            <span className="font-label-sm text-[11px] text-on-surface uppercase tracking-wider">
              {isPaused ? 'PAUSADO' : 'BOSQUE 3D'}
            </span>
            <span className="hidden sm:inline text-outline-variant">•</span>
            <span className="hidden sm:inline font-label-sm text-[11px] text-on-surface-variant">
              {circadianPhase === 'night' ? 'Noite' : 'Dia'} {world.dayNumber}
            </span>
          </div>

          {/* HUD TOPO DIREITA: VITAIS BÁSICOS */}
          <div className="hidden sm:flex absolute top-3 right-3 z-10 items-center gap-2.5 px-3 py-1 rounded-full bg-surface-container-lowest/90 shadow-sm pointer-events-none font-label-sm text-[11px] text-on-surface-variant">
            <span className="text-tertiary font-medium">
              Curiosidade {explorer.vitals.curiosityPercent}%
            </span>
            <span className="text-outline-variant">•</span>
            <span className="text-primary font-medium">
              Atenção {explorer.vitals.attentionPercent}%
            </span>
          </div>
        </>
      )}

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
                className={`w-7 h-7 rounded-full shadow-md flex items-center justify-center hover:scale-110 transition-transform cursor-pointer ${
                  isSelected
                    ? 'bg-primary text-on-primary ring-2 ring-surface'
                    : 'bg-surface-container-lowest/92 text-secondary'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">
                  {poi.icon}
                </span>
              </button>
              <div
                className={`absolute left-8 transition-opacity bg-surface-container-lowest/95 px-2 py-0.5 rounded-md shadow-md whitespace-nowrap pointer-events-none ${
                  isSelected
                    ? 'opacity-100'
                    : 'opacity-0 group-hover/pin:opacity-100'
                }`}
              >
                <span className="font-label-sm text-[11px] text-on-surface font-medium">
                  {poi.label}
                </span>
              </div>
            </div>
          </div>
        );
      })}

      {/* ETIQUETA COMPACTA DO COCO SOBRE A POSIÇÃO 3D */}
      <div
        ref={cocoBadgeRef}
        style={{ top: 0, left: 0, opacity: 0 }}
        className="absolute z-10 flex flex-col items-center pointer-events-none will-change-transform"
      >
        <button
          type="button"
          onClick={() => {
            if (callCocoRef.current) {
              callCocoRef.current();
            } else {
              selectPoi(null);
              setCameraMode('follow');
            }
          }}
          className="pointer-events-auto bg-surface-container-lowest/92 px-2 py-1 rounded-full shadow-md flex items-center gap-1.5 hover:shadow-lg transition-shadow cursor-pointer"
        >
          <img
            alt="Avatar 3D de Coco"
            src={explorer.avatarUrl}
            className="w-5 h-5 rounded-full object-cover ring-1 ring-primary/30 shrink-0"
          />
          <span className="font-title-sm text-[12px] text-primary leading-none">
            {explorer.name}
          </span>
          <span className="px-1.5 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant font-label-sm text-[10px] leading-none">
            {explorer.behaviorLabel}
          </span>
        </button>
        <div className="w-2.5 h-1.5 bg-surface-container-lowest/92 [clip-path:polygon(50%_100%,0_0,100%_0)]" />
      </div>

      {/* REAÇÃO DO COCO AOS INTERATIVOS (chamado, planta, rio, lanterna) */}
      {reactionText && (
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-20 max-w-[92vw] sm:max-w-md pointer-events-none">
          <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-2xl bg-surface-container-lowest/95 shadow-lg border border-outline-variant/30">
            <img
              alt="Avatar de Coco"
              src={explorer.avatarUrl}
              className="w-6 h-6 rounded-full object-cover ring-1 ring-primary/30 shrink-0 mt-0.5"
            />
            <p className="font-body-sm text-[13px] leading-snug text-on-surface">
              {reactionText}
            </p>
          </div>
        </div>
      )}

      {/* POPUP INFORMATIVO DO PINO SELECIONADO */}
      {selectedPoi && (
        <div className="flex absolute bottom-16 left-3 z-20 max-w-xs bg-surface-container-lowest/95 p-3 rounded-xl shadow-lg border border-outline-variant/30 flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label-md text-[12px] text-primary flex items-center gap-1">
              <span className="material-symbols-outlined text-[15px]">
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
              <span className="material-symbols-outlined text-[15px]">close</span>
            </button>
          </div>
          <p className="font-body-sm text-[12px] text-on-surface-variant">
            {selectedPoi.description}
          </p>
          {selectedPoi.id === 'poi-quadro' && (
            <button
              type="button"
              onClick={() => openDiscoveryBoard()}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-primary text-on-primary font-label-sm text-[12px] flex items-center justify-center gap-1.5 hover:opacity-95 transition-opacity cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">science</span>
              <span>Abrir Quadro de Descobertas</span>
            </button>
          )}
        </div>
      )}

      {/* HUD BARRA INFERIOR MINIMALISTA DE JOGO */}
      {!hideCornerHud && (
      <div className="absolute bottom-3 inset-x-3 z-10 flex items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-1 p-1 rounded-xl bg-surface-container-lowest/92 shadow-md">
          <button
            type="button"
            onClick={togglePaused}
            title={isPaused ? 'Retomar' : 'Pausar'}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors font-label-sm text-[12px] cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px] text-tertiary">
              {isPaused ? 'play_arrow' : 'pause'}
            </span>
            <span className="hidden sm:inline">
              {isPaused ? 'Retomar' : 'Pausar'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              selectPoi(null);
              setCameraMode('follow');
            }}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-label-sm text-[12px] transition-colors cursor-pointer ${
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
            onClick={() => callCocoRef.current?.()}
            title="Chamar o Coco"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors font-label-sm text-[12px] cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px] text-tertiary">
              front_hand
            </span>
            <span>Chamar Coco</span>
          </button>
        </div>

        <div className="pointer-events-auto flex items-center gap-1 p-1 rounded-xl bg-surface-container-lowest/92 shadow-md">
          <div className="hidden sm:flex items-center bg-surface-container rounded-lg p-0.5">
            {([100, 130, 160] as const).map((zoom) => (
              <button
                key={zoom}
                type="button"
                onClick={() => setCameraZoom(zoom)}
                className={`px-2 py-1 rounded-md font-label-sm text-[11px] transition-colors cursor-pointer ${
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
            title="Visão Panorâmica / Terceira Pessoa"
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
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
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              circadianPhase === 'night'
                ? 'bg-secondary-container text-on-secondary-container'
                : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">
              {circadianPhase === 'night' ? 'light_mode' : 'bedtime'}
            </span>
          </button>

          <button
            type="button"
            onClick={cycleCameraFilter}
            title="Alternar Filtro Visual"
            className="hidden sm:inline-flex p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">tune</span>
          </button>

          <button
            type="button"
            onClick={triggerCapturePreview}
            title="Capturar Foto 3D"
            className="p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">
              photo_camera
            </span>
          </button>

          {onToggleDetails && (
            <button
              type="button"
              onClick={onToggleDetails}
              title="Detalhes do Explorador"
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                detailsOpen
                  ? 'bg-primary-container text-on-primary-container'
                  : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">
                dock_to_left
              </span>
            </button>
          )}
        </div>
      </div>
      )}

      {/* Fase 2B: desenho/cartão aberto ao tocar na mesa de desenho */}
      {drawingOverlay && (
        <div
          className="absolute inset-0 z-30 flex items-center justify-center bg-black/35 p-4"
          role="dialog"
          aria-label={`Desenho do Coco: ${drawingOverlay.title}`}
          onClick={() => setDrawingOverlay(null)}
        >
          <article
            className="w-full max-w-sm max-h-[92dvh] overflow-y-auto rounded-2xl border border-outline-variant/40 bg-[#f6efdb] p-5 shadow-xl rotate-[-0.6deg]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 text-[11px] text-on-surface-variant">
              <span className="font-label-sm uppercase tracking-wider">
                {drawingOverlay.kind === 'nova-descoberta'
                  ? 'Desenho assinado · foi pro álbum'
                  : drawingOverlay.kind === 'memoria-querida'
                    ? 'Redesenho de memória querida'
                    : 'Rabisco de treino'}
              </span>
              {drawingOverlay.cardNumber !== undefined && (
                <span className="font-mono tabular-nums font-semibold">
                  Nº {String(drawingOverlay.cardNumber).padStart(3, '0')}
                </span>
              )}
            </div>
            <h3 className="font-title-sm text-[18px] text-on-surface mt-2 leading-snug">
              {drawingOverlay.title}
            </h3>
            {drawingOverlay.sketchTheme && drawingOverlay.sketchSeed !== undefined && (
              <CocoSketch
                theme={drawingOverlay.sketchTheme}
                seed={drawingOverlay.sketchSeed}
                title={drawingOverlay.title}
                rarity={drawingOverlay.rarity ?? 'comum'}
                cardNumber={drawingOverlay.cardNumber}
                animate
                className="w-full h-auto block rounded-lg mt-2 border border-outline-variant/30"
              />
            )}
            {drawingOverlay.researchBoard && (
              <div className="mt-3 flex flex-col gap-2 max-h-[38vh] overflow-y-auto pr-1">
                <p className="font-body-sm text-[13px] italic text-on-surface-variant">
                  “{drawingOverlay.researchBoard.question}”
                </p>
                {drawingOverlay.researchBoard.clues.map((clue) => (
                  <p
                    key={clue}
                    className="font-body-sm text-[12.5px] leading-relaxed text-on-surface-variant bg-white/40 border border-outline-variant/25 rounded-lg px-2.5 py-1.5 rotate-[-0.4deg]"
                  >
                    📌 {clue}
                  </p>
                ))}
                <p className="font-body-sm text-[13px] leading-relaxed text-on-surface">
                  <strong>Conclusão dele:</strong>{' '}
                  {drawingOverlay.researchBoard.conclusion}
                </p>
                <p className="font-body-sm text-[12.5px] italic text-secondary">
                  Ainda quero descobrir:{' '}
                  {drawingOverlay.researchBoard.openQuestion}
                </p>
              </div>
            )}
            {drawingOverlay.rarity && (
              <p className="font-label-sm text-[12px] text-primary mt-0.5">
                {DISCOVERY_CARD_RARITY_LABELS[drawingOverlay.rarity]}
              </p>
            )}
            <p className="font-body-sm text-[13px] leading-relaxed text-on-surface-variant mt-2">
              {drawingOverlay.description}
            </p>
            {drawingOverlay.flavor && (
              <p className="font-body-sm text-[12px] italic text-secondary mt-2">
                {drawingOverlay.flavor}
              </p>
            )}
            <div className="flex items-end justify-between mt-4">
              <span className="font-body-sm text-[12px] text-on-surface-variant italic">
                — Coco 🐾
              </span>
              <button
                type="button"
                onClick={() => setDrawingOverlay(null)}
                className="px-3 py-1.5 rounded-full bg-primary text-on-primary font-label-sm text-[12px] cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </article>
        </div>
      )}
    </div>
  );
}
