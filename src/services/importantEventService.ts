import type { Program } from '../types/Transaction';
import {
  createCloudProgram,
  deleteCloudProgram,
  listCloudPrograms,
  updateCloudProgram,
  uploadProgramImage,
} from './cloudProgramService';
import type {
  ProgramEventCategory,
  ProgramRecurrenceRule,
  ProgramVisibility,
} from '../utils/eventCalendarSync';

export type ImportantEventVisibility = ProgramVisibility;

export interface ImportantEvent {
  id: string;
  title: string;
  titleEn?: string;
  description?: string;
  eventDate: string; // YYYY-MM-DD
  endDate?: string;
  eventTime?: string;
  location?: string;
  imageUrl?: string | null;
  visibility: ImportantEventVisibility;
  category: ProgramEventCategory;
  recurrenceRule: ProgramRecurrenceRule;
  notifyEnabled: boolean;
  notifyVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface ImportantEventInput {
  title: string;
  titleEn?: string;
  description?: string;
  eventDate: string;
  endDate?: string;
  eventTime?: string;
  location?: string;
  imageUrl?: string | null;
  visibility: ImportantEventVisibility;
  category?: ProgramEventCategory;
  recurrenceRule?: ProgramRecurrenceRule;
  notifyEnabled?: boolean;
}

const MAX_BANNER_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function programToEvent(p: Program): ImportantEvent {
  return {
    id: p.id,
    title: p.name,
    titleEn: p.titleEn,
    description: p.description,
    eventDate: p.date.slice(0, 10),
    endDate: p.endDate ? p.endDate.slice(0, 10) : undefined,
    eventTime: p.eventTime,
    location: p.location,
    imageUrl: p.imageUrl ?? null,
    visibility: p.visibility ?? 'PUBLIC',
    category: p.category ?? 'MANDAL_PROGRAM',
    recurrenceRule: p.recurrenceRule ?? 'NONE',
    notifyEnabled: Boolean(p.notifyEnabled),
    notifyVersion: p.notifyVersion ?? 1,
    createdAt: p.date,
    updatedAt: p.date,
  };
}

export function validateEventBannerFile(file: File): { valid: boolean; error?: string } {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return { valid: false, error: 'कृपया JPG, PNG किंवा WebP फोटो निवडा.' };
  }
  if (file.size > MAX_BANNER_BYTES) {
    return { valid: false, error: 'बॅनर इमेज 5 MB पेक्षा लहान असावी.' };
  }
  return { valid: true };
}

/**
 * Single-source-of-truth adapter over public.programs via cloudProgramService.
 * Creating, editing, or deleting here immediately updates Dashboard Upcoming Events,
 * Programs List, Marathi Calendar, and Booking Calendars with ZERO duplicate records.
 */
export const importantEventService = {
  async listEvents(): Promise<{ items: ImportantEvent[]; backendConnected: boolean }> {
    try {
      const programs = await listCloudPrograms();
      return {
        items: programs.map(programToEvent),
        backendConnected: true,
      };
    } catch {
      return { items: [], backendConnected: false };
    }
  },

  async uploadBanner(file: File): Promise<string> {
    const check = validateEventBannerFile(file);
    if (!check.valid) throw new Error(check.error);
    return uploadProgramImage(file);
  },

  async createEvent(input: ImportantEventInput): Promise<ImportantEvent> {
    if (!input.title.trim()) throw new Error('कार्यक्रमाचे शीर्षक आवश्यक आहे.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.eventDate)) throw new Error('वैध तारीख निवडा.');
    if (input.endDate && input.endDate < input.eventDate) {
      throw new Error('समाप्तीची तारीख सुरुवातीच्या तारखेपेक्षा नंतरची असावी.');
    }

    const created = await createCloudProgram({
      name: input.title.trim(),
      titleEn: input.titleEn?.trim() || undefined,
      date: input.eventDate,
      endDate: input.endDate?.trim() || undefined,
      eventTime: input.eventTime?.trim() || undefined,
      location: input.location?.trim() || undefined,
      description: input.description?.trim() || undefined,
      imageUrl: input.imageUrl ?? undefined,
      visibility: input.visibility,
      category: input.category ?? 'MANDAL_PROGRAM',
      recurrenceRule: input.recurrenceRule ?? 'NONE',
      notifyEnabled: Boolean(input.notifyEnabled),
      status: 'PLANNED',
    });
    return programToEvent(created);
  },

  async updateEvent(id: string, input: ImportantEventInput): Promise<ImportantEvent> {
    if (!input.title.trim()) throw new Error('कार्यक्रमाचे शीर्षक आवश्यक आहे.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.eventDate)) throw new Error('वैध तारीख निवडा.');
    if (input.endDate && input.endDate < input.eventDate) {
      throw new Error('समाप्तीची तारीख सुरुवातीच्या तारखेपेक्षा नंतरची असावी.');
    }

    const updated = await updateCloudProgram(id, {
      name: input.title.trim(),
      titleEn: input.titleEn?.trim() || undefined,
      date: input.eventDate,
      endDate: input.endDate?.trim() || undefined,
      eventTime: input.eventTime?.trim() || undefined,
      location: input.location?.trim() || undefined,
      description: input.description?.trim() || undefined,
      imageUrl: input.imageUrl ?? undefined,
      visibility: input.visibility,
      category: input.category ?? 'MANDAL_PROGRAM',
      recurrenceRule: input.recurrenceRule ?? 'NONE',
      notifyEnabled: Boolean(input.notifyEnabled),
    });
    return programToEvent(updated);
  },

  async deleteEvent(id: string): Promise<void> {
    await deleteCloudProgram(id);
  },
};
