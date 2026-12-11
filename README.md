# claude-quota-watch

Claude Code istem satırının üstünde küçük, kullanışlı bir kota bandı. / A small, handy quota band above the Claude Code prompt.

[Türkçe](#türkçe) | [English](#english)

## Türkçe

**claude-quota-watch**, Claude Code'un istem kutusunun hemen üstüne ince bir bant ekler: abonelik kotalarınızı ve API bakiyenizi tek bakışta gösterir. Bant 5 dakikada bir kendiliğinden yenilenir; `/kota` komutu hemen yeniler ve ayrıntıyı yazar.

### Ne gösterir?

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

### Düzenler (bant genişliğine göre)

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

### `/kota` komutu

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

### Gereksinimler (havuz başına)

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

### Gizlilik ve ağ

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

### Kurulum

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

### Geliştirme

```
claude plugin validate .
claude plugin test .
```

`validate` manifestleri denetler; `test`, klasördeki `*.test.ts` ve `*.test.tsx` dosyalarını (burada `hooks/register.test.tsx`) eklentinin kancalarının çalıştığına benzer bir ortamda çalıştırır.

- `.claude-plugin/plugin.json`: eklenti bildirimi (ad, sürüm, ağ izni verilen sunucular)
- `.claude-plugin/marketplace.json`: `claude-quota-watch` marketplace girdisi
- `hooks/hooks.json`: `register.tsx` modülünü yükler
- `hooks/register.tsx`: bant, `/kota` komutu ve yenileme
- `hooks/quota.ts`: çıktı çözümleyiciler, metin biçimleri ve genişlik eşikleri (`WIDE_COLUMNS = 144`, `MEDIUM_COLUMNS = 108`)
- `hooks/register.test.tsx`: testler
- `bin/codex-usage.mjs`: Codex'ten ChatGPT limitlerini sorar
- `bin/glm-usage.mjs`: Z.ai'den GLM Coding Plan limitlerini sorar (anahtarı kendisi okur)
- `bin/deepseek-usage.mjs`: DeepSeek bakiyesini sorar (anahtarı kendisi okur)
- `lib/frames.mjs`: Codex'in JSON-RPC satır çözümleyicisi
- `lib/glm.mjs`, `lib/deepseek.mjs`: GLM ve DeepSeek yanıtlarını çözen saf işlevler (G/Ç yok; testler de bunları yükler)
- `lib/readkey.mjs`: iki betiğin ortak anahtar okuyucusu (ortam, Windows'ta kayıt defteri); `lib/regenv.mjs`: `reg query` çıktısını çözen saf işlev
- `lib/*.d.mts`, `types/index.d.ts`: tür bildirimleri

### Katkı ve lisans

Katkılar memnuniyetle karşılanır: issue açabilir ya da pull request gönderebilirsiniz. Göndermeden önce `claude plugin validate .` ve `claude plugin test .` komutlarını çalıştırın. Düzenle ilgili bir sorun bildirirken `/kota`'nın son satırını ekleyin; anahtarlarınızı ya da hesap bilgilerinizi hiçbir zaman paylaşmayın.

Lisans **MIT**: kodu herkes kullanabilir, değiştirebilir ve yeniden dağıtabilir. Ayrıntı için [LICENSE](LICENSE).

## English

**claude-quota-watch** adds a thin band right above the Claude Code prompt: your subscription quotas and your API balance at a glance. The band refreshes itself every 5 minutes; the `/kota` command refreshes at once and prints the details.

### What it shows

**Subscription pools** on the left, the **pay-as-you-go API account** on the right:

| Pool | Color | Source | Shows |
| --- | --- | --- | --- |
| **AGY** | blue `#4285F4` | Antigravity (Gemini) | `oturum` and `hafta`, used % |
| **Claude** | `#D97757` | Claude plan | `oturum` and `hafta`, used % |
| **GPT** | green `#10A37F` | ChatGPT / Codex | `oturum` and `hafta`, used % |
| **GLM** | white | Z.ai GLM Coding Plan | `oturum` and `hafta`, used % |
| **DeepSeek** | `#4D6BFE` | DeepSeek API (right end) | remaining balance (an amount) |

In the desktop app these colors fill the bars (for DeepSeek, which has no bar, the color is the amount's).

- `oturum` is the 5-hour window, `hafta` the weekly one. The figure is the **used** percentage: `oturum %24` means 24% of the window is used. The labels are Turkish ("oturum" is the session, "hafta" the week).
- For AGY the band shows Antigravity's Gemini group (called "Neon" in `/kota`); other Antigravity groups appear in `/kota` only.
- In the desktop app a thin rounded bar is drawn directly under each figure (pale track, fill in the pool's color). The terminal has no bars, only text.
- **Warning:** a window at **85% or more** turns its figure to the warning color (bold) and its bar to red (`#E5484D`). The DeepSeek amount turns to the warning color when the balance falls **below 1** (in the currency shown) or when DeepSeek says the account cannot pay for calls.
- DeepSeek shows an amount, not a percentage: the USD balance (else the first currency held), for example `$4.20`, or `¥30.00` when only a CNY balance exists.
- **Refresh:** every 5 minutes. Pools do not wait for each other, and a source that does not answer is given up on quickly. The Claude plan is also updated, with no extra process, whenever Claude Code reports that a plan window moved.

**When is a pool shown?**

- **GLM and DeepSeek:** only when your key is set; without one the pool is in neither the band nor the `/kota` output.
- **Claude:** only on a subscription that reports plan limits.
- **AGY and GPT:** if `agy` or `codex` cannot be run, the pool's name is shown as `okunamadı` ("unavailable") in the warning color.
- When a read fails, the pool's last good figures stay in italics (with a grey bar on the desktop); with no figures at all its name shows as `okunamadı`. One pool failing never affects the others.

### Layouts (by band width)

The band picks one of three layouts from the width it is given: Claude Code's `bodyColumns` value for the band (columns, i.e. cells). **None of them tells less:** every subscription pool still shows `oturum %N` and `hafta %N`; only the drawing changes.

| Layout | Band width | Drawing |
| --- | --- | --- |
| **Wide** | 144 columns and up (about 1150 px in the desktop app) | one row, the app's own text size, 72 px bars |
| **Medium** | 108 to 143 columns (from about 860 px) | the same single row, smaller text (`footnote`), 56 px bars, the smallest gaps |
| **Narrow** | under 108 columns | compact layout: one block per pool, windows stacked, the smallest text (`caption`), 56 px bars |

A width that was not measured (absent or 0) counts as wide. On the desktop a cell is one character of text, assumed to be about 8 px (144 is about 1150 px, 108 about 860 px). That is an assumption, and the band's column is a little narrower than the window; if the layout you get is not the one you expected, report the number on the last line of `/kota`. The figures in the examples below are illustrative only.

**Wide:** one row; the subscription pools at the start, the API group (DeepSeek) at the far right. On the desktop each figure has a bar directly under it (drawn here with `━`); the terminal has none.

```
AGY  oturum %11  hafta %59  |  Claude  oturum %24  hafta %90  |  GPT  oturum %3  hafta %22  |  GLM  oturum %12  hafta %40        DeepSeek  $4.20
     ━─────────  ━━━━━────             ━━────────  ━━━━━━━━─          ━────────  ━━───────          ━─────────  ━━━━─────
```

In the example `hafta %90` is above 85%, so it would be drawn in the warning color.

**Medium:** the same single row with smaller text and tighter gaps. On the desktop each figure still has its bar directly under it (56 px; not drawn here).

```
AGY oturum %11 hafta %59 | Claude oturum %24 hafta %90 | GPT oturum %3 hafta %22 | GLM oturum %12 hafta %40       DeepSeek $4.20
```

**Narrow:** the compact layout. Each subscription pool is a block: its name at the left, its windows to the right of it, stacked (`oturum` over `hafta`). The blocks stand in one row set out from the **middle** of the band; as the band widens, only the empty room at its two sides grows. In the example GLM reports only a session window, so DeepSeek takes its free second line, starting at the left edge of the pool's name:

```
AGY oturum %11 │ Claude oturum %24 │ GPT oturum %3 │ GLM oturum %12
    hafta %59  │        hafta %90  │     hafta %22 │ DeepSeek $4.20
```

- On the desktop the pool names are centered between their two windows (shown on the first line here), each figure has a 56 px bar under it, and a thin `│` hairline stands between the blocks. The terminal has no bars and no hairline; its blocks are two columns apart.
- The API balance takes the bottom right: when the last subscription pool reports a **single window** (for example GLM Lite, which has only a session window), DeepSeek goes into that pool's free second line; a balance is no window, so it has no bar. Otherwise (the last pool has both windows or none, or there is no subscription pool) the API accounts form a block of their own at the end of the row (stacked, right-aligned).
- The terminal has a single text size and no bars, so wide and medium look the same there.
- Nothing is ever cut off: a pool or block that still does not fit moves to the next line whole (a safety net, not a layout).

### The `/kota` command

`/kota` **refreshes at once** (it does not wait for the 5 minutes) and prints the details:

- every window of every pool with its **reset time**, in local time (`14:00` for a session, `Salı 12:13` for a weekly window); a `!` ends each line in the warning state (a window at 85% or more, a DeepSeek balance below 1);
- the **extra windows** the band leaves out: the Claude plan's model-specific weekly windows (for example Sonnet) and its spend limit, Antigravity's non-Gemini groups (for example "Claude and GPT models"), and windows of non-standard length;
- DeepSeek's balance in every currency it holds;
- the reason a read failed (for example `http 401`, `timeout`) and the time of the last good read;
- **the last line:** the width the band was last drawn at and the layout it picked, for example `Şerit genişliği: 110 sütun (medium)` ("band width: 110 columns"; the word in parentheses is `wide`, `medium` or `narrow`; `Şerit genişliği: ölçülmedi` when no width was ever given). Use this number to tune the layout thresholds or to report a problem.

A shortened sample (the labels are Turkish):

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

### Requirements (per pool)

You need a current Claude Code with plugin hooks-module support (terminal or desktop app). The pools are independent; set up the ones you want.

- **AGY:** the Antigravity CLI (`agy`) on the `PATH` and signed in (`agy usage --json` must work in a terminal). On Windows, if it is not on the `PATH`, `%LOCALAPPDATA%\agy\bin\agy.exe` is tried.
- **Claude:** nothing to set up. A Claude subscription that reports plan limits is enough; with an API key this pool does not appear.
- **GPT:** the Codex CLI (`codex`) signed in with your ChatGPT account, and Node.js (`node`) on the `PATH`.
- **GLM:** a GLM Coding Plan key and Node.js 18 or newer (the helper script uses the built-in `fetch`). The key is read from the first place that has one: the `ZAI_API_KEY` environment variable, the `GLM_API_KEY` environment variable, or the key `chelper auth` (`@z_ai/coding-helper`) saved in `~/.chelper/config.yaml`.
- **DeepSeek:** the `DEEPSEEK_API_KEY` environment variable and Node.js 18 or newer.

**GLM host:** the query goes to `api.z.ai` for the global plan and to `open.bigmodel.cn` for the China plan. If `ANTHROPIC_BASE_URL` names either of the two, that one is used; else the plan chelper saved decides (`glm_coding_plan_china` is the China host); with neither, the global host is used.

**Setting a key safely (Windows, PowerShell).** The key is masked as you type, and it never goes onto a command line, into the command history or into a file:

```powershell
$k = Read-Host 'DeepSeek API key' -AsSecureString; [Environment]::SetEnvironmentVariable('DEEPSEEK_API_KEY', [Net.NetworkCredential]::new('', $k).Password, 'User')
```

For GLM write `ZAI_API_KEY` instead of `DEEPSEEK_API_KEY`. This creates a user environment variable, like `setx`; the key is stored as plain text in your user environment variables. **Never paste a key into a chat, an issue, a pull request or a screenshot;** if one leaks, rotate it in the provider's dashboard right away.

Environment variables are read from Claude Code's own environment. On Windows, a user variable saved while Claude Code is running is not in that environment, so a key the process does not have is read from the registry (`HKCU\Environment`) and the pool appears at the next refresh (within 5 minutes, or at once with `/kota`) with **no restart**. For system-level variables, and on other systems, set the variable in the environment you start Claude Code from and restart Claude Code.

Developed and tested on Windows. On macOS and Linux the program paths are resolved from the environment but not separately verified.

**Troubleshooting**

- **AGY okunamadı:** does `agy usage --json` work in a terminal? Is `agy` on the `PATH` and signed in?
- **GPT okunamadı:** do `node --version` and `codex` work? Is Codex signed in with your ChatGPT account?
- **Claude is missing:** without a subscription no plan limits are reported; that is normal.
- **GLM or DeepSeek is missing:** no key was found. Is the variable name right (`ZAI_API_KEY`, `GLM_API_KEY`, `DEEPSEEK_API_KEY`), and do the notes above apply?
- **GLM or DeepSeek okunamadı:** a key exists but the query failed. `/kota` gives the reason: `http 401` means the key was rejected (for GLM it can also be the wrong host: for a China-plan key use `chelper auth glm_coding_plan_china <key>` or `ANTHROPIC_BASE_URL`), `timeout` or `network` a connection problem.

### Privacy and network

The plugin runs only the following. The only parts that make a network request of their own are the GLM and DeepSeek helper scripts, and only when your key is set.

| Pool | What runs | Network request |
| --- | --- | --- |
| AGY | `agy usage --json` | none by the plugin (`agy` does its own work) |
| Claude | Claude Code's own usage data (no separate process) | none |
| GPT | `node <plugin folder>/bin/codex-usage.mjs`: starts `codex app-server` briefly, asks `account/rateLimits/read`, and ends the processes it started once it has the reply | none by the plugin (Codex does its own work) |
| GLM | `node <plugin folder>/bin/glm-usage.mjs` | `GET https://api.z.ai/api/monitor/usage/quota/limit` (`open.bigmodel.cn` on the China plan) |
| DeepSeek | `node <plugin folder>/bin/deepseek-usage.mjs` | `GET https://api.deepseek.com/user/balance` |

- The Codex helper sends no prompt and spends no quota; the plugin does not read Codex credentials (Codex manages its own sign-in).
- A key goes only to its own provider, in the `Authorization` header; it is never put in the address or on a command line. Redirects are refused, so a key cannot be forwarded to another address. Requests time out after 10 seconds. `plugin.json` declares network access to these three hosts only: `api.deepseek.com`, `api.z.ai`, `open.bigmodel.cn`.
- The band and `/kota` code never see a key. The helper scripts do not print it, log it or save it to a file; they print one JSON line holding percentages, amounts, reset times and short failure words such as `http 401` or `timeout`. The only thing the plugin stores is those last readings (in Claude Code's plugin state); a key is never stored.
- A key is looked for in this order: the helper's environment; on Windows only, when it is not there, that one user variable via `reg.exe query HKCU\Environment /v <VARIABLE>`; for GLM also `~/.chelper/config.yaml` (only its `api_key` and `plan` lines).
- A pool with no key makes no request at all.

### Install

At the prompt of a terminal session:

```
/plugin install quota-watch --marketplace hytztrk-ux/claude-quota-watch
```

From a shell:

```
claude plugin install quota-watch --marketplace hytztrk-ux/claude-quota-watch
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `hytztrk-ux/claude-quota-watch`, then Add plugin.

In a terminal you are first asked `Add marketplace?`: answer `y`, then choose a scope (`user` is listed first; press Enter).

Update (restart Claude Code to apply it): `claude plugin update quota-watch@claude-quota-watch`. Uninstall: `claude plugin uninstall quota-watch@claude-quota-watch`.

### Development

```
claude plugin validate .
claude plugin test .
```

`validate` checks the manifests; `test` runs every `*.test.ts` and `*.test.tsx` under the folder (here `hooks/register.test.tsx`) in an environment like the one the plugin's hooks run in.

- `.claude-plugin/plugin.json`: the plugin manifest (name, version, hosts allowed network access)
- `.claude-plugin/marketplace.json`: the `claude-quota-watch` marketplace entry
- `hooks/hooks.json`: loads the `register.tsx` module
- `hooks/register.tsx`: the band, the `/kota` command and the refresh
- `hooks/quota.ts`: output parsers, text formats and the width thresholds (`WIDE_COLUMNS = 144`, `MEDIUM_COLUMNS = 108`)
- `hooks/register.test.tsx`: the tests
- `bin/codex-usage.mjs`: asks Codex for the ChatGPT limits
- `bin/glm-usage.mjs`: asks Z.ai for the GLM Coding Plan limits (reads the key itself)
- `bin/deepseek-usage.mjs`: asks DeepSeek for the balance (reads the key itself)
- `lib/frames.mjs`: the JSON-RPC line reader for Codex
- `lib/glm.mjs`, `lib/deepseek.mjs`: pure functions that read the GLM and DeepSeek replies (no I/O; the tests load them too)
- `lib/readkey.mjs`: the key reader both scripts share (environment, then on Windows the registry); `lib/regenv.mjs`: the pure function that reads `reg query` output
- `lib/*.d.mts`, `types/index.d.ts`: type declarations

### Contributing and license

Contributions are welcome: open an issue or send a pull request. Before sending one, run `claude plugin validate .` and `claude plugin test .`. When reporting a layout problem, include the last line of `/kota`; never share your keys or account details.

The license is **MIT**: anyone may use, modify and redistribute the code. See [LICENSE](LICENSE).
