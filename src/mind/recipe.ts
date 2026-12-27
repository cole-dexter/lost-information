import type { Bytes } from '../codec/pixels.ts'
import { verifyBytes } from './coding.ts'
import { fixture, LENGTHS, type Sample } from './limits.ts'

const magic = 0x4d585331 // MXS1. Only a description of the known fixture generator.
export function expandRecipe(packet: Bytes) {
  if (packet.length !== 10) throw new Error('Unexpected recipe size')
  const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength)
  const length = LENGTHS.find((n) => n === view.getUint16(4))
  if (view.getUint32(0) !== magic || !length) throw new Error('Unknown generator or message length')
  return fixture({ pattern: 'uniform', noise: 0, length }, view.getUint32(6)).input
}

// The generator supplies its seed. There is no seed search or fallback for other data.
export function describeFixture({ input, seed }: Sample) {
  if (seed === null || !Number.isSafeInteger(seed) || seed < 1 || seed > 0xffffffff)
    throw new Error('Expected a known fixture seed')
  const wire = new Uint8Array(10)
  const view = new DataView(wire.buffer)
  view.setUint32(0, magic)
  view.setUint16(4, input.length)
  view.setUint32(6, seed)
  verifyBytes(input, expandRecipe(wire))
  return wire
}
