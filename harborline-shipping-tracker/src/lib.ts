import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!)
  : null;

export const SHIPMENT_STATUSES = [
  "Order Placed",
  "Picked Up",
  "In Transit",
  "Out for Delivery",
  "Delivered",
] as const;

export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export type Shipment = {
  id: string;
  tracking_code: string;
  sender_name: string;
  recipient_name: string;
  origin: string;
  destination: string;
  current_location: string;
  latitude: number | null;
  longitude: number | null;
  package_summary: string;
  current_status: ShipmentStatus;
  estimated_delivery: string | null;
  created_at: string;
  updated_at: string;
};

export type ShipmentEvent = {
  id: string;
  shipment_id: string;
  status: ShipmentStatus;
  location: string;
  latitude: number | null;
  longitude: number | null;
  note: string | null;
  occurred_at: string;
};

export function formatDate(value: string | null | undefined) {
  if (!value) return "To be confirmed";
  return new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString(
    undefined,
    { year: "numeric", month: "short", day: "numeric" }
  );
}

export function formatDateTime(value: string) {
  return new Date(value).toLocaleString();
}
