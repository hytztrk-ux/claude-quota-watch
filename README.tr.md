<p align="center">
  <img src="assets/banner.svg" alt="claude-quota-watch: Claude Code istem satırının üstünde bir kota bandı. Antigravity, Claude, ChatGPT ve GLM kotaları ile DeepSeek bakiyesi tek bakışta." width="820">
</p>

<h3 align="center">Parasını ödediğiniz her yapay zekâ kotası, istem satırının üstünde tek bakışta.</h3>

<p align="center">
  Claude Code istem satırının üstündeki ince bir bant; Antigravity, Claude, ChatGPT (Codex) ve GLM kotalarınızı ve DeepSeek bakiyenizi gösterir. 5 dakikada bir kendiliğinden yenilenir; <code>/kota</code> hemen yeniler ve ayrıntıyı yazar.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-0.2.12-blue.svg" alt="Sürüm 0.2.12">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT lisansı"></a>
  <img src="https://img.shields.io/badge/Claude%20Code-plugin-D97757.svg" alt="Claude Code eklentisi">
  <img src="https://img.shields.io/badge/tested%20on-Windows-lightgrey.svg" alt="Windows'ta denendi">
</p>

<p align="center">
  <a href="README.md">English</a> · <b>Türkçe</b>
</p>

---

<p align="center">
  <img src="assets/band-wide.svg" alt="Masaüstü uygulamasında bant, geniş düzen: AGY, Claude, GPT ve GLM için oturum ve hafta yüzdeleri ile çubuklar, sağ uçta DeepSeek bakiyesi" width="820">
</p>

<p align="center"><sub>Masaüstü uygulamasında geniş düzen. Rakamlar örnektir; <code>hafta %90</code> %85'in üzerinde olduğu için uyarı renginde çizilir.</sub></p>

## Neden quota-watch?

- **Beş hesap, tek satır.** Antigravity, Claude planı, ChatGPT (Codex) ve GLM 5 saatlik ve haftalık pencerelerini, DeepSeek kalan bakiyesini gösterir. Panel açmaya gerek kalmaz.
- **Duvara çarpmadan uyarır.** %85 ve üzerindeki bir pencere kırmızıya döner; 1'in altına düşen DeepSeek bakiyesi uyarı rengine geçer.
- **Anahtarlarınız işin dışında kalır.** Bant ve `/kota` hiçbir anahtarı görmez. Anahtarı yalnızca GLM ve DeepSeek yardımcı betikleri okur, yalnızca kendi sağlayıcısına gönderir; ekrana yazmaz, saklamaz.
- **Bir havuzun sorunu diğerlerini gizlemez.** Her kaynak ayrı okunur; yavaş ya da bozuk olan son iyi değerlerini korur ve kısa sürede bırakılır.

## Kurulum

Terminal oturumunun istem satırında:

```
/plugin install quota-watch --marketplace hytztrk-ux/claude-quota-watch
```

Bir kabuktan (shell):

```
claude plugin install quota-watch --marketplace hytztrk-ux/claude-quota-watch
```

Masaüstü uygulamasında: istem kutusunun yanındaki **+** düğmesine tıklayın, sonra **Plugins**, **Add marketplace** ile `hytztrk-ux/claude-quota-watch` adresini ekleyin, ardından **Add plugin**.

Terminalde önce `Add marketplace?` sorusu gelir, `y` ile yanıtlayın; sonra kapsamı (scope) seçin (en üstteki `user`, Enter ile). Kurulum bitince eklenti etkinleşir.

Güncelleme (uygulanması için Claude Code'u yeniden başlatın): `claude plugin update quota-watch@claude-quota-watch`. Kaldırma: `claude plugin uninstall quota-watch@claude-quota-watch`.

## Ne gösterir?

Solda **abonelik havuzları**, sağda **kullandıkça öde API hesabı** durur:

| Havuz | Renk | Kaynak | Gösterdiği |
| --- | --- | --- | --- |
| **AGY** | mavi `#4285F4` | Antigravity (Gemini) | `oturum` ve `hafta`, kullanılan % |
| **Claude** | `#D97757` | Claude planı | `oturum` ve `hafta`, kullanılan % |
| **GPT** | yeşil `#10A37F` | ChatGPT / Codex | `oturum` ve `hafta`, kullanılan % |
| **GLM** | beyaz | Z.ai GLM Coding Plan | `oturum` ve `hafta`, kullanılan % |
| **DeepSeek** | `#4D6BFE` | DeepSeek API (sağ uçta) | kalan bakiye (tutar) |

Masaüstü uygulamasında bu renkler çubukların dolgu rengidir (çubuğu olmayan DeepSeek'te tutarın rengidir).

- `oturum` 5 saatlik, `hafta` haftalık penceredir. Rakam **kullanılan** yüzdedir: `oturum %24`, pencerenin %24'ünün kullanıldığı anlamına gelir. Etiketler Türkçedir.
- AGY için bantta Antigravity'nin Gemini grubu görünür (`/kota`'da "Neon" adıyla geçer); diğer Antigravity grupları yalnızca `/kota`'dadır.
- Masaüstü uygulamasında her rakamın hemen altına ince, yuvarlak uçlu bir çubuk çizilir (soluk zemin, havuzun renginde dolgu). Terminalde çubuk yoktur, yalnızca metin görünür.
- **Uyarı:** bir pencere **%85 ve üzerine** çıkınca rakam uyarı rengine (kalın), çubuk kırmızıya (`#E5484D`) döner. DeepSeek tutarı, bakiye **1'in altına** düşünce (gösterilen para biriminde) ya da DeepSeek hesabın çağrıları karşılayamadığını bildirince uyarı rengine döner.
- DeepSeek yüzde değil tutar gösterir: USD bakiyesi (yoksa elde tutulan ilk para birimi), örneğin `$4.20`; yalnızca Çin hesabı varsa `¥30.00`.
- **Yenileme:** 5 dakikada bir. Havuzlar birbirini beklemez; yanıt vermeyen bir kaynak kısa sürede bırakılır. Claude planı ayrıca, bir plan penceresi değiştikçe Claude Code'un bildirimiyle (ek süreç çalıştırmadan) güncellenir.

**Hangi havuz ne zaman görünür?**

- **GLM ve DeepSeek:** yalnızca anahtarınız tanımlıysa görünür; tanımlı değilse bantta da `/kota` çıktısında da hiç yer almaz.
- **Claude:** yalnızca plan limitleri bildirilen bir abonelikte görünür.
- **AGY ve GPT:** `agy` ya da `codex` çalıştırılamazsa havuzun adı `okunamadı` diye uyarı renginde görünür.
- Bir okuma başarısız olursa havuzun son iyi değerleri italik (masaüstünde gri çubukla) kalır; hiç değer yoksa adı `okunamadı` diye görünür. Bir havuzun sorunu diğerlerini etkilemez.

## `/kota` komutu

`/kota` kotaları **hemen yeniler** (5 dakikayı beklemez) ve ayrıntıyı yazar:

- her havuzun tüm pencereleri ve **sıfırlanma zamanları**, yerel saatle (oturum için `14:00`, haftalık için `Salı 12:13`); uyarı durumundaki satırların sonunda `!` (pencere %85 ve üzerinde, DeepSeek bakiyesi 1'in altında);
- bantta yer almayan **ek pencereler:** Claude planının modele özel haftalık pencereleri (örneğin Sonnet) ve harcama limiti, Antigravity'nin Gemini dışındaki grupları (örneğin "Claude and GPT models"), standart olmayan pencere uzunlukları;
- DeepSeek'in her para birimindeki bakiyesi;
- bir okuma başarısızsa nedeni (örneğin `http 401`, `timeout`) ve son başarılı okumanın saati;
- **son satır:** bandın en son çizildiği genişlik ve seçilen düzen, örneğin `Şerit genişliği: 110 sütun (medium)` (parantez içi `wide`, `medium` ya da `narrow`; genişlik hiç ölçülmediyse `Şerit genişliği: ölçülmedi`). Düzen eşiklerini ayarlamak ya da bir sorunu bildirmek için bu sayıyı kullanın.

Kısaltılmış örnek çıktı:

```
Antigravity · Gemini (Neon)
  Neon · oturum: kullanılan %11 · Sıfırlanma: 14:00
  Neon · hafta: kullanılan %59 · Sıfırlanma: Salı 12:13
Claude planı
  Mevcut oturum: kullanılan %24 · Sıfırlanma: 14:00
  Bu hafta: kullanılan %90 · Sıfırlanma: Pazar 00:00 !
  Sonnet: kullanılan %35 · Sıfırlanma: Pazar 00:00
DeepSeek (API bakiyesi)
  Bakiye (USD): $4.20
Son güncelleme 10:42
Şerit genişliği: 110 sütun (medium)
```

---

<details>
<summary><b>Düzenler (bant genişliğine göre)</b></summary>
<br>

Bant, kendisine verilen genişliğe göre üç düzenden birini seçer. Genişlik, Claude Code'un bant için bildirdiği `bodyColumns` değeridir (sütun, yani hücre). **Hiçbirinde bilgi azalmaz:** her abonelik havuzu `oturum %N` ve `hafta %N` değerlerini yine gösterir, değişen yalnızca çizimdir.

| Düzen | Bant genişliği | Çizim |
| --- | --- | --- |
| **Geniş** | 144 sütun ve üzeri (masaüstünde ≈ 1150 px) | tek satır, uygulamanın kendi yazı boyutu, 72 px çubuklar |
| **Orta** | 108 - 143 sütun (masaüstünde ≈ 860 px'ten) | aynı tek satır, daha küçük yazı (`footnote`), 56 px çubuklar, en küçük boşluklar |
| **Dar** | 108 sütunun altı | kompakt düzen: havuz başına bir blok, pencereler alt alta, en küçük yazı (`caption`), 56 px çubuklar |

Genişlik ölçülemediyse (yok ya da 0) bant geniş sayılır. Masaüstünde bir hücre, yazının bir karakteri kadar sayılır ve yaklaşık 8 px varsayılır (144 ≈ 1150 px, 108 ≈ 860 px). Bu bir varsayımdır ve bandın sütunu pencereden biraz dardır; seçilen düzen beklediğinizden farklıysa `/kota`'nın son satırındaki sayıyı bildirin. Aşağıdaki örneklerdeki rakamlar yalnızca örnektir.

**Geniş:** tek satır; abonelik havuzları başta, API grubu (DeepSeek) en sağ uçta. Masaüstünde her rakamın altında çubuk vardır (burada `━` ile gösterildi); terminalde yoktur.

```
AGY  oturum %11  hafta %59  |  Claude  oturum %24  hafta %90  |  GPT  oturum %3  hafta %22  |  GLM  oturum %12  hafta %40        DeepSeek  $4.20
     ━─────────  ━━━━━────             ━━────────  ━━━━━━━━─          ━────────  ━━───────          ━─────────  ━━━━─────
```

Örnekte `hafta %90`, %85'in üzerinde olduğundan uyarı renginde çizilirdi.

**Orta:** aynı tek satır, daha küçük yazı ve daha dar boşluklarla. Masaüstünde her rakamın altında yine çubuk vardır (56 px; burada çizilmedi).

```
AGY oturum %11 hafta %59 | Claude oturum %24 hafta %90 | GPT oturum %3 hafta %22 | GLM oturum %12 hafta %40       DeepSeek $4.20
```

**Dar:** kompakt düzen. Her abonelik havuzu bir bloktur: adı solda, pencereleri sağında alt alta (üstte `oturum`, altta `hafta`). Bloklar bandın **ortasından** başlayarak tek sırada yerleşir; bant genişledikçe yalnızca iki yandaki boş yer büyür. Örnekte GLM yalnızca oturum penceresi bildiriyor, bu yüzden DeepSeek onun boş ikinci satırına, havuz adının sol kenarından başlayarak yazılmıştır:

```
AGY oturum %11 │ Claude oturum %24 │ GPT oturum %3 │ GLM oturum %12
    hafta %59  │        hafta %90  │     hafta %22 │ DeepSeek $4.20
```

- Masaüstünde havuz adları iki pencerenin ortasındadır (burada ilk satırda gösterildi), her rakamın altında 56 px'lik çubuk ve bloklar arasında ince bir `│` çizgisi vardır. Terminalde çubuk ve çizgi yoktur, bloklar iki sütun arayla durur.
- API bakiyesi sağ alt köşeyi alır: son abonelik havuzu **tek pencere** bildiriyorsa (örneğin yalnızca oturum penceresi olan GLM Lite) DeepSeek o havuzun boş ikinci satırına yazılır; bakiye bir pencere olmadığından çubuğu yoktur. Aksi halde (son havuzun iki penceresi varsa, hiç penceresi yoksa ya da hiç abonelik havuzu yoksa) API hesapları satırın sonunda ayrı bir blok olur (alt alta, sağa hizalı).
- Terminalde tek yazı boyutu vardır ve çubuk çizilmez; bu yüzden geniş ve orta düzen orada aynı görünür.
- Hiçbir şey kesilmez: yine de sığmayan havuz ya da blok bölünmeden alt satıra geçer (bu bir düzen değil, güvenlik ağıdır).

</details>

<details>
<summary><b>Gereksinimler (havuz başına) ve sorun giderme</b></summary>
<br>

Claude Code'un eklenti ve hooks modülü destekleyen güncel bir sürümü (terminal ya da masaüstü uygulaması) gerekir. Havuzlar birbirinden bağımsızdır; istediklerinizi kurun.

- **AGY:** Antigravity CLI (`agy`) `PATH`'te olmalı ve oturumu açık olmalı (`agy usage --json` terminalde çalışmalı). Windows'ta `PATH`'te bulunamazsa `%LOCALAPPDATA%\agy\bin\agy.exe` denenir.
- **Claude:** ek kurulum yok. Plan limitleri bildirilen bir Claude aboneliği yeterlidir; API anahtarıyla kullanımda bu havuz görünmez.
- **GPT:** ChatGPT hesabınızla oturum açılmış Codex CLI (`codex`) ve `PATH`'te Node.js (`node`).
- **GLM:** bir GLM Coding Plan anahtarı ve Node.js 18 ya da üstü (yardımcı betik yerleşik `fetch` kullanır). Anahtar, bulunan ilk yerden okunur: `ZAI_API_KEY` ortam değişkeni, `GLM_API_KEY` ortam değişkeni, ya da `chelper auth` (`@z_ai/coding-helper`) ile `~/.chelper/config.yaml` dosyasına kaydedilmiş anahtar.
- **DeepSeek:** `DEEPSEEK_API_KEY` ortam değişkeni ve Node.js 18 ya da üstü.

**GLM sunucusu:** sorgu global plan için `api.z.ai`'ye, Çin planı için `open.bigmodel.cn`'e gider. `ANTHROPIC_BASE_URL` bu ikisinden birini gösteriyorsa o seçilir; yoksa chelper'in kaydettiği plan belirler (`glm_coding_plan_china` Çin sunucusudur); ikisi de yoksa global sunucu kullanılır.

**Anahtarı güvenle tanımlama (Windows, PowerShell).** Anahtar yazarken maskelenir; komut satırına, komut geçmişine ya da bir dosyaya girmez:

```powershell
$k = Read-Host 'DeepSeek API key' -AsSecureString; [Environment]::SetEnvironmentVariable('DEEPSEEK_API_KEY', [Net.NetworkCredential]::new('', $k).Password, 'User')
```

GLM için `DEEPSEEK_API_KEY` yerine `ZAI_API_KEY` yazın. Bu, `setx` gibi bir kullanıcı ortam değişkeni oluşturur; anahtar kullanıcı ortam değişkenlerinizde düz metin olarak saklanır. **Anahtarınızı hiçbir sohbete, issue'ya, pull request'e ya da ekran görüntüsüne yapıştırmayın;** bir yere sızdıysa sağlayıcının panelinden hemen yenileyin.

Ortam değişkenleri Claude Code'un kendi ortamından okunur. Windows'ta Claude Code açıkken kaydettiğiniz bir kullanıcı değişkeni o ortamda yer almaz; bu yüzden ortamda bulunamayan anahtar kayıt defterinden (`HKCU\Environment`) okunur ve havuz **yeniden başlatmadan** bir sonraki yenilemede (en geç 5 dakika; `/kota` ile hemen) görünür. Sistem düzeyindeki değişkenlerde ve Windows dışı sistemlerde değişkeni, Claude Code'u başlattığınız ortamda tanımlayın ve Claude Code'u yeniden başlatın.

Windows'ta geliştirilip denendi. macOS ve Linux'ta programların yolları ortama göre çözülür, ancak bu sistemlerde ayrıca doğrulanmadı.

**Sorun giderme**

- **AGY okunamadı:** terminalde `agy usage --json` çalışıyor mu? `agy` `PATH`'te ve oturum açık mı?
- **GPT okunamadı:** `node --version` ve `codex` çalışıyor mu? Codex'e ChatGPT hesabınızla giriş yapılmış mı?
- **Claude görünmüyor:** hesap bir abonelik değilse plan limitleri bildirilmez; bu normaldir.
- **GLM ya da DeepSeek görünmüyor:** anahtar bulunamadı demektir. Değişkenin adı (`ZAI_API_KEY`, `GLM_API_KEY`, `DEEPSEEK_API_KEY`) ve yukarıdaki notlar doğru mu?
- **GLM ya da DeepSeek okunamadı:** anahtar var ama sorgu başarısız. Nedeni `/kota` yazar: `http 401` anahtarın reddedildiğini (GLM'de yanlış sunucu da olabilir: Çin planı anahtarı için `chelper auth glm_coding_plan_china <anahtar>` ya da `ANTHROPIC_BASE_URL`), `timeout` ya da `network` bağlantı sorununu gösterir.

</details>

<details>
<summary><b>Gizlilik ve ağ</b></summary>
<br>

Eklenti yalnızca aşağıdakileri çalıştırır. Kendi başına ağ isteği yapan tek parça, anahtarınız tanımlıysa GLM ve DeepSeek yardımcı betikleridir.

| Havuz | Çalışan | Ağ isteği |
| --- | --- | --- |
| AGY | `agy usage --json` | eklenti yapmaz (`agy` kendi işini yapar) |
| Claude | Claude Code'un kendi kullanım verisi (ayrı süreç yok) | yok |
| GPT | `node <eklenti klasörü>/bin/codex-usage.mjs`: `codex app-server`'ı kısa süreliğine başlatır, `account/rateLimits/read` ister, yanıtı alınca başlattığı süreçleri sonlandırır | eklenti yapmaz (Codex kendi işini yapar) |
| GLM | `node <eklenti klasörü>/bin/glm-usage.mjs` | `GET https://api.z.ai/api/monitor/usage/quota/limit` (Çin planında `open.bigmodel.cn`) |
| DeepSeek | `node <eklenti klasörü>/bin/deepseek-usage.mjs` | `GET https://api.deepseek.com/user/balance` |

- Codex yardımcısı istem göndermez ve kota harcamaz; Codex kimlik bilgilerini eklenti okumaz (oturumu Codex'in kendisi yönetir).
- Anahtar yalnızca kendi sağlayıcısına, `Authorization` başlığında gider; adrese ya da komut satırına konmaz. Yönlendirmeler (redirect) reddedilir, yani anahtar başka bir adrese iletilemez. İstekler 10 sn'de zaman aşımına uğrar. `plugin.json` yalnızca şu üç sunucuya ağ izni bildirir: `api.deepseek.com`, `api.z.ai`, `open.bigmodel.cn`.
- Anahtarı bant ve `/kota` kodu hiç görmez. Yardımcı betikler onu ekrana yazmaz, günlüğe ya da dosyaya kaydetmez; yalnızca tek satırlık bir JSON yazarlar: yüzdeler, tutarlar, sıfırlanma zamanları ve `http 401`, `timeout` gibi kısa hata sözcükleri. Eklentinin sakladığı tek şey bu son okumalardır (Claude Code'un eklenti durumunda); anahtar saklanmaz.
- Anahtar şu sırayla aranır: yardımcının ortamı; yalnızca Windows'ta, ortamda yoksa, `reg.exe query HKCU\Environment /v <DEĞİŞKEN>` ile yalnızca o kullanıcı değişkeni; GLM için ayrıca `~/.chelper/config.yaml` (yalnızca `api_key` ve `plan` satırları).
- Anahtarı tanımlı olmayan havuz için hiçbir ağ isteği yapılmaz.

</details>

<details>
<summary><b>Geliştirme</b></summary>
<br>

```
claude plugin validate .
claude plugin test .
```

`validate` manifestleri denetler; `test`, klasördeki `*.test.ts` ve `*.test.tsx` dosyalarını (burada `hooks/register.test.tsx`) eklentinin kancalarının çalıştığına benzer bir ortamda çalıştırır.

```
.claude-plugin/plugin.json       eklenti bildirimi (ad, sürüm, ağ izni verilen sunucular)
.claude-plugin/marketplace.json  claude-quota-watch marketplace girdisi
hooks/hooks.json                 register.tsx modülünü yükler
hooks/register.tsx               bant, /kota komutu ve yenileme
hooks/quota.ts                   çıktı çözümleyiciler, metin biçimleri ve genişlik eşikleri
                                 (WIDE_COLUMNS = 144, MEDIUM_COLUMNS = 108)
hooks/register.test.tsx          testler
bin/codex-usage.mjs              Codex'ten ChatGPT limitlerini sorar
bin/glm-usage.mjs                Z.ai'den GLM Coding Plan limitlerini sorar (anahtarı kendisi okur)
bin/deepseek-usage.mjs           DeepSeek bakiyesini sorar (anahtarı kendisi okur)
lib/frames.mjs                   Codex'in JSON-RPC satır çözümleyicisi
lib/glm.mjs, lib/deepseek.mjs    GLM ve DeepSeek yanıtlarını çözen saf işlevler
                                 (G/Ç yok; testler de bunları yükler)
lib/readkey.mjs                  iki betiğin ortak anahtar okuyucusu (ortam, Windows'ta kayıt defteri)
lib/regenv.mjs                   reg query çıktısını çözen saf işlev
lib/*.d.mts, types/index.d.ts    tür bildirimleri
```

</details>

---

## Katkı ve lisans

Katkılar memnuniyetle karşılanır: issue açabilir ya da pull request gönderebilirsiniz. Göndermeden önce `claude plugin validate .` ve `claude plugin test .` komutlarını çalıştırın. Düzenle ilgili bir sorun bildirirken `/kota`'nın son satırını ekleyin; anahtarlarınızı ya da hesap bilgilerinizi hiçbir zaman paylaşmayın.

[MIT](LICENSE): kodu herkes kullanabilir, değiştirebilir ve yeniden dağıtabilir.

---

<p align="center"><sub><a href="https://nexnexus.com">NEXNEXUS</a> bünyesinde geliştirilir ve sürdürülür.</sub></p>
