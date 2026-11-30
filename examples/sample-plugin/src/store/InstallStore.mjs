// Kurulum deposu — DEMO: bellek içi. Gerçekte DB; save/find arayüzü aynı kalır.
// Sakladığı değer SDK'nın InstallCredentials nesnesi + kurulumun ortamıdır:
//   { tenantId, apiKey, webhookSecret, scopes, environment }
//
// ⚠️ ANAHTAR = tenantId + environment (yalnız tenantId DEĞİL). Aynı tenant hem sandbox hem
// production'da kurulu olabilir; her kurulumun apiKey/webhookSecret'ı AYRIDIR. Tek anahtarla
// saklarsan ikinci kurulum birincinin üzerine yazar ve imza doğrulaması yanlış secret'la yapılır.
export class InstallStore {
  /** @type {Map<string, import('@restomenum/plugin-sdk').InstallCredentials & { environment: string }>} */
  #byKey = new Map();

  /** @param {string} tenantId @param {string} environment */
  static key(tenantId, environment) {
    return `${environment}:${tenantId}`;
  }

  /** @param {import('@restomenum/plugin-sdk').InstallCredentials & { environment: string }} install */
  save(install) {
    this.#byKey.set(InstallStore.key(install.tenantId, install.environment), install);
  }

  /**
   * Kurulumu ortamıyla birlikte bul. `environment` gelen imzalı gövdeden / session token
   * claim'inden gelir — tahmin etme.
   *
   * `environment` verilmezse (ortam alanını taşımayan legacy kayıt ya da bu argümanı geçmeyen eski
   * bir SDK sürümü): tenant'ın TEK kurulumu varsa onu döneriz; birden fazlaysa hangisi olduğu
   * BELİRSİZDİR → null döneriz. Belirsizken tahmin etmek yanlış webhookSecret'ı seçmek demektir.
   *
   * @param {string} tenantId @param {string} [environment]
   */
  /**
   * Ortamdaki TEK kurulum (geliştirme tetiği için — tenantId bilinmeden). Birden çok ya da hiç yoksa null:
   * belirsizken tahmin edilmez.
   * @param {string} environment
   */
  soleInstall(environment) {
    const matches = [...this.#byKey.values()].filter((i) => i.environment === environment);
    return matches.length === 1 ? matches[0] : null;
  }

  find(tenantId, environment) {
    if (environment) return this.#byKey.get(InstallStore.key(tenantId, environment)) ?? null;
    const matches = [...this.#byKey.values()].filter((i) => i.tenantId === tenantId);
    return matches.length === 1 ? matches[0] : null;
  }
}
