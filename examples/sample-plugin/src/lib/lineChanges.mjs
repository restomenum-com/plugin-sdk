// `data.lineChanges` referans işleyicisi — table.updated ve packet.updated AYNI sözleşmeyi taşıdığı
// için tek yerde (§ kopyala-yapıştır yok); iki handler da bunu çağırır.
//
// ⚠️ EN ÖNEMLİ KURAL: lineChanges bir OPTİMİZASYONDUR, KAYNAK DEĞİLDİR. Gerçeğin kaynağı orders[]
// TAM DURUMUDUR — kendi kopyanı DAİMA ondan güncelle (upsert), bu blok yalnız "ne oldu"yu anlamak ve
// defterine (mali kayıt) satır düşmek içindir. Blok gelmezse, eksikse ya da tanımadığın bir `op`
// içeriyorsa tam durumdan yakınsamaya DEVAM ET.
//
// Alan OPSİYONELDİR: yalnız satır düzeyinde bir şey değiştiğinde gelir (ödeme eklenmesi gibi
// olaylarda HİÇ KONMAZ) → `?? []` ile oku, yokluğu hata sayma.
//
// ⚠️ SIRA YOKTUR: sequence SATIŞ düzeyindedir. Tek bir mutasyondan çıkan tüm girdiler AYNI
// sequence'a aittir; aralarından zamansal sıra ÇIKARMA.
import { isKnownLineChangeOp, shouldReverse } from '@restomenum/plugin-sdk';

/**
 * Satır deltasını gezer ve her girdi için MALİ KARARI üretir (bu örnek yalnız loglar).
 * @param {{ lineChanges?: Array<Record<string, unknown>> }} data  olay gövdesi (tam durum)
 * @param {(message: string) => void} [log]
 */
export function describeLineChanges(data, log) {
  const changes = data?.lineChanges ?? [];
  if (!changes.length) return; // satır değişimi yok (ör. yalnız ödeme eklendi) — normal

  log?.(`  satır deltası: ${changes.length} girdi (kaynak DEĞİL — orders[] tam durumu esas)`);

  for (const change of changes) {
    // Tek soru, tek yanıt: bu girdi storno gerektiriyor mu? (removed/deleted + cancelled → evet;
    // updated — KISMİ DEVİR dahil — ve created → hayır.) Aşağıdaki switch kararı AYRINTILANDIRIR.
    if (shouldReverse(change)) log?.(`    → shouldReverse: STORNO gerekiyor (${change.op})`);

    // Sözlük İLERİDE GENİŞLEYEBİLİR → tanımadığın girdiyi ATLA, bloğun tamamını atma.
    if (!isKnownLineChangeOp(change.op)) {
      log?.(`    ${change.op}: bilinmeyen op → atlandı (tam durumdan yakınsa)`);
      continue;
    }

    switch (change.op) {
      case 'created': {
        // ⚠️ SOY ALANI VARSA YENİ SATIŞ DEĞİLDİR: satır yeniden kimliklendirildi (bölme/taşıma) →
        // önceki kaydının DEVAMIDIR. Storno YAZMA, aksi halde aynı ciroyu iki kez sayarsın.
        const from = change.splitFrom
          ? `aynı satışta bölündü (splitFrom=${change.splitFrom})`
          : change.movedFrom
            ? `başka satıştan geldi (movedFrom=${change.movedFrom.type}:${change.movedFrom.id}#${change.movedFrom.lineId})`
            : null;
        log?.(
          from
            ? `    created ${change.lineId}: ${from} → DEVAM kaydı (storno YOK)`
            : `    created ${change.lineId}: gerçekten yeni satır → yeni kayıt`,
        );
        // ledger.open(change.after) | ledger.continue(change)
        break;
      }
      case 'updated': {
        // before → after farkı kaydedilir. İkisi de orders[] satırıyla AYNI şekildedir.
        log?.(
          `    updated ${change.lineId}: adet ${change.before?.quantity} → ${change.after?.quantity}` +
            (change.after?.amounts ? ` · brüt ${change.before?.amounts?.gross} → ${change.after.amounts.gross}` : ''),
        );
        // ⚠️ ADET DÜŞÜŞÜ HER ZAMAN İPTAL DEĞİLDİR — KISMİ DEVİR bu daldan gelir:
        //    satır satışta KALIR (adedi düşer) ve girdi movedTo + movedQuantity taşır.
        //    Yalnız "op === 'removed'" kuralına bakan tüketici bunu "iptal edildi" okur (saha hatası).
        if (change.movedTo) {
          const qty = change.movedQuantity;
          log?.(
            `      ↳ KISMİ DEVİR → ${change.movedTo.type}:${change.movedTo.id}` +
              (typeof qty === 'number'
                ? ` · ${qty} adet DEVREDİLDİ (storno YOK; hedefte created+movedFrom ile karşılanır)`
                : ' · movedQuantity YOK (aynı yazımda iptal de var) → düşüşün TAMAMINI iptal SAYMA,' +
                  ' storno tutarını cancelled girdisinin quantity\'sinden oku'),
          );
          // ledger.transfer(change.lineId, change.movedTo, qty)
        }
        // ledger.adjust(change.before, change.after)
        break;
      }
      case 'cancelled':
        // ⚠️ ADET KAPSAMLI: quantity İPTAL EDİLEN adettir; aynı lineId azaltılmış adetle orders[]'da
        // HÂLÂ AKTİF olabilir → satırı KOMPLE SİLME, negatif kaydı yalnız bu adet kadar yaz.
        log?.(
          `    cancelled ${change.lineId}: ${change.quantity ?? '?'} adet iptal ` +
            `(satır ${change.before?.quantity} adetti — kalan adetle hâlâ aktif olabilir)`,
        );
        // ledger.reverse(change.lineId, change.quantity)
        break;
      case 'removed':
        // ⚠️ TEK SATIRLIK KURAL: removeReason !== 'moved' → STORNO.
        //    'moved'   → devir: hedef zinciri sürdürüyor, CİRO KAYBOLMADI → storno YAZMA
        //                (hedef hesapta aynı satırı movedFrom ile bulacaksın).
        //    'deleted' → İZSİZ SİLME: başka hiçbir yer bu satırı hesaba katmayacak → STORNO ET.
        // removeReason çağıranın beyanı DEĞİL, movedTo'dan TÜRETİLİR → hedefsiz 'moved' imkânsız.
        // Belirsizlik daima storno tarafına düşer: fazladan storno zararsız, eksik storno
        // Unveränderbarkeit ihlalidir.
        if (change.removeReason === 'moved') {
          log?.(`    removed ${change.lineId}: DEVİR → ${change.movedTo?.type}:${change.movedTo?.id} (storno YOK)`);
          // ledger.transfer(change.lineId, change.movedTo)
        } else {
          log?.(`    removed ${change.lineId}: izsiz silme (removeReason=${change.removeReason ?? '—'}) → STORNO`);
          // ledger.reverse(change.lineId)
        }
        break;
      default:
        break;
    }
  }
}
