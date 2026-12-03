// Buton aksiyonu ve kanca (hook) gövdesindeki `actor` — işlemi yapan kişi.
// ✅ teyitli — firebase c945e67cf helpers/pluginActor.js buildActor. Olay zarfındaki `Actor` (models/event.ts) AYRI:
// orada accountId / staffVerified gelmez.

/**
 * İşlemi yapan kişi. Gövde imzalıdır, değerler Restomenum'dan gelir. Ama ortak kasa cihazında personel
 * PIN ile seçilir ve PIN sunucuda doğrulanmaz.
 *
 * **Kural:** `userId` ve `role`'e yalnız `staffVerified === true` iken güven. Aksi hâlde güvenilir
 * kimlik yalnız `accountId`'dir. `staffVerified` gelmezse `false` say.
 */
export interface RequestActor {
  /** İşlemi yapan personelin kalıcı kimliği (`users/get` id'si ile aynı). */
  userId?: string;
  /** Kaba rol: `manager` | `staff`. `userId` ile aynı güven kuralına bağlıdır. */
  role?: string;
  /** Sunucunun doğruladığı giriş hesabı. Bilinmiyorsa alan gelmez. */
  accountId?: string;
  /** `true` → `userId` doğrulanmış hesabın kendisi. `false` → ortak cihazda PIN ile seçildi. */
  staffVerified?: boolean;
}
