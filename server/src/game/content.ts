import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { ActionType } from '@gn/shared';
import { log } from '../logger.js';

/**
 * Content loading.
 *
 * Files are read once at boot and validated hard: a malformed prompt file
 * should fail loudly on start, not halfway through someone's party. Shapes
 * match the content files as authored — the loader adapts to the data, not
 * the other way round.
 */

const CONTENT_DIR = fileURLToPath(new URL('../../../content/', import.meta.url));

export interface VibelashPrompt {
  id: string;
  text: string;
}

export interface VibinitPrompt {
  id: string;
  actionType: ActionType;
  real: string;
  faker: string;
}

const ACTION_TYPES: readonly string[] = ['hands', 'fingers', 'point'];

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(CONTENT_DIR + file, 'utf8'));
  } catch (error) {
    throw new Error(
      `Could not read content/${file}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

function promptArray(file: string, raw: unknown): unknown[] {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as any).prompts)) {
    throw new Error(`content/${file} must be { "prompts": [ ... ] }`);
  }
  const list = (raw as { prompts: unknown[] }).prompts;
  if (list.length === 0) throw new Error(`content/${file} has no prompts`);
  return list;
}

function assertUniqueIds(file: string, ids: string[]): void {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) throw new Error(`content/${file} has duplicate id "${id}"`);
    seen.add(id);
  }
}

export function loadVibelashPrompts(): VibelashPrompt[] {
  const file = 'vibelash-prompts.json';
  const list = promptArray(file, readJson(file));

  const prompts = list.map((entry, i) => {
    const e = entry as Record<string, unknown>;
    if (typeof e.id !== 'string' || !e.id) {
      throw new Error(`content/${file}[${i}] is missing a string id`);
    }
    if (typeof e.text !== 'string' || !e.text.trim()) {
      throw new Error(`content/${file}[${i}] is missing prompt text`);
    }
    return { id: e.id, text: e.text.trim() };
  });

  assertUniqueIds(file, prompts.map((p) => p.id));
  log.info('content loaded', { file, prompts: prompts.length });
  return prompts;
}

export function loadVibinitPrompts(): VibinitPrompt[] {
  const file = 'vibinit-prompts.json';
  const list = promptArray(file, readJson(file));

  const prompts = list.map((entry, i) => {
    const e = entry as Record<string, unknown>;
    if (typeof e.id !== 'string' || !e.id) {
      throw new Error(`content/${file}[${i}] is missing a string id`);
    }
    if (typeof e.actionType !== 'string' || !ACTION_TYPES.includes(e.actionType)) {
      throw new Error(
        `content/${file}[${i}] actionType must be one of ${ACTION_TYPES.join(', ')}`,
      );
    }
    // A Faker prompt that is missing or identical to the real one would make
    // the round unwinnable, so it is a hard failure rather than a warning.
    if (typeof e.real !== 'string' || !e.real.trim()) {
      throw new Error(`content/${file}[${i}] is missing "real"`);
    }
    if (typeof e.faker !== 'string' || !e.faker.trim()) {
      throw new Error(`content/${file}[${i}] is missing "faker"`);
    }
    if (e.real.trim() === e.faker.trim()) {
      throw new Error(`content/${file}[${i}] has identical real and faker prompts`);
    }
    return {
      id: e.id,
      actionType: e.actionType as ActionType,
      real: e.real.trim(),
      faker: e.faker.trim(),
    };
  });

  assertUniqueIds(file, prompts.map((p) => p.id));
  log.info('content loaded', {
    file,
    prompts: prompts.length,
    hands: prompts.filter((p) => p.actionType === 'hands').length,
    fingers: prompts.filter((p) => p.actionType === 'fingers').length,
    point: prompts.filter((p) => p.actionType === 'point').length,
  });
  return prompts;
}
