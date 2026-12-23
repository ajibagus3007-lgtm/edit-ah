import { EditAhProject } from "./schema.js";

export interface ProjectHistoryState {
  past: EditAhProject[];
  present: EditAhProject;
  future: EditAhProject[];
  maxEntries: number;
}

export function createHistory(
  initial: EditAhProject,
  maxEntries = 50
): ProjectHistoryState {
  return {
    past: [],
    present: initial,
    future: [],
    maxEntries: Math.max(5, maxEntries),
  };
}

export function pushHistory(
  state: ProjectHistoryState,
  next: EditAhProject
): ProjectHistoryState {
  if (next === state.present) return state;
  const past = [...state.past, state.present].slice(-state.maxEntries);
  return {
    ...state,
    past,
    present: next,
    future: [],
  };
}

export function undoHistory(state: ProjectHistoryState): ProjectHistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  return {
    ...state,
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future].slice(0, state.maxEntries),
  };
}

export function redoHistory(state: ProjectHistoryState): ProjectHistoryState {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  return {
    ...state,
    past: [...state.past, state.present].slice(-state.maxEntries),
    present: next,
    future: state.future.slice(1),
  };
}
