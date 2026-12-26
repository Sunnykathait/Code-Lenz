import { LearningMode, MemoryBlockData, MemoryRegion } from '../types/execution';

export interface FriendlyContext {
  maxStackAddr: number;
  minHeapAddr: number;
  minGlobalAddr: number;
}

export function buildFriendlyContext(blocks: MemoryBlockData[]): FriendlyContext {
  const stackAddrs = blocks
    .filter((b) => b.region === 'stack' && b.addressNum > 0)
    .map((b) => b.addressNum);
  const heapAddrs = blocks
    .filter((b) => b.region === 'heap' && b.addressNum > 0)
    .map((b) => b.addressNum);
  const globalAddrs = blocks
    .filter((b) => (b.region === 'data' || b.region === 'bss') && b.addressNum > 0)
    .map((b) => b.addressNum);

  return {
    maxStackAddr: stackAddrs.length ? Math.max(...stackAddrs) : 0x7fff0000,
    minHeapAddr: heapAddrs.length ? Math.min(...heapAddrs) : 0x01000010,
    minGlobalAddr: globalAddrs.length ? Math.min(...globalAddrs) : 0x00601000,
  };
}

export function formatFriendlyAddress(
  addressNum: number,
  rawAddress: string,
  region: MemoryRegion,
  learningMode: LearningMode,
  ctx?: FriendlyContext
): string {
  if (learningMode === 'advanced' || addressNum <= 0) {
    return rawAddress;
  }

  if (region === 'stack') {
    const base = ctx?.maxStackAddr ?? 0x7fff0000;
    const diff = Math.max(0, Math.min(900, base - addressNum));
    return `Stack #${1000 - diff}`;
  }
  if (region === 'heap') {
    const base = ctx?.minHeapAddr ?? 0x01000010;
    const diff = Math.max(0, Math.min(900, addressNum - base));
    return `Heap #${200 + diff}`;
  }
  if (region === 'data') {
    const base = ctx?.minGlobalAddr ?? 0x00601000;
    const diff = Math.max(0, Math.min(900, addressNum - base));
    return `Data #${10 + diff}`;
  }
  if (region === 'bss') {
    const base = ctx?.minGlobalAddr ?? 0x00601000;
    const diff = Math.max(0, Math.min(900, addressNum - base));
    return `BSS #${10 + diff}`;
  }
  return 'Code';
}
