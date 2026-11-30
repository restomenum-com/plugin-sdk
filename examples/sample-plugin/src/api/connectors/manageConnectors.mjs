// /plugin-api/connectors/* — ödeme cihazı yönetimi (kendi terminal POS markanı bağlamak için).
// SDK: client.connectors.code() · .list() · .revoke({ connectorId })
// Scope: terminals:read (list) · terminals:write (code, revoke — ELEVATED)
//
// SAHİPLİK: kayıt kodunu ÜRETEN eklenti, o kodla kaydolan cihazın SAHİBİDİR. Bütün uçlarda sınır bu:
//   - list yalnız SENİN cihazlarını döner (aynı restorandaki başka sağlayıcınınkiler görünmez)
//   - revoke yalnız senin cihazında çalışır
// ⚠️ Başkasının cihazı 404 plugin.connector.notFound döner, "forbidden" DEĞİL — KASITLI: 403/404
//    farkı "bu id var mı?" oracle'ı olurdu. Kendi kodunda 404'ü "silinmiş" SAYMA.
// ⚠️ Sahipsiz cihaz (sahiplik modelinden önceki kayıtlar, owner=null) HİÇBİR eklenti tarafından
//    yönetilemez — "sahipsizi herkes yönetebilir" saymak kimseye verilmemiş yetkiyi herkese vermekti.
export async function issueEnrollmentCode(client) {
  // Gövde gerekmiyor. code: 10 karakter (A-Z2-9), TTL 10 DAKİKA, TEK KULLANIMLIK.
  // Önden yığıp saklama — kullanıcıya göstermeden hemen önce üret.
  const { code, expiresAt } = await client.connectors.code();
  console.log(`kayıt kodu: ${code} · son geçerlilik: ${new Date(expiresAt).toISOString()}`);
  return { code, expiresAt };
}

export async function listOwnConnectors(client) {
  const connectors = await client.connectors.list();
  // ⚠️ Bu "aktif cihazlar" listesi DEĞİL: iptal edilenler disabled olarak KALIR (denetim izi).
  //    Aktifleri istiyorsan status'a göre kendin süz.
  // ⚠️ lastSeen = son OTURUM TOKEN'I verilme zamanı (telemetri). CANLILIK sinyali DEĞİL:
  //    lastSeen !== null yalnız "bir zaman token almış" demek, "şu an bağlı" DEĞİL. Bu çıkarım
  //    sahada yapıldı ve hata ayıklamayı yanlış yere yönlendirdi.
  //    null da ispat değil: güncelleme telemetridir ve HATASI YUTULUR → token verilmiş olsa bile
  //    null kalabilir. Cihazın çalıştığını ödemenin kendi sonucundan öğren.
  return connectors.filter((c) => c.status === 'active');
}

export async function revokeConnector(client, connectorId) {
  // İptal SİLMEZ, disabled yapar → list çıktısında görünmeye devam eder.
  // Hatalar: 404 plugin.connector.notFound · 400 plugin.connector.idRequired · 403 plugin.scope.denied
  return client.connectors.revoke({ connectorId });
}
