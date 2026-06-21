/** Minimal typed schema for the one table this demo persists to. */
export type LessonRow = {
  id: string;
  category: string;
  lesson: string;
  challenge_id: string | null;
  created_at: string;
};

export type Database = {
  public: {
    Tables: {
      agent_lessons: {
        Row: LessonRow;
        Insert: { category: string; lesson: string; challenge_id?: string | null };
        Update: Partial<LessonRow>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export const supabaseConfigured = Boolean(
  process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY,
);
