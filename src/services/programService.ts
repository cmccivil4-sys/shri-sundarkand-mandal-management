// src/services/programService.ts
import { Program } from '../types/Transaction';
import { getItem, setItem, STORAGE_VERSION } from './storage';
import { getTransactions } from './transactionService';

const PROGRAMS_KEY = 'programs';

/**
 * Retrieve the list of programs from versioned localStorage.
 */
export function getPrograms(): Program[] {
  const stored = getItem<Program[]>(PROGRAMS_KEY);
  return stored ?? [];
}

/**
 * Find a single program by its UUID.
 */
export function getProgramById(id: string): Program | undefined {
  return getPrograms().find((p) => p.id === id);
}

/**
 * Validate required fields for a program.
 * Returns an array of Marathi error messages.
 */
function validateProgram(data: { name: string; date: string }): string[] {
  const errors: string[] = [];
  if (!data.name?.trim()) errors.push('कार्यक्रमाचे नाव आवश्यक आहे.');
  if (!data.date?.trim()) errors.push('कार्यक्रमाची तारीख आवश्यक आहे.');
  // Simple ISO date check – more thorough validation can be added later.
  if (data.date && isNaN(Date.parse(data.date))) errors.push('अवैध तारीख स्वरूप.');
  return errors;
}

/**
 * Add a new program.
 * Returns the created Program or an object with `errors`.
 */
export function addProgram(data: {
  name: string;
  date: string; // ISO string
  description?: string;
  status?: 'PLANNED' | 'ONGOING' | 'COMPLETED';
}): Program | { errors: string[] } {
  const errors = validateProgram(data);
  if (errors.length) return { errors };

  // Prevent duplicate program (same name and date).
  const existing = getPrograms().some((p) => p.name === data.name && p.date === data.date);
  if (existing) return { errors: ['अशा नाव व तारखेचा कार्यक्रम आधीच अस्तित्वात आहे.'] };

  const newProgram: Program = {
    id: typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Math.random().toString(36).substring(2, 15),
    name: data.name.trim(),
    date: data.date,
    description: data.description?.trim(),
    status: data.status ?? 'PLANNED',
  };

  const all = getPrograms();
  all.push(newProgram);
  setItem(PROGRAMS_KEY, all);
  return newProgram;
}

/**
 * Edit an existing program.
 */
export function editProgram(
  id: string,
  updates: Partial<Pick<Program, 'name' | 'date' | 'description' | 'status'>>,
): Program | { errors: string[] } {
  const programs = getPrograms();
  const idx = programs.findIndex((p) => p.id === id);
  if (idx === -1) return { errors: ['कार्यक्रम सापडला नाही.'] };

  const original = programs[idx];
  const merged: Program = { ...original, ...updates };
  const errors = validateProgram({ name: merged.name, date: merged.date });
  if (errors.length) return { errors };

  // Prevent duplicate after edit.
  const duplicate = programs.some(
    (p) => p.id !== id && p.name === merged.name && p.date === merged.date,
  );
  if (duplicate) return { errors: ['अशा नाव व तारखेचा इतर कार्यक्रम अस्तित्वात आहे.'] };

  programs[idx] = merged;
  setItem(PROGRAMS_KEY, programs);
  return merged;
}

/**
 * Attempt to delete a program.
 * Returns `true` on success, or an object with a Marathi error when the
 * program has any linked transaction, including cancelled ones.
 */
export function deleteProgram(id: string): true | { errors: string[] } {
  // Deletion is only allowed if no transaction references the program.
  // Cancelled rows still count: financial history must be kept.
  const linked = getTransactions().some((t) => t.scope === 'PROGRAM' && t.programId === id);
  if (linked) {
    return { errors: ['या कार्यक्रमाशी जोडलेल्या व्यवहारांसाठी हा कार्यक्रम हटवू शकत नाही.'] };
  }

  const programs = getPrograms();
  const filtered = programs.filter((p) => p.id !== id);
  setItem(PROGRAMS_KEY, filtered);
  return true;
}
