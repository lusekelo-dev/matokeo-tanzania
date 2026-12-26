export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      feedback: {
        Row: {
          created_at: string
          id: string
          message: string
          name: string
          phone: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message: string
          name?: string
          phone?: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          name?: string
          phone?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          created_at: string
          expires_at: string | null
          id: string
          network: string
          phone: string
          plan: string
          reference: string
          reviewed_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          expires_at?: string | null
          id?: string
          network: string
          phone: string
          plan: string
          reference: string
          reviewed_at?: string | null
          status?: string
        }
        Update: {
          amount?: number
          created_at?: string
          expires_at?: string | null
          id?: string
          network?: string
          phone?: string
          plan?: string
          reference?: string
          reviewed_at?: string | null
          status?: string
        }
        Relationships: []
      }
      schools: {
        Row: {
          centre_number: string
          div_0: number
          div_1: number
          div_2: number
          div_3: number
          div_4: number
          gpa: number | null
          name: string
          region: string
          total_candidates: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          centre_number: string
          div_0?: number
          div_1?: number
          div_2?: number
          div_3?: number
          div_4?: number
          gpa?: number | null
          name: string
          region: string
          total_candidates?: number
          updated_at?: string
        }
        Update: {
          centre_number?: string
          div_0?: number
          div_1?: number
          div_2?: number
          div_3?: number
          div_4?: number
          gpa?: number | null
          name?: string
          region?: string
          total_candidates?: number
          updated_at?: string
        }
        Relationships: []
      }
      sign_in_attempts: {
        Row: {
          attempts: number
          key: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          attempts: number
          key: string
          window_start?: string
        }
        Update: {
          attempts?: number
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      student_ranks: {
        Row: {
          a_count: number
          centre_number: string
          gender: string
          index_number: string
          points: number
          rank_key: number
          region: string
          subject_count: number
        }
        ComputedFields: never
        Insert: {
          a_count: number
          centre_number: string
          gender?: string
          index_number: string
          points: number
          rank_key: number
          region?: string
          subject_count: number
        }
        Update: {
          a_count?: number
          centre_number?: string
          gender?: string
          index_number?: string
          points?: number
          rank_key?: number
          region?: string
          subject_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "student_ranks_centre_number_index_number_fkey"
            columns: ["centre_number", "index_number"]
            isOneToOne: true
            referencedRelation: "students"
            referencedColumns: ["centre_number", "index_number"]
          },
        ]
      }
      students: {
        Row: {
          centre_number: string
          division: string
          gender: string
          id: string
          index_number: string
          points: number | null
          subjects: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          centre_number: string
          division?: string
          gender?: string
          id?: string
          index_number: string
          points?: number | null
          subjects?: NonNullable<Json>
        }
        Update: {
          centre_number?: string
          division?: string
          gender?: string
          id?: string
          index_number?: string
          points?: number | null
          subjects?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "students_centre_number_fkey"
            columns: ["centre_number"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["centre_number"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      import_schools: { Args: { _schools: Json }; Returns: number }
      ranked_schools: {
        Args: {
          _letter?: string
          _limit: number
          _offset: number
          _region: string
          _search: string
          _size: string
        }
        Returns: {
          centre_number: string
          div_0: number
          div_1: number
          div_2: number
          div_3: number
          div_4: number
          gpa: number
          name: string
          pos: number
          region: string
          total_candidates: number
          total_count: number
        }[]
      }
      ranked_students: {
        Args: {
          _centre: string
          _gender: string
          _limit: number
          _offset: number
          _region: string
        }
        Returns: {
          centre_number: string
          division: string
          gender: string
          index_number: string
          points: number
          pos: number
          region: string
          school_name: string
          subjects: Json
          total_count: number
        }[]
      }
      return_sign_in_attempt: { Args: { _key: string }; Returns: undefined }
      student_rank_key: {
        Args: { _a: number; _points: number; _subjects: number }
        Returns: number
      }
      take_sign_in_attempt: {
        Args: { _key: string; _limit: number; _window: string }
        Returns: boolean
      }
      top_students: {
        Args: {
          _centre: string
          _gender: string
          _limit: number
          _offset: number
          _region: string
        }
        Returns: {
          a_count: number
          centre_number: string
          division: string
          gender: string
          index_number: string
          points: number
          pos: number
          region: string
          school_name: string
          subject_count: number
          subjects: Json
          total_count: number
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
