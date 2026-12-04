import { InMemoryGraphRepository } from '../src/memoria/memoryRepository';
import { CocoMind } from '../src/personagem/mind/CocoMind';

const repo = new InMemoryGraphRepository();
const s0 = repo.getState();
console.log('initial nodes', s0.nodes.length, 'edges', s0.edges.length, 'storageMode', s0.storageMode, 'supabaseConnected', s0.supabaseConnected);
const added = repo.addNode({ id: 'x', explorerId: 'e', type: 'place', title: 't', summary: '', timestampLabel: '', importance: 0.5, tags: [], metadata: {}, createdAt: new Date().toISOString() });
console.log('addNode ok', added.nodes.length);
const n = repo.getNeighbors('node-obs-vagalume');
console.log('neighbors', n.centerNode?.id, n.connectedNodes.length);

const mind = new CocoMind();
const exp = mind.recordExperience({ type: 'discovery', description: 'test', intensity: 60, importance: 70 });
console.log('CocoMind still works', exp.id, mind.getState().totalExperiences, mind.getState().personality.curiosity);
