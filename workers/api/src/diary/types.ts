// Diary ↔ ERP sync types

export interface DiaryEntry {
  id: number;
  entry_date: string;
  raw_content: string;
  mood: string;
  title: string;
  tags: string;
  photo_key: string | null;
  attachment_keys_json: string | null;
  ai_summary: string | null;
  energy_score: number | null;
  word_count: number;
  created_at: string;
  updated_at: string;
}

export interface DiaryBody {
  date: string;
  body: string;
  mood?: string;
  title?: string;
  tags?: string;
  ai_summary?: string | null;
  energy_score?: number | null;
  word_count?: number;
  photo_key?: string | null;
  attachment_keys_json?: string | null;
  client_updated_at: string;
}

export interface MirrorEntry {
  id: number;
  entry_date: string;
  raw_content: string;
  mood: string;
  title: string;
  tags: string;
  photo_keys_json: string;
  ai_summary: string | null;
  energy_score: number | null;
  word_count: number;
  created_at: string;
  source_updated_at: string;
  mirrored_at: string;
  is_dirty: number;
}

export interface SyncFailure {
  id: number;
  op: string;
  entry_id: number | null;
  direction: string;
  payload: string;
  error: string | null;
  attempts: number;
  next_retry: string | null;
  created_at: string;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
