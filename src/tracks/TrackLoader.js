// Registry of playable tracks.

import { SunnySprint } from './SunnySprint.js';
import { NeonHeights } from './NeonHeights.js';
import { FrostbiteFalls } from './FrostbiteFalls.js';

export const TRACKS = [SunnySprint, NeonHeights, FrostbiteFalls];

export function getTrackDef(id) {
  return TRACKS.find(t => t.id === id) || TRACKS[0];
}
