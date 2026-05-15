export type FittingStatus = "processing" | "completed" | "partial_failed" | "failed" | "deleted";
export type FittingImageStatus = "processing" | "completed" | "failed";

export type SalonProfile = {
  id: string;
  salon_name: string;
  avatar_path: string | null;
  cover_path: string | null;
  tryons_limit: number;
  tryons_used: number;
  onboarded_at: string | null;
  suspended_at: string | null;
  created_at: string;
};

export type Dress = {
  id: string;
  salon_id: string;
  image_path: string;
  name: string;
  created_at: string;
  deleted_at: string | null;
};

export type Bride = {
  id: string;
  salon_id: string;
  name: string;
  phone: string | null;
  created_at: string;
  deleted_at: string | null;
};

export type BridePhoto = {
  id: string;
  bride_id: string;
  image_path: string;
  created_at: string;
  deleted_at: string | null;
};

export type Fitting = {
  id: string;
  salon_id: string;
  bride_id: string;
  bride_photo_path: string;
  status: FittingStatus;
  error_message: string | null;
  created_at: string;
  deleted_at: string | null;
};

export type FittingImage = {
  id: string;
  fitting_id: string;
  dress_id: string;
  generated_image_path: string | null;
  fashn_job_id: string | null;
  status: FittingImageStatus;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
  provider: "openai" | "fashn";
};

export type DemoPin = {
  id: string;
  pin_code: string;
  pin_hash: string;
  credits_total: number;
  credits_used: number;
  expires_at: string;
  created_at: string;
};

export type Admin = {
  user_id: string;
  created_at: string;
};

// Supabase Database type for typed client
// Must use `type` (not `interface`) — interfaces lack implicit index signatures
// which breaks supabase-js GenericSchema constraint in strict mode
export type Database = {
  public: {
    Tables: {
      salon_profiles: {
        Row: SalonProfile;
        Insert: {
          id: string;
          salon_name: string;
          avatar_path?: string | null;
          cover_path?: string | null;
          tryons_limit: number;
          tryons_used: number;
          onboarded_at?: string | null;
        };
        Update: {
          salon_name?: string;
          avatar_path?: string | null;
          cover_path?: string | null;
          tryons_limit?: number;
          tryons_used?: number;
          onboarded_at?: string | null;
        };
        Relationships: [];
      };
      dresses: {
        Row: Dress;
        Insert: { salon_id: string; image_path: string; name: string };
        Update: { name?: string; deleted_at?: string | null };
        Relationships: [];
      };
      brides: {
        Row: Bride;
        Insert: { salon_id: string; name: string; phone?: string | null };
        Update: {
          name?: string;
          phone?: string | null;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      bride_photos: {
        Row: BridePhoto;
        Insert: { bride_id: string; image_path: string };
        Update: { deleted_at?: string | null };
        Relationships: [];
      };
      fittings: {
        Row: Fitting;
        Insert: {
          salon_id: string;
          bride_id: string;
          bride_photo_path: string;
          status?: FittingStatus;
          error_message?: string | null;
        };
        Update: {
          status?: FittingStatus;
          error_message?: string | null;
          deleted_at?: string | null;
        };
        Relationships: [];
      };
      fitting_images: {
        Row: FittingImage;
        Insert: {
          fitting_id: string;
          dress_id: string;
          status?: FittingImageStatus;
          generated_image_path?: string | null;
          error_message?: string | null;
          fashn_job_id?: string | null;
          completed_at?: string | null;
        };
        Update: {
          status?: FittingImageStatus;
          generated_image_path?: string | null;
          error_message?: string | null;
          fashn_job_id?: string | null;
          completed_at?: string | null;
        };
        Relationships: [];
      };
      demo_pins: {
        Row: DemoPin;
        Insert: {
          pin_code: string;
          pin_hash: string;
          credits_total?: number;
          credits_used?: number;
          expires_at: string;
        };
        Update: { credits_used?: number };
        Relationships: [];
      };
      admins: {
        Row: Admin;
        Insert: { user_id: string };
        Update: Record<string, never>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
