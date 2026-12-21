// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BUILDINGS, DEPARTMENTS } from '@twin/shared';
import { describe, expect, it, vi } from 'vitest';
