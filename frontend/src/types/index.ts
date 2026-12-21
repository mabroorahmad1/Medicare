// Core TypeScript interfaces matching PRD and SRS specifications

export type UserRole = 'customer' | 'admin' | 'staff' | 'patient';

export type AppointmentStatus =
  | 'confirmed'
  | 'cancelled_by_customer'
  | 'cancelled_by_admin'
  | 'completed'
  | 'no_show'
  | 'arrived'
  | 'in_consultation';

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
}

export interface Service {
  id: string;
  name: string;
  description: string;
  duration_minutes: number;
  is_active: boolean;
  category?: string;
  room_required?: string;
}

export interface Provider {
  id: string;
  display_name: string;
  service_ids: string[];
  slot_minutes: number;
  is_active: boolean;
  specialty?: string;
  room?: string;
  schedule_summary?: string;
  user_id?: string;
  email?: string;
}

export interface SlotAvailability {
  start_utc: string;
  end_utc: string;
  start_local: string;
  provider_id: string;
  period?: 'morning' | 'afternoon' | 'evening';
}

export interface Appointment {
  id: string;
  customer_id: string;
  provider_id: string;
  service_id: string;
  start_utc: string;
  end_utc: string;
  status: AppointmentStatus;
  cancel_reason?: string;
  customer_snapshot: {
    name: string;
    email: string;
    mrn?: string;
  };
  service_snapshot: {
    name: string;
    duration_minutes: number;
  };
  version: number;
  created_at: string;
  updated_at: string;
}

export interface ApiError {
  error: {
    code: string;
    message: string;
    details?: Array<{ field?: string; message: string }>;
    request_id?: string;
  };
}