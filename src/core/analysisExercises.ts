import type { JointName } from './jointAngles';

export const ANALYSIS_GROUPS = ['chest', 'back', 'shoulders', 'arms', 'legs', 'core'] as const;
export interface AnalysisExercise {
  id: string;
  name: string;
  group: typeof ANALYSIS_GROUPS[number];
  primaryJoint: JointName;
  view: 'side' | 'front';
  turnaround: 'min' | 'max';
  note: string;
  status: 'unvalidated';
}

/** Engineering filming/measurement metadata, never an accuracy claim. */
export const ANALYSIS_EXERCISES: readonly AnalysisExercise[] = [
  {"id": "bench-press", "name": "Bench press", "group": "chest", "primaryJoint": "elbow", "view": "side", "turnaround": "min", "note": "The bar and bench can hide the far arm.", "status": "unvalidated"},
  {"id": "incline-bench-press", "name": "Incline bench press", "group": "chest", "primaryJoint": "elbow", "view": "side", "turnaround": "min", "note": "", "status": "unvalidated"},
  {"id": "dumbbell-bench-press", "name": "Dumbbell bench press", "group": "chest", "primaryJoint": "elbow", "view": "side", "turnaround": "min", "note": "", "status": "unvalidated"},
  {"id": "machine-chest-press", "name": "Machine chest press", "group": "chest", "primaryJoint": "elbow", "view": "side", "turnaround": "min", "note": "Machine parts may hide the joints.", "status": "unvalidated"},
  {"id": "push-up", "name": "Push-up", "group": "chest", "primaryJoint": "elbow", "view": "side", "turnaround": "min", "note": "", "status": "unvalidated"},
  {"id": "chest-fly", "name": "Chest fly", "group": "chest", "primaryJoint": "shoulder", "view": "front", "turnaround": "min", "note": "The arms move toward the camera, so a 2D angle may show little change.", "status": "unvalidated"},
  {"id": "pull-up", "name": "Pull-up or chin-up", "group": "back", "primaryJoint": "elbow", "view": "front", "turnaround": "min", "note": "", "status": "unvalidated"},
  {"id": "lat-pulldown", "name": "Lat pulldown", "group": "back", "primaryJoint": "elbow", "view": "front", "turnaround": "min", "note": "Machine parts may hide the joints.", "status": "unvalidated"},
  {"id": "barbell-row", "name": "Barbell row", "group": "back", "primaryJoint": "elbow", "view": "side", "turnaround": "min", "note": "", "status": "unvalidated"},
  {"id": "seated-cable-row", "name": "Seated cable row", "group": "back", "primaryJoint": "elbow", "view": "side", "turnaround": "min", "note": "", "status": "unvalidated"},
  {"id": "dumbbell-row", "name": "Dumbbell row", "group": "back", "primaryJoint": "elbow", "view": "side", "turnaround": "min", "note": "", "status": "unvalidated"},
  {"id": "deadlift", "name": "Deadlift", "group": "back", "primaryJoint": "hip", "view": "side", "turnaround": "max", "note": "", "status": "unvalidated"},
  {"id": "overhead-press", "name": "Overhead press", "group": "shoulders", "primaryJoint": "elbow", "view": "side", "turnaround": "max", "note": "", "status": "unvalidated"},
  {"id": "dumbbell-shoulder-press", "name": "Dumbbell shoulder press", "group": "shoulders", "primaryJoint": "elbow", "view": "front", "turnaround": "max", "note": "", "status": "unvalidated"},
  {"id": "lateral-raise", "name": "Lateral raise", "group": "shoulders", "primaryJoint": "shoulder", "view": "front", "turnaround": "max", "note": "", "status": "unvalidated"},
  {"id": "face-pull", "name": "Face pull", "group": "shoulders", "primaryJoint": "elbow", "view": "side", "turnaround": "min", "note": "", "status": "unvalidated"},
  {"id": "biceps-curl", "name": "Biceps curl", "group": "arms", "primaryJoint": "elbow", "view": "side", "turnaround": "min", "note": "", "status": "unvalidated"},
  {"id": "hammer-curl", "name": "Hammer curl", "group": "arms", "primaryJoint": "elbow", "view": "side", "turnaround": "min", "note": "", "status": "unvalidated"},
  {"id": "triceps-pushdown", "name": "Triceps pushdown", "group": "arms", "primaryJoint": "elbow", "view": "side", "turnaround": "max", "note": "", "status": "unvalidated"},
  {"id": "overhead-triceps-extension", "name": "Overhead triceps extension", "group": "arms", "primaryJoint": "elbow", "view": "side", "turnaround": "max", "note": "", "status": "unvalidated"},
  {"id": "dip", "name": "Dip", "group": "arms", "primaryJoint": "elbow", "view": "side", "turnaround": "min", "note": "", "status": "unvalidated"},
  {"id": "back-squat", "name": "Back squat", "group": "legs", "primaryJoint": "knee", "view": "side", "turnaround": "min", "note": "", "status": "unvalidated"},
  {"id": "leg-press", "name": "Leg press", "group": "legs", "primaryJoint": "knee", "view": "side", "turnaround": "min", "note": "Machine parts may hide the joints.", "status": "unvalidated"},
  {"id": "lunge", "name": "Lunge", "group": "legs", "primaryJoint": "knee", "view": "side", "turnaround": "min", "note": "Legs alternate, so the tracked side may not be the working one.", "status": "unvalidated"},
  {"id": "romanian-deadlift", "name": "Romanian deadlift", "group": "legs", "primaryJoint": "hip", "view": "side", "turnaround": "min", "note": "", "status": "unvalidated"},
  {"id": "leg-extension", "name": "Leg extension", "group": "legs", "primaryJoint": "knee", "view": "side", "turnaround": "max", "note": "Machine parts may hide the joints.", "status": "unvalidated"},
  {"id": "leg-curl", "name": "Leg curl", "group": "legs", "primaryJoint": "knee", "view": "side", "turnaround": "min", "note": "Machine parts may hide the joints.", "status": "unvalidated"},
  {"id": "hip-thrust", "name": "Hip thrust", "group": "legs", "primaryJoint": "hip", "view": "side", "turnaround": "max", "note": "", "status": "unvalidated"},
  {"id": "calf-raise", "name": "Calf raise", "group": "legs", "primaryJoint": "ankle", "view": "side", "turnaround": "max", "note": "The movement is small and may be near the noise level.", "status": "unvalidated"},
  {"id": "sit-up", "name": "Sit-up or crunch", "group": "core", "primaryJoint": "hip", "view": "side", "turnaround": "min", "note": "", "status": "unvalidated"},
  {"id": "hanging-leg-raise", "name": "Hanging leg raise", "group": "core", "primaryJoint": "hip", "view": "side", "turnaround": "min", "note": "", "status": "unvalidated"},
];

export function analysisExercise(id: string): AnalysisExercise {
  const entry = ANALYSIS_EXERCISES.find(e => e.id === id);
  if (!entry) throw new RangeError('Unknown analysis exercise. Choose an exercise from the catalog.');
  return entry;
}
