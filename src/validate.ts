import { badRequest } from './errors';

type Body = Record<string, unknown>;

export function body(req: { body?: unknown }): Body {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    throw badRequest('Request body must be a JSON object.');
  }
  return req.body as Body;
}

export function reqString(b: Body, field: string, max = 500): string {
  const v = b[field];
  if (typeof v !== 'string' || v.trim() === '') throw badRequest(`"${field}" is required.`);
  return v.trim().slice(0, max);
}

export function optString(b: Body, field: string, max = 500): string | undefined {
  const v = b[field];
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string') throw badRequest(`"${field}" must be a string.`);
  return v.trim().slice(0, max);
}

export function reqInt(b: Body, field: string, min: number, max: number): number {
  const v = b[field];
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
    throw badRequest(`"${field}" must be an integer between ${min} and ${max}.`);
  }
  return v;
}

export function optObject(b: Body, field: string): Record<string, unknown> {
  const v = b[field];
  if (v === undefined || v === null) return {};
  if (typeof v !== 'object' || Array.isArray(v)) throw badRequest(`"${field}" must be an object.`);
  return v as Record<string, unknown>;
}
