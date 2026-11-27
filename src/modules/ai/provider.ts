// AI module stub (Phase 11: "Claude copy-paste bridge"). Disabled for now.
// Plan: build prompt + JSON context → user pastes into claude.ai → pastes the JSON reply back →
// validate with a schema → preview as a diff → apply with by:'ai' (undoable).
import type { Op } from '../../core/engine';

export type AITaskId = 'find-papers' | 'fill-columns-from-pdf' | 'draft-notes' | 'bulk-tag';

export interface AIProvider {
  readonly id: string;
  readonly label: string;
  /** Build what the user copies into the AI. */
  buildPrompt(task: AITaskId, context: unknown): Promise<{ prompt: string; context: unknown }>;
  /** Turn the pasted reply into ops (validated); never applies them itself. */
  parseReply(task: AITaskId, reply: string): Promise<{ ops: Op[]; summary: string }>;
}

export const AI_ENABLED = false;
