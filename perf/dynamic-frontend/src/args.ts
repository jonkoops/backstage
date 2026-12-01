/*
 * Copyright 2026 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { parseArgs, type ParseArgsConfig } from 'node:util';

export function argString(values: ArgValues, name: string): string | undefined {
  const value = values[name];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'string') {
    throw new Error(`--${name} must be a string`);
  }
  return value;
}

export function argStrings(values: ArgValues, name: string): string[] {
  const value = values[name];
  if (value === undefined) {
    return [];
  }
  if (typeof value === 'string') {
    return [value];
  }
  if (Array.isArray(value)) {
    return value;
  }
  throw new Error(`--${name} must be a string`);
}

export function argBoolean(values: ArgValues, name: string): boolean {
  return values[name] === true;
}

export function readInteger(
  name: string,
  raw: string | undefined,
  fallback: number,
): number {
  if (raw === undefined) {
    return fallback;
  }
  if (!/^\d+$/.test(raw)) {
    throw new Error(`--${name} must be a non-negative integer, got '${raw}'`);
  }
  return Number(raw);
}

export type ArgValues = Record<
  string,
  string | boolean | string[] | undefined
> & {
  help?: boolean;
};

export function takeArgs(
  usage: string,
  options: NonNullable<ParseArgsConfig['options']>,
): ArgValues {
  try {
    const parsed = parseArgs({
      options: {
        help: { type: 'boolean', short: 'h', default: false },
        ...options,
      },
      strict: true,
    });
    const values = parsed.values as ArgValues;
    if (values.help) {
      console.log(usage.trim());
      return process.exit(0);
    }
    return values;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    console.error();
    console.error(usage.trim());
    return process.exit(1);
  }
}
