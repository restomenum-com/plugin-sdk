// notify.staff (Faz 4b) — personele bildirim capability'si.
// Tüketici: client.capabilities.invoke('notify.staff', input) → NotifyStaffResult (tip otomatik daralır).
// Sağlayıcı: actionUrl'e gelen type:"capability" POST'unu verifyAndParseCapability<NotifyStaffPayload> ile işler.
// Hedef {role|userId} SAĞLAYICI tarafında users:read ile çözülür (tıpkı messaging'in customerId→telefon çözmesi gibi).
import type { CapabilityInvokeResult } from './capability.js';

export type StaffRole = 'manager' | 'staff';

/** Bildirim hedefi — en az biri: rol (broadcast) veya belirli userId. Ham personel PII (name/email) TAŞINMAZ. */
export interface NotifyStaffTarget {
  role?: StaffRole;
  userId?: string;
}

/** client.capabilities.invoke('notify.staff', …) girdisi. */
export interface NotifyStaffInput {
  to: NotifyStaffTarget;
  /** Bildirim başlığı (≤200, zorunlu). */
  title: string;
  /** Bildirim gövdesi (≤1000, opsiyonel). */
  body?: string;
  /** ZORUNLU — çift bildirim koruması (aynı key aynı requestId). */
  idempotencyKey: string;
  /** Sağlayıcıya opak ek veri (≤1KB; string/sayı/boolean). PII koyma. */
  metadata?: Record<string, string | number | boolean>;
}

export type NotifyStaffStatus = 'accepted' | 'sent' | 'failed';
export type NotifyStaffResult = CapabilityInvokeResult<NotifyStaffStatus>;

/** Sağlayıcının aldığı doğrulanmış bildirim isteği (capability payload). */
export interface NotifyStaffPayload {
  to: NotifyStaffTarget;
  title: string;
  body?: string;
  metadata?: Record<string, string | number | boolean>;
}
