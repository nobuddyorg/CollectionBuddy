// Generated from the migrations in supabase/migrations/ (0001-0050).
//
// Regenerate after a schema change, against a local stack:
//   supabase start
//   supabase gen types typescript --local > web/src/app/data/database.types.ts
//
// Hand-editing is fine for a small change, but the generated output is the
// reference -- see docs/how-to/developer-guide.md#change-the-database-schema.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      categories: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          pair_layout: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          pair_layout?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          pair_layout?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      category_shares: {
        Row: {
          category_id: string;
          created_at: string;
          expires_at: string | null;
          id: string;
          invited_email: string;
          owner_user_id: string;
          role: string;
        };
        ComputedFields: never;
        Insert: {
          category_id: string;
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          invited_email: string;
          owner_user_id: string;
          role?: string;
        };
        Update: {
          category_id?: string;
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          invited_email?: string;
          owner_user_id?: string;
          role?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'category_shares_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'categories';
            referencedColumns: ['id'];
          },
        ];
      };
      image_embeddings: {
        Row: {
          created_at: string;
          embedding: unknown;
          image_id: string;
          model: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          embedding: unknown;
          image_id: string;
          model: string;
        };
        Update: {
          created_at?: string;
          embedding?: unknown;
          image_id?: string;
          model?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'image_embeddings_image_id_fkey';
            columns: ['image_id'];
            isOneToOne: false;
            referencedRelation: 'images';
            referencedColumns: ['id'];
          },
        ];
      };
      images: {
        Row: {
          added_by: string | null;
          created_at: string;
          id: string;
          item_id: string;
          path_full: string;
          path_thumb: string | null;
          size_bytes: number | null;
          thumb_size_bytes: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_by?: string | null;
          created_at?: string;
          id?: string;
          item_id: string;
          path_full: string;
          path_thumb?: string | null;
          size_bytes?: number | null;
          thumb_size_bytes?: number;
          user_id: string;
        };
        Update: {
          added_by?: string | null;
          created_at?: string;
          id?: string;
          item_id?: string;
          path_full?: string;
          path_thumb?: string | null;
          size_bytes?: number | null;
          thumb_size_bytes?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'images_item_id_fkey';
            columns: ['item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['id'];
          },
        ];
      };
      item_categories: {
        Row: {
          category_id: string;
          created_at: string;
          item_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          category_id: string;
          created_at?: string;
          item_id: string;
          user_id: string;
        };
        Update: {
          category_id?: string;
          created_at?: string;
          item_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'item_categories_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'categories';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'item_categories_item_id_fkey';
            columns: ['item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['id'];
          },
        ];
      };
      items: {
        Row: {
          cover_image_id: string | null;
          created_at: string;
          description: string | null;
          id: string;
          place: string | null;
          place_lat: number | null;
          place_lng: number | null;
          tags: string[];
          tags_text: string | null;
          title: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          cover_image_id?: string | null;
          created_at?: string;
          description?: string | null;
          id?: string;
          place?: string | null;
          place_lat?: number | null;
          place_lng?: number | null;
          tags?: string[];
          tags_text?: never;
          title: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          cover_image_id?: string | null;
          created_at?: string;
          description?: string | null;
          id?: string;
          place?: string | null;
          place_lat?: number | null;
          place_lng?: number | null;
          tags?: string[];
          tags_text?: never;
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      suggestion_opt_ins: {
        Row: {
          opted_in_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          opted_in_at?: string;
          user_id?: string;
        };
        Update: {
          opted_in_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      suggestion_usage: {
        Row: {
          used: number;
          used_on: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          used: number;
          used_on: string;
          user_id: string;
        };
        Update: {
          used?: number;
          used_on?: string;
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      caller_email: { Args: Record<PropertyKey, never>; Returns: string };
      create_items_in_category: {
        Args: { entries: Json; target_category_id: string };
        Returns: undefined;
      };
      delete_own_account: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      filter_category_entries: {
        Args: {
          at_place?: string;
          cat_id: string;
          like_pattern?: string;
          page_from: number;
          page_to: number;
          with_tag?: string;
        };
        Returns: {
          description: string;
          id: string;
          images: Json;
          place: string;
          place_lat: number;
          place_lng: number;
          tags: string[];
          title: string;
          total_count: number;
        }[];
      };
      find_similar_photographs: {
        Args: {
          match_count?: number;
          model_name: string;
          query_embedding: unknown;
        };
        Returns: {
          category_id: string;
          category_name: string;
          distance: number;
          image_id: string;
          item_id: string;
          path_full: string;
          path_thumb: string;
          place: string;
          title: string;
        }[];
      };
      fingerprint_distance: {
        Args: { a: unknown; b: unknown };
        Returns: number;
      };
      granted_category_ids: {
        Args: Record<PropertyKey, never>;
        Returns: string[];
      };
      has_category_read_access: { Args: { cat_id: string }; Returns: boolean };
      has_category_write_access: { Args: { cat_id: string }; Returns: boolean };
      has_item_write_access: {
        Args: { item_owner_id: string; target_item_id: string };
        Returns: boolean;
      };
      join_tags: { Args: { tags: string[] }; Returns: string };
      keepalive: { Args: Record<PropertyKey, never>; Returns: undefined };
      list_category_places: {
        Args: { cat_id: string; like_pattern?: string };
        Returns: {
          ids: string[];
          place: string;
          place_lat: number;
          place_lng: number;
          titles: string[];
        }[];
      };
      list_category_tags: {
        Args: { cat_id: string };
        Returns: {
          tag: string;
          uses: number;
        }[];
      };
      list_unindexed_photographs: {
        Args: { after_id?: string; model_name: string };
        Returns: {
          image_id: string;
          path_full: string;
          path_thumb: string;
        }[];
      };
      longest_tag_length: { Args: { tags: string[] }; Returns: number };
      normalize_multiline_text: { Args: { txt: string }; Returns: string };
      normalize_text: { Args: { txt: string }; Returns: string };
      orphan_sweep_plan: {
        Args: { max_objects: number };
        Returns: {
          deletion_ceiling: number;
          object_count: number;
          orphan_count: number;
          paths: Json;
          total_bytes: number;
        }[];
      };
      own_photo_usage: {
        Args: Record<PropertyKey, never>;
        Returns: {
          photo_count: number;
          used_bytes: number;
        }[];
      };
      photo_suggestion_blocker: {
        Args: { cat_id: string; image_id: string };
        Returns: string;
      };
      photo_upload_has_room: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      readable_photograph_ids: {
        Args: Record<PropertyKey, never>;
        Returns: string[];
      };
      search_category_entries: {
        Args: {
          at_place?: string;
          cat_id: string;
          like_pattern?: string;
          page_from: number;
          page_to: number;
        };
        Returns: {
          description: string;
          id: string;
          images: Json;
          place: string;
          place_lat: number;
          place_lng: number;
          tags: string[];
          title: string;
          total_count: number;
        }[];
      };
      storage_item_id: { Args: { path: string }; Returns: string };
      suggestion_blocker: { Args: { cat_id: string }; Returns: string };
      suggestions_left: {
        Args: Record<PropertyKey, never>;
        Returns: {
          account_left: number;
          everyone_left: number;
        }[];
      };
      take_suggestion: { Args: { cat_id: string }; Returns: undefined };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  'public'
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] &
        DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] &
        DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema['CompositeTypes']
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
